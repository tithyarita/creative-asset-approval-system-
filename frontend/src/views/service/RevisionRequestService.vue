<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import Breadcrumbs from '../../components/common/Breadcrumbs.vue'
import { useProjectStore } from '../../stores/projects'
import { useAssetStore } from '../../stores/assets'
import { useCommentStore } from '../../stores/comments'
import { useUserStore } from '../../stores/users'
import { useAuthStore } from '../../stores/auth'
import { supabase } from '../../lib/supabase'
import { notifyTelegramRevisionRequested } from '../../services/telegramService'

const router = useRouter()
const authStore = useAuthStore()
const projectStore = useProjectStore()
const assetStore = useAssetStore()
const commentStore = useCommentStore()
const userStore = useUserStore()

// State
const loading = ref(true)
const currentUserName = ref('Account Executive')
const searchQuery = ref('')
const priorityFilter = ref('all')
const requests = ref([])
const selectedRequest = ref(null)

// Modal State
const showCreateModal = ref(false)
const submitLoading = ref(false)
const projectsList = ref([])
const assetsList = ref([])
const toastMessage = ref('')

const newRequestForm = ref({
  project_id: '',
  asset_id: '',
  feedback: '',
  priority: 'High',
})

// KPI Stats
const stats = ref([
  { label: 'Active Memos', value: '0', info: 'Feedback Notes', tone: 'amber' },
  { label: 'In Revision', value: '0', info: 'Designer Tasks', tone: 'rose' },
  { label: 'Client Accounts', value: '0', info: 'Active Clients', tone: 'blue' },
  { label: 'Signed-Off Projects', value: '0', info: 'Closed Cases', tone: 'emerald' },
])

function formatFileSize(bytes) {
  if (!bytes) return 'N/A'
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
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

function formatDateDisplay(dateStr) {
  if (!dateStr) return 'N/A'
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

// Navigation helpers
function goToCabinets(projectId) {
  if (projectId) {
    router.push({ name: 'service-approval-projects', query: { projectId } })
  } else {
    router.push({ name: 'service-approval-projects' })
  }
}

// Data Fetching
async function fetchRevisionRequests() {
  loading.value = true
  try {
    const fetchedRequests = []

    // 1. Fetch user profile
    if (authStore.user?.id) {
      try {
        const profile = await userStore.fetchUserProfile(authStore.user.id)
        currentUserName.value = profile?.name || authStore.userName || authStore.user.email?.split('@')[0] || 'Account Executive'
      } catch {
        currentUserName.value = authStore.userName || 'Account Executive'
      }
    }

    // 2. Fetch assets with status 'Revision'
    const assetsData = await assetStore.fetchAssetsByStatus('Revision')

    for (const asset of assetsData) {
      const comments = await commentStore.fetchAssetComments(asset.asset_id)
      const instructions = comments.map(c => c.comment)
      const lastComment = comments.length > 0 ? comments[comments.length - 1].comment : 'Revision requested by team'

      const timeline = [
        { label: 'Asset Uploaded', date: formatDateDisplay(asset.created_at), time: timeAgo(asset.created_at), tone: 'neutral' },
        ...comments.map(c => ({
          label: `Comment by ${c.author || 'User'}`,
          date: formatDateDisplay(c.created_at),
          time: timeAgo(c.created_at),
          tone: 'info'
        }))
      ]

      fetchedRequests.push({
        id: `#REV-${asset.asset_id.slice(0, 5).toUpperCase()}`,
        asset_id: asset.asset_id,
        project_id: asset.project_id,
        title: asset.asset_name,
        project: asset.projects?.project_name || 'Project',
        client: asset.projects?.client_name || 'Client',
        status: 'Revision Requested',
        priority: 'High',
        rawDate: asset.updated_at || asset.created_at,
        dateDisplay: formatDateDisplay(asset.updated_at || asset.created_at),
        timeAgo: timeAgo(asset.updated_at || asset.created_at),
        requestedBy: 'Client Feedback',
        summary: lastComment.replace(/\[Client Feedback[^\]]*\]\s*/, ''),
        instructions: instructions.length > 0 ? instructions.map(i => i.replace(/\[Client Feedback[^\]]*\]\s*/, '')) : ['Please review asset comments for detailed change instructions.'],
        timeline: timeline,
        attachments: asset.file_name ? [{ name: asset.file_name, size: formatFileSize(asset.file_size) }] : []
      })
    }

    // 3. Fetch project-level client comments
    const projectCommentsData = await commentStore.fetchProjectLevelFeedbackLogs()

    for (const comment of projectCommentsData) {
      const timeline = [
        { label: 'Client Memo Logged', date: formatDateDisplay(comment.created_at), time: timeAgo(comment.created_at), tone: 'neutral' }
      ]

      fetchedRequests.push({
        id: `#PRJ-${comment.comment_id.toString().slice(-4).toUpperCase()}`,
        asset_id: null,
        project_id: comment.project_id,
        title: 'Project-Wide Directive',
        project: comment.projects?.project_name || 'Project',
        client: comment.projects?.client_name || 'Client',
        status: 'Revision Requested',
        priority: 'Medium',
        rawDate: comment.created_at,
        dateDisplay: formatDateDisplay(comment.created_at),
        timeAgo: timeAgo(comment.created_at),
        requestedBy: comment.users?.name || 'Account Service',
        summary: comment.comment.replace(/\[Client Feedback[^\]]*\]\s*/, ''),
        instructions: [comment.comment.replace(/\[Client Feedback[^\]]*\]\s*/, '')],
        timeline: timeline,
        attachments: []
      })
    }

    // Sort newest first
    fetchedRequests.sort((a, b) => new Date(b.rawDate) - new Date(a.rawDate))
    requests.value = fetchedRequests

    if (fetchedRequests.length > 0) {
      const currentSelectedId = selectedRequest.value?.asset_id || selectedRequest.value?.id
      const match = fetchedRequests.find(r => (r.asset_id && r.asset_id === currentSelectedId) || r.id === currentSelectedId)
      selectedRequest.value = match || fetchedRequests[0]
    } else {
      selectedRequest.value = null
    }

    // 4. Update Stats
    const [revCount, compCount] = await Promise.all([
      assetStore.fetchAssetsCountByStatus('Revision'),
      assetStore.fetchAssetsCountByStatus('Approved'),
    ])

    const distinctClients = new Set(fetchedRequests.map(r => r.client).filter(Boolean)).size

    stats.value[0].value = fetchedRequests.length.toString()
    stats.value[1].value = revCount.toString()
    stats.value[2].value = distinctClients.toString()
    stats.value[3].value = compCount.toString()

  } catch (err) {
    console.error('Error fetching revision requests:', err)
  } finally {
    loading.value = false
  }
}

// Fetch Projects & Assets for Create Modal
async function fetchProjectsAndAssets() {
  try {
    const all = await projectStore.fetchAllProjects()
    projectsList.value = (all || []).filter(p => p.status !== 'Completed' && p.status !== 'Rejected')
  } catch (err) {
    console.error('Error fetching projects list:', err)
  }
}

async function handleProjectChange() {
  assetsList.value = []
  newRequestForm.value.asset_id = ''
  if (!newRequestForm.value.project_id) return
  
  try {
    assetsList.value = await assetStore.fetchProjectAssets(newRequestForm.value.project_id)
  } catch (err) {
    console.error('Error fetching assets list:', err)
  }
}

function selectRequest(request) {
  selectedRequest.value = request
}

function openCreateRequestModal() {
  newRequestForm.value = {
    project_id: '',
    asset_id: '',
    feedback: '',
    priority: 'High',
  }
  assetsList.value = []
  showCreateModal.value = true
  fetchProjectsAndAssets()
}

// Submit Revision Request
async function submitRevisionRequest() {
  if (!newRequestForm.value.project_id || !newRequestForm.value.feedback.trim()) return
  submitLoading.value = true
  try {
    const userId = authStore.user?.id
    if (!userId) throw new Error('User not authenticated')

    const loggedBy = currentUserName.value || 'Account Service'
    const commentText = `[Client Feedback - Logged by ${loggedBy}] ${newRequestForm.value.feedback.trim()}`

    if (newRequestForm.value.asset_id) {
      // 1. Update asset status to Revision
      await assetStore.updateAssetStatus(newRequestForm.value.asset_id, 'Revision')

      // 2. Insert comment
      await commentStore.insertComment({
        asset_id: newRequestForm.value.asset_id,
        project_id: newRequestForm.value.project_id,
        comment_by: userId,
        comment: commentText,
      })

      // 3. Update project status to In Progress
      await projectStore.updateProjectStatus(newRequestForm.value.project_id, 'In Progress')

      // 4. Dispatch Telegram Notification
      notifyTelegramRevisionRequested({
        assetId: newRequestForm.value.asset_id,
        projectId: newRequestForm.value.project_id,
        requesterId: userId,
        requesterName: loggedBy,
        feedback: newRequestForm.value.feedback.trim(),
      }).catch(e => console.warn('Telegram revision notification error:', e))

    } else {
      // 1. Insert Project level comment
      await commentStore.insertComment({
        asset_id: null,
        project_id: newRequestForm.value.project_id,
        comment_by: userId,
        comment: commentText,
      })

      // 2. Update project status to In Progress
      await projectStore.updateProjectStatus(newRequestForm.value.project_id, 'In Progress')

      // 3. Dispatch Telegram Notification
      notifyTelegramRevisionRequested({
        assetId: null,
        projectId: newRequestForm.value.project_id,
        requesterId: userId,
        requesterName: loggedBy,
        feedback: newRequestForm.value.feedback.trim(),
      }).catch(e => console.warn('Telegram revision notification error:', e))
    }

    showCreateModal.value = false
    showToast('✓ Client revision memo logged successfully!')
    await fetchRevisionRequests()

  } catch (err) {
    console.error('Error submitting revision request:', err)
    alert('Failed to submit revision memo: ' + (err.message || err))
  } finally {
    submitLoading.value = false
  }
}

function showToast(msg) {
  toastMessage.value = msg
  setTimeout(() => {
    toastMessage.value = ''
  }, 4000)
}

function copyDirectives() {
  if (!selectedRequest.value) return
  const text = selectedRequest.value.instructions.join('\n\n')
  navigator.clipboard.writeText(text).then(() => {
    showToast('✓ Directives copied to clipboard!')
  })
}

// Filtered Requests
const filteredRequests = computed(() => {
  return (requests.value || []).filter(request => {
    const query = searchQuery.value.trim().toLowerCase()
    const matchesSearch = !query || [
      request.id,
      request.title,
      request.project,
      request.client,
      request.summary,
    ].some(val => val && val.toLowerCase().includes(query))

    const matchesPriority = priorityFilter.value === 'all' || request.priority.toLowerCase() === priorityFilter.value.toLowerCase()

    return matchesSearch && matchesPriority
  })
})

let realtimeChannel = null

onMounted(() => {
  fetchRevisionRequests()

  realtimeChannel = supabase
    .channel('service-revision-requests-channel')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'comments' }, () => {
      fetchRevisionRequests()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'assets' }, () => {
      fetchRevisionRequests()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => {
      fetchRevisionRequests()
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
    <div class="revision-hub-page">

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
        <p class="desk-loading-text">Loading client feedback inbox & directives...</p>
      </div>

      <template v-else>
        <!-- Breadcrumbs Navigation -->
        <Breadcrumbs :items="[{ label: 'Account Service', to: '/service/dashboard' }, { label: 'Feedback Inbox' }]" />

        <!-- ================= TOP HERO SECTION ================= -->
        <header class="desk-hero-banner">
          <div class="hero-content">
            <div class="hero-badge-row">
              <span class="live-pulse-badge">
                <span class="pulse-dot"></span>
                <span>Client Feedback & Revision Directives</span>
              </span>
              <span class="hero-date-chip">📅 {{ new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) }}</span>
            </div>

            <h1 class="hero-greeting">
              Feedback Inbox & Directives
            </h1>
            <p class="hero-description">
              Log client change requests, forward revision directives to design teams, and inspect feedback audit history.
            </p>
          </div>

          <!-- Quick Action Button -->
          <div class="hero-action-buttons">
            <button class="btn-desk-primary" @click="openCreateRequestModal">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <line x1="12" y1="5" x2="12" y2="19"></line>
                <line x1="5" y1="12" x2="19" y2="12"></line>
              </svg>
              <span>Log Client Memo</span>
            </button>

            <button class="btn-desk-secondary" @click="goToCabinets()">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M22 19C22 20.1 21.1 21 20 21H4C2.9 21 2 20.1 2 19V5C2 3.9 2.9 3 4 3H9L11 5H20C21.1 5 22 5.9 22 7V19Z"></path>
              </svg>
              <span>Filing Cabinets</span>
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
                <!-- Active Memos -->
                <svg v-if="item.label === 'Active Memos'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"></polyline><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"></path></svg>
                <!-- In Revision -->
                <svg v-else-if="item.label === 'In Revision'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                <!-- Client Accounts -->
                <svg v-else-if="item.label === 'Client Accounts'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
                <!-- Signed-Off Projects -->
                <svg v-else viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
              </div>

              <span class="stat-tag" :class="`tag-${item.tone}`">{{ item.info }}</span>
            </div>

            <div class="stat-card-bottom">
              <span class="stat-number" :class="`num-${item.tone}`">{{ item.value }}</span>
              <span class="stat-title">{{ item.label }}</span>
            </div>
          </div>
        </section>

        <!-- ================= MAIN 2-COLUMN SPLIT WORKSPACE ================= -->
        <div v-if="requests.length === 0" class="empty-desk-card">
          <div class="empty-ico">📭</div>
          <h3>Your feedback inbox is clear</h3>
          <p>No active revision requests or client memos pending. Great job!</p>
          <button class="btn-desk-primary btn-sm-empty" @click="openCreateRequestModal">
            + Log Client Memo
          </button>
        </div>

        <div v-else class="revision-split-grid">

          <!-- ================= LEFT COLUMN: MEMO MASTER LIST ================= -->
          <div class="memos-list-panel">
            <div class="panel-header-simple">
              <div>
                <span class="eyebrow-text">Active Tray</span>
                <h3 class="panel-heading-md">Pending Memos</h3>
              </div>
              <span class="count-badge-neutral">{{ filteredRequests.length }}</span>
            </div>

            <!-- Search & Priority Filter -->
            <div class="list-toolbar">
              <div class="search-input-wrap">
                <svg viewBox="0 0 24 24" width="13" height="13" class="search-ico">
                  <circle cx="11" cy="11" r="8" stroke="currentColor" stroke-width="1.8" fill="none"/>
                  <path d="M21 21L16.65 16.65" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
                </svg>
                <input
                  v-model="searchQuery"
                  type="text"
                  placeholder="Search memos, projects, clients..."
                  class="desk-search-field"
                />
              </div>

              <select v-model="priorityFilter" class="custom-desk-select">
                <option value="all">All Priorities</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="urgent">Urgent</option>
                <option value="low">Low</option>
              </select>
            </div>

            <!-- List of Memos -->
            <div class="memos-scrollable-tray">
              <div
                v-for="req in filteredRequests"
                :key="req.id"
                class="memo-item-card"
                :class="{ active: req.id === selectedRequest?.id }"
                @click="selectRequest(req)"
              >
                <div class="memo-card-top">
                  <span class="memo-id-chip">{{ req.id }}</span>
                  <span class="memo-time">{{ req.timeAgo }}</span>
                </div>

                <h4 class="memo-title">{{ req.title }}</h4>

                <div class="memo-project-line">
                  <span class="proj-name">📁 {{ req.project }}</span>
                  <span class="dot-sep">·</span>
                  <span class="client-name">👤 {{ req.client }}</span>
                </div>

                <p class="memo-snippet">"{{ req.summary }}"</p>

                <div class="memo-card-bottom">
                  <span class="priority-pill" :class="req.priority.toLowerCase()">
                    {{ req.priority }} Priority
                  </span>
                  <span class="status-pill-revision">Under Revision</span>
                </div>
              </div>
            </div>
          </div>

          <!-- ================= RIGHT COLUMN: DETAIL & DIRECTIVES ================= -->
          <div class="memo-detail-panel">
            <div v-if="selectedRequest" class="detail-container">
              <!-- Detail Header -->
              <div class="detail-top-card">
                <div class="detail-title-block">
                  <div class="id-priority-row">
                    <span class="detail-id-badge">{{ selectedRequest.id }}</span>
                    <span class="priority-pill" :class="selectedRequest.priority.toLowerCase()">
                      {{ selectedRequest.priority }} Priority
                    </span>
                    <span class="detail-date-txt">📅 {{ selectedRequest.dateDisplay }}</span>
                  </div>

                  <h2 class="detail-heading">{{ selectedRequest.title }}</h2>
                  
                  <div class="detail-meta-pills">
                    <span class="meta-pill">📁 Project: <strong>{{ selectedRequest.project }}</strong></span>
                    <span class="meta-pill">👤 Client: <strong>{{ selectedRequest.client }}</strong></span>
                    <span class="meta-pill">✍️ Logged by: <strong>{{ selectedRequest.requestedBy }}</strong></span>
                  </div>
                </div>

                <div class="detail-actions-row">
                  <button class="btn-tool-secondary" @click="copyDirectives">
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                    </svg>
                    <span>Copy Directives</span>
                  </button>

                  <button class="btn-tool-primary" @click="goToCabinets(selectedRequest.project_id)">
                    <span>Open Project Folder →</span>
                  </button>
                </div>
              </div>

              <!-- Main Memo Content & Directives -->
              <div class="detail-section-block">
                <div class="section-title-line">
                  <span class="section-icon">📝</span>
                  <h4 class="section-title">Client Feedback Summary</h4>
                </div>
                <div class="memo-summary-box">
                  <p>{{ selectedRequest.summary }}</p>
                </div>
              </div>

              <div class="detail-section-block">
                <div class="section-title-line">
                  <span class="section-icon">📋</span>
                  <h4 class="section-title">Action Directives for Team</h4>
                </div>

                <div class="directives-list-wrap">
                  <div 
                    v-for="(instruction, idx) in selectedRequest.instructions" 
                    :key="idx" 
                    class="directive-item-row"
                  >
                    <span class="directive-num">{{ idx + 1 }}</span>
                    <p class="directive-txt">{{ instruction }}</p>
                  </div>
                </div>
              </div>

              <!-- Attachments if any -->
              <div v-if="selectedRequest.attachments && selectedRequest.attachments.length > 0" class="detail-section-block">
                <div class="section-title-line">
                  <span class="section-icon">📎</span>
                  <h4 class="section-title">Associated Asset Files</h4>
                </div>

                <div class="attachments-grid">
                  <div v-for="file in selectedRequest.attachments" :key="file.name" class="attachment-item-card">
                    <span class="att-ico">📄</span>
                    <div class="att-meta">
                      <strong class="att-name">{{ file.name }}</strong>
                      <span class="att-size">{{ file.size }}</span>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Activity Stepper -->
              <div class="detail-section-block">
                <div class="section-title-line">
                  <span class="section-icon">⏱️</span>
                  <h4 class="section-title">Audit Trail & Timeline</h4>
                </div>

                <div class="activity-timeline-clean">
                  <div 
                    v-for="(item, index) in selectedRequest.timeline" 
                    :key="index" 
                    class="timeline-item-clean"
                  >
                    <div class="timeline-bullet-clean"></div>
                    <div class="timeline-item-content">
                      <strong class="item-lbl">{{ item.label }}</strong>
                      <span class="item-time">{{ item.date }} ({{ item.time }})</span>
                    </div>
                  </div>
                </div>
              </div>

            </div>

            <!-- Empty Detail State -->
            <div v-else class="empty-detail-state">
              <div class="empty-ico">🗂️</div>
              <h4>No memo selected</h4>
              <p>Select a client revision memo from the tray on the left to review its directives and audit trail.</p>
            </div>
          </div>

        </div>
      </template>

      <!-- ================= LOG CLIENT MEMO MODAL ================= -->
      <div v-if="showCreateModal" class="modal-overlay" @click.self="showCreateModal = false">
        <div class="modal-card">
          <div class="modal-header">
            <div class="modal-title-wrap">
              <div class="modal-memo-ico">📝</div>
              <div>
                <h3 class="modal-heading">Log Client Revision Memo</h3>
                <p class="modal-sub">Record client feedback & update project workflow</p>
              </div>
            </div>
            <button class="modal-close-btn" @click="showCreateModal = false">✕</button>
          </div>

          <div class="modal-body">
            <!-- Project Picker -->
            <div class="modal-form-group">
              <label class="form-lbl">Select Project: <span class="req">*</span></label>
              <select 
                v-model="newRequestForm.project_id" 
                class="modal-select"
                @change="handleProjectChange"
              >
                <option value="" disabled>-- Choose Project --</option>
                <option v-for="p in projectsList" :key="p.project_id" :value="p.project_id">
                  {{ p.project_name }} ({{ p.client_name || 'Client' }})
                </option>
              </select>
            </div>

            <!-- Asset Picker (Optional) -->
            <div class="modal-form-group">
              <label class="form-lbl">Target Asset (Optional):</label>
              <select 
                v-model="newRequestForm.asset_id" 
                class="modal-select"
                :disabled="!newRequestForm.project_id"
              >
                <option value="">-- General Project-Level Feedback --</option>
                <option v-for="a in assetsList" :key="a.asset_id" :value="a.asset_id">
                  {{ a.asset_name }}
                </option>
              </select>
              <span class="form-hint">Leave blank to log directives applicable to the entire project case.</span>
            </div>

            <!-- Priority -->
            <div class="modal-form-group">
              <label class="form-lbl">Priority Level:</label>
              <select v-model="newRequestForm.priority" class="modal-select">
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>

            <!-- Feedback Memo -->
            <div class="modal-form-group">
              <label class="form-lbl">Client Feedback / Instructions: <span class="req">*</span></label>
              <textarea 
                v-model="newRequestForm.feedback" 
                rows="4" 
                class="modal-textarea"
                placeholder="Write the client's revision directives or comments clearly..."
              ></textarea>
            </div>
          </div>

          <div class="modal-footer">
            <button class="btn-modal-cancel" :disabled="submitLoading" @click="showCreateModal = false">
              Cancel
            </button>
            <button 
              class="btn-modal-confirm" 
              :disabled="submitLoading || !newRequestForm.project_id || !newRequestForm.feedback.trim()"
              @click="submitRevisionRequest"
            >
              <span v-if="submitLoading">Filing Memo...</span>
              <span v-else>File Revision Memo</span>
            </button>
          </div>
        </div>
      </div>

    </div>
  </DashboardLayout>
</template>

<style scoped>
.revision-hub-page {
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

/* Empty State */
.empty-desk-card {
  background: #ffffff;
  border: 1px dashed #e2e8f0;
  border-radius: 16px;
  padding: 60px 24px;
  text-align: center;
}

.empty-ico {
  font-size: 36px;
  margin-bottom: 10px;
}

.empty-desk-card h3 {
  margin: 0 0 6px;
  font-size: 17px;
  font-weight: 800;
  color: #0f172a;
}

.empty-desk-card p {
  margin: 0 0 18px;
  font-size: 12.5px;
  color: #64748b;
}

.btn-sm-empty {
  font-size: 12px;
}

/* ================= 2-COLUMN SPLIT GRID ================= */
.revision-split-grid {
  display: grid;
  grid-template-columns: 380px minmax(0, 1fr);
  gap: 20px;
  align-items: start;
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
}

/* ================= LEFT COLUMN: MEMOS TRAY ================= */
.memos-list-panel {
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 14px;
  padding: 18px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.01);
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.panel-header-simple {
  display: flex;
  justify-content: space-between;
  align-items: center;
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

.panel-heading-md {
  font-size: 15px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}

.count-badge-neutral {
  background: #f1f5f9;
  color: #475569;
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 12px;
}

/* Toolbar */
.list-toolbar {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.search-input-wrap {
  position: relative;
  width: 100%;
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
  padding: 7px 10px 7px 30px;
  font-size: 12px;
  color: #1e293b;
  outline: none;
  box-sizing: border-box;
  font-family: inherit;
}

.desk-search-field:focus {
  border-color: #0152cc;
  background: #ffffff;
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
  font-family: inherit;
}

/* Memos Scrollable Tray */
.memos-scrollable-tray {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: calc(100vh - 340px);
  overflow-y: auto;
  padding-right: 2px;
}

.memo-item-card {
  background: #f8fafc;
  border: 1px solid #f1f5f9;
  border-radius: 11px;
  padding: 14px;
  cursor: pointer;
  transition: all 0.15s ease;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.memo-item-card:hover {
  background: #ffffff;
  border-color: #cbd5e1;
  transform: translateY(-1px);
}

.memo-item-card.active {
  background: #ffffff;
  border-color: #0152cc;
  box-shadow: 0 2px 10px rgba(1, 82, 204, 0.08);
}

.memo-card-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.memo-id-chip {
  font-size: 10px;
  font-weight: 700;
  color: #0152cc;
  background: #eff6ff;
  padding: 1px 6px;
  border-radius: 4px;
}

.memo-time {
  font-size: 10.5px;
  color: #94a3b8;
}

.memo-title {
  margin: 0;
  font-size: 13px;
  font-weight: 800;
  color: #0f172a;
}

.memo-project-line {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  color: #64748b;
}

.proj-name {
  color: #1e293b;
  font-weight: 600;
}

.dot-sep {
  color: #cbd5e1;
}

.memo-snippet {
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

.memo-card-bottom {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
}

.priority-pill {
  font-size: 9.5px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 4px;
  text-transform: uppercase;
}

.priority-pill.urgent, .priority-pill.high {
  background: #fef2f2;
  color: #b91c1c;
}

.priority-pill.medium {
  background: #fffbeb;
  color: #b45309;
}

.priority-pill.low {
  background: #f1f5f9;
  color: #475569;
}

.status-pill-revision {
  font-size: 9.5px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 4px;
  background: #eff6ff;
  color: #0152cc;
}

/* ================= RIGHT COLUMN: DETAIL PANEL ================= */
.memo-detail-panel {
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 14px;
  padding: 24px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.01);
  min-height: 500px;
}

.detail-container {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.detail-top-card {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  padding-bottom: 18px;
  border-bottom: 1px solid #f1f5f9;
  flex-wrap: wrap;
}

.detail-title-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.id-priority-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.detail-id-badge {
  font-size: 11px;
  font-weight: 800;
  color: #0152cc;
  background: #eff6ff;
  padding: 2px 8px;
  border-radius: 5px;
}

.detail-date-txt {
  font-size: 11.5px;
  color: #64748b;
  font-weight: 600;
}

.detail-heading {
  margin: 0;
  font-size: 20px;
  font-weight: 800;
  color: #0f172a;
}

.detail-meta-pills {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 2px;
}

.meta-pill {
  font-size: 11.5px;
  color: #475569;
  background: #f8fafc;
  border: 1px solid #eef2f6;
  padding: 3px 9px;
  border-radius: 6px;
}

.detail-actions-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  flex-wrap: wrap;
}

.btn-tool-secondary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  padding: 7px 12px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 700;
  color: #334155;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.15s ease;
}

.btn-tool-secondary:hover {
  background: #f8fafc;
  color: #0152cc;
}

.btn-tool-primary {
  display: inline-flex;
  align-items: center;
  background: #0152cc;
  color: #ffffff;
  border: none;
  padding: 7px 14px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.15s ease;
}

.btn-tool-primary:hover {
  background: #0043aa;
}

/* Sections */
.detail-section-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.section-title-line {
  display: flex;
  align-items: center;
  gap: 8px;
}

.section-icon {
  font-size: 14px;
}

.section-title {
  margin: 0;
  font-size: 13.5px;
  font-weight: 800;
  color: #0f172a;
}

.memo-summary-box {
  background: #f8fafc;
  border: 1px solid #eef2f6;
  border-left: 3.5px solid #0152cc;
  border-radius: 10px;
  padding: 14px 16px;
}

.memo-summary-box p {
  margin: 0;
  font-size: 13px;
  color: #334155;
  line-height: 1.5;
}

/* Directives */
.directives-list-wrap {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.directive-item-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  background: #f8fafc;
  border: 1px solid #f1f5f9;
  padding: 12px 14px;
  border-radius: 10px;
}

.directive-num {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: #e2e8f0;
  color: #0f172a;
  font-size: 11px;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 1px;
}

.directive-txt {
  margin: 0;
  font-size: 12.5px;
  color: #334155;
  line-height: 1.45;
}

/* Attachments */
.attachments-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 10px;
}

.attachment-item-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
}

.att-ico {
  font-size: 18px;
}

.att-meta {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.att-name {
  font-size: 12px;
  color: #0f172a;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.att-size {
  font-size: 10.5px;
  color: #94a3b8;
}

/* Clean Timeline */
.activity-timeline-clean {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-left: 6px;
  border-left: 2px solid #eef2f6;
  margin-left: 8px;
}

.timeline-item-clean {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  position: relative;
}

.timeline-bullet-clean {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #64748b;
  margin-left: -11px;
  margin-top: 4px;
}

.timeline-item-content {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.item-lbl {
  font-size: 12px;
  color: #1e293b;
}

.item-time {
  font-size: 10.5px;
  color: #94a3b8;
}

/* Empty detail */
.empty-detail-state {
  padding: 80px 20px;
  text-align: center;
  color: #64748b;
}

.empty-detail-state h4 {
  margin: 8px 0 4px;
  font-size: 16px;
  color: #0f172a;
  font-weight: 700;
}

.empty-detail-state p {
  margin: 0;
  font-size: 12.5px;
  max-width: 360px;
  margin-left: auto;
  margin-right: auto;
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
  max-width: 500px;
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

.modal-memo-ico {
  width: 36px;
  height: 36px;
  background: #eff6ff;
  color: #0152cc;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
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

.req {
  color: #ef4444;
}

.modal-select {
  width: 100%;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 8px 12px;
  font-size: 12.5px;
  font-family: inherit;
  outline: none;
  background: #ffffff;
  box-sizing: border-box;
}

.modal-select:focus {
  border-color: #0152cc;
}

.modal-textarea {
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

.modal-textarea:focus {
  border-color: #0152cc;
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
  background: #0152cc;
  border: none;
  padding: 8px 16px;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 700;
  color: #ffffff;
  cursor: pointer;
  font-family: inherit;
  box-shadow: 0 2px 6px rgba(1, 82, 204, 0.2);
}

.btn-modal-confirm:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.btn-modal-confirm:hover:not(:disabled) {
  background: #0043aa;
}

/* ================= RESPONSIVE BREAKPOINTS ================= */
@media (max-width: 1100px) {
  .revision-split-grid {
    grid-template-columns: 1fr;
  }
  .desk-stats-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 768px) {
  .revision-hub-page {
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
}

@media (max-width: 480px) {
  .desk-stats-grid {
    grid-template-columns: 1fr;
  }
}
</style>
