<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import Breadcrumbs from '../../components/common/Breadcrumbs.vue'
import { supabase } from '../../lib/supabase.js'
import { useAuthStore } from '../../stores/auth'
import { resolveProjectStatus } from '../../utils/projectStatus.js'
import { notifyTelegramAssetUploaded, notifyTelegramProjectCompleted } from '../../services/telegramService'
import ProjectGantt from '../../components/ProjectGantt.vue'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()

// State
const projects = ref([])
const searchQuery = ref('')
const loading = ref(false)
const usersList = ref([])
const currentUserName = ref('')
const selectedStatusTab = ref('all') // 'all' | 'In Progress' | 'Pending' | 'feedback' | 'Completed'
const viewMode = ref('grid') // 'grid' | 'list' | 'kanban'
const sortOption = ref('newest') // 'newest' | 'oldest' | 'name' | 'progress' | 'due-date'

// Modal states
const showDetailModal = ref(false)
const viewingProject = ref(null)
const activeDetailTab = ref('overview') // 'overview' | 'tasks' | 'deliverables'

// Assets & Comments for project detail
const projectAssets = ref([])
const projectAssetsLoading = ref(false)
const assetCommentsMap = ref({})
const assetCommentsLoading = ref(false)
const expandedAssetId = ref(null)
const creativeLeadCommentsExist = ref(new Set())

// Tasks state
const projectTasks = ref([])
const taskDesignersMap = ref({})
const taskAssignedUserIdsMap = ref({})
const tasksLoading = ref(false)
const taskViewMode = ref('list') // 'list' | 'kanban' | 'timeline'

// Quick deliverable upload state
const showQuickAssetModal = ref(false)
const quickAssetFile = ref(null)
const quickAssetName = ref('')
const quickAssetLoading = ref(false)
const dragOverUpload = ref(false)
const selectedTaskIdForQuick = ref('')
const selectedTaskObjectForQuick = ref(null)

// Realtime
let realtimeSubscription = null

// =========================================================================
// COMPUTED & STATS
// =========================================================================
function normalizeTaskStatus(status) {
  if (!status) return 'Pending'
  const s = String(status).trim()
  if (s === 'Completed' || s === 'Complete') return 'Submitted'
  if (['Revision', 'Revision Requested', 'Needs Revision', 'Feedback', 'Revise'].includes(s)) return 'Revise'
  if (['Approval', 'Approved', 'Under Review'].includes(s)) return 'Approved'
  if (['In Progress', 'Progressing'].includes(s)) return 'In Progress'
  if (['Planning', 'Pending'].includes(s)) return 'Pending'
  if (s === 'Submitted') return 'Submitted'
  return s
}

function correlateTasksWithAssets(tasks, assets) {
  if (!tasks || tasks.length === 0) return []
  return tasks.map(task => {
    // Find asset that matches this task specifically by task_id or by name
    const matchingAsset = (assets || []).find(a =>
      (a.task_id && task.task_id && a.task_id === task.task_id) ||
      (a.project_id === task.project_id && (
        (a.asset_name && task.task_name && a.asset_name.toLowerCase().trim() === task.task_name.toLowerCase().trim()) ||
        (a.asset_name && task.task_name && a.asset_name.toLowerCase().includes(task.task_name.toLowerCase())) ||
        (a.asset_name && task.task_name && task.task_name.toLowerCase().includes(a.asset_name.toLowerCase()))
      ))
    )

    let resolvedStatus = normalizeTaskStatus(task.status)

    if (matchingAsset) {
      if (matchingAsset.status === 'Approved') {
        resolvedStatus = 'Approved'
      } else if (['Revision', 'Revision Requested', 'Needs Revision', 'Feedback'].includes(matchingAsset.status)) {
        resolvedStatus = 'Revise'
      } else if (matchingAsset.status === 'Pending' || matchingAsset.status === 'Draft') {
        if (resolvedStatus !== 'Revise') {
          resolvedStatus = 'Submitted'
        }
      }
    }

    return {
      ...task,
      status: resolvedStatus,
      matchingAsset: matchingAsset || null
    }
  })
}

function formatProjectStatusLabel(status, hasFeedback = false) {
  if (hasFeedback) return 'Feedback'
  if (!status) return 'Pending'
  const s = status.toLowerCase()
  if (s === 'pending' || s === 'planning') return 'Pending'
  if (s === 'waiting for feedback' || s === 'submitted') return 'Waiting for Feedback'
  if (s === 'in progress' || s === 'progressing' || s === 'in production') return 'Progressing'
  if (s === 'approval' || s === 'approved' || s === 'ready for client') return 'Approved'
  if (s === 'feedback' || s === 'needs feedback' || s === 'revision') return 'Feedback'
  if (s === 'completed' || s === 'complete' || s === 'delivered') return 'Complete'
  return status
}

const stats = computed(() => {
  const all = projects.value || []
  return {
    all: all.length,
    pending: all.filter(p => {
      const lbl = formatProjectStatusLabel(p.status, p.hasFeedback)
      return lbl === 'Pending' || lbl === 'Waiting for Feedback'
    }).length,
    progressing: all.filter(p => formatProjectStatusLabel(p.status, p.hasFeedback) === 'Progressing').length,
    approved: all.filter(p => formatProjectStatusLabel(p.status, p.hasFeedback) === 'Approved').length,
    feedback: all.filter(p => formatProjectStatusLabel(p.status, p.hasFeedback) === 'Feedback').length,
    complete: all.filter(p => formatProjectStatusLabel(p.status, p.hasFeedback) === 'Complete').length,
  }
})

// Filtered and Sorted Projects
const filteredProjects = computed(() => {
  let list = [...projects.value]

  // 1. Status Tab filter
  if (selectedStatusTab.value !== 'all') {
    list = list.filter(p => {
      const lbl = formatProjectStatusLabel(p.status, p.hasFeedback)
      if (selectedStatusTab.value === 'Pending') {
        return lbl === 'Pending' || lbl === 'Waiting for Feedback'
      }
      return lbl === selectedStatusTab.value
    })
  }

  // 2. Search Query filter
  if (searchQuery.value.trim()) {
    const q = searchQuery.value.toLowerCase().trim()
    list = list.filter(p =>
      (p.name && p.name.toLowerCase().includes(q)) ||
      (p.client && p.client.toLowerCase().includes(q)) ||
      (p.manager && p.manager.toLowerCase().includes(q)) ||
      (p.description && p.description.toLowerCase().includes(q))
    )
  }

  // 3. Sorting
  list.sort((a, b) => {
    if (sortOption.value === 'newest') {
      return new Date(b.raw?.created_at || 0) - new Date(a.raw?.created_at || 0)
    }
    if (sortOption.value === 'oldest') {
      return new Date(a.raw?.created_at || 0) - new Date(b.raw?.created_at || 0)
    }
    if (sortOption.value === 'name') {
      return (a.name || '').localeCompare(b.name || '')
    }
    if (sortOption.value === 'progress') {
      return (b.progress || 0) - (a.progress || 0)
    }
    if (sortOption.value === 'due-date') {
      const dateA = a.rawDueDate ? new Date(a.rawDueDate).getTime() : 9999999999999
      const dateB = b.rawDueDate ? new Date(b.rawDueDate).getTime() : 9999999999999
      return dateA - dateB
    }
    return 0
  })

  return list
})

// Kanban Columns for Project Level View: Pending, Progressing, Approved, Feedback, Complete
const kanbanProjectColumns = computed(() => [
  { id: 'Pending', label: 'Pending', icon: '⏳', color: '#f59e0b', bg: '#fffbeb' },
  { id: 'Progressing', label: 'Progressing', icon: '⚡', color: '#0284c7', bg: '#eff6ff' },
  { id: 'Approved', label: 'Approved', icon: '🏆', color: '#8b5cf6', bg: '#f5f3ff' },
  { id: 'Feedback', label: 'Feedback', icon: '💬', color: '#ec4899', bg: '#fdf2f8' },
  { id: 'Complete', label: 'Complete', icon: '✅', color: '#10b981', bg: '#f0fdf4' }
])

// Derived status for modal display
const derivedProjectStatus = computed(() => {
  if (!viewingProject.value) return { label: 'Pending', class: 'status-pending' }

  if (viewingProject.value.clientApproved || viewingProject.value.status === 'Approved') {
    return { label: 'Approved', class: 'status-approved' }
  }

  const tasks = projectTasks.value || []
  const assets = projectAssets.value || []

  if (tasks.length > 0) {
    const statuses = tasks.map(t => t.status)
    const allApproved = statuses.every(s => s === 'Approved' || s === 'Completed')
    const anyRevision = statuses.some(s => s === 'Revise' || s === 'Revision')
    const allSubmitted = (statuses.every(s => s === 'Submitted' || s === 'Approved' || s === 'Completed') && statuses.some(s => s === 'Submitted'))
    const allPending = statuses.every(s => s === 'Pending')

    if (allApproved) {
      return { label: 'Approved', class: 'status-approved' }
    }
    if (anyRevision || viewingProject.value.hasFeedback) {
      return { label: 'Feedback', class: 'status-feedback' }
    }
    if (allSubmitted) {
      return { label: 'Waiting for Feedback', class: 'status-pending' }
    }
    if (allPending) {
      return { label: 'Pending', class: 'status-pending' }
    }
    return { label: 'Progressing', class: 'status-progress' }
  }

  if (assets.length > 0) {
    const aStatuses = assets.map(a => a.status)
    const allApproved = aStatuses.every(s => s === 'Approved')
    const anyRevision = aStatuses.some(s => s === 'Revision')
    const allSubmitted = aStatuses.every(s => s === 'Pending' || s === 'Draft' || s === 'Approved')

    if (allApproved) return { label: 'Approved', class: 'status-approved' }
    if (anyRevision || viewingProject.value.hasFeedback) return { label: 'Feedback', class: 'status-feedback' }
    if (allSubmitted) return { label: 'Waiting for Feedback', class: 'status-pending' }
  }

  const formatted = formatProjectStatusLabel(viewingProject.value.status, viewingProject.value.hasFeedback)
  return {
    label: formatted,
    class: getStatusClass(formatted)
  }
})

// =========================================================================
// DATA FETCHING
// =========================================================================
async function fetchUsers() {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('name, email, role, user_id')
      .order('name', { ascending: true })
    if (error) throw error
    usersList.value = data || []
  } catch (err) {
    console.error('fetchUsers error', err)
  }
}

async function fetchProjects() {
  loading.value = true
  try {
    if (authStore.user?.id) {
      const { data: userData } = await supabase
        .from('users')
        .select('name')
        .eq('user_id', authStore.user.id)
        .single()
      if (userData?.name) {
        currentUserName.value = userData.name
      }
    }
    
    const userId = authStore.user?.id
    let projectIds = []

    if (userId) {
      // 1. Projects where designer has task assignments
      const { data: assignedTasks } = await supabase
        .from('task_assignments')
        .select('project_tasks!task_assignments_task_id_fkey(project_id)')
        .eq('designer_id', userId)

      // 2. Projects where designer uploaded assets
      const { data: uploadedAssets } = await supabase
        .from('assets')
        .select('project_id')
        .eq('uploaded_by', userId)

      // 3. Projects where designer commented
      const { data: designerComments } = await supabase
        .from('comments')
        .select('project_id')
        .eq('comment_by', userId)

      const idSet = new Set()
      ;(assignedTasks || []).forEach(a => {
        if (a.project_tasks?.project_id) idSet.add(a.project_tasks.project_id)
      })
      ;(uploadedAssets || []).forEach(a => {
        if (a.project_id) idSet.add(a.project_id)
      })
      ;(designerComments || []).forEach(c => {
        if (c.project_id) idSet.add(c.project_id)
      })

      // 4. Projects explicitly assigned by designer_name
      if (currentUserName.value) {
        const { data: nameAssignedProjects } = await supabase
          .from('projects')
          .select('project_id')
          .ilike('designer_name', `%${currentUserName.value.trim()}%`)
        
        ;(nameAssignedProjects || []).forEach(p => {
          if (p.project_id) idSet.add(p.project_id)
        })
      }

      projectIds = Array.from(idSet)
    }

    if (projectIds.length === 0) {
      projects.value = []
      loading.value = false
      return
    }

    const { data, error } = await supabase
      .from('projects')
      .select('*')
      .in('project_id', projectIds)
      .order('created_at', { ascending: false })
    if (error) throw error

    // Fetch all client approval comments
    const { data: approvalComments } = await supabase
      .from('comments')
      .select('project_id')
      .is('asset_id', null)
      .like('comment', '[Client Approval%')

    const approvedProjectIds = new Set((approvalComments || []).map(c => c.project_id))

    // Fetch creative lead comments on assets for feedback indicator
    const { data: feedbackComments } = await supabase
      .from('comments')
      .select('project_id')
      .not('asset_id', 'is', null)

    const feedbackProjectIds = new Set((feedbackComments || []).map(c => c.project_id))
    
    // Fetch earliest due date & task counts from project_tasks
    const dueDateMap = {}
    const taskCountMap = {}
    if (projectIds.length > 0) {
      const { data: tasks, error: tasksError } = await supabase
        .from('project_tasks')
        .select('project_id, due_date, status')
        .in('project_id', projectIds)

      if (!tasksError && tasks) {
        for (const task of tasks) {
          const pid = task.project_id
          if (!taskCountMap[pid]) {
            taskCountMap[pid] = { total: 0, completed: 0, statuses: [] }
          }
          taskCountMap[pid].total++
          taskCountMap[pid].statuses.push(task.status)
          if (task.status === 'Completed' || task.status === 'Approved') {
            taskCountMap[pid].completed++
          }

          if (task.due_date) {
            if (!dueDateMap[pid] || task.due_date < dueDateMap[pid]) {
              dueDateMap[pid] = task.due_date
            }
          }
        }
      }
    }

    // Fetch asset count and statuses per project
    const assetCountMap = {}
    const assetStatusesMap = {}
    const { data: allAssets } = await supabase
      .from('assets')
      .select('project_id, status')
      .in('project_id', projectIds)

    if (allAssets) {
      for (const a of allAssets) {
        assetCountMap[a.project_id] = (assetCountMap[a.project_id] || 0) + 1
        if (!assetStatusesMap[a.project_id]) assetStatusesMap[a.project_id] = []
        if (a.status) assetStatusesMap[a.project_id].push(a.status)
      }
    }
    
    projects.value = (data || []).map(p => {
      let files = []
      if (p.projects_file) {
        try {
          const parsed = JSON.parse(p.projects_file)
          files = Array.isArray(parsed) ? parsed : [p.projects_file]
        } catch {
          files = [p.projects_file]
        }
      }
      const pid = p.project_id
      const earliestTaskDue = dueDateMap[pid] || p.end_date
      const taskStats = taskCountMap[pid] || { total: 0, completed: 0, statuses: [] }
      const calculatedProgress = taskStats.total > 0
        ? Math.round((taskStats.completed / taskStats.total) * 100)
        : getProgressFromStatus(p.status)

      let resolvedStatus = resolveProjectStatus(p.status, p.start_date)
      const pAssetStatuses = assetStatusesMap[pid] || []

      if (approvedProjectIds.has(pid) || p.status === 'Approved') {
        resolvedStatus = 'Approved'
      } else if (taskStats.total > 0) {
        const statuses = taskStats.statuses
        const allApproved = statuses.every(s => s === 'Approved' || s === 'Completed')
        const anyRevision = statuses.some(s => s === 'Revise' || s === 'Revision') || pAssetStatuses.some(s => s === 'Revision')
        const allSubmitted = (statuses.every(s => s === 'Submitted' || s === 'Approved' || s === 'Completed') && statuses.some(s => s === 'Submitted')) ||
          (pAssetStatuses.length > 0 && pAssetStatuses.every(s => s === 'Pending' || s === 'Draft' || s === 'Approved'))
        const allPending = statuses.every(s => s === 'Pending') && pAssetStatuses.length === 0

        if (allApproved) {
          resolvedStatus = 'Approved'
        } else if (anyRevision || feedbackProjectIds.has(pid)) {
          resolvedStatus = 'Feedback'
        } else if (allSubmitted) {
          resolvedStatus = 'Waiting for Feedback'
        } else if (allPending) {
          resolvedStatus = 'Pending'
        } else {
          resolvedStatus = 'Progressing'
        }
      } else if (pAssetStatuses.length > 0) {
        const allApproved = pAssetStatuses.every(s => s === 'Approved')
        const anyRevision = pAssetStatuses.some(s => s === 'Revision')
        const allSubmitted = pAssetStatuses.every(s => s === 'Pending' || s === 'Draft' || s === 'Approved')

        if (allApproved) resolvedStatus = 'Approved'
        else if (anyRevision || feedbackProjectIds.has(pid)) resolvedStatus = 'Feedback'
        else if (allSubmitted) resolvedStatus = 'Waiting for Feedback'
      }

      return {
        id: p.project_id || p.id,
        project_id: p.project_id,
        name: p.project_name || 'Untitled Project',
        client: p.client_name || 'Direct Client',
        description: p.description || '',
        status: resolvedStatus,
        statusClass: getStatusClass(resolvedStatus),
        rawDueDate: earliestTaskDue,
        dueDate: earliestTaskDue ? formatDate(earliestTaskDue) : 'No deadline',
        dueDateBadge: getDueDateBadge(earliestTaskDue),
        startDate: p.start_date || null,
        progress: calculatedProgress,
        barColor: getStatusColor(resolvedStatus),
        manager: p.manager_lead_name || 'Creative Lead',
        designer: p.designer_name || 'Assigned',
        projects_files: files,
        taskStats,
        assetCount: assetCountMap[pid] || 0,
        hasFeedback: feedbackProjectIds.has(pid),
        clientApproved: approvedProjectIds.has(p.project_id),
        raw: { ...p, status: resolvedStatus }
      }
    })

    // Auto-open project detail modal if projectId query parameter is present
    const queryProjectId = route.query.projectId
    if (queryProjectId) {
      const proj = projects.value.find(p => p.project_id === queryProjectId)
      if (proj) {
        openDetailModal(proj)
      }
    }
  } catch (err) {
    console.error('fetchProjects error', err)
  } finally {
    loading.value = false
  }
}

// =========================================================================
// PROJECT DETAIL ACTIONS & TABS
// =========================================================================
async function openDetailModal(proj, defaultTab = 'overview') {
  viewingProject.value = proj
  activeDetailTab.value = defaultTab
  showDetailModal.value = true
  await fetchProjectAssets(proj.project_id)
  await fetchProjectTasks(proj.project_id)
  fetchAssetComments(proj.project_id)
}

async function fetchProjectAssets(projectId) {
  if (!projectId) return
  projectAssetsLoading.value = true
  try {
    const { data, error } = await supabase
      .from('assets')
      .select('*, users!assets_uploaded_by_fkey(name)')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })
    if (error) throw error
    projectAssets.value = (data || []).map(a => ({
      asset_id: a.asset_id,
      asset_name: a.asset_name,
      file_name: a.file_name,
      file_type: a.file_type,
      file_size: a.file_size,
      current_version: a.current_version || 1,
      status: a.status || 'Pending',
      author: a.users?.name || 'Unknown',
      created_at: a.created_at,
      file_path: a.file_path,
      uploaded_by: a.uploaded_by,
      task_id: a.task_id,
    }))

    // Re-correlate existing tasks if already loaded
    if (projectTasks.value && projectTasks.value.length > 0) {
      projectTasks.value = correlateTasksWithAssets(projectTasks.value, projectAssets.value)
    }
  } catch (err) {
    console.error('fetchProjectAssets error', err)
    projectAssets.value = []
  } finally {
    projectAssetsLoading.value = false
  }
}

async function fetchProjectTasks(projectId) {
  if (!projectId) return
  tasksLoading.value = true
  try {
    const { data: tasks, error: tasksError } = await supabase
      .from('project_tasks')
      .select('*, task_assignments(*)')
      .eq('project_id', projectId)
      .order('created_at', { ascending: true })
    if (tasksError) throw tasksError

    // Correlate tasks with projectAssets
    projectTasks.value = correlateTasksWithAssets(tasks || [], projectAssets.value || [])

    if (projectTasks.value.length > 0) {
      const taskIds = projectTasks.value.map(t => t.task_id)
      const { data: assignments, error: assignError } = await supabase
        .from('task_assignments')
        .select('*, users!task_assignments_designer_id_fkey(name)')
        .in('task_id', taskIds)
      if (assignError) throw assignError

      const map = {}
      const userIdsMap = {}
      for (const task of projectTasks.value) {
        const taskAssignments = (assignments || []).filter(a => a.task_id === task.task_id)
        map[task.task_id] = taskAssignments.map(a => a.users?.name || 'Assigned Designer')
        userIdsMap[task.task_id] = taskAssignments.map(a => a.designer_id)
      }
      taskDesignersMap.value = map
      taskAssignedUserIdsMap.value = userIdsMap
    } else {
      taskDesignersMap.value = {}
      taskAssignedUserIdsMap.value = {}
    }
  } catch (err) {
    console.error('fetchProjectTasks error', err)
    projectTasks.value = []
  } finally {
    tasksLoading.value = false
  }
}

async function fetchAssetComments(projectId) {
  if (!projectId) return
  assetCommentsLoading.value = true
  try {
    const { data, error } = await supabase
      .from('comments')
      .select('*, users!comments_comment_by_fkey(name)')
      .eq('project_id', projectId)
      .not('asset_id', 'is', null)
      .order('created_at', { ascending: true })
    if (error) throw error
    
    const map = {}
    for (const c of data || []) {
      if (!map[c.asset_id]) map[c.asset_id] = []
      map[c.asset_id].push({
        ...c,
        author: c.users?.name || 'Creative Lead',
      })
    }
    assetCommentsMap.value = map
    
    const commentedSet = new Set()
    for (const assetId in map) {
      if ((map[assetId] || []).length > 0) {
        commentedSet.add(assetId)
      }
    }
    creativeLeadCommentsExist.value = commentedSet
  } catch (err) {
    console.error('fetchAssetComments error', err)
    assetCommentsMap.value = {}
  } finally {
    assetCommentsLoading.value = false
  }
}

function isMyAssignedTask(task) {
  if (!task || typeof task !== 'object' || !task.task_id) return false
  const currentUserId = authStore.user?.id
  if (!currentUserId) return false

  const assignedIds = taskAssignedUserIdsMap.value[task.task_id] || []
  if (assignedIds.includes(currentUserId)) return true

  if (Array.isArray(task.task_assignments) && task.task_assignments.some(a => a.designer_id === currentUserId)) {
    return true
  }

  if (task.designer_id === currentUserId || task.assigned_to === currentUserId) {
    return true
  }

  if (currentUserName.value) {
    const curName = currentUserName.value.trim().toLowerCase()
    const taskDesigners = taskDesignersMap.value[task.task_id] || []
    if (taskDesigners.some(name => name && name.toLowerCase().includes(curName))) {
      return true
    }
    if (task.designer_name && task.designer_name.toLowerCase().includes(curName)) {
      return true
    }
  }

  return false
}

function formatTaskStatusBadge(status) {
  const map = {
    'Pending': '⏳ Pending',
    'In Progress': '⚡ In Progress',
    'Submitted': '📤 Submitted',
    'Revise': '🔄 Revise',
    'Approved': '✅ Approved',
    'Completed': '✅ Completed'
  }
  return map[status] || status
}

async function syncProjectStatus(projectId) {
  if (!projectId) return
  try {
    const { data: allTasks, error: tasksError } = await supabase
      .from('project_tasks')
      .select('status')
      .eq('project_id', projectId)
    if (tasksError) throw tasksError

    const { data: allAssets } = await supabase
      .from('assets')
      .select('status')
      .eq('project_id', projectId)

    const taskStatuses = (allTasks || []).map(t => t.status)
    const assetStatuses = (allAssets || []).map(a => a.status)

    let dbProjectStatus = 'In Progress'

    const allApproved = (taskStatuses.length > 0 && taskStatuses.every(s => s === 'Approved' || s === 'Completed')) ||
      (assetStatuses.length > 0 && assetStatuses.every(s => s === 'Approved'))
    const allPending = (taskStatuses.length > 0 && taskStatuses.every(s => s === 'Pending')) &&
      (!assetStatuses || assetStatuses.length === 0)

    if (allApproved) {
      dbProjectStatus = 'Approved'
    } else if (allPending) {
      dbProjectStatus = 'Pending'
    } else {
      dbProjectStatus = 'In Progress'
    }

    await supabase
      .from('projects')
      .update({ status: dbProjectStatus })
      .eq('project_id', projectId)

    if (viewingProject.value && viewingProject.value.project_id === projectId) {
      viewingProject.value.status = dbProjectStatus
    }
    const proj = projects.value.find(p => p.project_id === projectId)
    if (proj) {
      proj.status = dbProjectStatus
      proj.statusClass = getStatusClass(dbProjectStatus)
      proj.barColor = getStatusColor(dbProjectStatus)
    }

    if (dbProjectStatus === 'Approved') {
      const { data: projData } = await supabase
        .from('projects')
        .select('project_name, client_name')
        .eq('project_id', projectId)
        .single()
      if (projData) {
        notifyTelegramProjectCompleted({
          projectId,
          projectName: projData.project_name,
          clientName: projData.client_name,
        }).catch(e => console.warn('notifyTelegramProjectCompleted error:', e))
      }
    }
  } catch (err) {
    console.error('syncProjectStatus error', err)
  }
}

async function updateTaskStatus(task, newStatus) {
  if (!isMyAssignedTask(task)) {
    console.warn('Cannot update status for tasks assigned to other designers')
    return
  }
  try {
    const { error } = await supabase
      .from('project_tasks')
      .update({ status: newStatus })
      .eq('task_id', task.task_id)
    if (error) {
      if (error.message?.includes('check constraint')) {
        const fallback = (newStatus === 'Approved' || newStatus === 'Submitted') ? 'Completed' : 'In Progress'
        await supabase.from('project_tasks').update({ status: fallback }).eq('task_id', task.task_id)
      } else {
        throw error
      }
    }
    task.status = newStatus

    // Synchronize matching asset row in assets table
    try {
      let targetAssetStatus = 'Pending'
      if (newStatus === 'In Progress') targetAssetStatus = 'In Progress'
      else if (newStatus === 'Pending') targetAssetStatus = 'Pending'
      else if (newStatus === 'Submitted') targetAssetStatus = 'Pending'
      else if (newStatus === 'Revise') targetAssetStatus = 'Revision'
      else if (newStatus === 'Approved') targetAssetStatus = 'Approved'

      if (task.project_id && task.task_name) {
        const { data: nameAssets } = await supabase
          .from('assets')
          .select('asset_id, asset_name')
          .eq('project_id', task.project_id)
        if (nameAssets && nameAssets.length > 0) {
          const tClean = task.task_name.toLowerCase().trim()
          const matched = nameAssets.filter(a => {
            const aClean = (a.asset_name || '').toLowerCase().trim()
            return aClean === tClean || aClean.includes(tClean) || tClean.includes(aClean)
          })
          if (matched.length > 0) {
            const aIds = matched.map(a => a.asset_id)
            await supabase.from('assets').update({ status: targetAssetStatus, updated_at: new Date().toISOString() }).in('asset_id', aIds)
          }
        }
      }
    } catch (assetSyncErr) {
      console.warn('Sync asset status notice:', assetSyncErr)
    }

    const projectId = task.project_id
    if (!projectId) return

    await syncProjectStatus(projectId)
  } catch (err) {
    console.error('updateTaskStatus error', err)
  }
}

// Drag & drop handlers for Task Kanban inside modal
function handleTaskDragStart(e, task) {
  if (!isMyAssignedTask(task)) {
    e.preventDefault()
    return
  }
  e.dataTransfer.setData('text/plain', JSON.stringify({ task_id: task.task_id }))
  e.dataTransfer.effectAllowed = 'move'
}

async function handleTaskDrop(e, columnStatus) {
  e.preventDefault()
  try {
    const dataStr = e.dataTransfer.getData('text/plain')
    if (!dataStr) return
    const { task_id } = JSON.parse(dataStr)
    const task = projectTasks.value.find(t => t.task_id === task_id)
    if (task && isMyAssignedTask(task) && task.status !== columnStatus) {
      await updateTaskStatus(task, columnStatus)
    }
  } catch (err) {
    console.error('handleTaskDrop error', err)
  }
}

function hasCreativeLeadComment(assetId) {
  return creativeLeadCommentsExist.value.has(assetId)
}

function toggleAssetComments(asset) {
  if (expandedAssetId.value === asset.asset_id) {
    expandedAssetId.value = null
  } else {
    expandedAssetId.value = asset.asset_id
  }
}

function viewAssetDetail(asset) {
  showDetailModal.value = false
  router.push({ name: 'designer-asset-detail', params: { assetId: asset.asset_id } })
}

// Quick Deliverable Upload
function openQuickAssetModal(presetTask = null) {
  // If invoked directly from an event handler like @click="openQuickAssetModal",
  // presetTask will receive the PointerEvent/MouseEvent, not a task object.
  const isActualTask = !!(presetTask && typeof presetTask === 'object' && presetTask.task_id)
  const task = isActualTask ? presetTask : null

  if (isActualTask && !isMyAssignedTask(task)) {
    console.warn('Cannot upload deliverables to other designers\' tasks')
    return
  }
  if (task) {
    selectedTaskIdForQuick.value = task.task_id
    selectedTaskObjectForQuick.value = task
    quickAssetName.value = task.task_name || ''
  } else {
    const myTasks = (projectTasks.value || []).filter(t => isMyAssignedTask(t))
    if (myTasks.length === 1) {
      onSelectTaskForQuick(myTasks[0].task_id)
    } else {
      selectedTaskIdForQuick.value = ''
      selectedTaskObjectForQuick.value = null
      quickAssetName.value = ''
    }
  }
  quickAssetFile.value = null
  showQuickAssetModal.value = true
}

function onSelectTaskForQuick(taskId) {
  selectedTaskIdForQuick.value = taskId
  if (taskId && taskId !== '__custom__') {
    const task = (projectTasks.value || []).find(t => t.task_id === taskId)
    if (task) {
      selectedTaskObjectForQuick.value = task
      quickAssetName.value = task.task_name
      return
    }
  }
  selectedTaskObjectForQuick.value = null
  if (taskId === '__custom__') {
    quickAssetName.value = ''
  }
}

function handleQuickAssetFileChange(e) {
  const file = e.target.files && e.target.files[0]
  if (file) {
    quickAssetFile.value = file
    if (!quickAssetName.value) {
      quickAssetName.value = file.name.replace(/\.[^/.]+$/, '')
    }
  }
}

function handleDropFile(e) {
  dragOverUpload.value = false
  const file = e.dataTransfer.files && e.dataTransfer.files[0]
  if (file) {
    quickAssetFile.value = file
    if (!quickAssetName.value) {
      quickAssetName.value = file.name.replace(/\.[^/.]+$/, '')
    }
  }
}

async function submitQuickAsset() {
  if (!quickAssetFile.value || !viewingProject.value) return
  if (!quickAssetName.value.trim()) {
    alert('Please enter or select an asset name.')
    return
  }
  quickAssetLoading.value = true
  try {
    const file = quickAssetFile.value
    const projectId = viewingProject.value.project_id
    const timestamp = Date.now()
    const storagePath = `${projectId}/${timestamp}-${file.name}`

    const { error: uploadErr } = await supabase.storage
      .from('assets')
      .upload(storagePath, file, { contentType: file.type || 'application/octet-stream', upsert: true })
    if (uploadErr) throw uploadErr

    const { data: urlData } = supabase.storage.from('assets').getPublicUrl(storagePath)
    const publicUrl = urlData?.publicUrl || storagePath

    let finalAsset = null
    const targetName = quickAssetName.value.trim() || file.name
    const linkedTaskId = selectedTaskObjectForQuick.value?.task_id || null

    // Check if asset already exists for this task or name
    const existingAsset = (projectAssets.value || []).find(a =>
      (linkedTaskId && a.task_id === linkedTaskId) ||
      (a.project_id === projectId && a.asset_name && targetName && a.asset_name.toLowerCase().trim() === targetName.toLowerCase().trim())
    )

    if (existingAsset) {
      const curVersion = existingAsset.current_version || 1
      const nextVersion = curVersion + 1

      // 1. Archive prior version if not present
      const { data: verCheck } = await supabase
        .from('asset_versions')
        .select('version_id')
        .eq('asset_id', existingAsset.asset_id)
        .eq('version_number', curVersion)

      if (!verCheck || verCheck.length === 0) {
        await supabase
          .from('asset_versions')
          .insert({
            asset_id: existingAsset.asset_id,
            version_number: curVersion,
            uploaded_by: existingAsset.uploaded_by || authStore.user?.id,
            file_name: existingAsset.file_name,
            file_path: existingAsset.file_path,
            file_type: existingAsset.file_type || 'application/octet-stream',
            file_size: existingAsset.file_size || 0,
          })
      }

      // 2. Update existing asset row
      const { data: updatedAsset, error: updateAssetError } = await supabase
        .from('assets')
        .update({
          file_name: file.name,
          file_path: publicUrl,
          file_size: file.size,
          file_type: file.type || 'application/octet-stream',
          current_version: nextVersion,
          status: 'Pending',
          updated_at: new Date().toISOString()
        })
        .eq('asset_id', existingAsset.asset_id)
        .select()
        .single()
      if (updateAssetError) throw updateAssetError
      finalAsset = updatedAsset

      // 3. Insert new version record
      await supabase
        .from('asset_versions')
        .insert({
          asset_id: existingAsset.asset_id,
          version_number: nextVersion,
          uploaded_by: authStore.user?.id,
          file_name: file.name,
          file_path: publicUrl,
          file_type: file.type || 'application/octet-stream',
          file_size: file.size,
        })
    } else {
      const { data: insertedAsset, error: insertErr } = await supabase
        .from('assets')
        .insert({
          asset_name: targetName,
          project_id: projectId,
          file_name: file.name,
          file_path: publicUrl,
          file_size: file.size,
          file_type: file.type || 'application/octet-stream',
          uploaded_by: authStore.user?.id,
          status: 'Pending',
          current_version: 1,
        })
        .select()
        .single()
      if (insertErr) throw insertErr
      finalAsset = insertedAsset

      if (insertedAsset?.asset_id) {
        try {
          await supabase.from('asset_versions').insert({
            asset_id: insertedAsset.asset_id,
            version_number: 1,
            uploaded_by: authStore.user?.id,
            file_name: file.name,
            file_path: publicUrl,
            file_type: file.type || 'application/octet-stream',
            file_size: file.size,
          })
        } catch (verErr) {
          console.warn('asset_versions insert notice:', verErr)
        }
      }
    }

    // Advance linked task status to 'Submitted'
    if (selectedTaskObjectForQuick.value) {
      try {
        await supabase
          .from('project_tasks')
          .update({ status: 'Submitted' })
          .eq('task_id', selectedTaskObjectForQuick.value.task_id)
        selectedTaskObjectForQuick.value.status = 'Submitted'
      } catch (taskErr) {
        console.warn('Could not auto-advance task status:', taskErr)
      }
    }

    // Dispatch Telegram notification directly to Creative Lead & Broadcast
    notifyTelegramAssetUploaded({
      assetId: finalAsset?.asset_id,
      assetName: targetName,
      projectId: projectId,
      projectName: viewingProject.value?.name,
      uploaderId: authStore.user?.id,
      uploaderName: currentUserName.value || authStore.userName || authStore.user?.email,
      version: finalAsset?.current_version || 1,
    }).catch(e => console.warn('Telegram notification error:', e))

    showQuickAssetModal.value = false
    quickAssetFile.value = null
    quickAssetName.value = ''
    selectedTaskIdForQuick.value = ''
    selectedTaskObjectForQuick.value = null
    await fetchProjectAssets(projectId)
    await fetchProjectTasks(projectId)
    await syncProjectStatus(projectId)
    await fetchProjects()
  } catch (err) {
    console.error('submitQuickAsset error:', err)
    alert('Failed to upload deliverable: ' + (err.message || err))
  } finally {
    quickAssetLoading.value = false
  }
}

// Helpers
function formatAssetStatusLabel(status) {
  const map = {
    'Pending': 'Waiting for Feedback',
    'Draft': 'Waiting for Feedback',
    'Revision': 'Needs Revision',
    'Approved': 'Approved',
  }
  return map[status] || status || 'Waiting for Feedback'
}

function getStatusClass(status) {
  const s = (status || '').toLowerCase()
  if (s === 'pending' || s === 'planning' || s === 'waiting for feedback') return 'status-pending'
  if (s === 'in progress' || s === 'progressing' || s === 'in production') return 'status-progress'
  if (s === 'approval' || s === 'approved' || s === 'ready for client') return 'status-approved'
  if (s === 'feedback' || s === 'needs feedback' || s === 'revision') return 'status-feedback'
  if (s === 'completed' || s === 'complete' || s === 'delivered') return 'status-completed'
  return 'status-pending'
}

function getStatusDotColor(status) {
  const map = {
    'Approved': '#10b981',
    'Pending': '#f59e0b',
    'Revision': '#ef4444',
    'Draft': '#94a3b8',
    'Waiting for Feedback': '#f59e0b',
    'Needs Revision': '#ef4444',
  }
  const s = String(status || '').toLowerCase().trim()
  if (s === 'pending' || s === 'draft' || s === 'planning' || s === 'waiting for feedback') return '#f59e0b'
  if (s === 'revision' || s === 'revision requested' || s === 'needs revision' || s === 'feedback') return '#ef4444'
  if (s === 'approved' || s === 'complete' || s === 'completed') return '#10b981'
  if (s === 'in progress' || s === 'progressing') return '#0284c7'
  return map[status] || '#f59e0b'
}

function getStatusColor(status) {
  const s = (status || '').toLowerCase()
  if (s === 'pending' || s === 'planning') return '#f59e0b'
  if (s === 'in progress' || s === 'progressing') return '#0284c7'
  if (s === 'approval' || s === 'approved') return '#10b981'
  if (s === 'feedback') return '#ec4899'
  if (s === 'completed' || s === 'complete') return '#10b981'
  return '#64748b'
}

function getProgressFromStatus(status) {
  const map = {
    'Pending': 20,
    'Planning': 20,
    'In Progress': 50,
    'Approved': 80,
    'Completed': 100,
  }
  return map[status] || 0
}

function getClientInitials(name) {
  if (!name || name === 'Direct Client') return 'CL'
  return name.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2)
}

function formatDate(dateStr) {
  if (!dateStr) return 'No due date'
  const d = new Date(dateStr)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function formatDateFull(dateStr) {
  if (!dateStr) return 'Not set'
  return new Date(dateStr).toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric'
  })
}

function formatDateTime(dateStr) {
  if (!dateStr) return 'Just now'
  return new Date(dateStr).toLocaleString('en-US', {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
  })
}

function getDueDateBadge(dateStr) {
  if (!dateStr) return null
  const target = new Date(dateStr)
  target.setHours(0, 0, 0, 0)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const diffDays = Math.round((target - today) / (1000 * 60 * 60 * 24))

  if (diffDays < 0) {
    return { text: `${Math.abs(diffDays)}d overdue`, class: 'overdue', icon: '⚠️' }
  } else if (diffDays === 0) {
    return { text: 'Due today', class: 'due-today', icon: '⏳' }
  } else if (diffDays <= 3) {
    return { text: `${diffDays}d left`, class: 'due-soon', icon: '⏱️' }
  }
  return { text: target.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), class: 'normal', icon: '📅' }
}

function isImage(url) {
  return url && /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(url)
}

function isVideo(url) {
  return url && /\.(mp4|webm|ogg|mov|avi)$/i.test(url)
}

function getFileIcon(url) {
  if (isImage(url)) return '🖼️'
  if (isVideo(url)) return '🎬'
  if (url && /\.pdf$/i.test(url)) return '📕'
  if (url && /\.(zip|rar|7z)$/i.test(url)) return '📦'
  return '📄'
}

function getFileIconForType(mime) {
  if (!mime) return '📄'
  if (mime.includes('image')) return '🖼️'
  if (mime.includes('video')) return '🎬'
  if (mime.includes('pdf')) return '📕'
  return '📦'
}

function getFileName(url) {
  if (!url) return ''
  return url.split('/').pop()
}

function openFileInNewTab(url) {
  window.open(url, '_blank')
}

// Watchers and Lifecycle
watch(() => route.query.projectId, (newProjectId) => {
  if (newProjectId) {
    const proj = projects.value.find(p => p.project_id === newProjectId)
    if (proj) openDetailModal(proj)
  }
})

onMounted(() => {
  fetchProjects()
  fetchUsers()

  realtimeSubscription = supabase
    .channel('designer-project-sync')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => {
      fetchProjects()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'project_tasks' }, () => {
      if (viewingProject.value) {
        fetchProjectTasks(viewingProject.value.project_id)
      }
      fetchProjects()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'task_assignments' }, () => {
      if (viewingProject.value) {
        fetchProjectTasks(viewingProject.value.project_id)
      }
      fetchProjects()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'assets' }, () => {
      if (viewingProject.value) {
        fetchProjectAssets(viewingProject.value.project_id)
      }
      fetchProjects()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'comments' }, () => {
      if (viewingProject.value) {
        fetchAssetComments(viewingProject.value.project_id)
      }
      fetchProjects()
    })
    .subscribe()
})

onBeforeUnmount(() => {
  if (realtimeSubscription) {
    supabase.removeChannel(realtimeSubscription)
  }
})
</script>

<template>
  <DashboardLayout>
    <div class="designer-projects-wrapper">
      <!-- Breadcrumbs Navigation -->
      <Breadcrumbs :items="[{ label: 'Designer', to: '/designer/dashboard' }, { label: 'Project Management' }]" />
      
      <!-- Modern Top Control Bar (Clean & Compact) -->
      <div class="projects-top-bar">
        <div class="top-title-group">
          <div class="title-badge-row">
            <h1 class="page-title">Project Management</h1>
            <span class="projects-counter-badge">{{ projects.length }} Assigned</span>
          </div>
          <p class="page-subtitle">Your assigned production pipelines, client creative briefs, and deliverable review feedback.</p>
        </div>

        <div class="top-actions-cluster">
          <!-- Refresh Button -->
          <button class="btn-refresh" :class="{ 'is-spinning': loading }" @click="fetchProjects" title="Refresh project list">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
            </svg>
            <span>Refresh</span>
          </button>

          <!-- Sort Selector -->
          <div class="sort-box">
            <select v-model="sortOption" class="sort-dropdown">
              <option value="newest">Newest First</option>
              <option value="due-date">Due Date (Soonest)</option>
              <option value="progress">Progress (High-Low)</option>
              <option value="name">Alphabetical (A-Z)</option>
              <option value="oldest">Oldest First</option>
            </select>
          </div>

          <!-- View Mode Toggle -->
          <div class="view-switch-box">
            <button
              type="button"
              class="view-btn"
              :class="{ active: viewMode === 'grid' }"
              @click="viewMode = 'grid'"
              title="Grid View"
            >
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="3" width="7" height="7" rx="1.5"/>
                <rect x="14" y="3" width="7" height="7" rx="1.5"/>
                <rect x="14" y="14" width="7" height="7" rx="1.5"/>
                <rect x="3" y="14" width="7" height="7" rx="1.5"/>
              </svg>
            </button>
            <button
              type="button"
              class="view-btn"
              :class="{ active: viewMode === 'list' }"
              @click="viewMode = 'list'"
              title="List View"
            >
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="8" y1="6" x2="21" y2="6"/>
                <line x1="8" y1="12" x2="21" y2="12"/>
                <line x1="8" y1="18" x2="21" y2="18"/>
                <line x1="3" y1="6" x2="3.01" y2="6"/>
                <line x1="3" y1="12" x2="3.01" y2="12"/>
                <line x1="3" y1="18" x2="3.01" y2="18"/>
              </svg>
            </button>
            <button
              type="button"
              class="view-btn"
              :class="{ active: viewMode === 'kanban' }"
              @click="viewMode = 'kanban'"
              title="Kanban View"
            >
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="3" width="5" height="18" rx="1"/>
                <rect x="10" y="3" width="5" height="12" rx="1"/>
                <rect x="17" y="3" width="5" height="15" rx="1"/>
              </svg>
            </button>
          </div>
        </div>
      </div>

      <!-- Modern Integrated Filter Bar (Search + Status Tabs) -->
      <div class="projects-filter-bar">
        <!-- Search Field -->
        <div class="search-wrap">
          <svg viewBox="0 0 24 24" width="16" height="16" class="search-svg">
            <circle cx="11" cy="11" r="8" stroke="currentColor" stroke-width="2" fill="none"/>
            <path d="M21 21L16.65 16.65" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          </svg>
          <input
            v-model="searchQuery"
            type="text"
            placeholder="Search projects, client names, leads, briefs..."
            class="search-input"
          />
          <button v-if="searchQuery" class="clear-search-btn" @click="searchQuery = ''">✕</button>
        </div>

        <!-- Status Filter Pills with Counts -->
        <div class="filter-pills-row">
          <button
            class="filter-pill"
            :class="{ active: selectedStatusTab === 'all' }"
            @click="selectedStatusTab = 'all'"
          >
            All <span class="pill-number">{{ stats.all }}</span>
          </button>
          <button
            class="filter-pill pill-pending"
            :class="{ active: selectedStatusTab === 'Pending' }"
            @click="selectedStatusTab = 'Pending'"
          >
            Pending <span class="pill-number">{{ stats.pending }}</span>
          </button>
          <button
            class="filter-pill pill-progress"
            :class="{ active: selectedStatusTab === 'Progressing' }"
            @click="selectedStatusTab = 'Progressing'"
          >
            Progressing <span class="pill-number">{{ stats.progressing }}</span>
          </button>
          <button
            class="filter-pill pill-approved"
            :class="{ active: selectedStatusTab === 'Approved' }"
            @click="selectedStatusTab = 'Approved'"
          >
            Approved <span class="pill-number">{{ stats.approved }}</span>
          </button>
          <button
            class="filter-pill pill-feedback"
            :class="{ active: selectedStatusTab === 'Feedback' }"
            @click="selectedStatusTab = 'Feedback'"
          >
            Feedback <span class="pill-number">{{ stats.feedback }}</span>
          </button>
          <button
            class="filter-pill pill-completed"
            :class="{ active: selectedStatusTab === 'Complete' }"
            @click="selectedStatusTab = 'Complete'"
          >
            Complete <span class="pill-number">{{ stats.complete }}</span>
          </button>
        </div>
      </div>

      <!-- Loading State -->
      <div v-if="loading && projects.length === 0" class="loading-state-card">
        <div class="spinner-circle"></div>
        <p>Loading projects...</p>
      </div>

      <!-- Empty State -->
      <div v-else-if="filteredProjects.length === 0" class="empty-state-card">
        <div class="empty-icon">📁</div>
        <h3>No projects found</h3>
        <p v-if="searchQuery">
          No matching projects for "<strong>{{ searchQuery }}</strong>".
        </p>
        <p v-else>
          You have no assigned projects in this view.
        </p>
        <button v-if="searchQuery || selectedStatusTab !== 'all'" class="btn-reset" @click="searchQuery = ''; selectedStatusTab = 'all'">
          Reset Filters
        </button>
      </div>

      <!-- ========================================================= -->
      <!-- VIEW 1: GRID CARDS VIEW                                   -->
      <!-- ========================================================= -->
      <div v-else-if="viewMode === 'grid'" class="projects-grid">
        <div
          v-for="proj in filteredProjects"
          :key="proj.id"
          class="project-card"
          @click="openDetailModal(proj)"
        >
          <!-- Top Row: Client Avatar + Status Badge -->
          <div class="card-top-header">
            <div class="client-chip">
              <span class="client-avatar">{{ getClientInitials(proj.client) }}</span>
              <span class="client-name" :title="proj.client">{{ proj.client }}</span>
            </div>

            <div class="badges-group">
              <span v-if="proj.clientApproved" class="badge-approved" title="Client Approved">
                ✓ Approved
              </span>
              <span v-if="proj.hasFeedback" class="badge-feedback" title="Lead review feedback waiting">
                💬 Feedback
              </span>
              <span class="status-badge" :class="proj.statusClass">
                {{ formatProjectStatusLabel(proj.status, proj.hasFeedback) }}
              </span>
            </div>
          </div>

          <!-- Project Title & Description -->
          <div class="card-content-body">
            <h3 class="proj-title">{{ proj.name }}</h3>
            <p v-if="proj.description" class="proj-brief">{{ proj.description }}</p>
            <p v-else class="proj-brief placeholder">No creative brief provided</p>
          </div>

          <!-- Metadata Grid -->
          <div class="card-meta-block">
            <div class="meta-item">
              <span class="meta-lbl">Creative Lead</span>
              <span class="meta-val" :title="proj.manager">{{ proj.manager }}</span>
            </div>
            <div class="meta-item">
              <span class="meta-lbl">Deadline</span>
              <span v-if="proj.dueDateBadge" class="meta-deadline" :class="proj.dueDateBadge.class">
                {{ proj.dueDateBadge.icon }} {{ proj.dueDateBadge.text }}
              </span>
              <span v-else class="meta-val">{{ proj.dueDate }}</span>
            </div>
          </div>

          <!-- Progress Bar -->
          <div class="card-progress-block">
            <div class="progress-labels">
              <span>Task Progress</span>
              <span class="progress-num" :style="{ color: proj.barColor }">{{ proj.progress }}%</span>
            </div>
            <div class="progress-bar-bg">
              <div class="progress-bar-val" :style="{ width: proj.progress + '%', backgroundColor: proj.barColor }"></div>
            </div>
          </div>

          <!-- Footer Actions & Counters -->
          <div class="card-footer-row">
            <div class="footer-counters">
              <span class="cnt-pill">
                🎨 {{ proj.assetCount }} {{ proj.assetCount === 1 ? 'asset' : 'assets' }}
              </span>
              <span v-if="proj.taskStats.total > 0" class="cnt-pill">
                ☑️ {{ proj.taskStats.completed }}/{{ proj.taskStats.total }}
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- ========================================================= -->
      <!-- VIEW 2: LIST / TABLE VIEW                                -->
      <!-- ========================================================= -->
      <div v-else-if="viewMode === 'list'" class="projects-table-card">
        <table class="modern-table">
          <thead>
            <tr>
              <th>Project & Client</th>
              <th>Status</th>
              <th>Creative Lead</th>
              <th>Deadline</th>
              <th>Progress</th>
              <th>Deliverables</th>
              <th class="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="proj in filteredProjects"
              :key="proj.id"
              class="table-row"
              @click="openDetailModal(proj)"
            >
              <td class="col-title-client">
                <div class="table-client-wrap">
                  <div class="table-initials">{{ getClientInitials(proj.client) }}</div>
                  <div>
                    <div class="table-p-name">
                      {{ proj.name }}
                      <span v-if="proj.clientApproved" class="table-tick" title="Client Approved">✓</span>
                      <span v-if="proj.hasFeedback" class="table-feedback-icon" title="Feedback Available">💬</span>
                    </div>
                    <div class="table-c-name">{{ proj.client }}</div>
                  </div>
                </div>
              </td>
              <td>
                <span class="status-badge" :class="proj.statusClass">
                  {{ formatProjectStatusLabel(proj.status, proj.hasFeedback) }}
                </span>
              </td>
              <td>
                <span class="table-lead-txt">{{ proj.manager }}</span>
              </td>
              <td>
                <span v-if="proj.dueDateBadge" class="meta-deadline" :class="proj.dueDateBadge.class">
                  {{ proj.dueDateBadge.icon }} {{ proj.dueDateBadge.text }}
                </span>
                <span v-else class="table-plain-txt">{{ proj.dueDate }}</span>
              </td>
              <td class="col-progress">
                <div class="table-prog-wrap">
                  <div class="table-prog-bg">
                    <div class="table-prog-fill" :style="{ width: proj.progress + '%', backgroundColor: proj.barColor }"></div>
                  </div>
                  <span class="table-prog-txt">{{ proj.progress }}%</span>
                </div>
              </td>
              <td>
                <span class="table-asset-tag">🎨 {{ proj.assetCount }}</span>
              </td>
              <td class="text-right" @click.stop>
                <button class="table-workspace-btn" @click="openDetailModal(proj)">
                  Workspace
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- ========================================================= -->
      <!-- VIEW 3: KANBAN PIPELINE VIEW                              -->
      <!-- ========================================================= -->
      <div v-else-if="viewMode === 'kanban'" class="projects-kanban-grid">
        <div
          v-for="col in kanbanProjectColumns"
          :key="col.id"
          class="kanban-col"
        >
          <div class="kanban-col-head" :style="{ borderTopColor: col.color }">
            <div class="col-head-left">
              <span class="col-icon">{{ col.icon }}</span>
              <h4>{{ col.label }}</h4>
            </div>
            <span class="col-count-pill">
              {{ filteredProjects.filter(p => formatProjectStatusLabel(p.status, p.hasFeedback) === col.id).length }}
            </span>
          </div>

          <div class="kanban-col-cards">
            <div
              v-if="filteredProjects.filter(p => formatProjectStatusLabel(p.status, p.hasFeedback) === col.id).length === 0"
              class="kanban-empty-slot"
            >
              No projects in this stage
            </div>

            <div
              v-for="proj in filteredProjects.filter(p => formatProjectStatusLabel(p.status, p.hasFeedback) === col.id)"
              :key="proj.id"
              class="kanban-card"
              @click="openDetailModal(proj)"
            >
              <div class="k-top">
                <span class="k-client">{{ proj.client }}</span>
                <span class="status-badge mini" :class="proj.statusClass">{{ formatProjectStatusLabel(proj.status, proj.hasFeedback) }}</span>
              </div>
              <h4 class="k-title">{{ proj.name }}</h4>
              <p v-if="proj.description" class="k-desc">{{ proj.description }}</p>

              <div class="k-meta">
                <span class="k-lead">👤 {{ proj.manager }}</span>
                <span v-if="proj.dueDateBadge" class="meta-deadline mini" :class="proj.dueDateBadge.class">
                  {{ proj.dueDateBadge.icon }} {{ proj.dueDateBadge.text }}
                </span>
              </div>

              <div class="k-progress-row">
                <div class="k-track">
                  <div class="k-fill" :style="{ width: proj.progress + '%', backgroundColor: col.color }"></div>
                </div>
                <span class="k-pct">{{ proj.progress }}%</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ========================================================= -->
      <!-- INTERACTIVE PROJECT WORKSPACE MODAL                       -->
      <!-- ========================================================= -->
      <div v-if="showDetailModal && viewingProject" class="modal-overlay" @click.self="showDetailModal = false">
        <div class="workspace-modal">
          
          <!-- Workspace Header -->
          <div class="ws-head">
            <div class="ws-head-left">
              <div class="ws-client-line">
                <span>{{ viewingProject.client }}</span>
                <span v-if="viewingProject.clientApproved" class="ws-appr-tag">✓ Client Approved</span>
              </div>
              <h2 class="ws-title">{{ viewingProject.name }}</h2>
            </div>

            <div class="ws-head-right">
              <span class="status-badge" :class="derivedProjectStatus.class">
                {{ derivedProjectStatus.label }}
              </span>
              <button class="ws-close-btn" @click="showDetailModal = false">✕</button>
            </div>
          </div>

          <!-- Workspace Tabs -->
          <div class="ws-tabs-bar">
            <button
              class="ws-tab"
              :class="{ active: activeDetailTab === 'overview' }"
              @click="activeDetailTab = 'overview'"
            >
              <span>📌 Brief & Info</span>
            </button>
            <button
              class="ws-tab"
              :class="{ active: activeDetailTab === 'tasks' }"
              @click="activeDetailTab = 'tasks'"
            >
              <span>⚡ Assigned Tasks ({{ projectTasks.length }})</span>
            </button>
            <button
              class="ws-tab"
              :class="{ active: activeDetailTab === 'deliverables' }"
              @click="activeDetailTab = 'deliverables'"
            >
              <span>🎨 Deliverables & Feedback ({{ projectAssets.length }})</span>
            </button>
          </div>

          <!-- Workspace Body -->
          <div class="ws-body">
            
            <!-- TAB 1: OVERVIEW -->
            <div v-if="activeDetailTab === 'overview'" class="ws-pane-overview">
              <div class="overview-layout">
                <div class="overview-left-main">
                  <div class="info-card">
                    <h4 class="card-sec-title">Creative Brief & Requirements</h4>
                    <p class="brief-p">{{ viewingProject.description || 'No creative brief entered for this project.' }}</p>
                  </div>

                  <!-- Reference Specs & Files -->
                  <div class="info-card">
                    <div class="card-sec-head">
                      <h4 class="card-sec-title">Project Reference Files & Specs</h4>
                      <span class="badge-num">{{ viewingProject.projects_files?.length || 0 }} files</span>
                    </div>

                    <div v-if="!viewingProject.projects_files || viewingProject.projects_files.length === 0" class="empty-files-p">
                      No reference files attached by the creative lead.
                    </div>
                    <div v-else class="ref-grid">
                      <div
                        v-for="(fileUrl, idx) in viewingProject.projects_files"
                        :key="idx"
                        class="ref-card"
                        @click="openFileInNewTab(fileUrl)"
                      >
                        <div v-if="isImage(fileUrl)" class="ref-img-wrap">
                          <img :src="fileUrl" :alt="'Spec ' + (idx + 1)" />
                        </div>
                        <div v-else class="ref-icon-wrap">
                          <span>{{ getFileIcon(fileUrl) }}</span>
                        </div>
                        <div class="ref-meta">
                          <span class="ref-name" :title="getFileName(fileUrl)">{{ getFileName(fileUrl) }}</span>
                          <span class="ref-link">Open ↗</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div class="overview-right-side">
                  <div class="info-card side-card">
                    <h4 class="card-sec-title">Production Details</h4>

                    <div class="side-meta-list">
                      <div class="side-row">
                        <span class="side-k">Creative Lead</span>
                        <span class="side-v">{{ viewingProject.manager }}</span>
                      </div>
                      <div class="side-row">
                        <span class="side-k">Start Date</span>
                        <span class="side-v">{{ formatDateFull(viewingProject.startDate) }}</span>
                      </div>
                      <div class="side-row">
                        <span class="side-k">Deadline</span>
                        <span class="side-v high">{{ viewingProject.dueDate }}</span>
                      </div>
                      <div class="side-row">
                        <span class="side-k">Created</span>
                        <span class="side-v">{{ formatDateFull(viewingProject.raw?.created_at) }}</span>
                      </div>
                    </div>

                    <div class="side-prog-box">
                      <div class="side-prog-head">
                        <span>Project Progress</span>
                        <strong>{{ viewingProject.progress }}%</strong>
                      </div>
                      <div class="side-prog-track">
                        <div class="side-prog-fill" :style="{ width: viewingProject.progress + '%', backgroundColor: viewingProject.barColor }"></div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- TAB 2: TASKS -->
            <div v-if="activeDetailTab === 'tasks'" class="ws-pane-tasks">
              <div class="tasks-toolbar">
                <div>
                  <span class="tasks-main-lbl">Project Tasks ({{ projectTasks.length }})</span>
                  <span class="tasks-help-lbl">View all tasks for this project. Tasks assigned to peer designers are view-only.</span>
                </div>

                <div class="task-mode-pills">
                  <button
                    type="button"
                    class="t-mode-btn"
                    :class="{ active: taskViewMode === 'list' }"
                    @click="taskViewMode = 'list'"
                  >
                    List
                  </button>
                  <button
                    type="button"
                    class="t-mode-btn"
                    :class="{ active: taskViewMode === 'kanban' }"
                    @click="taskViewMode = 'kanban'"
                  >
                    Kanban
                  </button>
                  <button
                    type="button"
                    class="t-mode-btn"
                    :class="{ active: taskViewMode === 'timeline' }"
                    @click="taskViewMode = 'timeline'"
                  >
                    Timeline
                  </button>
                </div>
              </div>

              <div v-if="tasksLoading" class="tasks-msg-box">
                <div class="spinner-circle"></div>
                <p>Loading project tasks...</p>
              </div>

              <div v-else-if="projectTasks.length === 0" class="tasks-msg-box">
                <span>📋</span>
                <p>No tasks found for this project.</p>
              </div>

              <!-- Tasks List Mode -->
              <div v-else-if="taskViewMode === 'list'" class="task-rows-list">
                <div
                  v-for="task in projectTasks"
                  :key="task.task_id"
                  class="t-row"
                  :class="{ 'is-peer-task': !isMyAssignedTask(task) }"
                >
                  <div class="t-row-left">
                    <span class="t-dot" :class="task.status.toLowerCase().replace(' ', '-')"></span>
                    <div class="t-info">
                      <h5 class="t-name">
                        {{ task.task_name }}
                        <span v-if="!isMyAssignedTask(task)" class="peer-task-badge">
                          👁️ View Only
                        </span>
                      </h5>
                      <div class="t-sub">
                        <span class="t-pri-tag" :class="(task.priority || 'medium').toLowerCase()">
                          {{ task.priority || 'Medium' }}
                        </span>
                        <span v-if="task.due_date" class="t-due">
                          📅 Due: {{ formatDate(task.due_date) }}
                        </span>
                        <span v-if="taskDesignersMap[task.task_id]?.length" class="t-team">
                          👥 {{ taskDesignersMap[task.task_id].join(', ') }}
                        </span>
                      </div>
                      <p v-if="task.description" class="t-desc">{{ task.description }}</p>
                    </div>
                  </div>

                  <div class="t-row-right">
                    <button
                      v-if="isMyAssignedTask(task)"
                      class="btn-task-upload-shortcut"
                      :class="{
                        'action-revise': task.status === 'Revise',
                        'action-submitted': task.status === 'Submitted',
                        'action-approved': task.status === 'Approved'
                      }"
                      @click="openQuickAssetModal(task)"
                      :title="task.status === 'Revise' || task.status === 'Submitted' ? 'Update Deliverable for this task' : 'Submit Deliverable for this task'"
                    >
                      <svg v-if="task.status === 'Revise'" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5">
                        <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/>
                      </svg>
                      <svg v-else-if="task.status === 'Approved'" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5">
                        <polyline points="20 6 9 17 4 12"/>
                      </svg>
                      <svg v-else viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
                      </svg>
                      <span>{{ task.status === 'Revise' ? 'Update Deliverable' : (task.status === 'Submitted' ? 'Update Deliverable' : (task.status === 'Approved' ? '✓ Approved' : 'Deliver')) }}</span>
                    </button>
                    <!-- Task status badge based on Designer Dashboard workflow (read-only, not clickable) -->
                    <span
                      class="t-status-sel readonly-status"
                      :class="task.status.toLowerCase().replace(/\s+/g, '-')"
                      :title="!isMyAssignedTask(task) ? 'Assigned to peer designer - View Only' : 'Status based on Designer Dashboard'"
                    >
                      {{ formatTaskStatusBadge(task.status) }}
                    </span>
                  </div>
                </div>
              </div>

              <!-- Tasks Kanban Mode -->
              <div v-else-if="taskViewMode === 'kanban'" class="t-kanban-board">
                <div
                  v-for="col in ['Pending', 'In Progress', 'Submitted', 'Revise', 'Approved']"
                  :key="col"
                  class="t-k-col"
                >
                  <div class="t-k-head">
                    <span class="t-k-dot" :class="col.toLowerCase().replace(' ', '-')"></span>
                    <h6>{{ col }}</h6>
                    <span class="t-k-cnt">{{ projectTasks.filter(t => t.status === col).length }}</span>
                  </div>

                  <div class="t-k-items">
                    <div v-if="projectTasks.filter(t => t.status === col).length === 0" class="t-k-empty">
                      No tasks
                    </div>
                    <div
                      v-for="task in projectTasks.filter(t => t.status === col)"
                      :key="task.task_id"
                      class="t-k-card"
                      :class="{ 'is-peer-card': !isMyAssignedTask(task) }"
                    >
                      <div class="t-k-title">
                        {{ task.task_name }}
                        <span v-if="!isMyAssignedTask(task)" class="peer-mini-badge" title="Assigned to peer designer - View Only">
                          👁️ View Only
                        </span>
                      </div>
                      <p v-if="task.description" class="t-k-desc">{{ task.description }}</p>
                      <div class="t-k-foot">
                        <span class="t-pri-tag mini" :class="(task.priority || 'medium').toLowerCase()">
                          {{ task.priority || 'Medium' }}
                        </span>
                        <span v-if="task.due_date" class="t-k-due">
                          📅 {{ formatDate(task.due_date) }}
                        </span>
                        <button
                          v-if="isMyAssignedTask(task)"
                          class="btn-task-upload-shortcut mini"
                          :class="{
                            'action-revise': task.status === 'Revise',
                            'action-submitted': task.status === 'Submitted',
                            'action-approved': task.status === 'Approved'
                          }"
                          @click.stop="openQuickAssetModal(task)"
                          :title="task.status === 'Revise' || task.status === 'Submitted' ? 'Update Deliverable' : 'Submit Deliverable'"
                        >
                          {{ task.status === 'Approved' ? '✓' : (task.status === 'Revise' || task.status === 'Submitted' ? '↑' : '📤') }}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Tasks Timeline Mode -->
              <div v-else-if="taskViewMode === 'timeline'" class="t-gantt-box">
                <ProjectGantt
                  :tasks="projectTasks"
                  :designers-map="taskDesignersMap"
                  :read-only="true"
                />
              </div>
            </div>

            <!-- TAB 3: DELIVERABLES -->
            <div v-if="activeDetailTab === 'deliverables'" class="ws-pane-deliv">
              <div class="deliv-head-row">
                <div>
                  <h4 class="deliv-title">Deliverables & Artwork</h4>
                  <p class="deliv-sub">Upload new design deliverables and review feedback comments from the creative lead.</p>
                </div>

                <button class="btn-upload-art" @click="openQuickAssetModal()">
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="17 8 12 3 7 8"/>
                    <line x1="12" y1="3" x2="12" y2="15"/>
                  </svg>
                  <span>Upload Deliverable</span>
                </button>
              </div>

              <div v-if="projectAssetsLoading" class="deliv-msg-box">
                <div class="spinner-circle"></div>
                <p>Loading project deliverables...</p>
              </div>

              <div v-else-if="projectAssets.length === 0" class="deliv-msg-box">
                <span class="deliv-empty-icon">🎨</span>
                <h4>No deliverables submitted yet</h4>
                <p>Submit your first design asset directly to this project.</p>
                <button class="btn-primary-act" @click="openQuickAssetModal()">Upload Deliverable</button>
              </div>

              <div v-else class="deliv-cards-list">
                <div
                  v-for="asset in projectAssets"
                  :key="asset.asset_id"
                  class="deliv-card"
                  :class="{
                    'has-feedback-flag': hasCreativeLeadComment(asset.asset_id),
                    'is-peer-asset': asset.uploaded_by && asset.uploaded_by !== authStore.user?.id
                  }"
                >
                  <div class="deliv-top" @click="viewAssetDetail(asset)">
                    <div class="deliv-icon">
                      {{ getFileIconForType(asset.file_type) }}
                    </div>
                    <div class="deliv-info">
                      <h5 class="deliv-name">
                        {{ asset.asset_name }}
                        <span v-if="asset.uploaded_by && asset.uploaded_by !== authStore.user?.id" class="peer-asset-badge">
                          👁️ View Only
                        </span>
                        <span v-if="hasCreativeLeadComment(asset.asset_id)" class="feedback-badge">
                          💬 Review Feedback
                        </span>
                      </h5>
                      <span class="deliv-meta">
                        v{{ asset.current_version }} · {{ asset.file_name }} · by {{ asset.author }}
                      </span>
                    </div>
                    <span class="status-badge" :class="getStatusClass(asset.status)">
                      <span class="status-dot" :style="{ backgroundColor: getStatusDotColor(asset.status) }"></span>
                      {{ formatAssetStatusLabel(asset.status) }}
                    </span>
                  </div>

                  <!-- Comments Accordion -->
                  <div class="deliv-comments-box">
                    <button class="comments-toggle-btn" @click="toggleAssetComments(asset)">
                      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M21 15C21 15.5304 20.7893 16.0391 20.4142 16.4142C20.0391 16.7893 19.5304 17 19 17H7L3 21V5C3 4.46957 3.21071 3.96086 3.58579 3.58579C3.96086 3.21071 4.46957 3 5 3H19C19.5304 3 20.0391 3.21071 20.4142 3.58579C20.7893 3.96086 21 4.46957 21 5V15Z"/>
                      </svg>
                      <span>Feedback Comments ({{ (assetCommentsMap[asset.asset_id] || []).length }})</span>
                      <span class="arrow-sym">{{ expandedAssetId === asset.asset_id ? '▲' : '▼' }}</span>
                    </button>

                    <div v-if="expandedAssetId === asset.asset_id" class="comments-expanded-area">
                      <div v-if="assetCommentsLoading" class="comm-msg">Loading feedback...</div>
                      <div v-else-if="!assetCommentsMap[asset.asset_id] || assetCommentsMap[asset.asset_id].length === 0" class="comm-msg">
                        No review comments on this deliverable yet.
                      </div>
                      <div v-else class="comm-items-stack">
                        <div v-for="c in (assetCommentsMap[asset.asset_id] || [])" :key="c.comment_id" class="comm-item">
                          <div class="comm-head">
                            <span class="comm-user">👤 {{ c.author }}</span>
                            <span class="comm-time">{{ formatDateTime(c.created_at) }}</span>
                          </div>
                          <div class="comm-body">{{ c.comment }}</div>
                        </div>
                      </div>
                    </div>
                  </div>

                </div>
              </div>

            </div>

          </div>

          <!-- Workspace Footer -->
          <div class="ws-foot">
            <span class="ws-tip">💡 Tip: Open any deliverable to upload new revision versions.</span>
            <button class="btn-ws-close" @click="showDetailModal = false">Close</button>
          </div>

        </div>
      </div>

      <!-- ========================================================= -->
      <!-- QUICK DELIVERABLE UPLOAD MODAL                            -->
      <!-- ========================================================= -->
      <div v-if="showQuickAssetModal" class="modal-overlay" @click.self="showQuickAssetModal = false">
        <div class="quick-modal-card">
          <div class="qm-head">
            <div class="qm-title-row">
              <span>📤</span>
              <h3>Upload Deliverable to {{ viewingProject?.name }}</h3>
            </div>
            <button class="ws-close-btn" @click="showQuickAssetModal = false">✕</button>
          </div>

          <form @submit.prevent="submitQuickAsset" class="qm-form">
            <div class="form-item" v-if="(projectTasks || []).filter(t => isMyAssignedTask(t)).length > 0">
              <label class="form-lbl">Linked Task <span class="opt" style="font-weight: normal; color: #64748b; font-size: 0.85em;">(Optional)</span></label>
              <select
                :value="selectedTaskIdForQuick"
                @change="onSelectTaskForQuick($event.target.value)"
                class="form-txt"
              >
                <option value="">-- General Project Deliverable --</option>
                <option
                  v-for="t in (projectTasks || []).filter(task => isMyAssignedTask(task))"
                  :key="t.task_id"
                  :value="t.task_id"
                >
                  {{ t.task_name }} ({{ t.status }})
                </option>
              </select>
            </div>

            <div class="form-item">
              <label class="form-lbl">Asset / Deliverable Name <span class="req">*</span></label>
              <input
                v-model="quickAssetName"
                type="text"
                placeholder="e.g. Summer Banner Hero Graphic v1"
                class="form-txt"
                required
              />
            </div>

            <div class="form-item">
              <label class="form-lbl">Artwork File <span class="req">*</span></label>
              
              <div
                class="drop-box"
                :class="{ 'is-drag': dragOverUpload, 'has-f': !!quickAssetFile }"
                @dragover.prevent="dragOverUpload = true"
                @dragleave.prevent="dragOverUpload = false"
                @drop.prevent="handleDropFile"
              >
                <input
                  type="file"
                  accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.zip,.psd,.ai,.svg"
                  @change="handleQuickAssetFileChange"
                  class="drop-input"
                  id="quickFileInput"
                  required
                />
                <label for="quickFileInput" class="drop-lbl">
                  <div v-if="!quickAssetFile" class="drop-unfilled">
                    <span class="cloud-ico">☁️</span>
                    <span class="drop-main">Click or drop deliverable artwork</span>
                    <span class="drop-sub">PNG, JPG, WebP, SVG, MP4, PDF, ZIP up to 50MB</span>
                  </div>
                  <div v-else class="drop-filled">
                    <span class="file-ico">📄</span>
                    <div class="file-info-col">
                      <span class="f-name">{{ quickAssetFile.name }}</span>
                      <span class="f-size">{{ (quickAssetFile.size / (1024 * 1024)).toFixed(2) }} MB</span>
                    </div>
                    <button type="button" class="btn-drop-del" @click.prevent="quickAssetFile = null">✕</button>
                  </div>
                </label>
              </div>
            </div>

            <div class="qm-actions">
              <button type="button" class="btn-ws-close" @click="showQuickAssetModal = false">Cancel</button>
              <button type="submit" class="btn-qm-submit" :disabled="quickAssetLoading || !quickAssetFile">
                {{ quickAssetLoading ? 'Uploading...' : 'Submit Deliverable' }}
              </button>
            </div>
          </form>
        </div>
      </div>

    </div>
  </DashboardLayout>
</template>

<style scoped>
/* =========================================================================
   PAGE CONTAINER & TOP BAR
   ========================================================================= */
.designer-projects-wrapper {
  padding: 24px 32px 64px 32px;
  background-color: #f8fafc;
  min-height: 100vh;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  color: #0f172a;
}

button, input, select, textarea {
  font-family: inherit;
}

/* Compact Top Control Bar */
.projects-top-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 16px;
  margin-bottom: 18px;
}

.top-title-group {
  max-width: 600px;
}

.title-badge-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 4px;
}

.page-title {
  font-size: 24px;
  font-weight: 800;
  color: #0f172a;
  letter-spacing: -0.02em;
  margin: 0;
}

.projects-counter-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 3px 8px;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  color: #1d4ed8;
  border-radius: 999px;
}

.page-subtitle {
  font-size: 13px;
  color: #64748b;
  margin: 0;
  line-height: 1.4;
}

.top-actions-cluster {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.btn-refresh {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 12px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
  color: #475569;
  cursor: pointer;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
  transition: all 0.15s ease;
}

.btn-refresh:hover {
  background: #f1f5f9;
  color: #0f172a;
}

.btn-refresh.is-spinning svg {
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  100% { transform: rotate(360deg); }
}

.sort-box {
  display: flex;
  align-items: center;
}

.sort-dropdown {
  height: 32px;
  padding: 0 10px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
  color: #334155;
  outline: none;
  cursor: pointer;
}

.view-switch-box {
  display: flex;
  background: #e2e8f0;
  padding: 2px;
  border-radius: 8px;
  gap: 2px;
}

.view-btn {
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: none;
  color: #64748b;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.view-btn:hover {
  color: #0f172a;
}

.view-btn.active {
  background: #ffffff;
  color: #0f172a;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}

/* =========================================================================
   INTEGRATED FILTER BAR
   ========================================================================= */
.projects-filter-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 8px 12px;
  margin-bottom: 20px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
}

.search-wrap {
  position: relative;
  min-width: 240px;
  flex: 1;
  max-width: 380px;
}

.search-svg {
  position: absolute;
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  color: #94a3b8;
  pointer-events: none;
}

.search-input {
  width: 100%;
  height: 34px;
  padding: 0 28px 0 32px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 7px;
  font-size: 12.5px;
  color: #0f172a;
  outline: none;
  transition: all 0.15s ease;
}

.search-input:focus {
  background: #ffffff;
  border-color: #3b82f6;
  box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.12);
}

.clear-search-btn {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  background: transparent;
  border: none;
  color: #94a3b8;
  cursor: pointer;
  font-size: 11px;
}

.filter-pills-row {
  display: flex;
  align-items: center;
  gap: 6px;
  overflow-x: auto;
}

.filter-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 11px;
  background: #f1f5f9;
  border: 1px solid transparent;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 600;
  color: #475569;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.15s ease;
}

.filter-pill:hover {
  background: #e2e8f0;
  color: #0f172a;
}

.filter-pill.active {
  background: #0f172a;
  color: #ffffff;
}

.filter-pill.pill-feedback.active {
  background: #ec4899;
}

.filter-pill.pill-completed.active {
  background: #10b981;
}

.pill-number {
  font-size: 10px;
  font-weight: 700;
  padding: 1px 5px;
  background: rgba(255, 255, 255, 0.25);
  border-radius: 4px;
}

.filter-pill:not(.active) .pill-number {
  background: #e2e8f0;
  color: #475569;
}

/* State Boxes */
.loading-state-card,
.empty-state-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 48px 24px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 14px;
  text-align: center;
}

.spinner-circle {
  width: 28px;
  height: 28px;
  border: 3px solid #e2e8f0;
  border-top-color: #3b82f6;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  margin-bottom: 10px;
}

.empty-icon {
  font-size: 36px;
  margin-bottom: 10px;
}

.empty-state-card h3 {
  font-size: 16px;
  font-weight: 700;
  margin: 0 0 4px 0;
}

.empty-state-card p {
  font-size: 13px;
  color: #64748b;
  margin: 0 0 14px 0;
}

.btn-reset {
  padding: 7px 14px;
  background: #0f172a;
  color: #ffffff;
  border: none;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

/* =========================================================================
   GRID VIEW CARDS
   ========================================================================= */
.projects-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 16px;
}

.project-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 14px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  cursor: pointer;
  transition: all 0.18s ease;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.02);
}

.project-card:hover {
  transform: translateY(-2px);
  border-color: #cbd5e1;
  box-shadow: 0 8px 18px -4px rgba(15, 23, 42, 0.06);
}

.card-top-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}

.client-chip {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.client-avatar {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  color: #1e293b;
  font-size: 10px;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.client-name {
  font-size: 11.5px;
  font-weight: 700;
  color: #475569;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.badges-group {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

.status-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  gap: 5.5px;
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  white-space: nowrap;
}

.status-badge .status-dot {
  width: 6.5px;
  height: 6.5px;
  border-radius: 50%;
  flex-shrink: 0;
  display: inline-block;
}

.status-badge.status-progress {
  background: #e0f2fe;
  color: #0369a1;
}

.status-badge.status-pending {
  background: rgba(254, 243, 199, 0.92);
  color: #92400e;
}

.status-badge.status-approval,
.status-badge.status-approved {
  background: rgba(209, 250, 229, 0.92);
  color: #065f46;
  border: 1px solid rgba(187, 247, 208, 0.6);
}

.status-badge.status-feedback {
  background: rgba(254, 226, 226, 0.92);
  color: #991b1b;
}

.status-badge.status-completed {
  background: #dcfce7;
  color: #15803d;
}

.badge-approved {
  font-size: 10px;
  font-weight: 700;
  padding: 2px 6px;
  background: #dcfce7;
  color: #166534;
  border-radius: 5px;
}

.badge-feedback {
  font-size: 10px;
  font-weight: 700;
  padding: 2px 6px;
  background: #fce7f3;
  color: #be185d;
  border-radius: 5px;
}

.card-content-body {
  margin-bottom: 12px;
}

.proj-title {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
  margin: 0 0 4px 0;
  line-height: 1.35;
}

.proj-brief {
  font-size: 12.5px;
  color: #64748b;
  line-height: 1.45;
  margin: 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.proj-brief.placeholder {
  color: #94a3b8;
  font-style: italic;
}

.card-meta-block {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  background: #f8fafc;
  border-radius: 8px;
  padding: 8px 10px;
  margin-bottom: 12px;
}

.meta-item {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.meta-lbl {
  font-size: 9.5px;
  font-weight: 700;
  text-transform: uppercase;
  color: #94a3b8;
  letter-spacing: 0.03em;
}

.meta-val {
  font-size: 11.5px;
  font-weight: 600;
  color: #334155;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.meta-deadline {
  font-size: 11px;
  font-weight: 700;
}

.meta-deadline.overdue { color: #ef4444; }
.meta-deadline.due-today,
.meta-deadline.due-soon { color: #d97706; }
.meta-deadline.normal { color: #3b82f6; }

.card-progress-block {
  margin-bottom: 12px;
}

.progress-labels {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
  margin-bottom: 5px;
}

.progress-num {
  font-size: 11.5px;
  font-weight: 800;
}

.progress-bar-bg {
  width: 100%;
  height: 5px;
  background: #e2e8f0;
  border-radius: 999px;
  overflow: hidden;
}

.progress-bar-val {
  height: 100%;
  border-radius: 999px;
  transition: width 0.3s ease;
}

.card-footer-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 10px;
  border-top: 1px solid #f1f5f9;
  margin-top: auto;
}

.footer-counters {
  display: flex;
  align-items: center;
  gap: 6px;
}

.cnt-pill {
  font-size: 10.5px;
  font-weight: 600;
  color: #475569;
  background: #f1f5f9;
  padding: 2px 7px;
  border-radius: 5px;
}

.btn-open-workspace {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 9px;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  border-radius: 6px;
  font-size: 11.5px;
  font-weight: 700;
  color: #1d4ed8;
  cursor: pointer;
  transition: background 0.15s ease;
}

.btn-open-workspace:hover {
  background: #dbeafe;
}

/* =========================================================================
   TABLE VIEW
   ========================================================================= */
.projects-table-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 14px;
  overflow: hidden;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
}

.modern-table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}

.modern-table th {
  background: #f8fafc;
  padding: 10px 14px;
  font-size: 10.5px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #64748b;
  border-bottom: 1px solid #e2e8f0;
}

.modern-table td {
  padding: 12px 14px;
  font-size: 12.5px;
  color: #334155;
  border-bottom: 1px solid #f1f5f9;
  vertical-align: middle;
}

.table-row {
  cursor: pointer;
  transition: background 0.15s ease;
}

.table-row:hover {
  background: #f8faff;
}

.table-client-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}

.table-initials {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  color: #1e293b;
  font-size: 10px;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.table-p-name {
  font-weight: 700;
  color: #0f172a;
  display: flex;
  align-items: center;
  gap: 5px;
}

.table-tick {
  color: #10b981;
  font-weight: 800;
}

.table-feedback-icon {
  font-size: 11px;
}

.table-c-name {
  font-size: 11px;
  color: #64748b;
}

.table-lead-txt {
  font-weight: 600;
  color: #475569;
}

.table-prog-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 120px;
}

.table-prog-bg {
  flex: 1;
  height: 5px;
  background: #e2e8f0;
  border-radius: 999px;
  overflow: hidden;
}

.table-prog-fill {
  height: 100%;
  border-radius: 999px;
}

.table-prog-txt {
  font-size: 10.5px;
  font-weight: 700;
  color: #475569;
  width: 28px;
}

.table-asset-tag {
  font-size: 11.5px;
  font-weight: 600;
  color: #475569;
}

.text-right {
  text-align: right;
}

.table-workspace-btn {
  padding: 4px 10px;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  color: #1d4ed8;
  font-size: 11px;
  font-weight: 700;
  border-radius: 6px;
  cursor: pointer;
}

/* =========================================================================
   KANBAN VIEW
   ========================================================================= */
.projects-kanban-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 14px;
  align-items: flex-start;
}

.kanban-col {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  overflow: hidden;
}

.kanban-col-head {
  padding: 10px 14px;
  background: #ffffff;
  border-top: 3px solid transparent;
  border-bottom: 1px solid #e2e8f0;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.col-head-left {
  display: flex;
  align-items: center;
  gap: 6px;
}

.col-head-left h4 {
  margin: 0;
  font-size: 12.5px;
  font-weight: 700;
  color: #0f172a;
}

.col-count-pill {
  font-size: 10px;
  font-weight: 700;
  background: #f1f5f9;
  padding: 1px 6px;
  border-radius: 4px;
  color: #475569;
}

.kanban-col-cards {
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 160px;
}

.kanban-empty-slot {
  padding: 20px 8px;
  text-align: center;
  font-size: 11.5px;
  color: #94a3b8;
  font-style: italic;
}

.kanban-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 12px;
  cursor: pointer;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.02);
  transition: all 0.15s ease;
}

.kanban-card:hover {
  transform: translateY(-2px);
  border-color: #cbd5e1;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.04);
}

.k-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}

.k-client {
  font-size: 10.5px;
  font-weight: 700;
  color: #64748b;
}

.k-feedback-tag {
  font-size: 9.5px;
  font-weight: 700;
  color: #be185d;
}

.k-title {
  margin: 0 0 3px 0;
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
}

.k-desc {
  margin: 0 0 8px 0;
  font-size: 11.5px;
  color: #64748b;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.k-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 10.5px;
  margin-bottom: 8px;
}

.k-lead {
  color: #475569;
  font-weight: 600;
}

.k-progress-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.k-track {
  flex: 1;
  height: 4px;
  background: #f1f5f9;
  border-radius: 999px;
  overflow: hidden;
}

.k-fill {
  height: 100%;
  border-radius: 999px;
}

.k-pct {
  font-size: 10px;
  font-weight: 700;
  color: #475569;
}

/* =========================================================================
   WORKSPACE MODAL
   ========================================================================= */
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(15, 23, 42, 0.6);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  padding: 16px;
}

.workspace-modal {
  width: 100%;
  max-width: 960px;
  max-height: 88vh;
  background: #ffffff;
  border-radius: 18px;
  box-shadow: 0 20px 40px -10px rgba(0, 0, 0, 0.25);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: modal-pop 0.2s ease-out;
}

@keyframes modal-pop {
  0% { transform: scale(0.97); opacity: 0; }
  100% { transform: scale(1); opacity: 1; }
}

.ws-head {
  padding: 16px 20px;
  background: #f8fafc;
  border-bottom: 1px solid #e2e8f0;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 14px;
}

.ws-client-line {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 700;
  color: #64748b;
  margin-bottom: 2px;
}

.ws-appr-tag {
  background: #dcfce7;
  color: #15803d;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 9.5px;
}

.ws-title {
  margin: 0;
  font-size: 18px;
  font-weight: 800;
  color: #0f172a;
}

.ws-head-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.ws-close-btn {
  width: 30px;
  height: 30px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  border-radius: 7px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  color: #64748b;
  cursor: pointer;
  transition: all 0.15s ease;
}

.ws-close-btn:hover {
  background: #f1f5f9;
  color: #0f172a;
}

.ws-tabs-bar {
  display: flex;
  background: #ffffff;
  border-bottom: 1px solid #e2e8f0;
  padding: 0 20px;
  gap: 6px;
}

.ws-tab {
  padding: 11px 14px;
  background: transparent;
  border: none;
  border-bottom: 2px solid transparent;
  font-size: 12.5px;
  font-weight: 700;
  color: #64748b;
  cursor: pointer;
  transition: all 0.15s ease;
}

.ws-tab:hover {
  color: #0f172a;
}

.ws-tab.active {
  color: #2563eb;
  border-bottom-color: #2563eb;
}

.ws-body {
  padding: 20px;
  overflow-y: auto;
  flex: 1;
}

/* Tab 1: Overview */
.overview-layout {
  display: grid;
  grid-template-columns: 1fr 280px;
  gap: 16px;
}

.info-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 14px;
  margin-bottom: 14px;
}

.side-card {
  background: #f8fafc;
}

.card-sec-title {
  margin: 0 0 8px 0;
  font-size: 12px;
  font-weight: 700;
  color: #0f172a;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.card-sec-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.badge-num {
  font-size: 10.5px;
  font-weight: 600;
  background: #f1f5f9;
  padding: 2px 7px;
  border-radius: 5px;
  color: #64748b;
}

.brief-p {
  font-size: 12.5px;
  line-height: 1.55;
  color: #334155;
  margin: 0;
  white-space: pre-wrap;
}

.empty-files-p {
  font-size: 11.5px;
  color: #94a3b8;
  font-style: italic;
  padding: 8px 0;
}

.ref-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
  gap: 10px;
}

.ref-card {
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  overflow: hidden;
  background: #f8fafc;
  cursor: pointer;
  transition: all 0.15s ease;
}

.ref-card:hover {
  border-color: #cbd5e1;
  transform: translateY(-2px);
}

.ref-img-wrap {
  height: 80px;
  background: #0f172a;
  overflow: hidden;
}

.ref-img-wrap img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.ref-icon-wrap {
  height: 60px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
}

.ref-meta {
  padding: 6px 8px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.ref-name {
  font-size: 10.5px;
  font-weight: 700;
  color: #0f172a;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ref-link {
  font-size: 9.5px;
  font-weight: 700;
  color: #2563eb;
}

.side-meta-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 14px;
}

.side-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11.5px;
}

.side-k {
  color: #64748b;
  font-weight: 600;
}

.side-v {
  font-weight: 700;
  color: #0f172a;
}

.side-v.high {
  color: #2563eb;
}

.side-prog-box {
  padding-top: 10px;
  border-top: 1px solid #e2e8f0;
}

.side-prog-head {
  display: flex;
  justify-content: space-between;
  font-size: 10.5px;
  margin-bottom: 5px;
  color: #475569;
}

.side-prog-track {
  height: 5px;
  background: #e2e8f0;
  border-radius: 999px;
  overflow: hidden;
}

.side-prog-fill {
  height: 100%;
  border-radius: 999px;
}

/* Tab 2: Tasks */
.tasks-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 14px;
}

.tasks-main-lbl {
  display: block;
  font-size: 13.5px;
  font-weight: 700;
  color: #0f172a;
}

.tasks-help-lbl {
  font-size: 11.5px;
  color: #64748b;
}

.task-mode-pills {
  display: flex;
  background: #f1f5f9;
  padding: 2px;
  border-radius: 7px;
  gap: 2px;
}

.t-mode-btn {
  padding: 4px 10px;
  background: transparent;
  border: none;
  font-size: 10.5px;
  font-weight: 700;
  color: #64748b;
  border-radius: 5px;
  cursor: pointer;
}

.t-mode-btn.active {
  background: #ffffff;
  color: #0f172a;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}

.tasks-msg-box {
  padding: 32px;
  text-align: center;
  color: #64748b;
  font-size: 12.5px;
}

.task-rows-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.t-row {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 12px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.t-row-left {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  flex: 1;
}

.t-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  margin-top: 4px;
  flex-shrink: 0;
}

.t-dot.in-progress { background: #0284c7; }
.t-dot.pending { background: #f59e0b; }
.t-dot.completed { background: #10b981; }

.t-info {
  flex: 1;
}

.t-name {
  margin: 0 0 3px 0;
  font-size: 13.5px;
  font-weight: 700;
  color: #0f172a;
}

.t-sub {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 10.5px;
  color: #64748b;
}

.t-pri-tag {
  font-size: 9.5px;
  font-weight: 700;
  padding: 1px 5px;
  border-radius: 4px;
  text-transform: uppercase;
}

.t-pri-tag.urgent { background: #fee2e2; color: #b91c1c; }
.t-pri-tag.high { background: #ffedd5; color: #c2410c; }
.t-pri-tag.medium { background: #fef3c7; color: #b45309; }
.t-pri-tag.low { background: #f1f5f9; color: #475569; }

.t-desc {
  margin: 4px 0 0 0;
  font-size: 11.5px;
  color: #64748b;
}

.t-row-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.t-status-sel {
  height: 28px;
  padding: 0 8px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  cursor: pointer;
  outline: none;
}

.t-status-sel.in-progress { background: #e0f2fe; color: #0369a1; border-color: #bae6fd; }
.t-status-sel.pending { background: #fef3c7; color: #b45309; border-color: #fde68a; }
.t-status-sel.submitted { background: #f0f9ff; color: #0284c7; border-color: #7dd3fc; }
.t-status-sel.revise { background: #fff7ed; color: #c2410c; border-color: #fdba74; font-weight: 800; }
.t-status-sel.approved, .t-status-sel.completed { background: #dcfce7; color: #15803d; border-color: #bbf7d0; font-weight: 800; }
.t-status-sel.readonly-status {
  cursor: default !important;
  user-select: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.t-kanban-board {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}

.t-k-col {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 10px;
}

.t-k-head {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-bottom: 8px;
}

.t-k-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.t-k-dot.in-progress { background: #0284c7; }
.t-k-dot.pending { background: #f59e0b; }
.t-k-dot.completed { background: #10b981; }

.t-k-head h6 {
  margin: 0;
  font-size: 11.5px;
  font-weight: 700;
  flex: 1;
  color: #0f172a;
}

.t-k-cnt {
  font-size: 9.5px;
  font-weight: 700;
  background: #e2e8f0;
  padding: 1px 5px;
  border-radius: 3px;
}

.t-k-items {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-height: 100px;
}

.t-k-empty {
  padding: 16px 6px;
  text-align: center;
  font-size: 10.5px;
  color: #94a3b8;
  border: 1px dashed #cbd5e1;
  border-radius: 6px;
}

.t-k-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 7px;
  padding: 8px;
  cursor: grab;
}

.t-k-title {
  font-size: 11.5px;
  font-weight: 700;
  color: #0f172a;
  margin-bottom: 3px;
}

.t-k-desc {
  font-size: 10.5px;
  color: #64748b;
  margin: 0 0 5px 0;
}

.t-k-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 9.5px;
}

/* Tab 3: Deliverables */
.deliv-head-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 14px;
}

.deliv-title {
  margin: 0 0 2px 0;
  font-size: 14px;
  font-weight: 700;
  color: #0f172a;
}

.deliv-sub {
  margin: 0;
  font-size: 11.5px;
  color: #64748b;
}

.btn-upload-art {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 7px 12px;
  background: #2563eb;
  color: #ffffff;
  border: none;
  border-radius: 7px;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
}

.btn-upload-art:hover {
  background: #1d4ed8;
}

.deliv-msg-box {
  padding: 32px;
  text-align: center;
  color: #64748b;
}

.deliv-empty-icon {
  font-size: 32px;
  margin-bottom: 6px;
  display: block;
}

.deliv-msg-box h4 {
  margin: 0 0 3px 0;
  font-size: 14px;
  color: #0f172a;
}

.deliv-msg-box p {
  margin: 0 0 12px 0;
  font-size: 11.5px;
}

.btn-primary-act {
  padding: 7px 14px;
  background: #2563eb;
  color: #ffffff;
  border: none;
  border-radius: 7px;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
}

.deliv-cards-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.deliv-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  overflow: hidden;
}

.deliv-card.has-feedback-flag {
  border-color: #fbcfe8;
  background: #fffdfd;
}

.deliv-top {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px;
  cursor: pointer;
}

.deliv-icon {
  width: 32px;
  height: 32px;
  border-radius: 6px;
  background: #f1f5f9;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  flex-shrink: 0;
}

.deliv-info {
  flex: 1;
}

.deliv-name {
  margin: 0 0 2px 0;
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
  display: flex;
  align-items: center;
  gap: 6px;
}

.feedback-badge {
  font-size: 9.5px;
  font-weight: 700;
  padding: 1px 5px;
  background: #fce7f3;
  color: #be185d;
  border-radius: 4px;
}

.deliv-meta {
  font-size: 10.5px;
  color: #64748b;
}

.deliv-comments-box {
  border-top: 1px solid #f1f5f9;
  background: #f8fafc;
}

.comments-toggle-btn {
  width: 100%;
  padding: 7px 12px;
  display: flex;
  align-items: center;
  gap: 5px;
  background: transparent;
  border: none;
  font-size: 10.5px;
  font-weight: 700;
  color: #475569;
  cursor: pointer;
}

.arrow-sym {
  margin-left: auto;
  font-size: 8px;
}

.comments-expanded-area {
  padding: 8px 12px 12px 12px;
  border-top: 1px solid #e2e8f0;
}

.comm-msg {
  font-size: 11px;
  color: #94a3b8;
  font-style: italic;
}

.comm-items-stack {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.comm-item {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 6px 10px;
}

.comm-head {
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  margin-bottom: 2px;
}

.comm-user {
  font-weight: 700;
  color: #0f172a;
}

.comm-time {
  color: #94a3b8;
}

.comm-body {
  font-size: 11px;
  color: #334155;
  line-height: 1.35;
}

/* Workspace Footer */
.ws-foot {
  padding: 12px 20px;
  background: #f8fafc;
  border-top: 1px solid #e2e8f0;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.ws-tip {
  font-size: 10.5px;
  color: #64748b;
}

.btn-ws-close {
  padding: 6px 14px;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font-size: 11.5px;
  font-weight: 700;
  color: #334155;
  cursor: pointer;
}

.btn-ws-close:hover {
  background: #f1f5f9;
}

/* =========================================================================
   QUICK DELIVERABLE MODAL
   ========================================================================= */
.quick-modal-card {
  width: 100%;
  max-width: 480px;
  background: #ffffff;
  border-radius: 14px;
  padding: 20px;
  box-shadow: 0 20px 40px -8px rgba(0, 0, 0, 0.2);
}

.qm-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.qm-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.qm-title-row h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 800;
  color: #0f172a;
}

.form-item {
  margin-bottom: 14px;
}

.form-lbl {
  display: block;
  font-size: 11.5px;
  font-weight: 700;
  color: #334155;
  margin-bottom: 5px;
}

.req {
  color: #ef4444;
}

.form-txt {
  width: 100%;
  height: 36px;
  padding: 0 10px;
  border: 1px solid #e2e8f0;
  border-radius: 7px;
  font-size: 12.5px;
  color: #0f172a;
  outline: none;
}

.form-txt:focus {
  border-color: #3b82f6;
}

.drop-box {
  border: 2px dashed #cbd5e1;
  background: #f8fafc;
  border-radius: 10px;
  padding: 16px;
  text-align: center;
  position: relative;
  transition: all 0.15s ease;
}

.drop-box.is-drag {
  border-color: #2563eb;
  background: #eff6ff;
}

.drop-box.has-f {
  border-color: #10b981;
  background: #f0fdf4;
}

.drop-input {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
}

.drop-lbl {
  display: block;
  cursor: pointer;
}

.drop-unfilled {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
}

.cloud-ico {
  font-size: 24px;
}

.drop-main {
  font-size: 11.5px;
  font-weight: 700;
  color: #334155;
}

.drop-sub {
  font-size: 10px;
  color: #94a3b8;
}

.drop-filled {
  display: flex;
  align-items: center;
  gap: 8px;
  background: #ffffff;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid #d1fae5;
}

.file-ico {
  font-size: 18px;
}

.file-info-col {
  flex: 1;
  text-align: left;
  display: flex;
  flex-direction: column;
}

.f-name {
  font-size: 11.5px;
  font-weight: 700;
  color: #0f172a;
}

.f-size {
  font-size: 9.5px;
  color: #64748b;
}

.btn-drop-del {
  background: transparent;
  border: none;
  color: #94a3b8;
  font-size: 11px;
  cursor: pointer;
}

.qm-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 18px;
}

.btn-qm-submit {
  padding: 7px 16px;
  background: #2563eb;
  color: #ffffff;
  border: none;
  border-radius: 6px;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
}

.btn-qm-submit:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.btn-task-upload-shortcut {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 11px;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  color: #2563eb;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s;
  box-sizing: border-box;
}
.btn-task-upload-shortcut:hover {
  background: #2563eb;
  color: #ffffff;
  border-color: #2563eb;
}
.btn-task-upload-shortcut.action-submitted {
  background: #0284c7;
  color: #ffffff;
  border-color: #0284c7;
}
.btn-task-upload-shortcut.action-submitted:hover {
  background: #0369a1;
  border-color: #0369a1;
}
.btn-task-upload-shortcut.action-revise {
  background: linear-gradient(135deg, #f97316, #ea580c);
  color: #ffffff;
  border-color: #ea580c;
  box-shadow: 0 2px 8px rgba(234, 88, 12, 0.35);
  font-weight: 800;
}
.btn-task-upload-shortcut.action-revise:hover {
  background: linear-gradient(135deg, #ea580c, #c2410c);
  border-color: #c2410c;
}
.btn-task-upload-shortcut.action-approved {
  background: #ecfdf5;
  color: #047857;
  border: 1px solid #a7f3d0;
  cursor: default;
}
.btn-task-upload-shortcut.action-approved:hover {
  background: #ecfdf5;
  color: #047857;
  border-color: #a7f3d0;
}
.btn-task-upload-shortcut.mini {
  height: auto;
  padding: 2px 6px;
  font-size: 10px;
  margin-left: auto;
}

.task-picker-select {
  border: 1.5px solid #cbd5e1 !important;
  background-color: #f8fafc;
  font-weight: 500;
}
.task-picker-select:focus {
  background-color: #ffffff;
}

.no-tasks-hint {
  padding: 8px 12px;
  background: #f8fafc;
  border-radius: 6px;
  border: 1px dashed #cbd5e1;
  font-size: 11.5px;
  color: #64748b;
  line-height: 1.4;
}

.selected-task-pill {
  margin-top: 8px;
  padding: 10px 14px;
  background: #f0f7ff;
  border: 1px solid #bae6fd;
  border-radius: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.task-pill-header {
  display: flex;
  align-items: center;
  gap: 6px;
}

.task-pill-icon {
  font-size: 14px;
}

.task-pill-title {
  font-size: 12.5px;
  font-weight: 700;
  color: #0369a1;
  flex: 1;
}

.task-pill-status {
  font-size: 9.5px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 999px;
  text-transform: uppercase;
  letter-spacing: 0.3px;
  background: #e2e8f0;
  color: #475569;
}
.task-pill-status.pending { background: #fef3c7; color: #b45309; }
.task-pill-status.in-progress { background: #dbeafe; color: #1d4ed8; }
.task-pill-status.completed { background: #dcfce7; color: #15803d; }
.task-pill-status.on-hold { background: #f1f5f9; color: #64748b; }

.task-pill-desc {
  margin: 0;
  font-size: 11px;
  color: #475569;
  line-height: 1.4;
}

.task-pill-meta {
  font-size: 11px;
  color: #0284c7;
  font-weight: 500;
}

.field-help-text {
  font-size: 11px;
  color: #64748b;
  font-style: italic;
  margin-top: 4px;
}

/* Peer Designer View-Only Styling */
.peer-task-badge,
.peer-asset-badge {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 7px;
  font-size: 10px;
  font-weight: 700;
  color: #475569;
  background: #f1f5f9;
  border: 1px solid #cbd5e1;
  border-radius: 999px;
  margin-left: 6px;
  vertical-align: middle;
}

.peer-mini-badge {
  display: inline-flex;
  align-items: center;
  font-size: 9.5px;
  font-weight: 700;
  color: #475569;
  background: #f1f5f9;
  border: 1px solid #cbd5e1;
  padding: 1px 5px;
  border-radius: 999px;
  margin-left: 5px;
  vertical-align: middle;
}

.t-row.is-peer-task {
  background: #fafbfd;
}

.t-k-card.is-peer-card {
  cursor: default !important;
  background: #fbfcfe;
  border-left: 3px solid #94a3b8;
}

.deliv-card.is-peer-asset {
  background: #fbfcfe;
  border-left: 3px solid #cbd5e1;
}

/* =========================================================================
   RESPONSIVE
   ========================================================================= */
@media (max-width: 900px) {
  .overview-layout {
    grid-template-columns: 1fr;
  }
  .t-kanban-board {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 768px) {
  .designer-projects-wrapper {
    padding: 16px;
  }
  .projects-top-bar {
    flex-direction: column;
    align-items: stretch;
  }
  .projects-filter-bar {
    flex-direction: column;
    align-items: stretch;
  }
  .search-wrap {
    max-width: 100%;
  }
  .projects-grid {
    grid-template-columns: 1fr;
  }
}
</style>