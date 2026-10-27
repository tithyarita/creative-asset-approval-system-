<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import Breadcrumbs from '../../components/common/Breadcrumbs.vue'
import { useAuthStore } from '../../stores/auth'
import { useUserStore } from '../../stores/users'
import { useAssetStore } from '../../stores/assets'
import { useCommentStore } from '../../stores/comments'
import { supabase } from '../../lib/supabase'
import { dispatchTelegramNotification } from '../../services/telegramService'
import { isProjectAllTasksApproved } from '../../utils/projectStatus'

const router = useRouter()
const authStore = useAuthStore()
const userStore = useUserStore()
const assetStore = useAssetStore()
const commentStore = useCommentStore()

// State
const loading = ref(true)
const currentUserName = ref('Account Executive')
const searchQuery = ref('')
const selectedStatusFilter = ref('all') // 'all' | 'pending-signoff' | 'completed'
const selectedClientFilter = ref('all')

// Sign Off Modal State
const showSignOffModal = ref(false)
const targetProject = ref(null)
const signOffNote = ref('')
const signOffSubmitting = ref(false)
const toastMessage = ref('')

// Reject Modal State
const showRejectModal = ref(false)
const targetRejectProject = ref(null)
const rejectNote = ref('')
const rejectSubmitting = ref(false)

// Data collections
const serviceProjects = ref([])
const clientApprovalLogs = ref([])
const monthlyDeliveryCounts = ref([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])

// KPI Stats
const stats = ref([
  { label: 'Completed Projects', value: '0', info: 'Closed Cases', tone: 'emerald' },
  { label: 'Pending Sign-Off', value: '0', info: 'Action Required', tone: 'amber' },
  { label: 'Active Clients', value: '0', info: 'Client Accounts', tone: 'blue' },
  { label: 'Finalized Files', value: '0', info: 'Deliverables', tone: 'purple' },
])

// Time of day greeting
const greeting = computed(() => {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
})

// Formatted current date
const currentDateDisplay = computed(() => {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
})

function formatDateDisplay(dateStr) {
  if (!dateStr) return 'N/A'
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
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

// Navigation helpers
function goToCabinets(projectId) {
  if (projectId) {
    router.push({ name: 'service-approval-projects', query: { projectId } })
  } else {
    router.push({ name: 'service-approval-projects' })
  }
}

function goToInbox() {
  router.push({ name: 'service-revision-requests' })
}

function goToNotes() {
  router.push({ name: 'service-notes' })
}

// Client Options for filter
const clientOptions = computed(() => {
  const clients = new Set(serviceProjects.value.map(p => p.client).filter(Boolean))
  return Array.from(clients)
})

// Filtered Projects
const filteredProjects = computed(() => {
  return serviceProjects.value.filter(project => {
    // Search query
    const query = searchQuery.value.trim().toLowerCase()
    const matchesSearch = !query || [
      project.name,
      project.client,
      project.leadName,
      project.designerName,
    ].some(val => val && val.toLowerCase().includes(query))

    // Status filter
    let matchesStatus = true
    if (selectedStatusFilter.value === 'pending-signoff') {
      matchesStatus = !project.isCompleted && !project.isRejected
    } else if (selectedStatusFilter.value === 'completed') {
      matchesStatus = project.isCompleted
    } else if (selectedStatusFilter.value === 'rejected') {
      matchesStatus = project.isRejected
    }

    // Client filter
    const matchesClient = selectedClientFilter.value === 'all' || project.client === selectedClientFilter.value

    return matchesSearch && matchesStatus && matchesClient
  })
})

// Velocity Chart Data
const monthsLabels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const currentMonthIndex = new Date().getMonth()

const maxMonthlyCount = computed(() => {
  const max = Math.max(...monthlyDeliveryCounts.value, 1)
  return Math.max(max, 5)
})

const velocityChartData = computed(() => {
  return monthlyDeliveryCounts.value.map((count, index) => {
    const percent = Math.round((count / maxMonthlyCount.value) * 100)
    return {
      month: monthsLabels[index],
      count: count,
      heightPercent: Math.max(percent, count > 0 ? 15 : 4),
      isCurrentMonth: index === currentMonthIndex,
    }
  })
})

// Trigger Sign-Off Modal
function openSignOffModal(project) {
  targetProject.value = project
  signOffNote.value = `Client reviewed and approved all deliverables for "${project.name}".`
  showSignOffModal.value = true
}

function closeSignOffModal() {
  showSignOffModal.value = false
  targetProject.value = null
  signOffNote.value = ''
}

// Execute Sign-Off
async function confirmSignOff() {
  if (!targetProject.value) return
  signOffSubmitting.value = true
  const project = targetProject.value
  const projectId = project.id

  try {
    const now = new Date().toISOString()

    // 1. Update Project Status to Completed
    const { error: projErr } = await supabase
      .from('projects')
      .update({ status: 'Completed', completed_date: now })
      .eq('project_id', projectId)
    if (projErr) throw projErr

    // 2. Approve all assets for this project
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
      message: `Project "${project.name}" for client "${project.client}" has been officially signed off.`,
    }).catch(e => console.warn('Telegram notification error:', e))

    // Close modal and show notification toast
    closeSignOffModal()
    showToast(`✓ "${project.name}" successfully signed off!`)
    await loadServiceDashboard()

  } catch (err) {
    console.error('Error executing project sign-off:', err)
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
    alert('Please enter a rejection reason or feedback.')
    return
  }
  rejectSubmitting.value = true
  const project = targetRejectProject.value
  const projectId = project.id

  try {
    const now = new Date().toISOString()
    const userId = authStore.user?.id
    const loggedBy = currentUserName.value || 'Account Service'

    // 1. Update project status to Rejected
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
        resource_name: project.name,
        description: `Client rejected project "${project.name}". Feedback: ${rejectNote.value.trim()}`,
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
      message: `Project "${project.name}" for client "${project.client}" has been rejected by client. Reason: ${rejectNote.value.trim()}`,
    }).catch(e => console.warn('Telegram notification error:', e))

    closeRejectModal()
    showToast(`✓ "${project.name}" marked as Rejected!`)
    await loadServiceDashboard()

  } catch (err) {
    console.error('Error executing project rejection:', err)
    alert('Failed to log client rejection: ' + (err.message || err))
  } finally {
    rejectSubmitting.value = false
  }
}

function showToast(msg) {
  toastMessage.value = msg
  setTimeout(() => {
    toastMessage.value = ''
  }, 4000)
}

// Main Data Fetching (Lead-Approved & Completed Projects)
async function loadServiceDashboard() {
  loading.value = true
  try {
    // 1. User profile
    if (authStore.user?.id) {
      try {
        const profile = await userStore.fetchUserProfile(authStore.user.id)
        currentUserName.value = profile?.name || authStore.userName || authStore.user.email?.split('@')[0] || 'Account Executive'
      } catch {
        currentUserName.value = authStore.userName || 'Account Executive'
      }
    }

    // 2. Query Completed & Approved Projects
    const { data: projsData, error: projsErr } = await supabase
      .from('projects')
      .select(`
        project_id,
        project_name,
        client_name,
        status,
        description,
        manager_lead_name,
        designer_name,
        created_at,
        completed_date,
        assets!assets_project_id_fkey(asset_id, asset_name, file_name, status),
        project_tasks!project_tasks_project_id_fkey(task_id, task_name, status)
      `)
      .in('status', ['Approved', 'Completed', 'Rejected'])
      .order('completed_date', { ascending: false, nullsFirst: false })

    if (projsErr) throw projsErr

    // Account Service sees ONLY projects where ALL tasks are approved
    const rawProjects = (projsData || []).filter(p => isProjectAllTasksApproved(p.project_tasks, p.assets))
    const projectIds = rawProjects.map(p => p.project_id)

    let totalDeliverables = 0
    let completedCount = 0
    let pendingSignOffCount = 0

    serviceProjects.value = rawProjects.map(p => {
      const totalAssets = p.assets ? p.assets.length : 0
      const totalTasks = p.project_tasks ? p.project_tasks.length : 0
      totalDeliverables += (totalTasks > 0 ? totalTasks : totalAssets)
      const isCompleted = p.status === 'Completed'
      const isRejected = p.status === 'Rejected'
      if (isCompleted) completedCount++
      else if (!isRejected) pendingSignOffCount++

      const dateVal = p.completed_date || p.created_at

      return {
        id: p.project_id,
        name: p.project_name || 'Untitled Project',
        client: p.client_name || 'Client',
        status: p.status,
        isCompleted,
        isRejected,
        description: p.description || '',
        leadName: p.manager_lead_name || 'Creative Lead',
        designerName: p.designer_name || 'Design Team',
        displayDate: formatDateDisplay(dateVal),
        timeAgo: timeAgo(dateVal),
        rawDate: dateVal,
        totalAssets,
      }
    })

    // 3. Fetch Client Sign-Off Memos
    let approvalsList = []
    if (projectIds.length > 0) {
      const { data: commentsData } = await supabase
        .from('comments')
        .select(`
          comment_id,
          comment,
          created_at,
          project_id,
          users!comments_comment_by_fkey(name, avatar_url),
          projects!comments_project_id_fkey(project_name, client_name)
        `)
        .in('project_id', projectIds)
        .order('created_at', { ascending: false })

      approvalsList = (commentsData || []).map(c => ({
        id: c.comment_id,
        author: c.users?.name || 'Account Service',
        authorAvatar: c.users?.avatar_url || null,
        project: c.projects?.project_name || 'Completed Project',
        projectId: c.project_id,
        client: c.projects?.client_name || 'Client',
        comment: c.comment.replace(/\[Client Approval[^\]]*\]\s*/, '').replace(/\[Client Feedback[^\]]*\]\s*/, ''),
        isOfficialSignOff: c.comment.includes('[Client Approval'),
        displayDate: formatDateDisplay(c.created_at),
        timeAgo: timeAgo(c.created_at),
      }))
    }
    clientApprovalLogs.value = approvalsList

    // 4. Update KPI Stats
    const uniqueClientsCount = new Set(serviceProjects.value.map(p => p.client).filter(Boolean)).size
    stats.value[0].value = completedCount.toString()
    stats.value[1].value = pendingSignOffCount.toString()
    stats.value[2].value = uniqueClientsCount.toString()
    stats.value[3].value = totalDeliverables.toString()

    // 5. Monthly Completion Velocity
    const monthBuckets = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    const currentYear = new Date().getFullYear()

    serviceProjects.value.filter(p => p.isCompleted).forEach(p => {
      const d = new Date(p.rawDate)
      if (d.getFullYear() === currentYear) {
        const m = d.getMonth()
        monthBuckets[m] = (monthBuckets[m] || 0) + 1
      }
    })

    if (monthBuckets.every(c => c === 0) && completedCount > 0) {
      monthBuckets[currentMonthIndex] = completedCount
    }
    monthlyDeliveryCounts.value = monthBuckets

  } catch (err) {
    console.error('Error loading service dashboard:', err)
  } finally {
    loading.value = false
  }
}

// Realtime Channel
let realtimeChannel = null

onMounted(() => {
  loadServiceDashboard()

  realtimeChannel = supabase
    .channel('service-desk-live-dashboard')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => loadServiceDashboard())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'assets' }, () => loadServiceDashboard())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'project_tasks' }, () => loadServiceDashboard())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'comments' }, () => loadServiceDashboard())
    .subscribe()
})

onBeforeUnmount(() => {
  if (realtimeChannel) {
    supabase.removeChannel(realtimeChannel)
  }
})
</script>

<template>
  <DashboardLayout>
    <div class="service-desk-page">

      <!-- Toast Feedback Notification -->
      <transition name="toast-fade">
        <div v-if="toastMessage" class="toast-banner">
          <span>{{ toastMessage }}</span>
          <button class="toast-close" @click="toastMessage = ''">✕</button>
        </div>
      </transition>

      <!-- Loading State -->
      <div v-if="loading" class="desk-loading-wrapper">
        <div class="desk-spinner"></div>
        <p class="desk-loading-text">Loading completed project archives & client records...</p>
      </div>

      <template v-else>
        <!-- Breadcrumbs Navigation -->
        <Breadcrumbs :items="[{ label: 'Account Service', to: '/service/dashboard' }, { label: 'My Desk' }]" />

        <!-- ================= TOP HERO SECTION ================= -->
        <header class="desk-hero-banner">
          <div class="hero-content">
            <div class="hero-badge-row">
              <span class="live-pulse-badge">
                <span class="pulse-dot"></span>
                <span>Client Services & Completed Projects Desk</span>
              </span>
              <span class="hero-date-chip">📅 {{ currentDateDisplay }}</span>
            </div>

            <h1 class="hero-greeting">
              {{ greeting }}, <span class="highlight-name">{{ currentUserName }}</span>
            </h1>
            <p class="hero-description">
              Access finalized project folders, log client sign-offs, and manage completed deliverables.
            </p>
          </div>

          <!-- Quick Action Buttons -->
          <div class="hero-action-buttons">
            <button class="btn-desk-primary" @click="goToCabinets()">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M22 19C22 20.1 21.1 21 20 21H4C2.9 21 2 20.1 2 19V5C2 3.9 2.9 3 4 3H9L11 5H20C21.1 5 22 5.9 22 7V19Z"></path>
              </svg>
              <span>Filing Cabinets</span>
            </button>

            <button class="btn-desk-icon" title="Personal Notes" @click="goToNotes">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2"></rect>
                <line x1="7" y1="8" x2="17" y2="8"></line>
                <line x1="7" y1="12" x2="17" y2="12"></line>
                <line x1="7" y1="16" x2="13" y2="16"></line>
              </svg>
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
                <!-- Completed Projects -->
                <svg v-if="item.label === 'Completed Projects'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                <!-- Pending Sign-Off -->
                <svg v-else-if="item.label === 'Pending Sign-Off'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                <!-- Active Clients -->
                <svg v-else-if="item.label === 'Active Clients'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
                <!-- Finalized Files -->
                <svg v-else viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><path d="M21 15l-5-5L5 21"></path></svg>
              </div>

              <span class="stat-tag" :class="`tag-${item.tone}`">{{ item.info }}</span>
            </div>

            <div class="stat-card-bottom">
              <span class="stat-number" :class="`num-${item.tone}`">{{ item.value }}</span>
              <span class="stat-title">{{ item.label }}</span>
            </div>
          </div>
        </section>

        <!-- ================= MAIN 2-COLUMN WORKSPACE ================= -->
        <div class="desk-workspace-grid">

          <!-- ================= LEFT PRIMARY AREA: CLEAN COMPLETED FOLDERS ================= -->
          <div class="desk-main-column">

            <div class="desk-panel-card completed-projects-master-card">
              <!-- Card Header -->
              <div class="panel-header-flex">
                <div class="title-block">
                  <span class="eyebrow-text">Filing Repository</span>
                  <h2 class="panel-heading-lg">Completed Project Folders</h2>
                  <p class="panel-subtitle-text">Finalized client cases with asset verification and official sign-off actions.</p>
                </div>

                <!-- Status Filter Pills -->
                <div class="header-status-filters">
                  <button 
                    class="filter-pill-btn" 
                    :class="{ active: selectedStatusFilter === 'all' }"
                    @click="selectedStatusFilter = 'all'"
                  >
                    All ({{ serviceProjects.length }})
                  </button>
                  <button 
                    class="filter-pill-btn" 
                    :class="{ active: selectedStatusFilter === 'pending-signoff' }"
                    @click="selectedStatusFilter = 'pending-signoff'"
                  >
                    Ready for Sign-Off ({{ stats[1].value }})
                  </button>
                  <button 
                    class="filter-pill-btn" 
                    :class="{ active: selectedStatusFilter === 'completed' }"
                    @click="selectedStatusFilter = 'completed'"
                  >
                    Signed-Off ({{ stats[0].value }})
                  </button>
                  <button 
                    class="filter-pill-btn" 
                    :class="{ active: selectedStatusFilter === 'rejected' }"
                    @click="selectedStatusFilter = 'rejected'"
                  >
                    Rejected ({{ serviceProjects.filter(p => p.isRejected).length }})
                  </button>
                </div>
              </div>

              <!-- Search & Filter Toolbar -->
              <div class="explorer-toolbar">
                <div class="search-input-wrap">
                  <svg viewBox="0 0 24 24" width="14" height="14" class="search-ico">
                    <circle cx="11" cy="11" r="8" stroke="currentColor" stroke-width="1.8" fill="none"/>
                    <path d="M21 21L16.65 16.65" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
                  </svg>
                  <input 
                    v-model="searchQuery" 
                    type="text" 
                    placeholder="Search project folders or client names..." 
                    class="desk-search-field"
                  />
                  <button v-if="searchQuery" class="clear-search-btn" @click="searchQuery = ''">✕</button>
                </div>

                <div class="filter-controls-group">
                  <!-- Client Filter Dropdown -->
                  <div class="select-wrapper">
                    <label class="select-label">Client:</label>
                    <select v-model="selectedClientFilter" class="custom-desk-select">
                      <option value="all">All Clients</option>
                      <option v-for="client in clientOptions" :key="client" :value="client">{{ client }}</option>
                    </select>
                  </div>
                </div>
              </div>

              <!-- Empty State -->
              <div v-if="filteredProjects.length === 0" class="desk-empty-box">
                <div class="empty-icon-circle">📁</div>
                <h3>No project folders found</h3>
                <p v-if="searchQuery">No projects matching "{{ searchQuery }}".</p>
                <p v-else>Lead-approved and completed project folders will appear here for client sign-off.</p>
                
                <button class="btn-desk-secondary btn-sm-empty" @click="goToCabinets()">
                  Open Filing Cabinets
                </button>
              </div>

              <!-- Completed Projects Table -->
              <div v-else class="desk-table-container">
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
                      <th class="th-date">Completed</th>
                      <th class="th-action text-right">Sign-Off Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr 
                      v-for="project in filteredProjects" 
                      :key="project.id"
                      class="desk-table-row"
                      @click="goToCabinets(project.id)"
                    >
                      <!-- Project Info -->
                      <td>
                        <div class="project-title-cell">
                          <div class="folder-icon-wrap">📁</div>
                          <div class="project-info-meta">
                            <span class="project-name-bold" :title="project.name">{{ project.name }}</span>
                            <span class="project-id-chip">#{{ project.id.slice(0, 8).toUpperCase() }}</span>
                          </div>
                        </div>
                      </td>

                      <!-- Client -->
                      <td>
                        <span class="client-chip-bold" :title="project.client">👤 {{ project.client }}</span>
                      </td>

                      <!-- Team -->
                      <td>
                        <div class="team-names-cell">
                          <span class="lead-tag" :title="`Creative Lead: ${project.leadName}`">🎨 {{ project.leadName }}</span>
                        </div>
                      </td>

                      <!-- Completion Date -->
                      <td>
                        <div class="time-cell">
                          <span class="date-chip-text">{{ project.displayDate }}</span>
                          <span class="time-ago-sub">{{ project.timeAgo }}</span>
                        </div>
                      </td>

                      <!-- Sign-Off & Reject Action Buttons -->
                      <td class="text-right" @click.stop>
                        <div class="action-buttons-cell">
                          <template v-if="!project.isCompleted && !project.isRejected">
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
                            v-else-if="project.isCompleted"
                            class="btn-action-completed"
                            title="Project Already Signed-Off & Completed"
                            @click="goToCabinets(project.id)"
                          >
                            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                              <polyline points="20 6 9 17 4 12"></polyline>
                            </svg>
                            <span>Completed</span>
                          </button>

                          <button 
                            v-else
                            class="btn-action-rejected-pill"
                            title="Project Rejected"
                            @click="goToCabinets(project.id)"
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

              <!-- Table Footer -->
              <div class="table-pagination-footer">
                <span class="footer-count-text">
                  Showing <strong>{{ filteredProjects.length }}</strong> project folders
                </span>
                <button class="footer-link-btn" @click="goToCabinets()">
                  Manage Filing Cabinets →
                </button>
              </div>
            </div>

          </div>

          <!-- ================= RIGHT SIDEBAR: VELOCITY & RECENT SIGN-OFFS ================= -->
          <div class="desk-sidebar-column">

            <!-- 1. Completed Projects Delivery Velocity -->
            <div class="desk-panel-card velocity-panel">
              <div class="panel-header-compact">
                <div>
                  <span class="eyebrow-text">Throughput</span>
                  <h3 class="panel-heading-md">Delivery Speed</h3>
                </div>
                <span class="metric-rate-chip">{{ stats[0].value }} Signed-Off</span>
              </div>

              <p class="velocity-sub-text">Completed project cases sorted by calendar month.</p>

              <!-- Velocity Interactive Bar Chart -->
              <div class="velocity-chart-wrapper">
                <div class="bars-track">
                  <div 
                    v-for="bar in velocityChartData" 
                    :key="bar.month"
                    class="bar-column-item"
                  >
                    <div class="bar-pill-wrapper">
                      <div class="chart-tooltip">{{ bar.count }} completed</div>
                      <div 
                        class="velocity-bar-fill" 
                        :class="{ 'current-month-bar': bar.isCurrentMonth }"
                        :style="{ height: `${bar.heightPercent}%` }"
                      ></div>
                    </div>
                    <span class="bar-month-lbl" :class="{ 'current-lbl': bar.isCurrentMonth }">{{ bar.month }}</span>
                  </div>
                </div>
              </div>

              <div class="velocity-footer-stats">
                <div class="velocity-stat-pill">
                  <span class="lbl">Signed-Off</span>
                  <strong class="val">{{ stats[0].value }} Projects</strong>
                </div>
                <div class="velocity-stat-pill">
                  <span class="lbl">Awaiting</span>
                  <strong class="val">{{ stats[1].value }} Cases</strong>
                </div>
              </div>
            </div>

            <!-- 2. Recent Client Sign-Off Logs Feed -->
            <div class="desk-panel-card activity-feed-panel">
              <div class="panel-header-compact">
                <div>
                  <span class="eyebrow-text">Live Sign-Offs</span>
                  <h3 class="panel-heading-md">Sign-Off Logs</h3>
                </div>
                <button class="link-btn-text" @click="goToCabinets()">All Folders →</button>
              </div>

              <div v-if="clientApprovalLogs.length === 0" class="mini-empty-state">
                <p>No recent client sign-off records.</p>
              </div>

              <div v-else class="activities-timeline-list">
                <div 
                  v-for="act in clientApprovalLogs.slice(0, 4)" 
                  :key="act.id" 
                  class="activity-feed-item"
                  @click="goToCabinets(act.projectId)"
                >
                  <div class="activity-icon-bullet approval">
                    <span>✓</span>
                  </div>

                  <div class="activity-item-body">
                    <div class="activity-top-line">
                      <strong class="act-author">{{ act.author }}</strong>
                      <span class="act-time">{{ act.timeAgo }}</span>
                    </div>

                    <p class="act-comment-snippet">"{{ act.comment }}"</p>

                    <div class="act-meta-line">
                      <span class="act-project-tag">📁 {{ act.project }}</span>
                      <span class="dot-sep">·</span>
                      <span class="act-client-tag">{{ act.client }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

          </div>

        </div>
      </template>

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
            <!-- Project Snapshot -->
            <div class="modal-project-box">
              <div class="modal-proj-line">
                <span class="lbl">Project:</span>
                <strong>{{ targetProject.name }}</strong>
              </div>
              <div class="modal-proj-line">
                <span class="lbl">Client:</span>
                <span>{{ targetProject.client }}</span>
              </div>
              <div class="modal-proj-line">
                <span class="lbl">Deliverables:</span>
                <span>{{ targetProject.totalAssets }} verified assets</span>
              </div>
            </div>

            <!-- Sign Off Memo Input -->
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
                <strong>{{ targetRejectProject.name }}</strong>
              </div>
              <div class="modal-proj-line">
                <span class="lbl">Client:</span>
                <span>{{ targetRejectProject.client }}</span>
              </div>
              <div class="modal-proj-line">
                <span class="lbl">Deliverables:</span>
                <span>{{ targetRejectProject.totalAssets }} verified assets</span>
              </div>
            </div>

            <!-- Rejection Reason Input -->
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
.service-desk-page {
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

/* ================= LOADING ================= */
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

.highlight-name {
  color: #0152cc;
}

.hero-description {
  margin: 0;
  font-size: 12.5px;
  color: #64748b;
  max-width: 680px;
  line-height: 1.4;
}

/* Hero Action Buttons */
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

.btn-desk-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 9px;
  color: #64748b;
  cursor: pointer;
  transition: all 0.2s ease;
  flex-shrink: 0;
}

.btn-desk-icon:hover {
  background: #f8fafc;
  color: #0152cc;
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

/* ================= 2-COLUMN WORKSPACE ================= */
.desk-workspace-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  gap: 20px;
  align-items: start;
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
}

.desk-main-column, .desk-sidebar-column {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
  width: 100%;
  box-sizing: border-box;
}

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

.panel-heading-md {
  font-size: 14.5px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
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
  margin: 0 0 14px;
  font-size: 12px;
  color: #64748b;
  max-width: 400px;
  margin-left: auto;
  margin-right: auto;
}

.btn-sm-empty {
  padding: 7px 14px;
  font-size: 11.5px;
}

/* Table styling */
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

.footer-link-btn {
  background: none;
  border: none;
  color: #0152cc;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  font-family: inherit;
  padding: 0;
}

.footer-link-btn:hover {
  text-decoration: underline;
}

/* ================= RIGHT SIDEBAR PANELS ================= */
.panel-header-compact {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 10px;
  gap: 8px;
}

.metric-rate-chip {
  background: #f8fafc;
  color: #475569;
  border: 1px solid #e2e8f0;
  font-size: 10.5px;
  font-weight: 800;
  padding: 2.5px 7px;
  border-radius: 5px;
  white-space: nowrap;
}

.link-btn-text {
  background: none;
  border: none;
  color: #0152cc;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  font-family: inherit;
  padding: 0;
}

.link-btn-text:hover {
  text-decoration: underline;
}

/* Velocity Chart */
.velocity-sub-text {
  margin: 0 0 12px;
  font-size: 11px;
  color: #64748b;
}

.velocity-chart-wrapper {
  background: #f8fafc;
  border: 1px solid #f1f5f9;
  border-radius: 10px;
  padding: 16px 8px 8px;
  margin-bottom: 12px;
}

.bars-track {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 3px;
  align-items: end;
  height: 120px;
}

.bar-column-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  height: 100%;
  justify-content: flex-end;
}

.bar-pill-wrapper {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: flex-end;
  position: relative;
}

.velocity-bar-fill {
  width: 100%;
  background: #cbd5e1;
  border-radius: 3px 3px 0 0;
  transition: all 0.2s ease;
  min-height: 4px;
  cursor: pointer;
}

.bar-pill-wrapper:hover .velocity-bar-fill {
  background: #0152cc;
}

.velocity-bar-fill.current-month-bar {
  background: #0152cc;
}

.chart-tooltip {
  position: absolute;
  left: 50%;
  bottom: 100%;
  transform: translate(-50%, 0);
  background: #0f172a;
  color: #ffffff;
  font-size: 9px;
  font-weight: 700;
  padding: 2px 5px;
  border-radius: 3px;
  opacity: 0;
  pointer-events: none;
  transition: all 0.2s ease;
  white-space: nowrap;
  z-index: 20;
}

.bar-pill-wrapper:hover .chart-tooltip {
  opacity: 1;
  transform: translate(-50%, -4px);
}

.bar-month-lbl {
  font-size: 8.5px;
  font-weight: 600;
  color: #94a3b8;
}

.bar-month-lbl.current-lbl {
  color: #0152cc;
  font-weight: 800;
}

.velocity-footer-stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}

.velocity-stat-pill {
  background: #f8fafc;
  border: 1px solid #f1f5f9;
  padding: 6px 10px;
  border-radius: 8px;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.velocity-stat-pill .lbl {
  font-size: 9.5px;
  font-weight: 600;
  color: #64748b;
  text-transform: uppercase;
}

.velocity-stat-pill .val {
  font-size: 12px;
  font-weight: 800;
  color: #0f172a;
}

/* Activity Feed */
.mini-empty-state {
  padding: 20px;
  text-align: center;
  color: #94a3b8;
  font-size: 11.5px;
}

.activities-timeline-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 6px;
}

.activity-feed-item {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  cursor: pointer;
  padding: 6px 8px;
  border-radius: 8px;
  transition: background-color 0.15s ease;
}

.activity-feed-item:hover {
  background-color: #f8fafc;
}

.activity-icon-bullet {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  flex-shrink: 0;
  margin-top: 2px;
}

.activity-icon-bullet.approval { background: #f8fafc; color: #027a48; border: 1px solid #e2e8f0; }

.activity-item-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.activity-top-line {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.act-author {
  font-size: 12px;
  font-weight: 700;
  color: #1e293b;
}

.act-time {
  font-size: 10px;
  color: #94a3b8;
}

.act-comment-snippet {
  margin: 0;
  font-size: 11.5px;
  color: #475569;
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.act-meta-line {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 10.5px;
  color: #94a3b8;
  margin-top: 1px;
}

.act-project-tag {
  font-weight: 600;
  color: #0152cc;
}

.dot-sep {
  color: #cbd5e1;
}

/* ================= MODAL STYLING ================= */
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
  max-width: 480px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.12);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  padding: 20px 24px 16px;
  border-bottom: 1px solid #f1f5f9;
}

.modal-title-wrap {
  display: flex;
  align-items: center;
  gap: 12px;
}

.modal-signoff-ico {
  width: 36px;
  height: 36px;
  background: #ecfdf5;
  color: #027a48;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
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

.modal-body {
  padding: 20px 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.modal-project-box {
  background: #f8fafc;
  border: 1px solid #f1f5f9;
  border-radius: 10px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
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
  font-size: 12.5px;
  font-family: inherit;
  resize: vertical;
  outline: none;
  box-sizing: border-box;
}

.signoff-textarea:focus {
  border-color: #0152cc;
  box-shadow: 0 0 0 2px rgba(1, 82, 204, 0.08);
}

.form-hint {
  font-size: 10.5px;
  color: #94a3b8;
}

.modal-footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding: 16px 24px 20px;
  border-top: 1px solid #f1f5f9;
}

.btn-modal-cancel {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  padding: 8px 14px;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 700;
  color: #64748b;
  cursor: pointer;
  font-family: inherit;
}

.btn-modal-confirm {
  background: #027a48;
  border: none;
  padding: 8px 16px;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 700;
  color: #ffffff;
  cursor: pointer;
  font-family: inherit;
  box-shadow: 0 2px 6px rgba(2, 122, 72, 0.2);
}

.btn-modal-confirm:hover {
  background: #02633a;
}

.btn-modal-confirm-reject {
  background: #dc2626;
  border: none;
  padding: 8px 16px;
  border-radius: 8px;
  font-size: 12.5px;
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
  box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.15);
}

/* ================= RESPONSIVE BREAKPOINTS ================= */
@media (max-width: 1100px) {
  .desk-workspace-grid {
    grid-template-columns: 1fr;
  }
  .desk-stats-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 768px) {
  .service-desk-page {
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
}

@media (max-width: 480px) {
  .desk-stats-grid {
    grid-template-columns: 1fr;
  }
}
</style>
