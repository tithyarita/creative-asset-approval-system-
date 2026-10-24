<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import ProjectGantt from '../../components/ProjectGantt.vue'
import CreativeTaskModal from './components/CreativeTaskModal.vue'
import CreativeProjectFormModal from './components/CreativeProjectFormModal.vue'
import Breadcrumbs from '../../components/common/Breadcrumbs.vue'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/auth'
import { useCreativeStore } from '../../stores/creative'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const creativeStore = useCreativeStore()

// State
const projectId = computed(() => route.params.projectId)
const project = ref(null)
const loading = ref(true)

const breadcrumbs = computed(() => [
  { 
    label: 'Project Management', 
    to: route.path.startsWith('/admin') ? '/admin/projects' : '/creativelead/projects' 
  },
  { label: project.value?.name || project.value?.project_name || 'Project Details' }
])
const taskViewMode = ref('list')
const taskSearch = ref('')
const taskStatusFilter = ref('All')

// Modal states
const showTaskModal = ref(false)
const editingTask = ref(null)
const showEditProjectModal = ref(false)
const showProjectDiscussionModal = ref(false)

// Asset comments state
const expandedAssetId = ref(null)
const showAssetCommentModal = ref(false)
const commentingAsset = ref(null)
const newAssetComment = ref('')
const assetCommentLoading = ref(false)

// Project discussion comments state
const newProjectComment = ref('')
const projectCommentLoading = ref(false)
const modalDiscussionComment = ref('')
const modalCommentLoading = ref(false)
const modalChatFeedRef = ref(null)
const modalTextareaRef = ref(null)

// Image Lightbox Preview
const previewImageUrl = ref(null)

// Derived status from assets
function formatAssetStatusLabel(status) {
  const map = {
    'Pending': 'Waiting for Feedback',
    'Draft': 'Waiting for Feedback',
    'Revision': 'Needs Revision',
    'Approved': 'Approved',
    'In Progress': 'In Progress',
  }
  return map[status] || status || 'Waiting for Feedback'
}

const derivedProjectStatus = computed(() => {
  if (!creativeStore.activeProjectAssets || creativeStore.activeProjectAssets.length === 0) {
    return { label: project.value?.status || 'Pending', class: getStatusClass(project.value?.status || 'Pending') }
  }
  const statuses = creativeStore.activeProjectAssets.map(a => a.status)
  const allApproved = statuses.every(s => s === 'Approved')
  const anyRevision = statuses.some(s => s === 'Revision')
  const anyPending = statuses.some(s => s === 'Pending' || s === 'Draft')
  
  if (project.value?.status === 'Completed' || project.value?.clientApproved) {
    return { label: 'Completed', class: 'completed' }
  }
  if (allApproved) return { label: 'Approved', class: 'approved' }
  if (anyRevision) return { label: 'In Progress', class: 'progress' }
  if (anyPending) return { label: 'In Progress', class: 'progress' }
  return { label: project.value?.status || 'Pending', class: getStatusClass(project.value?.status || 'Pending') }
})

// Correlate tasks with active project assets to ensure submitted deliverables show "Waiting for Feedback", not "Approved"
const correlatedTasks = computed(() => {
  const tasks = creativeStore.activeProjectTasks || []
  const assets = creativeStore.activeProjectAssets || []

  return tasks.map(task => {
    const tClean = (task.task_name || '').toLowerCase().trim()
    const matchingAsset = assets.find(a => {
      const aClean = (a.asset_name || a.file_name || '').toLowerCase().trim()
      return (
        aClean === tClean ||
        (tClean && aClean.includes(tClean)) ||
        (aClean && tClean.includes(aClean))
      )
    })

    let resolvedStatus = 'Pending'
    let displayStatus = 'Pending'
    let statusClass = 'planning'

    if (matchingAsset) {
      if (matchingAsset.status === 'Approved') {
        resolvedStatus = 'Approved'
        displayStatus = 'Approved'
        statusClass = 'completed'
      } else if (matchingAsset.status === 'Revision' || matchingAsset.status === 'Revise') {
        resolvedStatus = 'Revise'
        displayStatus = 'Needs Revision'
        statusClass = 'revision'
      } else if (matchingAsset.status === 'In Progress') {
        resolvedStatus = 'In Progress'
        displayStatus = 'In Progress'
        statusClass = 'progress'
      } else if (matchingAsset.status === 'Pending' || matchingAsset.status === 'Draft' || matchingAsset.status === 'Submitted') {
        resolvedStatus = 'Submitted'
        displayStatus = 'Waiting for Feedback'
        statusClass = 'submitted'
      }
    } else {
      if (task.status === 'Approved') {
        resolvedStatus = 'Approved'
        displayStatus = 'Approved'
        statusClass = 'completed'
      } else if (task.status === 'Submitted' || task.status === 'Completed') {
        resolvedStatus = 'Submitted'
        displayStatus = 'Waiting for Feedback'
        statusClass = 'submitted'
      } else if (task.status === 'In Progress') {
        resolvedStatus = 'In Progress'
        displayStatus = 'In Progress'
        statusClass = 'progress'
      } else if (task.status === 'Revise' || task.status === 'Revision') {
        resolvedStatus = 'Revise'
        displayStatus = 'Needs Revision'
        statusClass = 'revision'
      } else {
        resolvedStatus = 'Pending'
        displayStatus = 'Pending'
        statusClass = 'planning'
      }
    }

    return {
      ...task,
      resolvedStatus,
      displayStatus,
      statusClass,
      matchingAsset: matchingAsset || null
    }
  })
})

// Filtered tasks
const filteredTasks = computed(() => {
  let tasks = correlatedTasks.value
  if (taskStatusFilter.value !== 'All') {
    tasks = tasks.filter(t => {
      if (taskStatusFilter.value === 'Approved') {
        return t.resolvedStatus === 'Approved'
      }
      if (taskStatusFilter.value === 'Submitted' || taskStatusFilter.value === 'Waiting for Feedback') {
        return t.resolvedStatus === 'Submitted'
      }
      if (taskStatusFilter.value === 'In Progress') {
        return t.resolvedStatus === 'In Progress'
      }
      if (taskStatusFilter.value === 'Pending') {
        return t.resolvedStatus === 'Pending'
      }
      return t.resolvedStatus === taskStatusFilter.value
    })
  }
  if (taskSearch.value.trim()) {
    const q = taskSearch.value.toLowerCase()
    tasks = tasks.filter(t => 
      (t.task_name && t.task_name.toLowerCase().includes(q)) ||
      (t.description && t.description.toLowerCase().includes(q)) ||
      (creativeStore.activeTaskDesignersMap[t.task_id] && 
       creativeStore.activeTaskDesignersMap[t.task_id].some(d => d.toLowerCase().includes(q)))
    )
  }
  return tasks
})

function formatTaskStatus(taskOrStatus) {
  if (taskOrStatus && typeof taskOrStatus === 'object' && taskOrStatus.displayStatus) {
    return taskOrStatus.displayStatus
  }
  if (taskOrStatus === 'Completed' || taskOrStatus === 'Submitted') return 'Waiting for Feedback'
  if (taskOrStatus === 'Approved') return 'Approved'
  return taskOrStatus || 'Pending'
}

function getTasksForKanbanCol(col) {
  if (col === 'Approved') {
    return filteredTasks.value.filter(t => t.resolvedStatus === 'Approved')
  }
  if (col === 'Submitted' || col === 'Waiting for Feedback') {
    return filteredTasks.value.filter(t => t.resolvedStatus === 'Submitted')
  }
  if (col === 'Pending') {
    return filteredTasks.value.filter(t => t.resolvedStatus === 'Pending')
  }
  if (col === 'In Progress') {
    return filteredTasks.value.filter(t => t.resolvedStatus === 'In Progress')
  }
  return filteredTasks.value.filter(t => t.resolvedStatus === col)
}

// Task stats
const taskStats = computed(() => {
  const all = correlatedTasks.value
  const total = all.length
  const completed = all.filter(t => t.resolvedStatus === 'Approved').length
  const inProgress = all.filter(t => t.resolvedStatus === 'In Progress').length
  const submitted = all.filter(t => t.resolvedStatus === 'Submitted').length
  const pending = all.filter(t => t.resolvedStatus === 'Pending').length
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0
  return { total, completed, inProgress, submitted, pending, percent }
})

// Asset stats
const assetStats = computed(() => {
  const all = creativeStore.activeProjectAssets || []
  const total = all.length
  const approved = all.filter(a => a.status === 'Approved').length
  const revision = all.filter(a => a.status === 'Revision').length
  const pending = all.filter(a => a.status === 'Pending' || a.status === 'Draft').length
  return { total, approved, revision, pending }
})

// Helper methods
function getStatusClass(status) {
  const map = {
    'Pending': 'planning',
    'Planning': 'planning',
    'In Progress': 'progress',
    'Review Required': 'review',
    'Urgent Attention': 'urgent',
    'Approved': 'completed',
    'Completed': 'completed',
  }
  return map[status] || 'planning'
}

function getStatusColor(status) {
  const map = {
    'Pending': '#f59e0b',
    'Planning': '#f59e0b',
    'In Progress': '#3b82f6',
    'Review Required': '#d97706',
    'Urgent Attention': '#dc2626',
    'Approved': '#8b5cf6',
    'Completed': '#10b981',
  }
  return map[status] || '#f59e0b'
}

function getTaskStatusClass(status) {
  const map = {
    'Pending': 'planning',
    'In Progress': 'progress',
    'Submitted': 'submitted',
    'Completed': 'submitted',
    'Approved': 'completed',
    'Approval': 'completed',
    'Revise': 'revision',
    'Revision': 'revision',
  }
  return map[status] || 'planning'
}

function formatDate(dateStr) {
  if (!dateStr) return 'N/A'
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric'
  })
}

function formatDateFull(dateStr) {
  if (!dateStr) return 'N/A'
  return new Date(dateStr).toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric'
  })
}

function formatDateTime(dateStr) {
  if (!dateStr) return 'N/A'
  return new Date(dateStr).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  })
}

function isImage(url) {
  return url && /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(url)
}

function isVideo(url) {
  return url && /\.(mp4|webm|ogg|mov|avi)$/i.test(url)
}

function getFileName(url) {
  if (!url) return ''
  return url.split('/').pop()
}

function getFileIcon(url) {
  if (isImage(url)) return '🖼️'
  if (isVideo(url)) return '🎬'
  return '📄'
}

function getFileIconForType(fileType) {
  if (!fileType) return '📄'
  if (fileType.startsWith('image/')) return '🖼️'
  if (fileType.startsWith('video/')) return '🎬'
  if (fileType.startsWith('audio/')) return '🎵'
  if (fileType.includes('pdf')) return '📕'
  if (fileType.includes('zip') || fileType.includes('rar')) return '📦'
  return '📄'
}

function getStatusClassFromAssets(status) {
  const map = {
    'Approved': 'completed',
    'Pending': 'review',
    'Revision': 'urgent',
    'Draft': 'planning',
  }
  return map[status] || 'planning'
}

function goBack() {
  if (route.path.startsWith('/admin')) {
    router.push({ name: 'admin-projects' })
  } else {
    router.push({ name: 'creativelead-projects' })
  }
}

function viewAssetDetail(asset) {
  if (route.path.startsWith('/admin')) {
    router.push({ name: 'admin-asset-detail', params: { assetId: asset.asset_id } })
  } else {
    router.push({ name: 'creativelead-asset-detail', params: { assetId: asset.asset_id } })
  }
}

function openFileInNewTab(url) {
  window.open(url, '_blank')
}

// Fetch project details
async function fetchProjectData() {
  const pId = projectId.value
  if (!pId) {
    goBack()
    return
  }

  // Only show full loading spinner if initial project load has not completed
  if (!project.value) {
    loading.value = true
  }
  try {
    const { data: pData, error: pError } = await supabase
      .from('projects')
      .select('*')
      .eq('project_id', pId)
      .single()

    if (pError || !pData) {
      console.error('Project not found:', pError)
      goBack()
      return
    }

    let filesArr = []
    if (pData.projects_file) {
      try {
        filesArr = typeof pData.projects_file === 'string' ? JSON.parse(pData.projects_file) : pData.projects_file
      } catch (e) {
        filesArr = [pData.projects_file]
      }
    }

    project.value = {
      id: pData.project_id,
      project_id: pData.project_id,
      name: pData.project_name,
      client: pData.client_name,
      description: pData.description || '',
      manager: pData.manager_lead_name || 'Unassigned',
      designer: pData.designer_name || '',
      status: pData.status || 'Pending',
      startDate: pData.start_date,
      progress: pData.status === 'Completed' ? 100 : (pData.status === 'Approved' ? 80 : (pData.status === 'In Progress' ? 50 : 20)),
      statusClass: getStatusClass(pData.status),
      barColor: getStatusColor(pData.status),
      projects_files: filesArr,
      raw: pData
    }

    const userId = authStore.user?.id
    await creativeStore.fetchProjectTasks(pId)
    await creativeStore.fetchProjectAssets(pId, userId)
    await creativeStore.fetchProjectComments(pId)
    await creativeStore.fetchUsers()
    await creativeStore.fetchDesigners()
  } catch (err) {
    console.error('fetchProjectData error:', err)
  } finally {
    loading.value = false
  }
}

// Lightweight updater for project row changes without re-fetching all tasks/assets
async function fetchProjectDetailsOnly() {
  const pId = projectId.value
  if (!pId) return
  try {
    const { data: pData, error: pError } = await supabase
      .from('projects')
      .select('*')
      .eq('project_id', pId)
      .single()

    if (!pError && pData) {
      let filesArr = []
      if (pData.projects_file) {
        try {
          filesArr = typeof pData.projects_file === 'string' ? JSON.parse(pData.projects_file) : pData.projects_file
        } catch (e) {
          filesArr = [pData.projects_file]
        }
      }

      project.value = {
        id: pData.project_id,
        project_id: pData.project_id,
        name: pData.project_name,
        client: pData.client_name,
        description: pData.description || '',
        manager: pData.manager_lead_name || 'Unassigned',
        designer: pData.designer_name || '',
        status: pData.status || 'Pending',
        startDate: pData.start_date,
        progress: pData.status === 'Completed' ? 100 : (pData.status === 'Approved' ? 80 : (pData.status === 'In Progress' ? 50 : 20)),
        statusClass: getStatusClass(pData.status),
        barColor: getStatusColor(pData.status),
        projects_files: filesArr,
        raw: pData
      }
    }
  } catch (err) {
    console.error('fetchProjectDetailsOnly error:', err)
  }
}

// Task Handlers
function openCreateTaskModal() {
  editingTask.value = null
  showTaskModal.value = true
}

function openEditTaskModal(task) {
  editingTask.value = task
  showTaskModal.value = true
}

async function updateTaskStatus(task, newStatus) {
  try {
    const pId = projectId.value
    const userId = authStore.user?.id
    await creativeStore.updateTaskStatus(task, newStatus, pId, userId)
  } catch (err) {
    alert('Failed to update task status: ' + (err.message || err))
  }
}

function handleTaskDragStart(e, task) {
  e.dataTransfer.setData('text/plain', JSON.stringify({ task_id: task.task_id }))
  e.dataTransfer.effectAllowed = 'move'
}

async function handleTaskDrop(e, columnStatus) {
  e.preventDefault()
  try {
    const dataStr = e.dataTransfer.getData('text/plain')
    if (!dataStr) return
    const { task_id } = JSON.parse(dataStr)
    const task = creativeStore.activeProjectTasks.find(t => t.task_id === task_id)
    if (task && task.status !== columnStatus) {
      await updateTaskStatus(task, columnStatus)
    }
  } catch (err) {
    console.error('handleTaskDrop error', err)
  }
}

async function handleTaskDatesUpdate({ task_id, start_date, due_date }) {
  try {
    const pId = projectId.value
    const userId = authStore.user?.id
    const task = creativeStore.activeProjectTasks.find(t => t.task_id === task_id)
    if (task) {
      const payload = {
        task_name: task.task_name,
        description: task.description,
        status: task.status,
        start_date,
        due_date
      }
      await creativeStore.saveTask(pId, task_id, payload, undefined, userId)
    }
  } catch (err) {
    console.error('handleTaskDatesUpdate error', err)
  }
}

async function deleteTask(task) {
  const ok = confirm(`Delete task "${task.task_name}"? This cannot be undone.`)
  if (!ok) return
  try {
    await creativeStore.deleteTask(task.task_id, task.project_id)
  } catch (err) {
    alert('Failed to delete task: ' + (err.message || err))
  }
}

function onTaskSaved() {
  creativeStore.fetchProjectTasks(projectId.value)
}

function onProjectSaved() {
  fetchProjectData()
}

// Asset Comments Handlers
function toggleAssetComments(asset) {
  if (expandedAssetId.value === asset.asset_id) {
    expandedAssetId.value = null
  } else {
    expandedAssetId.value = asset.asset_id
  }
}

function openAssetCommentModal(asset) {
  if (project.value?.status === 'Completed') return
  commentingAsset.value = asset
  newAssetComment.value = ''
  showAssetCommentModal.value = true
}

async function submitAssetComment() {
  if (project.value?.status === 'Completed') return
  if (!newAssetComment.value.trim() || !commentingAsset.value) {
    alert('Please enter a comment.')
    return
  }
  assetCommentLoading.value = true
  try {
    const userId = authStore.user?.id
    const pId = projectId.value
    await creativeStore.submitAssetComment(commentingAsset.value.asset_id, pId, newAssetComment.value, userId)
    showAssetCommentModal.value = false
    newAssetComment.value = ''
    commentingAsset.value = null
  } catch (err) {
    alert('Failed to submit comment: ' + (err.message || err))
  } finally {
    assetCommentLoading.value = false
  }
}

async function deleteAssetComment(commentId, assetId) {
  if (project.value?.status === 'Completed') return
  try {
    const userId = authStore.user?.id
    const pId = projectId.value
    await creativeStore.deleteAssetComment(commentId, assetId, pId, userId)
  } catch (err) {
    alert('Failed to delete comment: ' + (err.message || err))
  }
}

// Project Discussion Modal Handlers
function openProjectDiscussionModal() {
  showProjectDiscussionModal.value = true
  nextTick(() => {
    scrollChatToBottom()
    if (modalTextareaRef.value) {
      modalTextareaRef.value.focus()
    }
  })
}

function scrollChatToBottom() {
  if (modalChatFeedRef.value) {
    modalChatFeedRef.value.scrollTop = modalChatFeedRef.value.scrollHeight
  }
}

async function submitModalComment() {
  if (!modalDiscussionComment.value.trim()) return
  modalCommentLoading.value = true
  try {
    const userId = authStore.user?.id
    const pId = projectId.value
    await creativeStore.submitProjectComment(pId, modalDiscussionComment.value, userId)
    modalDiscussionComment.value = ''
    nextTick(() => {
      scrollChatToBottom()
    })
  } catch (err) {
    alert('Failed to submit comment: ' + (err.message || err))
  } finally {
    modalCommentLoading.value = false
  }
}

function handleModalCommentKeydown(e) {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
    e.preventDefault()
    submitModalComment()
  }
}

// Sidebar Project Comments Handlers
async function submitProjectComment() {
  if (!newProjectComment.value.trim()) return
  projectCommentLoading.value = true
  try {
    const userId = authStore.user?.id
    const pId = projectId.value
    await creativeStore.submitProjectComment(pId, newProjectComment.value, userId)
    newProjectComment.value = ''
  } catch (err) {
    alert('Failed to submit comment: ' + (err.message || err))
  } finally {
    projectCommentLoading.value = false
  }
}

function handleCommentKeydown(e) {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
    e.preventDefault()
    submitProjectComment()
  }
}

async function deleteProjectComment(commentId) {
  try {
    const pId = projectId.value
    await creativeStore.deleteProjectComment(commentId, pId)
  } catch (err) {
    alert('Failed to delete comment: ' + (err.message || err))
  }
}

// Realtime subscriptions
let realtimeSubscription = null

onMounted(() => {
  fetchProjectData()

  // Realtime updates for this project
  const pId = projectId.value
  if (pId) {
    realtimeSubscription = supabase
      .channel(`creative-project-detail-${pId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projects', filter: `project_id=eq.${pId}` }, () => {
        fetchProjectDetailsOnly()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_tasks', filter: `project_id=eq.${pId}` }, () => {
        creativeStore.fetchProjectTasks(pId)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_assignments' }, () => {
        creativeStore.fetchProjectTasks(pId)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'assets', filter: `project_id=eq.${pId}` }, () => {
        creativeStore.fetchProjectAssets(pId, authStore.user?.id)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'comments', filter: `project_id=eq.${pId}` }, () => {
        creativeStore.fetchProjectComments(pId)
        nextTick(() => scrollChatToBottom())
      })
      .subscribe()
  }
})

onBeforeUnmount(() => {
  if (realtimeSubscription) {
    supabase.removeChannel(realtimeSubscription)
  }
})

watch(() => route.params.projectId, (newId) => {
  if (newId) {
    fetchProjectData()
  }
})
</script>

<template>
  <DashboardLayout>
    <div class="project-detail-page">

      <!-- Loading State -->
      <div v-if="loading" class="loading-container">
        <div class="loading-spinner"></div>
        <p class="loading-text">Loading project workspace...</p>
      </div>

      <template v-else-if="project">
        <!-- Top Navigation / Breadcrumb Header -->
        <div class="page-top-nav">
          <Breadcrumbs :items="breadcrumbs" />

          <div class="header-action-buttons">
            <button class="btn-secondary-action" @click="openProjectDiscussionModal" title="Open Discussion Pop-up">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
              <span>Discussion ({{ creativeStore.activeProjectComments.length }})</span>
            </button>
            <button class="btn-secondary-action" @click="showEditProjectModal = true">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              <span>Edit Project</span>
            </button>
            <button class="btn-primary-action" @click="openCreateTaskModal">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
              <span>Add Task</span>
            </button>
          </div>
        </div>

        <!-- Project Hero Card Banner -->
        <div class="project-hero-card">
          <div class="hero-main-row">
            <div class="hero-left-info">
              <div class="hero-tag-row">
                <span class="pill-badge-status" :class="project.statusClass">{{ project.status }}</span>
                <span class="pill-badge-status" :class="derivedProjectStatus.class" title="Auto-derived status based on assets">
                  ⚡ Assets: {{ derivedProjectStatus.label }}
                </span>
                <span v-if="project.clientApproved" class="client-approved-badge">
                  ✓ Client Approved
                </span>
              </div>
              <h1 class="hero-project-title">{{ project.name }}</h1>
              <p class="hero-client-subtitle">
                Client: <strong>{{ project.client }}</strong>
                <span v-if="project.startDate" class="date-sep">· Started {{ formatDate(project.startDate) }}</span>
                <span v-if="project.raw?.completed_date" class="date-sep">· Completed {{ formatDate(project.raw.completed_date) }}</span>
              </p>
            </div>

            <!-- Progress Dial / Widget -->
            <div class="hero-progress-widget">
              <div class="progress-meta-text">
                <span class="progress-lbl">Project Completion</span>
                <span class="progress-pct" :style="{ color: project.barColor }">
                  {{ taskStats.total > 0 ? taskStats.percent : project.progress }}%
                </span>
              </div>
              <div class="progress-bar-track">
                <div 
                  class="progress-bar-fill" 
                  :style="{ 
                    width: (taskStats.total > 0 ? taskStats.percent : project.progress) + '%', 
                    backgroundColor: project.barColor 
                  }"
                ></div>
              </div>
              <span class="progress-sub-caption">
                {{ taskStats.completed }} of {{ taskStats.total }} tasks completed
              </span>
            </div>
          </div>
        </div>

        <!-- Key Metrics Cards Row -->
        <div class="project-metrics-grid">
          <!-- Tasks metric -->
          <div class="stat-card">
            <div class="stat-icon-box blue">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
            </div>
            <div class="stat-content">
              <span class="stat-label">Tasks Defined</span>
              <div class="stat-value-row">
                <span class="stat-number">{{ taskStats.total }}</span>
                <div class="stat-mini-breakdown">
                  <span class="mini-badge comp">{{ taskStats.completed }} done</span>
                  <span class="mini-badge prog">{{ taskStats.inProgress }} active</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Assets metric -->
          <div class="stat-card">
            <div class="stat-icon-box purple">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>
            </div>
            <div class="stat-content">
              <span class="stat-label">Creative Assets</span>
              <div class="stat-value-row">
                <span class="stat-number">{{ assetStats.total }}</span>
                <div class="stat-mini-breakdown">
                  <span class="mini-badge app">{{ assetStats.approved }} approved</span>
                  <span v-if="assetStats.revision > 0" class="mini-badge rev">{{ assetStats.revision }} revisions</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Lead & Supervision -->
          <div class="stat-card">
            <div class="stat-icon-box amber">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
            </div>
            <div class="stat-content">
              <span class="stat-label">Creative Lead</span>
              <div class="stat-value-row">
                <span class="stat-meta-name" :title="project.manager">{{ project.manager || 'Unassigned' }}</span>
              </div>
            </div>
          </div>

          <!-- Discussions / Comments (CLICKABLE STAT CARD) -->
          <div 
            class="stat-card stat-card-interactive" 
            @click="openProjectDiscussionModal"
            title="Click to view & add comments in full discussion pop-up"
          >
            <div class="stat-icon-box emerald">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
            </div>
            <div class="stat-content">
              <div class="stat-label-interactive-row">
                <span class="stat-label">Project Discussion</span>
                <span class="open-discussion-badge">Open 💬</span>
              </div>
              <div class="stat-value-row">
                <span class="stat-number">{{ creativeStore.activeProjectComments.length }}</span>
                <span class="stat-sub-caption-inline">messages exchanged</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Main Content 2-Column Grid -->
        <div class="project-workspace-grid">

          <!-- Left / Main Column (Tasks & Assets) -->
          <div class="workspace-main-column">

            <!-- ================= TASKS HUB ================= -->
            <div class="content-panel-card">
              <div class="panel-header">
                <div class="panel-title-area">
                  <div class="panel-title-with-badge">
                    <h2 class="panel-title">Project Tasks</h2>
                    <span class="panel-count-badge">{{ creativeStore.activeProjectTasks.length }}</span>
                  </div>
                  <p class="panel-subtitle">Manage assignments, track milestones, and update progress</p>
                </div>

                <div class="panel-header-controls">
                  <!-- Segmented View Mode Toggle -->
                  <div class="segmented-control">
                    <button 
                      type="button" 
                      class="segment-btn" 
                      :class="{ active: taskViewMode === 'list' }"
                      @click="taskViewMode = 'list'"
                    >
                      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>
                      <span>List</span>
                    </button>
                    <button 
                      type="button" 
                      class="segment-btn" 
                      :class="{ active: taskViewMode === 'kanban' }"
                      @click="taskViewMode = 'kanban'"
                    >
                      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="5" height="18" rx="1"/><rect x="10" y="3" width="5" height="12" rx="1"/><rect x="17" y="3" width="5" height="15" rx="1"/></svg>
                      <span>Kanban</span>
                    </button>
                    <button 
                      type="button" 
                      class="segment-btn" 
                      :class="{ active: taskViewMode === 'timeline' }"
                      @click="taskViewMode = 'timeline'"
                    >
                      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                      <span>Timeline</span>
                    </button>
                  </div>

                  <button class="btn-sm-primary" @click="openCreateTaskModal">
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                    <span>New Task</span>
                  </button>
                </div>
              </div>

              <!-- Filter / Search toolbar (for List & Kanban) -->
              <div v-if="taskViewMode !== 'timeline'" class="task-filter-toolbar">
                <div class="task-search-box">
                  <svg viewBox="0 0 24 24" width="14" height="14" class="search-ico"><circle cx="11" cy="11" r="8" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M21 21L16.65 16.65" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
                  <input 
                    id="taskSearchInput"
                    name="taskSearch"
                    v-model="taskSearch" 
                    type="text" 
                    placeholder="Search tasks or designers..." 
                    class="task-search-input" 
                  />
                </div>

                <div class="task-filter-pills">
                  <button 
                    v-for="status in ['All', 'Pending', 'In Progress', 'Submitted', 'Approved']" 
                    :key="status"
                    class="filter-pill-btn"
                    :class="{ active: taskStatusFilter === status }"
                    @click="taskStatusFilter = status"
                  >
                    {{ status === 'Submitted' ? 'Waiting for Feedback' : status }}
                  </button>
                </div>
              </div>

              <!-- Loading & Empty States -->
              <div v-if="creativeStore.tasksLoading" class="panel-loading-state">
                <div class="mini-spinner"></div>
                <span>Loading project tasks...</span>
              </div>

              <div v-else-if="creativeStore.activeProjectTasks.length === 0" class="panel-empty-state">
                <div class="empty-icon-wrap">📋</div>
                <h4 class="empty-title">No tasks defined yet</h4>
                <p class="empty-desc">Create tasks, assign designers, and set target due dates to keep the team aligned.</p>
                <button class="btn-sm-primary" @click="openCreateTaskModal">
                  + Create First Task
                </button>
              </div>

              <div v-else>
                <!-- 1. LIST VIEW -->
                <div v-if="taskViewMode === 'list'" class="tasks-list-container">
                  <div v-if="filteredTasks.length === 0" class="empty-filter-results">
                    No tasks match your search or filter.
                  </div>

                  <div 
                    v-for="task in filteredTasks" 
                    :key="task.task_id" 
                    class="task-row-card"
                  >
                    <div class="task-row-left">
                      <span class="status-indicator-dot" :class="task.statusClass || getTaskStatusClass(task.status)"></span>
                      <div class="task-main-info">
                        <div class="task-header-line">
                          <h4 class="task-title-text">{{ task.task_name }}</h4>
                          <span class="task-status-pill" :class="task.statusClass || getTaskStatusClass(task.status)">{{ task.displayStatus || formatTaskStatus(task) }}</span>
                        </div>
                        <p v-if="task.description" class="task-description-text">{{ task.description }}</p>
                        
                        <div class="task-footer-meta">
                          <div class="task-dates-group">
                            <span v-if="task.start_date" class="date-chip">Start: {{ formatDate(task.start_date) }}</span>
                            <span v-if="task.due_date" class="date-chip due" :class="{ 'is-overdue': new Date(task.due_date) < new Date() && task.status !== 'Completed' && task.status !== 'Submitted' }">
                              📅 Due: {{ formatDate(task.due_date) }}
                            </span>
                          </div>

                          <div class="task-assignees-group">
                            <span class="assignee-label">Assignees:</span>
                            <div v-if="creativeStore.activeTaskDesignersMap[task.task_id] && creativeStore.activeTaskDesignersMap[task.task_id].length > 0" class="assignee-pills">
                              <span 
                                v-for="(name, idx) in creativeStore.activeTaskDesignersMap[task.task_id]" 
                                :key="idx" 
                                class="designer-avatar-badge"
                              >
                                👤 {{ name }}
                              </span>
                            </div>
                            <span v-else class="unassigned-text">Unassigned</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div class="task-row-actions">
                      <button class="action-icon-btn edit" title="Edit Task" @click="openEditTaskModal(task)">
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                      </button>
                      <button class="action-icon-btn delete" title="Delete Task" @click="deleteTask(task)">
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                      </button>
                    </div>
                  </div>
                </div>

                <!-- 2. KANBAN BOARD VIEW -->
                <div v-else-if="taskViewMode === 'kanban'" class="kanban-wrapper">
                  <div class="kanban-grid">
                    <div 
                      v-for="col in ['Pending', 'In Progress', 'Submitted', 'Approved']" 
                      :key="col" 
                      class="kanban-column"
                      @dragover.prevent
                      @drop="handleTaskDrop($event, col)"
                    >
                      <div class="kanban-col-head">
                        <div class="col-title-wrap">
                          <span class="col-dot" :class="col.toLowerCase().replace(' ', '-')"></span>
                          <span class="col-name">{{ col === 'Submitted' ? 'Waiting for Feedback' : col }}</span>
                        </div>
                        <span class="col-count-pill">
                          {{ getTasksForKanbanCol(col).length }}
                        </span>
                      </div>

                      <div class="kanban-col-body">
                        <div 
                          v-if="getTasksForKanbanCol(col).length === 0" 
                          class="kanban-col-empty"
                        >
                          Drag tasks here
                        </div>

                        <div 
                          v-for="task in getTasksForKanbanCol(col)" 
                          :key="task.task_id"
                          class="kanban-task-card"
                          draggable="true"
                          @dragstart="handleTaskDragStart($event, task)"
                          @click="openEditTaskModal(task)"
                        >
                          <div class="kanban-task-header">
                            <h5 class="kanban-task-name">{{ task.task_name }}</h5>
                            <button class="kanban-edit-btn" @click.stop="openEditTaskModal(task)" title="Edit">
                              ✎
                            </button>
                          </div>
                          
                          <p v-if="task.description" class="kanban-task-desc">{{ task.description }}</p>

                          <div class="kanban-task-footer">
                            <span v-if="task.due_date" class="kanban-date">
                              📅 {{ formatDate(task.due_date) }}
                            </span>
                            <div v-if="creativeStore.activeTaskDesignersMap[task.task_id] && creativeStore.activeTaskDesignersMap[task.task_id].length > 0" class="kanban-designers">
                              👤 {{ creativeStore.activeTaskDesignersMap[task.task_id].join(', ') }}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- 3. TIMELINE / GANTT VIEW -->
                <div v-else-if="taskViewMode === 'timeline'" class="timeline-wrapper">
                  <ProjectGantt 
                    :tasks="correlatedTasks"
                    :designers-map="creativeStore.activeTaskDesignersMap"
                    :read-only="true"
                  />
                </div>
              </div>
            </div>

            <!-- ================= ASSETS HUB ================= -->
            <div class="content-panel-card">
              <div class="panel-header">
                <div class="panel-title-area">
                  <div class="panel-title-with-badge">
                    <h2 class="panel-title">Creative Assets</h2>
                    <span class="panel-count-badge">{{ creativeStore.activeProjectAssets.length }}</span>
                  </div>
                  <p class="panel-subtitle">Review delivered creatives, monitor approval statuses, and leave feedback</p>
                </div>
              </div>

              <!-- Assets State -->
              <div v-if="creativeStore.assetsLoading" class="panel-loading-state">
                <div class="mini-spinner"></div>
                <span>Loading creative assets...</span>
              </div>

              <div v-else-if="creativeStore.activeProjectAssets.length === 0" class="panel-empty-state">
                <div class="empty-icon-wrap">🎨</div>
                <h4 class="empty-title">No assets submitted yet</h4>
                <p class="empty-desc">Once designers start uploading assets for this project, they will show up here for your review.</p>
              </div>

              <div v-else class="assets-feed-list">
                <div 
                  v-for="asset in creativeStore.activeProjectAssets" 
                  :key="asset.asset_id"
                  class="asset-feed-card"
                  :class="{ 'commented-by-lead': creativeStore.activeCurrentUserCommentedAssets.has(asset.asset_id) }"
                >
                  <div class="asset-card-main-clickable" @click="viewAssetDetail(asset)">
                    <div class="asset-type-icon-box">
                      {{ getFileIconForType(asset.file_type) }}
                    </div>

                    <div class="asset-details-column">
                      <div class="asset-title-status-row">
                        <h4 class="asset-name-heading">
                          {{ asset.asset_name }}
                        </h4>
                        <span class="pill-badge-status" :class="getStatusClassFromAssets(asset.status)">
                          {{ formatAssetStatusLabel(asset.status) }}
                        </span>
                      </div>

                      <div class="asset-meta-row">
                        <span class="asset-meta-item">📁 {{ asset.file_name }}</span>
                        <span class="meta-dot">·</span>
                        <span class="asset-meta-item">👤 Uploaded by {{ asset.author }}</span>
                        <span v-if="asset.created_at" class="meta-dot">·</span>
                        <span v-if="asset.created_at" class="asset-meta-item">{{ formatDate(asset.created_at) }}</span>
                        <span v-if="creativeStore.activeCurrentUserCommentedAssets.has(asset.asset_id)" class="lead-comment-tag">
                          💬 Feedback Provided
                        </span>
                      </div>
                    </div>

                    <div class="asset-view-action">
                      <button class="btn-view-asset" :title="project?.status === 'Completed' ? 'View Asset (Finalized)' : 'Open Asset Details'">
                        <span>{{ project?.status === 'Completed' ? 'View' : 'Review' }}</span>
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"></polyline></svg>
                      </button>
                    </div>
                  </div>

                  <!-- Asset Comments Accordion Bar -->
                  <div class="asset-accordion-bar">
                    <button class="btn-expand-comments" @click.stop="toggleAssetComments(asset)">
                      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                      <span>Comments ({{ (creativeStore.activeAssetCommentsMap[asset.asset_id] || []).length }})</span>
                      <span class="acc-arrow">{{ expandedAssetId === asset.asset_id ? '▲' : '▼' }}</span>
                    </button>

                    <button v-if="project?.status !== 'Completed'" class="btn-quick-comment" @click.stop="openAssetCommentModal(asset)">
                      <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                      <span>Add Comment</span>
                    </button>
                    <span v-else class="locked-asset-badge-inline">🔒 Locked</span>
                  </div>

                  <!-- Expanded Asset Comments Drawer -->
                  <div v-if="expandedAssetId === asset.asset_id" class="asset-comments-drawer">
                    <div v-if="creativeStore.commentsLoading" class="comments-loading-sm">Loading comments...</div>
                    <div v-else-if="!creativeStore.activeAssetCommentsMap[asset.asset_id] || creativeStore.activeAssetCommentsMap[asset.asset_id].length === 0" class="comments-empty-sm">
                      No review comments on this asset yet.
                    </div>
                    <div v-else class="comments-nested-list">
                      <div 
                        v-for="c in (creativeStore.activeAssetCommentsMap[asset.asset_id] || [])" 
                        :key="c.comment_id" 
                        class="nested-comment-box"
                      >
                        <div class="comment-author-row">
                          <span class="comment-user-name">{{ c.author }}</span>
                          <span class="comment-timestamp">{{ formatDateTime(c.created_at) }}</span>
                          <button 
                            v-if="authStore.user?.id === c.comment_by && project?.status !== 'Completed'" 
                            class="btn-delete-comment" 
                            @click.stop="deleteAssetComment(c.comment_id, asset.asset_id)" 
                            title="Delete comment"
                          >
                            ✕
                          </button>
                        </div>
                        <p class="comment-body-text">{{ c.comment }}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

          </div>

          <!-- Right / Sidebar Column (Project Info, Files, Discussion) -->
          <div class="workspace-sidebar-column">

            <!-- Project Details Card -->
            <div class="sidebar-panel-card">
              <div class="side-panel-header">
                <h3 class="side-panel-title">Project Overview</h3>
              </div>
              <div class="side-panel-body">
                <div class="overview-section">
                  <span class="field-label">Description</span>
                  <p class="field-desc-text">{{ project.description || 'No description provided.' }}</p>
                </div>

                <div class="meta-details-grid">
                  <div class="meta-field-item">
                    <span class="field-label">Client</span>
                    <span class="field-value-strong">{{ project.client }}</span>
                  </div>
                  <div class="meta-field-item">
                    <span class="field-label">Creative Lead</span>
                    <span class="field-value-strong">{{ project.manager }}</span>
                  </div>
                  <div class="meta-field-item">
                    <span class="field-label">Start Date</span>
                    <span class="field-value-text">{{ formatDateFull(project.startDate) }}</span>
                  </div>
                  <div class="meta-field-item">
                    <span class="field-label">Target / Completed</span>
                    <span class="field-value-text">
                      {{ project.raw?.completed_date ? formatDateFull(project.raw.completed_date) : (project.status === 'Completed' ? 'Completed' : 'In Progress') }}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <!-- Project Reference Files Card -->
            <div class="sidebar-panel-card">
              <div class="side-panel-header">
                <div class="panel-title-with-badge">
                  <h3 class="side-panel-title">Project Files</h3>
                  <span class="panel-count-badge">{{ (project.projects_files || []).length }}</span>
                </div>
              </div>
              <div class="side-panel-body">
                <div v-if="!project.projects_files || project.projects_files.length === 0" class="empty-files-hint">
                  No reference files attached to this project.
                </div>
                <div v-else class="project-files-gallery">
                  <div 
                    v-for="(fileUrl, idx) in project.projects_files" 
                    :key="idx" 
                    class="project-file-item"
                  >
                    <!-- Image preview -->
                    <div v-if="isImage(fileUrl)" class="image-file-thumb" @click="previewImageUrl = fileUrl">
                      <img :src="fileUrl" :alt="'File ' + (idx + 1)" />
                      <div class="thumb-hover-overlay">
                        <span>🔍 Preview</span>
                      </div>
                    </div>

                    <!-- Video preview -->
                    <div v-else-if="isVideo(fileUrl)" class="video-file-container">
                      <video :src="fileUrl" controls class="video-player"></video>
                    </div>

                    <!-- Document link -->
                    <div v-else class="doc-file-card">
                      <span class="doc-icon">{{ getFileIcon(fileUrl) }}</span>
                      <div class="doc-info">
                        <span class="doc-name">{{ getFileName(fileUrl) }}</span>
                        <a :href="fileUrl" target="_blank" class="doc-open-link">Open in new tab ↗</a>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Project Discussion / Comments Stream Card -->
            <div id="project-discussion-sidebar" class="sidebar-panel-card discussion-card">
              <div class="side-panel-header" style="display: flex; justify-content: space-between; align-items: center;">
                <div class="panel-title-with-badge">
                  <h3 class="side-panel-title">Project Discussion</h3>
                  <span class="panel-count-badge">{{ creativeStore.activeProjectComments.length }}</span>
                </div>
                <button class="btn-side-expand" @click="openProjectDiscussionModal" title="Open Discussion Pop-up Modal">
                  <span>Pop-up</span>
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>
                </button>
              </div>

              <!-- Stream comments body -->
              <div class="discussion-feed-body">
                <div v-if="creativeStore.commentsLoading" class="comments-loading-sm">
                  Loading discussion...
                </div>
                <div v-else-if="creativeStore.activeProjectComments.length === 0" class="discussion-empty">
                  No project discussion yet. Leave notes or updates for the team below.
                </div>
                <div v-else class="discussion-timeline">
                  <div 
                    v-for="c in creativeStore.activeProjectComments" 
                    :key="c.comment_id"
                    class="discussion-message-bubble"
                  >
                    <div class="bubble-header">
                      <div class="bubble-author-avatar">
                        {{ c.author ? c.author.charAt(0).toUpperCase() : 'U' }}
                      </div>
                      <div class="bubble-author-meta">
                        <span class="bubble-author-name">{{ c.author }}</span>
                        <span class="bubble-timestamp">{{ formatDateTime(c.created_at) }}</span>
                      </div>
                      <button 
                        v-if="authStore.user?.id === c.comment_by" 
                        class="btn-bubble-delete" 
                        @click="deleteProjectComment(c.comment_id)" 
                        title="Delete comment"
                      >
                        ✕
                      </button>
                    </div>
                    <p class="bubble-text">{{ c.comment }}</p>
                  </div>
                </div>
              </div>

              <!-- Sticky Comment Compose Box -->
              <div class="discussion-compose-box">
                <textarea 
                  id="newProjectComment"
                  name="newProjectComment"
                  v-model="newProjectComment" 
                  rows="2" 
                  placeholder="Type a message or note... (Ctrl+Enter to send)" 
                  class="compose-textarea"
                  @keydown="handleCommentKeydown"
                ></textarea>
                <div class="compose-footer">
                  <span class="compose-hint">Ctrl + Enter</span>
                  <button 
                    class="btn-send-comment" 
                    :disabled="projectCommentLoading || !newProjectComment.trim()"
                    @click="submitProjectComment"
                  >
                    {{ projectCommentLoading ? 'Sending...' : 'Send' }}
                  </button>
                </div>
              </div>

            </div>

          </div>

        </div>

      </template>

      <!-- Task Modal -->
      <CreativeTaskModal
        v-if="showTaskModal && project"
        :show="showTaskModal"
        :task="editingTask"
        :project-id="project.project_id || project.id"
        :project="project"
        :designers-list="creativeStore.designersList"
        @close="showTaskModal = false"
        @saved="onTaskSaved"
      />

      <!-- Edit Project Form Modal -->
      <CreativeProjectFormModal
        v-if="showEditProjectModal && project"
        :show="showEditProjectModal"
        :project="project"
        :users-list="creativeStore.usersList"
        @close="showEditProjectModal = false"
        @saved="onProjectSaved"
      />

      <!-- ================= PROJECT DISCUSSION POP-UP MODAL ================= -->
      <div v-if="showProjectDiscussionModal && project" class="modal-overlay" @click.self="showProjectDiscussionModal = false">
        <div class="modal-card discussion-modal-card">
          <div class="modal-header">
            <div class="discussion-modal-title-wrap">
              <div class="modal-icon-title">
                <span class="chat-title-icon">💬</span>
                <div>
                  <h2>Project Discussion</h2>
                  <p class="modal-subtitle-text">{{ project.name }} · {{ creativeStore.activeProjectComments.length }} comments</p>
                </div>
              </div>
            </div>
            <button class="modal-close" @click="showProjectDiscussionModal = false">✕</button>
          </div>

          <!-- Discussion chat stream body -->
          <div class="discussion-modal-stream-body" ref="modalChatFeedRef">
            <div v-if="creativeStore.commentsLoading" class="modal-stream-loading">
              <div class="mini-spinner"></div>
              <span>Loading messages...</span>
            </div>

            <div v-else-if="creativeStore.activeProjectComments.length === 0" class="modal-stream-empty">
              <div class="empty-chat-icon">💭</div>
              <h4>No discussion messages yet</h4>
              <p>Start collaborating by sharing updates, questions, or revision notes with the creative team below.</p>
            </div>

            <div v-else class="modal-comments-timeline">
              <div 
                v-for="c in creativeStore.activeProjectComments" 
                :key="c.comment_id" 
                class="modal-comment-bubble"
                :class="{ 'is-me': authStore.user?.id === c.comment_by }"
              >
                <div class="modal-bubble-avatar">
                  {{ c.author ? c.author.charAt(0).toUpperCase() : 'U' }}
                </div>
                <div class="modal-bubble-content">
                  <div class="modal-bubble-header">
                    <span class="modal-bubble-author">{{ c.author }}</span>
                    <span class="modal-bubble-time">{{ formatDateTime(c.created_at) }}</span>
                    <button 
                      v-if="authStore.user?.id === c.comment_by" 
                      class="btn-modal-delete-comment" 
                      @click="deleteProjectComment(c.comment_id)" 
                      title="Delete this message"
                    >
                      ✕
                    </button>
                  </div>
                  <div class="modal-bubble-text">{{ c.comment }}</div>
                </div>
              </div>
            </div>
          </div>

          <!-- Modal Composer Footer -->
          <div class="discussion-modal-composer">
            <div class="composer-author-hint">
              <span>Posting as <strong>{{ authStore.user?.user_metadata?.name || (route.path.startsWith('/admin') ? 'Admin' : 'Creative Lead') }}</strong></span>
              <span class="composer-shortcut-hint">Press <kbd>Ctrl</kbd> + <kbd>Enter</kbd> to send</span>
            </div>
            <div class="composer-input-row">
              <textarea 
                id="modalDiscussionComment"
                name="modalDiscussionComment"
                ref="modalTextareaRef"
                v-model="modalDiscussionComment" 
                rows="3" 
                placeholder="Write a message, update, or feedback for the team..." 
                class="modal-composer-textarea"
                @keydown="handleModalCommentKeydown"
              ></textarea>
            </div>
            <div class="modal-composer-actions">
              <button type="button" class="btn-cancel" @click="showProjectDiscussionModal = false">Close</button>
              <button 
                type="button" 
                class="btn-primary" 
                :disabled="modalCommentLoading || !modalDiscussionComment.trim()"
                @click="submitModalComment"
              >
                <span v-if="modalCommentLoading">Sending...</span>
                <span v-else style="display: flex; align-items: center; gap: 6px;">
                  <span>Post Message</span>
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                </span>
              </button>
            </div>
          </div>

        </div>
      </div>

      <!-- Asset Comment Modal -->
      <div v-if="showAssetCommentModal && commentingAsset" class="modal-overlay" @click.self="showAssetCommentModal = false">
        <div class="modal-card">
          <div class="modal-header">
            <h2>Add Feedback on Asset</h2>
            <button class="modal-close" @click="showAssetCommentModal = false">✕</button>
          </div>
          <div class="modal-body-form">
            <div class="form-group">
              <label>Asset Name</label>
              <div class="comment-asset-banner">
                <span class="asset-ico">{{ getFileIconForType(commentingAsset.file_type) }}</span>
                <span class="asset-title-text">{{ commentingAsset.asset_name }}</span>
              </div>
            </div>
            <div class="form-group">
              <label>Your Comment / Revision Note <span class="req">*</span></label>
              <textarea 
                id="newAssetFeedbackComment"
                name="newAssetFeedbackComment"
                v-model="newAssetComment" 
                rows="4" 
                placeholder="Describe your review feedback or requested revisions..." 
                class="comment-modal-textarea"
              ></textarea>
            </div>
            <div class="modal-actions">
              <button type="button" class="btn-cancel" @click="showAssetCommentModal = false">Cancel</button>
              <button 
                type="button" 
                class="btn-primary" 
                :disabled="assetCommentLoading || !newAssetComment.trim()" 
                @click="submitAssetComment"
              >
                {{ assetCommentLoading ? 'Submitting...' : 'Post Comment' }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Image Lightbox Modal -->
      <div v-if="previewImageUrl" class="lightbox-overlay" @click="previewImageUrl = null">
        <div class="lightbox-content" @click.stop>
          <img :src="previewImageUrl" alt="Preview Image" class="lightbox-img" />
          <button class="lightbox-close" @click="previewImageUrl = null">✕</button>
        </div>
      </div>

    </div>
  </DashboardLayout>
</template>

<style scoped>
.project-detail-page {
  padding: 32px 40px 64px;
  background-color: #fafbfc;
  min-height: 100vh;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

/* Loading state */
.loading-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 100px 0;
  gap: 16px;
}
.loading-spinner {
  width: 36px;
  height: 36px;
  border: 3px solid #e2e8f0;
  border-top-color: #0152cc;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
.loading-text {
  font-size: 14px;
  color: #64748b;
  font-weight: 500;
}
@keyframes spin {
  to { transform: rotate(360deg); }
}

/* Top Navigation & Breadcrumbs */
.page-top-nav {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
  flex-wrap: wrap;
  gap: 12px;
}
.nav-breadcrumbs {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}
.back-link-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: white;
  border: 1px solid #e2e8f0;
  padding: 6px 12px;
  border-radius: 8px;
  color: #475569;
  font-weight: 600;
  font-size: 13px;
  cursor: pointer;
  transition: all 0.15s ease;
  font-family: inherit;
}
.back-link-btn:hover {
  background: #f8fafc;
  color: #0152cc;
  border-color: #cbd5e1;
}
.crumb-separator {
  color: #94a3b8;
}
.current-crumb {
  color: #0f172a;
  font-weight: 700;
}

.header-action-buttons {
  display: flex;
  align-items: center;
  gap: 10px;
}
.btn-secondary-action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: white;
  color: #334155;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
  font-family: inherit;
}
.btn-secondary-action:hover {
  background: #f8fafc;
  border-color: #cbd5e1;
  color: #0152cc;
}
.btn-primary-action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  border-radius: 8px;
  border: none;
  background: #0152cc;
  color: white;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
  font-family: inherit;
  box-shadow: 0 1px 2px rgba(1, 82, 204, 0.2);
}
.btn-primary-action:hover {
  background: #0143a8;
}

/* Project Hero Card */
.project-hero-card {
  background: white;
  border: 1px solid #edf0f4;
  border-radius: 14px;
  padding: 24px 28px;
  margin-bottom: 20px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.02);
}
.hero-main-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 20px;
}
.hero-left-info {
  flex: 1;
  min-width: 280px;
}
.hero-tag-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}
.hero-project-title {
  font-size: 26px;
  font-weight: 800;
  color: #0f172a;
  margin: 0 0 6px 0;
  letter-spacing: -0.3px;
}
.hero-client-subtitle {
  font-size: 13px;
  color: #64748b;
  margin: 0;
}
.date-sep {
  margin-left: 6px;
  color: #94a3b8;
}

.hero-progress-widget {
  min-width: 240px;
  background: #f8fafc;
  border: 1px solid #eef2f6;
  border-radius: 10px;
  padding: 14px 18px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.progress-meta-text {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.progress-lbl {
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.3px;
}
.progress-pct {
  font-size: 16px;
  font-weight: 800;
}
.progress-bar-track {
  width: 100%;
  height: 8px;
  background: #e2e8f0;
  border-radius: 4px;
  overflow: hidden;
}
.progress-bar-fill {
  height: 100%;
  border-radius: 4px;
  transition: width 0.4s ease;
}
.progress-sub-caption {
  font-size: 11px;
  color: #94a3b8;
  font-weight: 500;
}

/* Status Badges */
.pill-badge-status {
  font-size: 11px;
  font-weight: 700;
  padding: 4px 10px;
  border-radius: 20px;
  display: inline-flex;
  align-items: center;
}
.pill-badge-status.planning { background-color: #f1f5f9; color: #475569; }
.pill-badge-status.progress { background-color: #eff6ff; color: #0152cc; }
.pill-badge-status.review { background-color: #fef9c3; color: #854d0e; }
.pill-badge-status.urgent { background-color: #fee2e2; color: #b91c1c; }
.pill-badge-status.completed { background-color: #f0fdf4; color: #16a34a; }

.client-approved-badge {
  font-size: 11px;
  font-weight: 700;
  background-color: #ecfdf5;
  color: #047857;
  padding: 4px 10px;
  border-radius: 20px;
}

/* Metrics Grid */
.project-metrics-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin-bottom: 24px;
}
@media (max-width: 1024px) {
  .project-metrics-grid { grid-template-columns: repeat(2, 1fr); }
}
@media (max-width: 600px) {
  .project-metrics-grid { grid-template-columns: 1fr; }
}

.stat-card {
  background: white;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  padding: 16px;
  display: flex;
  align-items: center;
  gap: 14px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.01);
  transition: all 0.2s ease;
}
.stat-card-interactive {
  cursor: pointer;
}
.stat-card-interactive:hover {
  transform: translateY(-2px);
  border-color: #a7f3d0;
  box-shadow: 0 6px 12px -2px rgba(5, 150, 105, 0.08);
}
.stat-label-interactive-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.open-discussion-badge {
  font-size: 10px;
  font-weight: 700;
  color: #059669;
  background: #ecfdf5;
  padding: 2px 6px;
  border-radius: 4px;
  letter-spacing: 0;
  text-transform: none;
}

.stat-icon-box {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.stat-icon-box.blue { background: #eff6ff; color: #0152cc; }
.stat-icon-box.purple { background: #f5f3ff; color: #7c3aed; }
.stat-icon-box.amber { background: #fef3c7; color: #d97706; }
.stat-icon-box.emerald { background: #ecfdf5; color: #059669; }

.stat-content {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}
.stat-label {
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.3px;
}
.stat-value-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.stat-number {
  font-size: 20px;
  font-weight: 800;
  color: #0f172a;
}
.stat-meta-name {
  font-size: 13px;
  font-weight: 700;
  color: #1e293b;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.stat-sub-text {
  font-size: 11px;
  color: #64748b;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.stat-sub-caption-inline {
  font-size: 11px;
  color: #94a3b8;
}

.stat-mini-breakdown {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}
.mini-badge {
  font-size: 10px;
  font-weight: 700;
  padding: 1px 5px;
  border-radius: 4px;
}
.mini-badge.comp { background: #dcfce7; color: #15803d; }
.mini-badge.prog { background: #dbeafe; color: #1d4ed8; }
.mini-badge.app { background: #dcfce7; color: #15803d; }
.mini-badge.rev { background: #fee2e2; color: #b91c1c; }

/* Workspace 2-Column Grid */
.project-workspace-grid {
  display: grid;
  grid-template-columns: 68% calc(32% - 20px);
  gap: 20px;
  align-items: start;
}
@media (max-width: 1100px) {
  .project-workspace-grid {
    grid-template-columns: 1fr;
  }
}

.workspace-main-column {
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.workspace-sidebar-column {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

/* Panel Card */
.content-panel-card {
  background: white;
  border: 1px solid #edf0f4;
  border-radius: 14px;
  padding: 24px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.02);
}
.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 20px;
  flex-wrap: wrap;
  gap: 14px;
}
.panel-title-area {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.panel-title-with-badge {
  display: flex;
  align-items: center;
  gap: 8px;
}
.panel-title {
  font-size: 18px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}
.panel-count-badge {
  font-size: 11px;
  font-weight: 800;
  background: #e2e8f0;
  color: #334155;
  padding: 2px 7px;
  border-radius: 99px;
}
.panel-subtitle {
  font-size: 12px;
  color: #64748b;
  margin: 0;
}

.panel-header-controls {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

/* Segmented Control Switcher */
.segmented-control {
  display: flex;
  background: #f1f5f9;
  padding: 3px;
  border-radius: 8px;
}
.segment-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border: none;
  background: transparent;
  color: #64748b;
  font-size: 11px;
  font-weight: 700;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.15s ease;
  font-family: inherit;
}
.segment-btn.active {
  background: white;
  color: #0f172a;
  box-shadow: 0 1px 2px rgba(0,0,0,0.06);
}

.btn-sm-primary {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 12px;
  border-radius: 6px;
  border: none;
  background: #0152cc;
  color: white;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  font-family: inherit;
}
.btn-sm-primary:hover {
  background: #0143a8;
}

/* Task filter toolbar */
.task-filter-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
  flex-wrap: wrap;
  gap: 12px;
}
.task-search-box {
  position: relative;
  width: 240px;
}
.search-ico {
  position: absolute;
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  color: #94a3b8;
}
.task-search-input {
  width: 100%;
  padding: 7px 10px 7px 32px;
  border-radius: 6px;
  border: 1px solid #e2e8f0;
  font-size: 12px;
  outline: none;
  box-sizing: border-box;
  font-family: inherit;
}
.task-search-input:focus {
  border-color: #0152cc;
}

.task-filter-pills {
  display: flex;
  gap: 6px;
}
.filter-pill-btn {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
  cursor: pointer;
  transition: all 0.15s ease;
  font-family: inherit;
}
.filter-pill-btn:hover {
  background: #f1f5f9;
  color: #0f172a;
}
.filter-pill-btn.active {
  background: #eff6ff;
  border-color: #93c5fd;
  color: #0152cc;
}

/* Panel States */
.panel-loading-state, .panel-empty-state {
  text-align: center;
  padding: 36px 20px;
  color: #64748b;
}
.mini-spinner {
  width: 24px;
  height: 24px;
  border: 2px solid #e2e8f0;
  border-top-color: #0152cc;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  margin: 0 auto 10px;
}
.empty-icon-wrap {
  font-size: 32px;
  margin-bottom: 8px;
}
.empty-title {
  font-size: 15px;
  font-weight: 700;
  color: #1e293b;
  margin: 0 0 4px;
}
.empty-desc {
  font-size: 12px;
  color: #94a3b8;
  max-width: 360px;
  margin: 0 auto 16px;
}
.empty-filter-results {
  font-size: 12px;
  color: #94a3b8;
  text-align: center;
  padding: 24px;
}

/* Tasks List */
.tasks-list-container {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.task-row-card {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  padding: 14px 16px;
  background: #fdfdfd;
  border: 1px solid #edf0f4;
  border-radius: 10px;
  transition: all 0.15s ease;
}
.task-row-card:hover {
  border-color: #cbd5e1;
  background: #ffffff;
  box-shadow: 0 2px 5px rgba(0,0,0,0.03);
}

.task-row-left {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  flex: 1;
  min-width: 0;
}
.status-indicator-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  margin-top: 5px;
  flex-shrink: 0;
}
.status-indicator-dot.planning { background: #94a3b8; }
.status-indicator-dot.progress { background: #0152cc; }
.status-indicator-dot.submitted { background: #f59e0b; }
.status-indicator-dot.revision { background: #ef4444; }
.status-indicator-dot.completed { background: #10b981; }

.task-main-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.task-header-line {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.task-title-text {
  font-size: 14px;
  font-weight: 700;
  color: #1e293b;
  margin: 0;
}
.task-status-pill {
  font-size: 10px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 4px;
  white-space: nowrap;
}
.task-status-pill.planning { background: #f1f5f9; color: #64748b; }
.task-status-pill.progress { background: #eff6ff; color: #0152cc; }
.task-status-pill.submitted { background: #fef9c3; color: #854d0e; }
.task-status-pill.revision { background: #fee2e2; color: #b91c1c; }
.task-status-pill.completed { background: #f0fdf4; color: #16a34a; }

.task-description-text {
  font-size: 12px;
  color: #64748b;
  margin: 0;
  line-height: 1.4;
}

.task-footer-meta {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-top: 4px;
  flex-wrap: wrap;
}
.task-dates-group {
  display: flex;
  gap: 6px;
  font-size: 11px;
}
.date-chip {
  color: #64748b;
}
.date-chip.due {
  font-weight: 600;
  color: #475569;
}
.date-chip.due.is-overdue {
  color: #dc2626;
  background: #fee2e2;
  padding: 1px 6px;
  border-radius: 4px;
}

.task-assignees-group {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
}
.assignee-label {
  color: #94a3b8;
  font-weight: 600;
  text-transform: uppercase;
  font-size: 10px;
}
.assignee-pills {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}
.designer-avatar-badge {
  background: #e0f2fe;
  color: #0369a1;
  font-size: 10px;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 4px;
}
.unassigned-text {
  color: #d97706;
  font-weight: 500;
}

.task-row-actions {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
}
.action-icon-btn {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: none;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  color: #94a3b8;
  cursor: pointer;
  transition: all 0.15s ease;
}
.action-icon-btn.edit:hover {
  background: #eff6ff;
  color: #0152cc;
}
.action-icon-btn.delete:hover {
  background: #fee2e2;
  color: #dc2626;
}

/* Kanban View */
.kanban-wrapper {
  overflow-x: auto;
  padding-bottom: 8px;
}
.kanban-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 14px;
  min-width: 860px;
}
.kanban-column {
  background: #f8fafc;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  min-height: 360px;
}
.kanban-col-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}
.col-title-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
}
.col-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
.col-dot.pending { background: #94a3b8; }
.col-dot.in-progress { background: #0152cc; }
.col-dot.submitted { background: #f59e0b; }
.col-dot.approved,
.col-dot.approved,
.col-dot.completed { background: #10b981; }
.col-name {
  font-size: 13px;
  font-weight: 700;
  color: #1e293b;
}
.col-count-pill {
  font-size: 10px;
  font-weight: 700;
  background: #e2e8f0;
  color: #475569;
  padding: 2px 6px;
  border-radius: 99px;
}

.kanban-col-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  flex: 1;
}
.kanban-col-empty {
  border: 2px dashed #e2e8f0;
  border-radius: 8px;
  padding: 20px;
  text-align: center;
  font-size: 11px;
  color: #94a3b8;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1;
  background: white;
}
.kanban-task-card {
  background: white;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 12px;
  cursor: grab;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
  transition: all 0.15s ease;
}
.kanban-task-card:hover {
  border-color: #0152cc;
  box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.06);
  transform: translateY(-1px);
}
.kanban-task-card:active {
  cursor: grabbing;
}
.kanban-task-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 6px;
}
.kanban-task-name {
  font-size: 13px;
  font-weight: 700;
  color: #1e293b;
  margin: 0 0 4px;
}
.kanban-edit-btn {
  background: none;
  border: none;
  color: #94a3b8;
  cursor: pointer;
  font-size: 11px;
  padding: 0 2px;
}
.kanban-edit-btn:hover { color: #0152cc; }

.kanban-task-desc {
  font-size: 11px;
  color: #64748b;
  margin: 0 0 8px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  line-height: 1.4;
}
.kanban-task-footer {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 10px;
}
.kanban-date {
  color: #64748b;
  font-weight: 500;
}
.kanban-designers {
  color: #0369a1;
  font-weight: 600;
}

/* Timeline view */
.timeline-wrapper {
  margin-top: 8px;
}

/* Assets Feed */
.assets-feed-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.asset-feed-card {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 10px;
  overflow: hidden;
  transition: all 0.15s ease;
}
.asset-feed-card:hover {
  border-color: #cbd5e1;
  box-shadow: 0 2px 6px rgba(0,0,0,0.03);
}
.asset-feed-card.commented-by-lead {
  border-left: 3px solid #0152cc;
}

.asset-card-main-clickable {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 16px;
  cursor: pointer;
}
.asset-card-main-clickable:hover {
  background: #f8fafc;
}
.asset-type-icon-box {
  font-size: 24px;
  width: 44px;
  height: 44px;
  border-radius: 8px;
  background: #f1f5f9;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.asset-details-column {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.asset-title-status-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.asset-name-heading {
  font-size: 14px;
  font-weight: 700;
  color: #1e293b;
  margin: 0;
}
.asset-meta-row {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: #64748b;
  flex-wrap: wrap;
}
.meta-dot { color: #cbd5e1; }
.lead-comment-tag {
  font-size: 10px;
  font-weight: 700;
  background: #e0edff;
  color: #0152cc;
  padding: 1px 6px;
  border-radius: 4px;
}

.asset-view-action {
  flex-shrink: 0;
}
.btn-view-asset {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 12px;
  border-radius: 6px;
  border: 1px solid #e2e8f0;
  background: white;
  color: #0152cc;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
  font-family: inherit;
}
.btn-view-asset:hover {
  background: #eff6ff;
  border-color: #93c5fd;
}

.asset-accordion-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 16px;
  background: #f8fafc;
  border-top: 1px solid #f1f5f9;
}
.btn-expand-comments {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: none;
  border: none;
  color: #64748b;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  padding: 2px 4px;
  font-family: inherit;
}
.btn-expand-comments:hover {
  color: #0152cc;
}
.acc-arrow {
  font-size: 9px;
}
.btn-quick-comment {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: white;
  border: 1px solid #e2e8f0;
  color: #0152cc;
  font-size: 11px;
  font-weight: 600;
  padding: 3px 8px;
  border-radius: 4px;
  cursor: pointer;
  font-family: inherit;
}
.btn-quick-comment:hover {
  background: #eff6ff;
  border-color: #0152cc;
}

.asset-comments-drawer {
  background: #f8fafc;
  padding: 12px 16px;
  border-top: 1px solid #edf0f4;
}
.comments-loading-sm, .comments-empty-sm {
  font-size: 11px;
  color: #94a3b8;
  padding: 6px 0;
  text-align: center;
}
.comments-nested-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.nested-comment-box {
  background: white;
  border: 1px solid #edf0f4;
  border-left: 3px solid #0152cc;
  border-radius: 6px;
  padding: 8px 12px;
}
.comment-author-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}
.comment-user-name {
  font-size: 11px;
  font-weight: 700;
  color: #1e293b;
}
.comment-timestamp {
  font-size: 10px;
  color: #94a3b8;
}
.btn-delete-comment {
  margin-left: auto;
  background: none;
  border: none;
  color: #94a3b8;
  cursor: pointer;
  font-size: 11px;
}
.btn-delete-comment:hover {
  color: #ef4444;
}
.comment-body-text {
  font-size: 12px;
  color: #334155;
  margin: 0;
  line-height: 1.4;
  white-space: pre-wrap;
}

/* Sidebar Panels */
.sidebar-panel-card {
  background: white;
  border: 1px solid #edf0f4;
  border-radius: 14px;
  padding: 20px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.02);
}
.side-panel-header {
  margin-bottom: 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid #f1f5f9;
}
.side-panel-title {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}
.btn-side-expand {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  padding: 3px 8px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
  color: #0152cc;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.15s ease;
}
.btn-side-expand:hover {
  background: #eff6ff;
  border-color: #93c5fd;
}

.overview-section {
  margin-bottom: 16px;
}
.field-label {
  font-size: 10px;
  font-weight: 700;
  color: #94a3b8;
  text-transform: uppercase;
  letter-spacing: 0.3px;
  display: block;
  margin-bottom: 4px;
}
.field-desc-text {
  font-size: 12px;
  color: #475569;
  line-height: 1.5;
  margin: 0;
}

.meta-details-grid {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.meta-field-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.field-value-strong {
  font-size: 13px;
  font-weight: 700;
  color: #1e293b;
}
.field-value-text {
  font-size: 12px;
  color: #475569;
}

/* Project Reference Files Gallery */
.empty-files-hint {
  font-size: 12px;
  color: #94a3b8;
  text-align: center;
  padding: 14px 0;
}
.project-files-gallery {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.image-file-thumb {
  position: relative;
  border-radius: 8px;
  overflow: hidden;
  max-height: 160px;
  cursor: pointer;
  border: 1px solid #e2e8f0;
}
.image-file-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.thumb-hover-overlay {
  position: absolute;
  top: 0; left: 0; right: 0; bottom: 0;
  background: rgba(15, 23, 42, 0.4);
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 700;
  opacity: 0;
  transition: opacity 0.15s ease;
}
.image-file-thumb:hover .thumb-hover-overlay {
  opacity: 1;
}

.video-file-container {
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid #e2e8f0;
}
.video-player {
  width: 100%;
  max-height: 200px;
  display: block;
}

.doc-file-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: #f8fafc;
  border: 1px solid #edf0f4;
  border-radius: 8px;
}
.doc-icon { font-size: 20px; }
.doc-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.doc-name {
  font-size: 12px;
  font-weight: 600;
  color: #334155;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.doc-open-link {
  font-size: 11px;
  color: #0152cc;
  font-weight: 600;
  text-decoration: none;
}
.doc-open-link:hover {
  text-decoration: underline;
}

/* Discussion Stream in sidebar */
.discussion-card {
  display: flex;
  flex-direction: column;
}
.discussion-feed-body {
  max-height: 280px;
  overflow-y: auto;
  padding-right: 4px;
  margin-bottom: 14px;
}
.discussion-empty {
  font-size: 12px;
  color: #94a3b8;
  text-align: center;
  padding: 24px 0;
}
.discussion-timeline {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.discussion-message-bubble {
  background: #f8fafc;
  border: 1px solid #edf0f4;
  border-radius: 10px;
  padding: 10px 12px;
}
.bubble-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
.bubble-author-avatar {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: #0152cc;
  color: white;
  font-size: 10px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.bubble-author-meta {
  display: flex;
  flex-direction: column;
}
.bubble-author-name {
  font-size: 11px;
  font-weight: 700;
  color: #1e293b;
}
.bubble-timestamp {
  font-size: 9px;
  color: #94a3b8;
}
.btn-bubble-delete {
  margin-left: auto;
  background: none;
  border: none;
  color: #94a3b8;
  cursor: pointer;
  font-size: 11px;
  padding: 0 4px;
}
.btn-bubble-delete:hover {
  color: #ef4444;
}
.bubble-text {
  font-size: 12px;
  color: #334155;
  margin: 0;
  line-height: 1.45;
  white-space: pre-wrap;
}

.discussion-compose-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 8px;
}
.compose-textarea {
  width: 100%;
  border: none;
  background: transparent;
  font-size: 12px;
  outline: none;
  resize: none;
  font-family: inherit;
  box-sizing: border-box;
  color: #1e293b;
}
.compose-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 4px;
  border-top: 1px solid #eef2f6;
}
.compose-hint {
  font-size: 10px;
  color: #94a3b8;
}
.btn-send-comment {
  padding: 5px 12px;
  border-radius: 6px;
  border: none;
  background: #0152cc;
  color: white;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  font-family: inherit;
}
.btn-send-comment:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* Modals */
.modal-overlay {
  position: fixed;
  top: 0; left: 0; right: 0; bottom: 0;
  background: rgba(15, 23, 42, 0.4);
  backdrop-filter: blur(2px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 16px;
}
.modal-card {
  background: white;
  border-radius: 12px;
  width: 480px;
  max-width: 95%;
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04);
}

/* Discussion Pop-up Modal Card Specifics */
.discussion-modal-card {
  width: 600px;
  max-width: 95%;
  max-height: 85vh;
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  overflow: hidden;
}
.discussion-modal-title-wrap {
  display: flex;
  align-items: center;
}
.modal-icon-title {
  display: flex;
  align-items: center;
  gap: 10px;
}
.chat-title-icon {
  font-size: 24px;
}
.modal-subtitle-text {
  font-size: 12px;
  color: #64748b;
  margin: 2px 0 0;
}

.discussion-modal-stream-body {
  flex: 1;
  min-height: 260px;
  max-height: 400px;
  overflow-y: auto;
  padding: 18px 24px;
  background: #f8fafc;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.modal-stream-loading, .modal-stream-empty {
  margin: auto;
  text-align: center;
  color: #64748b;
  padding: 30px 20px;
}
.empty-chat-icon {
  font-size: 36px;
  margin-bottom: 8px;
}
.modal-stream-empty h4 {
  font-size: 15px;
  font-weight: 700;
  color: #1e293b;
  margin: 0 0 4px;
}
.modal-stream-empty p {
  font-size: 12px;
  color: #94a3b8;
  max-width: 320px;
  margin: 0 auto;
}

.modal-comments-timeline {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.modal-comment-bubble {
  display: flex;
  gap: 12px;
  align-items: flex-start;
}
.modal-bubble-avatar {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: #0152cc;
  color: white;
  font-size: 12px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.modal-comment-bubble.is-me .modal-bubble-avatar {
  background: #2563eb;
}
.modal-bubble-content {
  flex: 1;
  min-width: 0;
  background: white;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 10px 14px;
  box-shadow: 0 1px 2px rgba(0,0,0,0.02);
}
.modal-comment-bubble.is-me .modal-bubble-content {
  border-left: 3px solid #0152cc;
}

.modal-bubble-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
.modal-bubble-author {
  font-size: 12px;
  font-weight: 700;
  color: #1e293b;
}
.modal-bubble-time {
  font-size: 11px;
  color: #94a3b8;
}
.btn-modal-delete-comment {
  margin-left: auto;
  background: none;
  border: none;
  color: #94a3b8;
  cursor: pointer;
  font-size: 12px;
}
.btn-modal-delete-comment:hover {
  color: #ef4444;
}
.modal-bubble-text {
  font-size: 13px;
  color: #334155;
  line-height: 1.45;
  white-space: pre-wrap;
}

.discussion-modal-composer {
  padding: 16px 20px;
  background: white;
  border-top: 1px solid #edf0f4;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.composer-author-hint {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11px;
  color: #64748b;
}
.composer-shortcut-hint kbd {
  background: #f1f5f9;
  border: 1px solid #cbd5e1;
  padding: 1px 4px;
  border-radius: 3px;
  font-size: 10px;
  font-family: inherit;
}
.modal-composer-textarea {
  width: 100%;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 13px;
  outline: none;
  font-family: inherit;
  box-sizing: border-box;
  resize: vertical;
  min-height: 60px;
  transition: border-color 0.15s ease;
}
.modal-composer-textarea:focus {
  border-color: #0152cc;
  box-shadow: 0 0 0 2px rgba(1, 82, 204, 0.1);
}
.modal-composer-actions {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 10px;
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 20px;
  border-bottom: 1px solid #f1f5f9;
}
.modal-header h2 {
  font-size: 16px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}
.modal-close {
  background: none;
  border: none;
  font-size: 16px;
  color: #94a3b8;
  cursor: pointer;
}
.modal-body-form {
  padding: 20px;
}
.form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 14px;
}
.form-group label {
  font-size: 12px;
  font-weight: 600;
  color: #475569;
}
.req { color: #ef4444; }
.comment-asset-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
}
.comment-modal-textarea {
  width: 100%;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 8px 12px;
  font-size: 13px;
  outline: none;
  font-family: inherit;
  box-sizing: border-box;
  resize: vertical;
}
.comment-modal-textarea:focus {
  border-color: #0152cc;
}
.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 14px;
}
.btn-cancel {
  padding: 8px 16px;
  border-radius: 6px;
  border: 1px solid #e2e8f0;
  background: white;
  font-size: 12px;
  font-weight: 600;
  color: #64748b;
  cursor: pointer;
}
.btn-primary {
  padding: 8px 16px;
  border-radius: 6px;
  border: none;
  background: #0152cc;
  font-size: 12px;
  font-weight: 600;
  color: white;
  cursor: pointer;
}
.btn-primary:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

/* Lightbox */
.lightbox-overlay {
  position: fixed;
  top: 0; left: 0; right: 0; bottom: 0;
  background: rgba(0, 0, 0, 0.85);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2000;
  padding: 20px;
}
.lightbox-content {
  position: relative;
  max-width: 90vw;
  max-height: 90vh;
}
.lightbox-img {
  max-width: 100%;
  max-height: 85vh;
  border-radius: 8px;
  box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25);
}
.lightbox-close {
  position: absolute;
  top: -40px;
  right: 0;
  background: transparent;
  border: none;
  color: white;
  font-size: 24px;
  cursor: pointer;
}

.locked-asset-badge-inline {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  padding: 3px 8px;
  border-radius: 6px;
}
</style>
