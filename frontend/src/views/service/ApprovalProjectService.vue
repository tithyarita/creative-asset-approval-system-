<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import Breadcrumbs from '../../components/common/Breadcrumbs.vue'
import { useProjectStore } from '../../stores/projects'
import { useAssetStore } from '../../stores/assets'
import { useCommentStore } from '../../stores/comments'
import { useAuthStore } from '../../stores/auth'
import { useUserStore } from '../../stores/users'
import { supabase } from '../../lib/supabase'
import { dispatchTelegramNotification } from '../../services/telegramService'
import { jsPDF } from 'jspdf'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const userStore = useUserStore()
const projectStore = useProjectStore()
const assetStore = useAssetStore()
const commentStore = useCommentStore()

// State
const loading = ref(true)
const currentUserName = ref('Account Executive')
const selectedFilter = ref('All projects') // 'All projects' | 'Pending approval' | 'Completed'
const selectedClientFilter = ref('all')
const searchQuery = ref('')
const viewMode = ref('list') // 'list' | 'grid'
const projects = ref([])
const toastMessage = ref('')

// Project Details Modal state
const showDetailModal = ref(false)
const viewingProject = ref(null)
const projectAssets = ref([])
const projectAssetsLoading = ref(false)
const modalActiveTab = ref('assets') // 'assets' | 'details' | 'memos'

// Sign Off Modal state
const showSignOffModal = ref(false)
const targetProject = ref(null)
const signOffNote = ref('')
const signOffSubmitting = ref(false)

// Reject Modal state
const showRejectModal = ref(false)
const targetRejectProject = ref(null)
const rejectNote = ref('')
const rejectSubmitting = ref(false)

// Project comments / memos
const projectComments = ref([])
const projectCommentsLoading = ref(false)
const newProjectMemo = ref('')
const memoSubmitting = ref(false)

// KPI Stats
const stats = ref([
  { label: 'Total Folders', value: '0', info: 'Archive Total', tone: 'blue' },
  { label: 'Ready for Sign-Off', value: '0', info: 'Action Required', tone: 'amber' },
  { label: 'Signed-Off', value: '0', info: 'Completed Cases', tone: 'emerald' },
  { label: 'Rejected', value: '0', info: 'Declined Cases', tone: 'rose' },
])

function formatDateFull(dateStr) {
  if (!dateStr) return 'N/A'
  return new Date(dateStr).toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric'
  })
}

function timeAgo(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  const now = new Date()
  const diffMs = now - d
  const mins = Math.floor(diffMs / 60000)
  const hours = Math.floor(diffMs / 3600000)
  const days = Math.floor(diffMs / 86400000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  if (hours < 24) return `${hours}h ago`
  if (days === 1) return 'Yesterday'
  if (days < 30) return `${days}d ago`
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function getFileIcon(fileName) {
  if (!fileName) return '📄'
  const ext = fileName.split('.').pop().toLowerCase()
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp'].includes(ext)) return '🖼️'
  if (['mp4', 'webm', 'ogg', 'mov', 'avi'].includes(ext)) return '🎬'
  if (['pdf'].includes(ext)) return '📕'
  if (['doc', 'docx'].includes(ext)) return '📝'
  if (['xls', 'xlsx'].includes(ext)) return '📊'
  if (['zip', 'rar', '7z'].includes(ext)) return '📦'
  return '📄'
}

function formatFileSize(bytes) {
  if (!bytes) return 'N/A'
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

function showToast(msg) {
  toastMessage.value = msg
  setTimeout(() => {
    toastMessage.value = ''
  }, 4000)
}

// Client Options
const clientOptions = computed(() => {
  const clients = new Set(projects.value.map(p => p.client).filter(Boolean))
  return Array.from(clients)
})

// Filtered Projects
const filteredProjects = computed(() => {
  return projects.value.filter(project => {
    const matchesFilter =
      selectedFilter.value === 'All projects' ||
      (selectedFilter.value === 'Pending approval' && !project.clientApproved && !project.clientRejected) ||
      (selectedFilter.value === 'Completed' && project.clientApproved) ||
      (selectedFilter.value === 'Rejected' && project.clientRejected)

    const matchesClient = selectedClientFilter.value === 'all' || project.client === selectedClientFilter.value

    const query = searchQuery.value.trim().toLowerCase()
    const matchesSearch = !query || [
      project.title,
      project.category,
      project.client,
      project.status,
      project.raw?.manager_lead_name,
      project.raw?.designer_name
    ].some(val => val && val.toLowerCase().includes(query))

    return matchesFilter && matchesClient && matchesSearch
  })
})

// Fetch Projects
async function fetchProjects() {
  loading.value = true
  try {
    if (authStore.user?.id) {
      try {
        const profile = await userStore.fetchUserProfile(authStore.user.id)
        currentUserName.value = profile?.name || authStore.userName || 'Account Executive'
      } catch {
        currentUserName.value = authStore.userName || 'Account Executive'
      }
    }

    await projectStore.fetchCompletedProjects()
    projects.value = projectStore.projects

    // Update Stats
    const total = projects.value.length
    const signedOff = projects.value.filter(p => p.clientApproved).length
    const rejected = projects.value.filter(p => p.clientRejected).length
    const pending = projects.value.filter(p => !p.clientApproved && !p.clientRejected).length

    stats.value[0].value = total.toString()
    stats.value[1].value = pending.toString()
    stats.value[2].value = signedOff.toString()
    stats.value[3].value = rejected.toString()

    // Auto-open modal if projectId is in URL
    const queryProjectId = route.query.projectId
    if (queryProjectId) {
      const proj = projects.value.find(p => p.raw.project_id === queryProjectId || p.id === queryProjectId)
      if (proj) {
        openDetailModal(proj)
      }
    }
  } catch (err) {
    console.error('Error fetching projects:', err)
    projects.value = []
  } finally {
    loading.value = false
  }
}

// Project Details Modal
async function openDetailModal(proj) {
  viewingProject.value = proj
  modalActiveTab.value = 'assets'
  showDetailModal.value = true
  await Promise.all([
    fetchProjectAssets(proj.raw.project_id || proj.id),
    fetchProjectComments(proj.raw.project_id || proj.id)
  ])
}

function closeDetailModal() {
  showDetailModal.value = false
  viewingProject.value = null
  projectAssets.value = []
  projectComments.value = []
}

async function fetchProjectAssets(projectId) {
  if (!projectId) return
  projectAssetsLoading.value = true
  try {
    projectAssets.value = await assetStore.fetchProjectAssets(projectId)
  } catch (err) {
    console.error('fetchProjectAssets error', err)
    projectAssets.value = []
  } finally {
    projectAssetsLoading.value = false
  }
}

async function fetchProjectComments(projectId) {
  if (!projectId) return
  projectCommentsLoading.value = true
  try {
    projectComments.value = await commentStore.fetchProjectComments(projectId)
  } catch (err) {
    console.error('fetchProjectComments error', err)
    projectComments.value = []
  } finally {
    projectCommentsLoading.value = false
  }
}

async function submitModalMemo() {
  if (!viewingProject.value || !newProjectMemo.value.trim()) return
  memoSubmitting.value = true
  const projectId = viewingProject.value.raw.project_id || viewingProject.value.id
  try {
    const userId = authStore.user?.id
    const loggedBy = currentUserName.value || 'Account Service'
    await commentStore.insertComment({
      asset_id: null,
      project_id: projectId,
      comment_by: userId,
      comment: `[Client Memo - Logged by ${loggedBy}] ${newProjectMemo.value.trim()}`,
    })
    newProjectMemo.value = ''
    showToast('✓ Client memo recorded successfully!')
    await fetchProjectComments(projectId)
  } catch (err) {
    console.error('Error submitting memo:', err)
    alert('Failed to log client memo: ' + (err.message || err))
  } finally {
    memoSubmitting.value = false
  }
}

// Sign-Off Modal Actions
function openSignOffModal(project) {
  targetProject.value = project
  signOffNote.value = `Client reviewed and approved all deliverables for "${project.title || project.raw?.project_name}".`
  showSignOffModal.value = true
}

function closeSignOffModal() {
  showSignOffModal.value = false
  targetProject.value = null
  signOffNote.value = ''
}

async function confirmSignOff() {
  if (!targetProject.value) return
  signOffSubmitting.value = true
  const project = targetProject.value
  const projectId = project.raw?.project_id || project.id

  try {
    const now = new Date().toISOString()

    // 1. Update Project Status to Completed
    const { error: projErr } = await supabase
      .from('projects')
      .update({ status: 'Completed', completed_date: now })
      .eq('project_id', projectId)
    if (projErr) throw projErr

    // 2. Approve all assets of this project
    await assetStore.approveAllProjectAssets(projectId)

    // 3. Add Client Sign-Off Comment
    const userId = authStore.user?.id
    const loggedBy = currentUserName.value || 'Account Service'
    if (userId) {
      await commentStore.insertComment({
        asset_id: null,
        project_id: projectId,
        comment_by: userId,
        comment: `[Client Approval - Logged by ${loggedBy}] ${signOffNote.value.trim() || 'Project approved and completed by client.'}`,
      })
    }

    // 4. Dispatch Telegram Notification
    dispatchTelegramNotification({
      type: 'project_completed',
      project_id: projectId,
      title: 'Project Signed-Off & Completed',
      message: `Project "${project.title || project.raw?.project_name}" has been officially approved by client.`,
    }).catch(e => console.warn('Telegram notification error:', e))

    closeSignOffModal()
    showToast(`✓ "${project.title || project.raw?.project_name}" successfully signed off!`)

    if (viewingProject.value && (viewingProject.value.id === projectId || viewingProject.value.raw?.project_id === projectId)) {
      viewingProject.value.status = 'Completed'
      viewingProject.value.clientApproved = true
      await fetchProjectAssets(projectId)
    }

    await fetchProjects()

  } catch (err) {
    console.error('Error approving project:', err)
    alert('Failed to log client sign-off: ' + (err.message || err))
  } finally {
    signOffSubmitting.value = false
  }
}

// Reject Modal Actions
function openRejectModal(project) {
  targetRejectProject.value = project
  rejectNote.value = ''
  showRejectModal.value = true
}

function closeRejectModal() {
  showRejectModal.value = false
  targetRejectProject.value = null
  rejectNote.value = ''
}

async function confirmReject() {
  if (!targetRejectProject.value) return
  if (!rejectNote.value.trim()) {
    alert('Please enter client rejection feedback or reason.')
    return
  }
  rejectSubmitting.value = true
  const project = targetRejectProject.value
  const projectId = project.raw?.project_id || project.id

  try {
    const now = new Date().toISOString()
    const userId = authStore.user?.id
    const loggedBy = currentUserName.value || 'Account Service'

    // 1. Update Project Status to Rejected
    const { error: projErr } = await supabase
      .from('projects')
      .update({ status: 'Rejected', updated_at: now })
      .eq('project_id', projectId)
    if (projErr) throw projErr

    // 2. Add Client Rejection Comment / Feedback
    if (userId) {
      await commentStore.insertComment({
        asset_id: null,
        project_id: projectId,
        comment_by: userId,
        comment: `[Client Rejection - Logged by ${loggedBy}] ${rejectNote.value.trim()}`,
      })
    }

    // 3. Add Audit Log
    try {
      const { error: auditErr } = await supabase.from('audit_logs').insert({
        user_id: userId,
        user_name: loggedBy,
        user_role: 'Account Service',
        action: 'REJECT',
        table_name: 'projects',
        record_id: projectId,
        resource_name: project.title || project.raw?.project_name,
        description: `Client rejected project "${project.title || project.raw?.project_name}". Feedback: ${rejectNote.value.trim()}`,
      })
      if (auditErr) {
        console.warn('Audit log insert warning:', auditErr)
      }
    } catch (e) {
      console.warn('Audit log insert warning:', e)
    }

    // 4. Dispatch Telegram Notification
    dispatchTelegramNotification({
      type: 'project_rejected',
      project_id: projectId,
      title: 'Project Rejected by Client',
      message: `Project "${project.title || project.raw?.project_name}" has been rejected by client. Reason: ${rejectNote.value.trim()}`,
    }).catch(e => console.warn('Telegram notification error:', e))

    closeRejectModal()
    showToast(`✓ "${project.title || project.raw?.project_name}" marked as Rejected.`)

    if (viewingProject.value && (viewingProject.value.id === projectId || viewingProject.value.raw?.project_id === projectId)) {
      viewingProject.value.status = 'Rejected'
      viewingProject.value.clientRejected = true
      viewingProject.value.clientApproved = false
      await fetchProjectComments(projectId)
    }

    await fetchProjects()

  } catch (err) {
    console.error('Error rejecting project:', err)
    alert('Failed to log client rejection: ' + (err.message || err))
  } finally {
    rejectSubmitting.value = false
  }
}

// PDF Export Report
async function exportProjectReport(project) {
  let assets = []
  try {
    assets = await assetStore.fetchProjectAssets(project.raw.project_id || project.id)
  } catch {}

  const doc = new jsPDF('p', 'mm', 'a4')
  const pageWidth = doc.internal.pageSize.getWidth()
  const margin = 20
  const contentWidth = pageWidth - margin * 2
  let y = margin

  function addSectionTitle(text) {
    doc.setFontSize(12)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(1, 82, 204)
    doc.text(text, margin, y)
    y += 7
    doc.setDrawColor(1, 82, 204)
    doc.setLineWidth(0.5)
    doc.line(margin, y, pageWidth - margin, y)
    y += 6
  }

  function addField(label, value) {
    doc.setFontSize(9)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(148, 163, 184)
    doc.text(label, margin, y)
    y += 4
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(51, 65, 85)
    doc.text(value || 'N/A', margin, y)
    y += 7
  }

  // Header
  doc.setFontSize(20)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(15, 23, 42)
  doc.text('Project Delivery & Sign-Off Report', margin, y)
  y += 8

  doc.setDrawColor(230, 232, 236)
  doc.setLineWidth(0.5)
  doc.line(margin, y, pageWidth - margin, y)
  y += 10

  addSectionTitle('Project Information')
  addField('Project Name', project.raw.project_name || project.title)
  addField('Client Name', project.raw.client_name || project.client)
  addField('Status', project.raw.status || 'Completed')

  if (project.raw.description) {
    addField('Description', project.raw.description)
  }
  if (project.raw.manager_lead_name) {
    addField('Creative Lead', project.raw.manager_lead_name)
  }
  if (project.raw.designer_name) {
    addField('Designer', project.raw.designer_name)
  }

  addField('Start Date', formatDateFull(project.raw.start_date))
  addField('Completion Date', formatDateFull(project.raw.completed_date || project.raw.created_at))

  if (y > 230) {
    doc.addPage()
    y = margin
  }

  addSectionTitle('Delivered Assets')
  if (assets.length === 0) {
    doc.setFontSize(9)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(148, 163, 184)
    doc.text('No assets in this project.', margin, y)
    y += 7
  } else {
    doc.setFontSize(9)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(51, 65, 85)
    doc.setFillColor(241, 245, 249)
    doc.rect(margin, y - 3, contentWidth, 7, 'F')
    const col1 = margin + 4
    const col2 = margin + 70
    const col3 = margin + contentWidth - 30
    doc.text('Asset Name', col1, y + 1)
    doc.text('File Name', col2, y + 1)
    doc.text('Status', col3, y + 1)
    y += 10

    doc.setFont('helvetica', 'normal')
    for (const asset of assets) {
      if (y > 270) {
        doc.addPage()
        y = margin
      }
      doc.setTextColor(51, 65, 85)
      doc.text(asset.asset_name || '-', col1, y)
      doc.text(asset.file_name || '-', col2, y)
      doc.text(asset.status || '-', col3, y)
      y += 7
    }
  }

  y = doc.internal.pageSize.getHeight() - margin
  doc.setFontSize(8)
  doc.setFont('helvetica', 'italic')
  doc.setTextColor(148, 163, 184)
  doc.text(`Generated on ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}`, margin, y)

  doc.save(`${project.raw.project_name || project.title || 'project'}-report.pdf`)
  showToast('✓ PDF Report downloaded!')
}

watch(() => route.query.projectId, (newProjectId) => {
  if (newProjectId) {
    const proj = projects.value.find(p => p.raw.project_id === newProjectId || p.id === newProjectId)
    if (proj) {
      openDetailModal(proj)
    }
  }
})

let realtimeChannel = null

onMounted(() => {
  fetchProjects()

  realtimeChannel = supabase
    .channel('service-approval-projects-channel')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => {
      fetchProjects()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'assets' }, () => {
      if (viewingProject.value) {
        const pId = viewingProject.value.raw?.project_id || viewingProject.value.id
        if (pId) fetchProjectAssets(pId)
      }
      fetchProjects()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'project_tasks' }, () => {
      fetchProjects()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'comments' }, () => {
      if (viewingProject.value) {
        const pId = viewingProject.value.raw?.project_id || viewingProject.value.id
        if (pId) fetchProjectComments(pId)
      }
    })
    .subscribe()
})

onBeforeUnmount(() => {
  if (realtimeChannel) {
    supabase.removeChannel(realtimeChannel)
    realtimeChannel = null
  }
})
</script>

<template>
  <DashboardLayout>
    <div class="cabinets-hub-page">

      <!-- Toast Feedback Banner -->
      <transition name="toast-fade">
        <div v-if="toastMessage" class="toast-banner">
          <span>{{ toastMessage }}</span>
          <button class="toast-close" @click="toastMessage = ''">✕</button>
        </div>
      </transition>

      <!-- Loading State -->
      <div v-if="loading" class="desk-loading-wrapper">
        <div class="desk-spinner"></div>
        <p class="desk-loading-text">Loading filing cabinets & project archives...</p>
      </div>

      <template v-else>
        <!-- Breadcrumbs Navigation -->
        <Breadcrumbs :items="[{ label: 'Account Service', to: '/service/dashboard' }, { label: 'Filing Cabinets' }]" />

        <!-- ================= TOP HERO SECTION ================= -->
        <header class="desk-hero-banner">
          <div class="hero-content">
            <div class="hero-badge-row">
              <span class="live-pulse-badge">
                <span class="pulse-dot"></span>
                <span>Filing Cabinets & Client Archives</span>
              </span>
              <span class="hero-date-chip">📅 {{ new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) }}</span>
            </div>

            <h1 class="hero-greeting">
              Project Filing Cabinets
            </h1>
            <p class="hero-description">
              Review completed project folders, perform official client sign-offs, and export finalized handover reports.
            </p>
          </div>

          <!-- Action Buttons -->
          <div class="hero-action-buttons">
            <button class="btn-desk-secondary" @click="router.push({ name: 'service-dashboard' })">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="3" width="7" height="7"></rect>
                <rect x="14" y="3" width="7" height="7"></rect>
                <rect x="14" y="14" width="7" height="7"></rect>
                <rect x="3" y="14" width="7" height="7"></rect>
              </svg>
              <span>Service Dashboard</span>
            </button>
          </div>
        </header>

        <!-- ================= 4 KPI SUMMARY METRICS ================= -->
        <section class="desk-stats-grid">
          <div 
            v-for="item in stats" 
            :key="item.label" 
            class="stat-metric-card" 
          >
            <div class="stat-card-top">
              <div class="stat-icon-wrap" :class="`icon-${item.tone}`">
                <!-- Total Folders -->
                <svg v-if="item.label === 'Total Folders'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19C22 20.1 21.1 21 20 21H4C2.9 21 2 20.1 2 19V5C2 3.9 2.9 3 4 3H9L11 5H20C21.1 5 22 5.9 22 7V19Z"></path></svg>
                <!-- Ready for Sign-Off -->
                <svg v-else-if="item.label === 'Ready for Sign-Off'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                <!-- Signed-Off -->
                <svg v-else-if="item.label === 'Signed-Off'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                <!-- Rejected -->
                <svg v-else viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>
              </div>

              <span class="stat-tag" :class="`tag-${item.tone}`">{{ item.info }}</span>
            </div>

            <div class="stat-card-bottom">
              <span class="stat-number" :class="`num-${item.tone}`">{{ item.value }}</span>
              <span class="stat-title">{{ item.label }}</span>
            </div>
          </div>
        </section>

        <!-- ================= MASTER CABINETS PANEL ================= -->
        <div class="desk-panel-card cabinets-master-card">
          <!-- Card Header & Status Pills -->
          <div class="panel-header-flex">
            <div class="title-block">
              <span class="eyebrow-text">Archive Repositories</span>
              <h2 class="panel-heading-lg">Client Project Folders</h2>
              <p class="panel-subtitle-text">Verified deliverable folders ready for client review and archival handover.</p>
            </div>

            <!-- Filter Pills -->
            <div class="header-status-filters">
              <button 
                class="filter-pill-btn" 
                :class="{ active: selectedFilter === 'All projects' }"
                @click="selectedFilter = 'All projects'"
              >
                All Folders ({{ stats[0].value }})
              </button>
              <button 
                class="filter-pill-btn" 
                :class="{ active: selectedFilter === 'Pending approval' }"
                @click="selectedFilter = 'Pending approval'"
              >
                Ready for Sign-Off ({{ stats[1].value }})
              </button>
              <button 
                class="filter-pill-btn" 
                :class="{ active: selectedFilter === 'Completed' }"
                @click="selectedFilter = 'Completed'"
              >
                Signed-Off ({{ stats[2].value }})
              </button>
              <button 
                class="filter-pill-btn" 
                :class="{ active: selectedFilter === 'Rejected' }"
                @click="selectedFilter = 'Rejected'"
              >
                Rejected ({{ stats[3].value }})
              </button>
            </div>
          </div>

          <!-- Toolbar -->
          <div class="explorer-toolbar">
            <div class="search-input-wrap">
              <svg viewBox="0 0 24 24" width="14" height="14" class="search-ico">
                <circle cx="11" cy="11" r="8" stroke="currentColor" stroke-width="1.8" fill="none"/>
                <path d="M21 21L16.65 16.65" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
              </svg>
              <input 
                v-model="searchQuery" 
                type="text" 
                placeholder="Search project folders, clients, creative leads..." 
                class="desk-search-field"
              />
              <button v-if="searchQuery" class="clear-search-btn" @click="searchQuery = ''">✕</button>
            </div>

            <div class="filter-controls-group">
              <!-- Client Selector -->
              <div class="select-wrapper">
                <label class="select-label">Client:</label>
                <select v-model="selectedClientFilter" class="custom-desk-select">
                  <option value="all">All Clients</option>
                  <option v-for="c in clientOptions" :key="c" :value="c">{{ c }}</option>
                </select>
              </div>

              <!-- View Switcher -->
              <div class="view-switcher-pills">
                <button 
                  class="view-pill-btn" 
                  :class="{ active: viewMode === 'list' }"
                  title="List View"
                  @click="viewMode = 'list'"
                >
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <line x1="8" y1="6" x2="21" y2="6"></line>
                    <line x1="8" y1="12" x2="21" y2="12"></line>
                    <line x1="8" y1="18" x2="21" y2="18"></line>
                    <line x1="3" y1="6" x2="3.01" y2="6"></line>
                    <line x1="3" y1="12" x2="3.01" y2="12"></line>
                    <line x1="3" y1="18" x2="3.01" y2="18"></line>
                  </svg>
                </button>
                <button 
                  class="view-pill-btn" 
                  :class="{ active: viewMode === 'grid' }"
                  title="Grid View"
                  @click="viewMode = 'grid'"
                >
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="3" y="3" width="7" height="7"></rect>
                    <rect x="14" y="3" width="7" height="7"></rect>
                    <rect x="14" y="14" width="7" height="7"></rect>
                    <rect x="3" y="14" width="7" height="7"></rect>
                  </svg>
                </button>
              </div>
            </div>
          </div>

          <!-- Empty State -->
          <div v-if="filteredProjects.length === 0" class="desk-empty-box">
            <div class="empty-icon-circle">📂</div>
            <h3>No project folders found</h3>
            <p v-if="searchQuery">No folders matching "{{ searchQuery }}".</p>
            <p v-else>Completed or lead-approved folders will appear here for client sign-off.</p>
          </div>

          <!-- ================= LIST VIEW ================= -->
          <div v-else-if="viewMode === 'list'" class="desk-table-container">
            <table class="desk-data-table">
              <colgroup>
                <col style="width: 36%" />
                <col style="width: 18%" />
                <col style="width: 20%" />
                <col style="width: 13%" />
                <col style="width: 13%" />
              </colgroup>
              <thead>
                <tr>
                  <th class="th-proj">Project Folder</th>
                  <th class="th-client">Client</th>
                  <th class="th-team">Assigned Team</th>
                  <th class="th-date">Date</th>
                  <th class="th-action text-right">Sign-Off Action</th>
                </tr>
              </thead>
              <tbody>
                <tr 
                  v-for="project in filteredProjects" 
                  :key="project.id"
                  class="desk-table-row"
                  @click="openDetailModal(project)"
                >
                  <!-- Project Title -->
                  <td>
                    <div class="project-title-cell">
                      <div class="folder-icon-wrap">📁</div>
                      <div class="project-info-meta">
                        <span class="project-name-bold">{{ project.title }}</span>
                        <span class="project-id-chip">#{{ (project.raw?.project_id || project.id).slice(0, 8).toUpperCase() }}</span>
                      </div>
                    </div>
                  </td>

                  <!-- Client -->
                  <td>
                    <span class="client-chip-bold">👤 {{ project.client }}</span>
                  </td>

                  <!-- Team -->
                  <td>
                    <div class="team-names-cell">
                      <span class="lead-tag">🎨 {{ project.raw?.manager_lead_name || 'Creative Lead' }}</span>
                    </div>
                  </td>

                  <!-- Date -->
                  <td>
                    <div class="time-cell">
                      <span class="date-chip-text">{{ formatDateFull(project.raw?.completed_date || project.raw?.created_at) }}</span>
                      <span class="time-ago-sub">{{ timeAgo(project.raw?.completed_date || project.raw?.created_at) }}</span>
                    </div>
                  </td>

                  <!-- Sign-Off & Reject Action Buttons -->
                  <td class="text-right" @click.stop>
                    <div class="action-buttons-cell">
                      <template v-if="!project.clientApproved && !project.clientRejected">
                        <button 
                          class="btn-action-signoff"
                          title="Log Official Client Sign-Off"
                          @click="openSignOffModal(project)"
                        >
                          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                            <polyline points="20 6 9 17 4 12"></polyline>
                          </svg>
                          <span>Sign Off</span>
                        </button>

                        <button 
                          class="btn-action-reject"
                          title="Reject Project with Client Feedback"
                          @click="openRejectModal(project)"
                        >
                          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                            <line x1="18" y1="6" x2="6" y2="18"></line>
                            <line x1="6" y1="6" x2="18" y2="18"></line>
                          </svg>
                          <span>Reject</span>
                        </button>
                      </template>

                      <button 
                        v-else-if="project.clientApproved"
                        class="btn-action-completed"
                        title="Project Already Signed-Off"
                        @click="openDetailModal(project)"
                      >
                        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                          <polyline points="20 6 9 17 4 12"></polyline>
                        </svg>
                        <span>Completed</span>
                      </button>

                      <button 
                        v-else
                        class="btn-action-rejected-pill"
                        title="Project Rejected by Client"
                        @click="openDetailModal(project)"
                      >
                        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                          <line x1="18" y1="6" x2="6" y2="18"></line>
                          <line x1="6" y1="6" x2="18" y2="18"></line>
                        </svg>
                        <span>Rejected</span>
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- ================= GRID VIEW ================= -->
          <div v-else class="cabinets-cards-grid">
            <div 
              v-for="project in filteredProjects" 
              :key="project.id" 
              class="cabinet-card-item"
              @click="openDetailModal(project)"
            >
              <div class="card-header-row">
                <div class="folder-badge-title">
                  <span class="folder-emoji">📁</span>
                  <div>
                    <h3 class="card-proj-name">{{ project.title }}</h3>
                    <span class="card-client-sub">👤 {{ project.client }}</span>
                  </div>
                </div>

                <span v-if="project.clientApproved" class="status-chip completed">✓ Signed-Off</span>
                <span v-else-if="project.clientRejected" class="status-chip rejected">✕ Rejected</span>
                <span v-else class="status-chip pending">Ready for Sign-Off</span>
              </div>

              <p class="card-desc">{{ project.raw?.description || 'Finalized project archive with verified deliverables.' }}</p>

              <div class="card-team-info">
                <span class="info-pill">🎨 Lead: {{ project.raw?.manager_lead_name || 'Lead' }}</span>
                <span class="info-pill">📦 {{ project.raw?.assets?.length || 0 }} Deliverables</span>
              </div>

              <div class="card-actions-footer" @click.stop>
                <template v-if="!project.clientApproved && !project.clientRejected">
                  <button 
                    class="btn-action-signoff"
                    @click="openSignOffModal(project)"
                  >
                    <span>Sign Off</span>
                  </button>
                  <button 
                    class="btn-action-reject"
                    @click="openRejectModal(project)"
                  >
                    <span>Reject</span>
                  </button>
                </template>
                <span v-else-if="project.clientApproved" class="btn-action-completed">✓ Completed</span>
                <span v-else class="btn-action-rejected-pill">✕ Rejected</span>

                <button class="btn-tool-icon" title="Print PDF Report" @click="exportProjectReport(project)">
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <polyline points="6 9 6 2 18 2 18 9"></polyline>
                    <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path>
                    <rect x="6" y="14" width="12" height="8"></rect>
                  </svg>
                </button>
              </div>
            </div>
          </div>

          <!-- Table Footer -->
          <div class="table-pagination-footer">
            <span class="footer-count-text">
              Showing <strong>{{ filteredProjects.length }}</strong> project folders in filing cabinet
            </span>
          </div>
        </div>
      </template>

      <!-- ================= PROJECT DETAILS DRAWER / MODAL ================= -->
      <div v-if="showDetailModal && viewingProject" class="modal-overlay" @click.self="closeDetailModal">
        <div class="modal-card detail-modal-card">
          <!-- Modal Header -->
          <div class="modal-header">
            <div class="modal-title-wrap">
              <div class="modal-folder-ico">📁</div>
              <div>
                <h3 class="modal-heading">{{ viewingProject.title || viewingProject.raw?.project_name }}</h3>
                <p class="modal-sub">Client: <strong>{{ viewingProject.client || viewingProject.raw?.client_name }}</strong></p>
              </div>
            </div>
            <button class="modal-close-btn" @click="closeDetailModal">✕</button>
          </div>

          <!-- Modal Tabs -->
          <div class="modal-tab-bar">
            <button 
              class="modal-tab-btn" 
              :class="{ active: modalActiveTab === 'assets' }"
              @click="modalActiveTab = 'assets'"
            >
              <span>Deliverables ({{ projectAssets.length }})</span>
            </button>
            <button 
              class="modal-tab-btn" 
              :class="{ active: modalActiveTab === 'details' }"
              @click="modalActiveTab = 'details'"
            >
              <span>Project Information</span>
            </button>
            <button 
              class="modal-tab-btn" 
              :class="{ active: modalActiveTab === 'memos' }"
              @click="modalActiveTab = 'memos'"
            >
              <span>Client Memos ({{ projectComments.length }})</span>
            </button>
          </div>

          <!-- Modal Body -->
          <div class="modal-body modal-body-scrollable">
            <!-- TAB 1: DELIVERABLES -->
            <div v-if="modalActiveTab === 'assets'" class="tab-pane">
              <div v-if="projectAssetsLoading" class="modal-loader">Loading deliverables...</div>
              <div v-else-if="projectAssets.length === 0" class="modal-empty-pane">
                <p>No assets uploaded to this project folder yet.</p>
              </div>
              <div v-else class="modal-assets-list">
                <div 
                  v-for="asset in projectAssets" 
                  :key="asset.asset_id"
                  class="modal-asset-item"
                  @click="router.push({ name: 'service-asset-detail', params: { assetId: asset.asset_id } })"
                >
                  <div class="asset-left-meta">
                    <span class="modal-file-ico">{{ getFileIcon(asset.file_name) }}</span>
                    <div class="asset-names-col">
                      <strong class="modal-asset-title">{{ asset.asset_name }}</strong>
                      <span class="modal-asset-sub">{{ asset.file_name || 'Deliverable' }} · v{{ asset.current_version }} · {{ formatFileSize(asset.file_size) }}</span>
                    </div>
                  </div>

                  <div class="asset-right-meta">
                    <span class="status-chip-modern approved">Signed-Off</span>
                    <span class="arrow-open">→</span>
                  </div>
                </div>
              </div>
            </div>

            <!-- TAB 2: DETAILS -->
            <div v-else-if="modalActiveTab === 'details'" class="tab-pane">
              <div class="detail-info-grid-modern">
                <div class="info-cell full-span">
                  <span class="cell-lbl">Description</span>
                  <p class="cell-val">{{ viewingProject.raw?.description || 'No description provided.' }}</p>
                </div>
                <div class="info-cell">
                  <span class="cell-lbl">Creative Lead</span>
                  <strong class="cell-val">🎨 {{ viewingProject.raw?.manager_lead_name || 'Creative Lead' }}</strong>
                </div>
                <div class="info-cell">
                  <span class="cell-lbl">Start Date</span>
                  <span class="cell-val">{{ formatDateFull(viewingProject.raw?.start_date) }}</span>
                </div>
                <div class="info-cell">
                  <span class="cell-lbl">Completion Date</span>
                  <span class="cell-val">{{ formatDateFull(viewingProject.raw?.completed_date || viewingProject.raw?.created_at) }}</span>
                </div>
              </div>
            </div>

            <!-- TAB 3: MEMOS & COMMENTS -->
            <div v-else-if="modalActiveTab === 'memos'" class="tab-pane">
              <!-- Add memo box -->
              <div class="add-memo-box">
                <textarea 
                  v-model="newProjectMemo" 
                  rows="2" 
                  class="memo-input-field" 
                  placeholder="Record an official client memo or note for this folder..."
                ></textarea>
                <button 
                  class="btn-desk-primary btn-sm-memo" 
                  :disabled="memoSubmitting || !newProjectMemo.trim()"
                  @click="submitModalMemo"
                >
                  <span v-if="memoSubmitting">Recording...</span>
                  <span v-else>Post Client Memo</span>
                </button>
              </div>

              <!-- Memos List -->
              <div v-if="projectCommentsLoading" class="modal-loader">Loading memos...</div>
              <div v-else-if="projectComments.length === 0" class="modal-empty-pane">
                <p>No client memos recorded for this folder yet.</p>
              </div>
              <div v-else class="modal-comments-feed">
                <div v-for="c in projectComments" :key="c.comment_id" class="modal-comment-card">
                  <div class="comment-header-row">
                    <strong class="c-author">{{ c.author }}</strong>
                    <span class="c-time">{{ formatDateFull(c.created_at) }}</span>
                  </div>
                  <p class="c-text">{{ c.comment }}</p>
                </div>
              </div>
            </div>
          </div>

          <!-- Modal Footer Actions -->
          <div class="modal-footer">
            <template v-if="!viewingProject.clientApproved && !viewingProject.clientRejected">
              <button 
                class="btn-modal-signoff" 
                @click="openSignOffModal(viewingProject)"
              >
                <span>Sign Off Project</span>
              </button>
              <button 
                class="btn-modal-reject" 
                @click="openRejectModal(viewingProject)"
              >
                <span>Reject Project</span>
              </button>
            </template>
            <span v-else-if="viewingProject.clientApproved" class="btn-action-completed">✓ Signed-Off</span>
            <span v-else class="btn-action-rejected-pill">✕ Rejected</span>

            <button class="btn-modal-report" @click="exportProjectReport(viewingProject)">
              <span>Export PDF Report</span>
            </button>
            <button class="btn-modal-cancel" @click="closeDetailModal">
              Close
            </button>
          </div>
        </div>
      </div>

      <!-- ================= SIGN-OFF CONFIRMATION MODAL ================= -->
      <div v-if="showSignOffModal && targetProject" class="modal-overlay" @click.self="closeSignOffModal">
        <div class="modal-card">
          <div class="modal-header">
            <div class="modal-title-wrap">
              <div class="modal-signoff-ico">✓</div>
              <div>
                <h3 class="modal-heading">Log Client Sign-Off</h3>
                <p class="modal-sub">Finalize project approval & mark deliverables completed</p>
              </div>
            </div>
            <button class="modal-close-btn" @click="closeSignOffModal">✕</button>
          </div>

          <div class="modal-body">
            <div class="modal-project-box">
              <div class="modal-proj-line">
                <span class="lbl">Project:</span>
                <strong>{{ targetProject.title || targetProject.raw?.project_name }}</strong>
              </div>
              <div class="modal-proj-line">
                <span class="lbl">Client:</span>
                <span>{{ targetProject.client || targetProject.raw?.client_name }}</span>
              </div>
            </div>

            <div class="modal-form-group">
              <label class="form-lbl">Client Approval Memo / Reference Note:</label>
              <textarea 
                v-model="signOffNote" 
                rows="3" 
                class="signoff-textarea"
                placeholder="Enter client approval notes or sign-off reference..."
              ></textarea>
              <span class="form-hint">This memo will be permanently logged in the project audit trail.</span>
            </div>
          </div>

          <div class="modal-footer">
            <button class="btn-modal-cancel" :disabled="signOffSubmitting" @click="closeSignOffModal">
              Cancel
            </button>
            <button class="btn-modal-confirm" :disabled="signOffSubmitting" @click="confirmSignOff">
              <span v-if="signOffSubmitting">Logging Sign-Off...</span>
              <span v-else>Confirm Client Sign-Off</span>
            </button>
          </div>
        </div>
      </div>

      <!-- ================= REJECT CONFIRMATION MODAL ================= -->
      <div v-if="showRejectModal && targetRejectProject" class="modal-overlay" @click.self="closeRejectModal">
        <div class="modal-card">
          <div class="modal-header">
            <div class="modal-title-wrap">
              <div class="modal-reject-ico">✕</div>
              <div>
                <h3 class="modal-heading">Reject Project</h3>
                <p class="modal-sub">Record client rejection reasons and feedback directives</p>
              </div>
            </div>
            <button class="modal-close-btn" @click="closeRejectModal">✕</button>
          </div>

          <div class="modal-body">
            <div class="modal-project-box">
              <div class="modal-proj-line">
                <span class="lbl">Project:</span>
                <strong>{{ targetRejectProject.title || targetRejectProject.raw?.project_name }}</strong>
              </div>
              <div class="modal-proj-line">
                <span class="lbl">Client:</span>
                <span>{{ targetRejectProject.client || targetRejectProject.raw?.client_name }}</span>
              </div>
            </div>

            <div class="modal-form-group">
              <label class="form-lbl">Client Rejection Feedback / Reason: <span style="color: #ef4444;">*</span></label>
              <textarea 
                v-model="rejectNote" 
                rows="4" 
                class="signoff-textarea reject-textarea"
                placeholder="Explain clearly why the client rejected this project or deliverables..."
              ></textarea>
              <span class="form-hint">This feedback will be recorded in the audit trail and project memos.</span>
            </div>
          </div>

          <div class="modal-footer">
            <button class="btn-modal-cancel" :disabled="rejectSubmitting" @click="closeRejectModal">
              Cancel
            </button>
            <button 
              class="btn-modal-confirm-reject" 
              :disabled="rejectSubmitting || !rejectNote.trim()" 
              @click="confirmReject"
            >
              <span v-if="rejectSubmitting">Rejecting Project...</span>
              <span v-else>Confirm Project Rejection</span>
            </button>
          </div>
        </div>
      </div>

    </div>
  </DashboardLayout>
</template>

<style scoped>
.cabinets-hub-page {
  padding: 24px 28px 48px;
  background-color: #fafbfc;
  min-height: 100vh;
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
  overflow-x: hidden;
  color: #1e293b;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

/* Toast Banner */
.toast-banner {
  position: fixed;
  top: 20px;
  right: 28px;
  background: #0f172a;
  color: #ffffff;
  font-size: 13px;
  font-weight: 700;
  padding: 12px 18px;
  border-radius: 10px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.15);
  display: flex;
  align-items: center;
  gap: 12px;
  z-index: 1000;
}

.toast-close {
  background: none;
  border: none;
  color: #94a3b8;
  cursor: pointer;
  font-size: 12px;
}

.toast-fade-enter-active, .toast-fade-leave-active {
  transition: all 0.3s ease;
}
.toast-fade-enter-from, .toast-fade-leave-to {
  opacity: 0;
  transform: translateY(-10px);
}

/* Loading */
.desk-loading-wrapper {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 70vh;
  gap: 16px;
}

.desk-spinner {
  width: 44px;
  height: 44px;
  border: 3.5px solid #e2e8f0;
  border-top-color: #0152cc;
  border-radius: 50%;
  animation: deskSpin 0.8s cubic-bezier(0.4, 0, 0.2, 1) infinite;
}

@keyframes deskSpin {
  to { transform: rotate(360deg); }
}

.desk-loading-text {
  color: #64748b;
  font-size: 14px;
  font-weight: 600;
}

/* ================= TOP HERO BANNER ================= */
.desk-hero-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  padding: 22px 28px;
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 14px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.02);
  margin-bottom: 20px;
  width: 100%;
  box-sizing: border-box;
}

.hero-content {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.hero-badge-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 2px;
  flex-wrap: wrap;
}

.live-pulse-badge {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  background: #f8fafc;
  color: #475569;
  font-size: 11px;
  font-weight: 700;
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid rgba(1, 82, 204, 0.15);
  background: rgba(1, 82, 204, 0.04);
  color: #0152cc;
  letter-spacing: 0.02em;
}

.pulse-dot {
  width: 7px;
  height: 7px;
  background: #0152cc;
  border-radius: 50%;
  box-shadow: 0 0 0 rgba(1, 82, 204, 0.4);
  animation: pulseRing 2s infinite;
}

@keyframes pulseRing {
  0% { box-shadow: 0 0 0 0 rgba(1, 82, 204, 0.5); }
  70% { box-shadow: 0 0 0 7px rgba(1, 82, 204, 0); }
  100% { box-shadow: 0 0 0 0 rgba(1, 82, 204, 0); }
}

.hero-date-chip {
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
  background: #f8fafc;
  border: 1px solid #f1f5f9;
  padding: 3px 8px;
  border-radius: 20px;
}

.hero-greeting {
  margin: 0;
  font-size: 22px;
  font-weight: 800;
  color: #0f172a;
  letter-spacing: -0.02em;
}

.hero-description {
  margin: 0;
  font-size: 12.5px;
  color: #64748b;
  max-width: 680px;
  line-height: 1.4;
}

.hero-action-buttons {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  flex-wrap: wrap;
}

.btn-desk-primary {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  background-color: #0152cc;
  color: #ffffff;
  border: none;
  padding: 9px 15px;
  border-radius: 9px;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.2s ease;
  font-family: inherit;
  box-shadow: 0 2px 6px rgba(1, 82, 204, 0.15);
  white-space: nowrap;
}

.btn-desk-primary:hover {
  background-color: #0043aa;
  transform: translateY(-1px);
}

.btn-desk-secondary {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  background-color: #ffffff;
  color: #334155;
  border: 1px solid #e2e8f0;
  padding: 9px 14px;
  border-radius: 9px;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.2s ease;
  font-family: inherit;
  white-space: nowrap;
}

.btn-desk-secondary:hover {
  background-color: #f8fafc;
  color: #0152cc;
  border-color: #cbd5e1;
}

/* ================= 4 KPI STATS GRID ================= */
.desk-stats-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 20px;
  width: 100%;
  box-sizing: border-box;
}

.stat-metric-card {
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 14px;
  padding: 16px 18px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.01);
  transition: transform 0.2s ease, box-shadow 0.2s ease;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  box-sizing: border-box;
  min-width: 0;
}

.stat-metric-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.025);
}

.stat-card-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.stat-icon-wrap {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f8fafc;
  color: #475569;
  border: 1px solid #f1f5f9;
  flex-shrink: 0;
}

.stat-tag {
  font-size: 10px;
  font-weight: 700;
  padding: 2.5px 7px;
  border-radius: 5px;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  background: #f8fafc;
  color: #64748b;
  border: 1px solid #f1f5f9;
  white-space: nowrap;
}

.stat-card-bottom {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.stat-number {
  font-size: 26px;
  font-weight: 800;
  color: #0f172a;
  line-height: 1;
  letter-spacing: -0.02em;
}

/* Tone Colors for Numbers */
.num-emerald { color: #027a48; }
.num-amber { color: #d97706; }
.num-blue { color: #0152cc; }
.num-purple { color: #7c3aed; }
.num-rose { color: #e11d48; }

/* Tone Icons */
.icon-emerald { background: #ecfdf5; color: #027a48; border-color: #d1fae5; }
.icon-amber { background: #fffbeb; color: #d97706; border-color: #fef3c7; }
.icon-blue { background: #eff6ff; color: #0152cc; border-color: #dbeafe; }
.icon-purple { background: #f5f3ff; color: #7c3aed; border-color: #ede9fe; }
.icon-rose { background: #fff1f2; color: #e11d48; border-color: #ffe4e6; }

/* Tone Tags */
.tag-emerald { background: #ecfdf5; color: #027a48; border-color: #a7f3d0; }
.tag-amber { background: #fffbeb; color: #b45309; border-color: #fde68a; }
.tag-blue { background: #eff6ff; color: #0152cc; border-color: #bfdbfe; }
.tag-purple { background: #f5f3ff; color: #7c3aed; border-color: #ddd6fe; }
.tag-rose { background: #fff1f2; color: #e11d48; border-color: #fecdd3; }

.stat-title {
  font-size: 10.5px;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

/* ================= MASTER CABINETS PANEL ================= */
.desk-panel-card {
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 14px;
  padding: 20px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.01);
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
}

.panel-header-flex {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 16px;
  gap: 12px;
  flex-wrap: wrap;
}

.title-block {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.eyebrow-text {
  font-size: 10px;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  margin: 0;
  display: block;
}

.panel-heading-lg {
  font-size: 17px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.01em;
}

.panel-subtitle-text {
  margin: 0;
  font-size: 11.5px;
  color: #64748b;
}

/* Status Filter Buttons */
.header-status-filters {
  display: flex;
  background: #f1f5f9;
  padding: 3px;
  border-radius: 8px;
  gap: 3px;
}

.filter-pill-btn {
  border: none;
  background: transparent;
  color: #64748b;
  font-size: 11.5px;
  font-weight: 700;
  padding: 5px 10px;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.15s ease;
  font-family: inherit;
  white-space: nowrap;
}

.filter-pill-btn:hover {
  color: #0f172a;
}

.filter-pill-btn.active {
  background: #ffffff;
  color: #0152cc;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.05);
}

/* Toolbar */
.explorer-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  margin-bottom: 16px;
  flex-wrap: wrap;
  width: 100%;
  box-sizing: border-box;
}

.search-input-wrap {
  position: relative;
  flex: 1;
  min-width: 220px;
}

.search-ico {
  position: absolute;
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  color: #94a3b8;
}

.desk-search-field {
  width: 100%;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 7px 28px 7px 32px;
  font-size: 12px;
  color: #1e293b;
  outline: none;
  transition: all 0.2s ease;
  box-sizing: border-box;
  font-family: inherit;
}

.desk-search-field:focus {
  border-color: #0152cc;
  background: #ffffff;
  box-shadow: 0 0 0 2px rgba(1, 82, 204, 0.08);
}

.clear-search-btn {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  background: none;
  border: none;
  color: #94a3b8;
  cursor: pointer;
  font-size: 11px;
}

.filter-controls-group {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.select-wrapper {
  display: flex;
  align-items: center;
  gap: 5px;
}

.select-label {
  font-size: 11px;
  font-weight: 700;
  color: #64748b;
}

.custom-desk-select {
  padding: 6px 10px;
  border-radius: 7px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #334155;
  font-size: 11.5px;
  font-weight: 600;
  outline: none;
  cursor: pointer;
  font-family: inherit;
}

.custom-desk-select:focus {
  border-color: #0152cc;
}

/* View switcher */
.view-switcher-pills {
  display: flex;
  background: #f1f5f9;
  padding: 2px;
  border-radius: 6px;
  gap: 2px;
}

.view-pill-btn {
  border: none;
  background: transparent;
  color: #64748b;
  padding: 4px 8px;
  border-radius: 4px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.view-pill-btn.active {
  background: #ffffff;
  color: #0152cc;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

/* Empty Box */
.desk-empty-box {
  padding: 48px 20px;
  text-align: center;
  background: #f8fafc;
  border: 1px dashed #e2e8f0;
  border-radius: 12px;
  margin: 10px 0;
}

.empty-icon-circle {
  font-size: 28px;
  margin-bottom: 8px;
}

.desk-empty-box h3 {
  margin: 0 0 4px;
  font-size: 15px;
  color: #0f172a;
  font-weight: 700;
}

.desk-empty-box p {
  margin: 0;
  font-size: 12px;
  color: #64748b;
}

/* ================= TABLE LIST VIEW ================= */
.desk-table-container {
  width: 100%;
  overflow-x: hidden;
  margin-top: 4px;
}

.desk-data-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}

.desk-data-table th {
  text-align: left;
  font-size: 10px;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  padding: 10px 8px;
  border-bottom: 1px solid #f1f5f9;
  white-space: nowrap;
}

.desk-data-table td {
  padding: 12px 8px;
  font-size: 12.5px;
  color: #334155;
  border-bottom: 1px solid #f8fafc;
  vertical-align: middle;
  overflow: hidden;
  text-overflow: ellipsis;
}

.desk-table-row {
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.desk-table-row:hover {
  background-color: #f8fafc;
}

.text-right {
  text-align: right;
}

/* Project Title Cell */
.project-title-cell {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.folder-icon-wrap {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  flex-shrink: 0;
}

.project-info-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  overflow: hidden;
}

.project-name-bold {
  font-weight: 700;
  color: #0f172a;
  font-size: 13px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.project-id-chip {
  font-size: 9.5px;
  font-weight: 700;
  color: #64748b;
  background: #f1f5f9;
  padding: 1px 5px;
  border-radius: 4px;
  width: fit-content;
}

/* Client chip */
.client-chip-bold {
  font-size: 11.5px;
  font-weight: 700;
  color: #334155;
  background: #f8fafc;
  border: 1px solid #eef2f6;
  padding: 3px 8px;
  border-radius: 6px;
  white-space: nowrap;
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Team names */
.team-names-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  overflow: hidden;
}

.lead-tag {
  font-size: 11px;
  font-weight: 600;
  color: #1e293b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.designer-tag {
  font-size: 10.5px;
  color: #64748b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Deliverables badge */
.deliverables-badge {
  font-size: 11px;
  font-weight: 700;
  color: #475569;
  background: #f8fafc;
  border: 1px solid #eef2f6;
  padding: 3px 7px;
  border-radius: 6px;
  white-space: nowrap;
  display: inline-block;
}

/* Time Cell */
.time-cell {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.date-chip-text {
  font-size: 11.5px;
  font-weight: 600;
  color: #334155;
  white-space: nowrap;
}

.time-ago-sub {
  font-size: 10.5px;
  color: #94a3b8;
  white-space: nowrap;
}

/* Action Buttons */
.btn-action-signoff {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: #027a48;
  color: #ffffff;
  border: none;
  border-radius: 7px;
  padding: 6px 12px;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
  font-family: inherit;
  white-space: nowrap;
  box-shadow: 0 1px 4px rgba(2, 122, 72, 0.2);
}

.btn-action-signoff:hover {
  background: #02633a;
  transform: translateY(-1px);
}

.action-buttons-cell {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  justify-content: flex-end;
}

.btn-action-reject {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: #fef2f2;
  color: #b91c1c;
  border: 1px solid #fee2e2;
  border-radius: 7px;
  padding: 5px 10px;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
  font-family: inherit;
  white-space: nowrap;
}

.btn-action-reject:hover {
  background: #fee2e2;
  color: #991b1b;
  border-color: #fca5a5;
  transform: translateY(-1px);
}

.btn-action-rejected-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: #fff1f2;
  color: #e11d48;
  border: 1px solid #ffe4e6;
  border-radius: 7px;
  padding: 5px 10px;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
  font-family: inherit;
  white-space: nowrap;
}

.btn-action-completed {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: #f8fafc;
  color: #027a48;
  border: 1px solid #d1fae5;
  border-radius: 7px;
  padding: 5px 11px;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
  font-family: inherit;
  white-space: nowrap;
}

.btn-action-completed:hover {
  background: #ecfdf5;
  border-color: #a7f3d0;
}

/* ================= GRID VIEW ================= */
.cabinets-cards-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 16px;
  margin-top: 10px;
}

.cabinet-card-item {
  background: #f8fafc;
  border: 1px solid #f1f5f9;
  border-radius: 12px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.cabinet-card-item:hover {
  background: #ffffff;
  border-color: #cbd5e1;
  transform: translateY(-2px);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.03);
}

.card-header-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
}

.folder-badge-title {
  display: flex;
  align-items: center;
  gap: 8px;
}

.folder-emoji {
  font-size: 20px;
}

.card-proj-name {
  margin: 0;
  font-size: 13.5px;
  font-weight: 800;
  color: #0f172a;
}

.card-client-sub {
  font-size: 11px;
  color: #64748b;
  font-weight: 600;
}

.status-chip {
  font-size: 10px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 4px;
}

.status-chip.completed {
  background: #ecfdf5;
  color: #027a48;
}

.status-chip.pending {
  background: #fffbeb;
  color: #b45309;
}

.status-chip.rejected {
  background: #fef2f2;
  color: #dc2626;
}

.card-desc {
  margin: 0;
  font-size: 12px;
  color: #475569;
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.card-team-info {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.info-pill {
  font-size: 10.5px;
  color: #475569;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  padding: 2px 7px;
  border-radius: 5px;
}

.card-actions-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 10px;
  border-top: 1px solid #eef2f6;
  margin-top: 4px;
}

.btn-tool-icon {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.btn-tool-icon:hover {
  background: #f8fafc;
  color: #0152cc;
}

/* Table Footer */
.table-pagination-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid #f1f5f9;
}

.footer-count-text {
  font-size: 11.5px;
  color: #64748b;
}

/* ================= MODALS ================= */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.45);
  backdrop-filter: blur(3px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 999;
  padding: 16px;
}

.modal-card {
  background: #ffffff;
  border-radius: 16px;
  width: 100%;
  max-width: 540px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.12);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.detail-modal-card {
  max-width: 640px;
  max-height: 85vh;
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  padding: 18px 22px 14px;
  border-bottom: 1px solid #f1f5f9;
}

.modal-title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}

.modal-folder-ico, .modal-signoff-ico {
  width: 36px;
  height: 36px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
}

.modal-signoff-ico {
  background: #ecfdf5;
  color: #027a48;
  border-color: #d1fae5;
  font-weight: 800;
}

.modal-heading {
  margin: 0;
  font-size: 16px;
  font-weight: 800;
  color: #0f172a;
}

.modal-sub {
  margin: 2px 0 0;
  font-size: 11.5px;
  color: #64748b;
}

.modal-close-btn {
  background: none;
  border: none;
  font-size: 14px;
  color: #94a3b8;
  cursor: pointer;
  padding: 4px;
}

/* Modal Tab Bar */
.modal-tab-bar {
  display: flex;
  background: #f8fafc;
  padding: 4px 16px;
  border-bottom: 1px solid #f1f5f9;
  gap: 6px;
}

.modal-tab-btn {
  border: none;
  background: transparent;
  color: #64748b;
  font-size: 11.5px;
  font-weight: 700;
  padding: 6px 12px;
  border-radius: 6px;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.15s ease;
}

.modal-tab-btn.active {
  background: #ffffff;
  color: #0152cc;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

.modal-body {
  padding: 18px 22px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.modal-body-scrollable {
  overflow-y: auto;
  max-height: 52vh;
}

/* Detail Info Grid */
.detail-info-grid-modern {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.info-cell {
  background: #f8fafc;
  border: 1px solid #f1f5f9;
  padding: 10px 12px;
  border-radius: 8px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.info-cell.full-span {
  grid-column: span 2;
}

.cell-lbl {
  font-size: 10.5px;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
}

.cell-val {
  margin: 0;
  font-size: 12.5px;
  color: #0f172a;
}

/* Deliverables Tab */
.modal-assets-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.modal-asset-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 12px;
  background: #f8fafc;
  border: 1px solid #f1f5f9;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.modal-asset-item:hover {
  background: #eff6ff;
  border-color: #bfdbfe;
}

.asset-left-meta {
  display: flex;
  align-items: center;
  gap: 10px;
}

.modal-file-ico {
  font-size: 18px;
}

.asset-names-col {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.modal-asset-title {
  font-size: 12.5px;
  color: #0f172a;
}

.modal-asset-sub {
  font-size: 11px;
  color: #94a3b8;
}

.asset-right-meta {
  display: flex;
  align-items: center;
  gap: 8px;
}

.status-chip-modern.approved {
  background: #ecfdf5;
  color: #027a48;
  font-size: 10px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 4px;
}

.arrow-open {
  color: #0152cc;
  font-size: 14px;
}

/* Memos Tab */
.add-memo-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 12px;
}

.memo-input-field {
  width: 100%;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 8px 12px;
  font-size: 12px;
  font-family: inherit;
  resize: vertical;
  outline: none;
  box-sizing: border-box;
}

.btn-sm-memo {
  align-self: flex-end;
  padding: 6px 12px;
  font-size: 11.5px;
}

.modal-comments-feed {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.modal-comment-card {
  background: #f8fafc;
  border: 1px solid #f1f5f9;
  border-radius: 8px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.comment-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.c-author {
  font-size: 12px;
  color: #0f172a;
}

.c-time {
  font-size: 10.5px;
  color: #94a3b8;
}

.c-text {
  margin: 0;
  font-size: 12px;
  color: #334155;
  line-height: 1.35;
}

.modal-loader, .modal-empty-pane {
  padding: 30px;
  text-align: center;
  font-size: 12px;
  color: #94a3b8;
}

/* Sign-off Form Modal */
.modal-project-box {
  background: #f8fafc;
  border: 1px solid #f1f5f9;
  border-radius: 8px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.modal-proj-line {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: #334155;
}

.modal-proj-line .lbl {
  color: #64748b;
  font-weight: 600;
}

.modal-form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.form-lbl {
  font-size: 12px;
  font-weight: 700;
  color: #334155;
}

.signoff-textarea {
  width: 100%;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 12px;
  font-family: inherit;
  resize: vertical;
  outline: none;
  box-sizing: border-box;
}

.form-hint {
  font-size: 10.5px;
  color: #94a3b8;
}

/* Modal Footer */
.modal-footer {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
  padding: 14px 22px 18px;
  border-top: 1px solid #f1f5f9;
}

.btn-modal-cancel {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  padding: 7px 13px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 700;
  color: #64748b;
  cursor: pointer;
  font-family: inherit;
}

.btn-modal-report {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  padding: 7px 13px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 700;
  color: #0152cc;
  cursor: pointer;
  font-family: inherit;
}

.btn-modal-report:hover {
  background: #eff6ff;
  border-color: #bfdbfe;
}

.btn-modal-signoff, .btn-modal-confirm {
  background: #027a48;
  border: none;
  padding: 7px 15px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 700;
  color: #ffffff;
  cursor: pointer;
  font-family: inherit;
  box-shadow: 0 2px 6px rgba(2, 122, 72, 0.2);
}

.btn-modal-signoff:hover, .btn-modal-confirm:hover {
  background: #02633a;
}

.btn-modal-reject {
  background: #fef2f2;
  border: 1px solid #fecaca;
  padding: 7px 15px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 700;
  color: #b91c1c;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.15s ease;
}

.btn-modal-reject:hover {
  background: #fee2e2;
  border-color: #f87171;
  color: #991b1b;
}

.btn-modal-confirm-reject {
  background: #dc2626;
  border: none;
  padding: 7px 15px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 700;
  color: #ffffff;
  cursor: pointer;
  font-family: inherit;
  box-shadow: 0 2px 6px rgba(220, 38, 38, 0.2);
  transition: all 0.15s ease;
}

.btn-modal-confirm-reject:hover:not(:disabled) {
  background: #b91c1c;
  transform: translateY(-1px);
}

.btn-modal-confirm-reject:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.modal-reject-ico {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: #fee2e2;
  color: #dc2626;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  font-weight: 800;
  flex-shrink: 0;
}

.reject-textarea:focus {
  border-color: #f87171;
  box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.15);
}

/* Responsive */
@media (max-width: 1100px) {
  .desk-stats-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 768px) {
  .cabinets-hub-page {
    padding: 16px;
  }
  .desk-hero-banner {
    flex-direction: column;
    align-items: flex-start;
    padding: 16px;
  }
  .desk-stats-grid {
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .explorer-toolbar {
    flex-direction: column;
    align-items: stretch;
  }
  .detail-info-grid-modern {
    grid-template-columns: 1fr;
  }
  .info-cell.full-span {
    grid-column: span 1;
  }
}

@media (max-width: 480px) {
  .desk-stats-grid {
    grid-template-columns: 1fr;
  }
}
</style>