<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import Breadcrumbs from '../../components/common/Breadcrumbs.vue'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/auth'
import { usePersonalNotesStore } from '../../stores/personalNotes'
import { getUserTelegramChatId, BOT_USERNAME, notifyTelegramAssetUploaded } from '../../services/telegramService'

const router = useRouter()
const authStore = useAuthStore()
const notesStore = usePersonalNotesStore()

// State
const loading = ref(true)
const userProfile = ref(null)
const tasks = ref([])
const assets = ref([])
const projects = ref([])
const recentComments = ref([])
const showAllComments = ref(false)
const telegramLinked = ref(false)

// Task filters and actions
const taskStatusFilter = ref('All')
const taskSearchQuery = ref('')
const taskViewLayout = ref('cards') // 'cards' | 'timeline'
const updatingTaskId = ref(null)

// Quick Deliverable Upload Modal
const showTaskUploadModal = ref(false)
const selectedTaskForUpload = ref(null)
const taskUploadName = ref('')
const taskUploadFile = ref(null)
const taskUploadLoading = ref(false)
const taskAutoMoveStatus = ref(true)

const currentUserId = computed(() => authStore.user?.id || '')
const userName = computed(() => userProfile.value?.name || authStore.user?.email?.split('@')[0] || 'Designer')

// Timeline Date Formatter
function formatDateSimple(d) {
  if (!d) return 'N/A'
  const dateObj = new Date(d)
  if (isNaN(dateObj.getTime())) return 'N/A'
  return dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

// Compute comprehensive timeline metadata for any task
function getTaskTimelineInfo(task) {
  const startRaw = task.start_date || task.assigned_at || task.created_at
  const start = startRaw ? new Date(startRaw) : new Date()
  const end = task.deadline ? new Date(task.deadline) : null
  const now = new Date()

  if (!end || isNaN(end.getTime())) {
    return {
      hasDates: false,
      startFormatted: formatDateSimple(start),
      endFormatted: 'No deadline set',
      percent: task.status === 'Completed' ? 100 : (task.status === 'In Progress' ? 50 : 0),
      isOverdue: false,
      daysLeft: null,
      badgeText: 'Flexible Timeline',
      badgeClass: 'neutral'
    }
  }

  const startMidnight = new Date(start.getFullYear(), start.getMonth(), start.getDate())
  const endMidnight = new Date(end.getFullYear(), end.getMonth(), end.getDate())
  const nowMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate())

  const totalDuration = endMidnight.getTime() - startMidnight.getTime()
  const elapsed = nowMidnight.getTime() - startMidnight.getTime()
  const diffDays = Math.ceil((endMidnight.getTime() - nowMidnight.getTime()) / (1000 * 60 * 60 * 24))

  let percent = 0
  if (task.status === 'Completed') {
    percent = 100
  } else if (diffDays < 0) {
    percent = 100
  } else if (totalDuration <= 0) {
    percent = diffDays === 0 ? 80 : 20
  } else {
    percent = Math.min(100, Math.max(8, Math.round((elapsed / totalDuration) * 100)))
  }

  let isOverdue = false
  let badgeText = ''
  let badgeClass = 'normal'

  if (task.status === 'Completed') {
    badgeText = '✓ Completed'
    badgeClass = 'completed'
  } else if (diffDays < 0) {
    isOverdue = true
    badgeText = `⚠️ ${Math.abs(diffDays)}d Overdue`
    badgeClass = 'overdue'
  } else if (diffDays === 0) {
    badgeText = '⚡ Due Today'
    badgeClass = 'due-today'
  } else if (diffDays === 1) {
    badgeText = '⏱️ Due Tomorrow'
    badgeClass = 'urgent'
  } else if (diffDays <= 3) {
    badgeText = `⏱️ ${diffDays} days left`
    badgeClass = 'urgent'
  } else if (diffDays <= 7) {
    badgeText = `📅 ${diffDays} days left`
    badgeClass = 'warning'
  } else {
    badgeText = `📅 ${diffDays} days left`
    badgeClass = 'normal'
  }

  return {
    hasDates: true,
    startFormatted: formatDateSimple(start),
    endFormatted: formatDateSimple(end),
    percent,
    isOverdue,
    daysLeft: diffDays,
    badgeText,
    badgeClass
  }
}

let realtimeChannel = null

function setupRealtime() {
  if (realtimeChannel) {
    supabase.removeChannel(realtimeChannel)
  }

  realtimeChannel = supabase
    .channel('designer-dashboard-sync')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'task_assignments' }, () => {
      loadDesignerDashboard()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'project_tasks' }, () => {
      loadDesignerDashboard()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => {
      loadDesignerDashboard()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'assets' }, () => {
      loadDesignerDashboard()
    })
    .subscribe()
}

// Fetch all dashboard data for designer
async function loadDesignerDashboard() {
  if (!currentUserId.value) return
  loading.value = true

  try {
    // 1. Fetch user profile
    const { data: userData } = await supabase
      .from('users')
      .select('name, role, avatar_url, telegram_chat_id')
      .eq('user_id', currentUserId.value)
      .single()

    if (userData) {
      userProfile.value = userData
      telegramLinked.value = !!userData.telegram_chat_id
    }

    const currentName = userData?.name || authStore.user?.user_metadata?.name || ''

    // 2. Fetch tasks assigned to designer
    const loadedTaskIds = new Set()
    const taskList = []

    // Tier 1: Direct task_assignments query with standard embed
    const { data: assignments, error: assignErr } = await supabase
      .from('task_assignments')
      .select('assignment_id, assigned_at, designer_id, task_id, project_tasks(*, projects(*))')
      .eq('designer_id', currentUserId.value)
      .order('assigned_at', { ascending: false })

    if (assignErr) {
      console.warn('task_assignments query warning:', assignErr)
    }

    // Process assignments from Tier 1
    ;(assignments || []).forEach(a => {
      const pt = a.project_tasks
      if (!pt || !pt.task_id) return
      loadedTaskIds.add(pt.task_id)

      const proj = pt.projects || {}
      const startDate = pt.start_date || a.assigned_at || pt.created_at
      const deadline = pt.due_date || proj.end_date || null
      const leadName = proj.manager_lead_name || 'Creative Lead'

      const taskObj = {
        assignment_id: a.assignment_id || `assign-${pt.task_id}`,
        task_id: pt.task_id,
        task_name: pt.task_name || 'Task Deliverable',
        description: pt.description || '',
        status: pt.status || 'Pending',
        priority: pt.priority || 'Medium',
        start_date: startDate,
        deadline: deadline,
        project_id: pt.project_id,
        project_name: proj.project_name || 'Project',
        client_name: proj.client_name || '',
        lead_name: leadName,
        created_at: pt.created_at || a.assigned_at,
        assigned_at: a.assigned_at || pt.created_at,
      }
      taskObj.timeline = getTaskTimelineInfo(taskObj)
      taskList.push(taskObj)
    })

    // Tier 2: If Tier 1 failed to populate tasks (e.g. embed didn't resolve), fetch task_ids separately
    if (taskList.length === 0) {
      const { data: rawAssigns } = await supabase
        .from('task_assignments')
        .select('task_id, assignment_id, assigned_at')
        .eq('designer_id', currentUserId.value)

      const rawTaskIds = (rawAssigns || []).map(r => r.task_id).filter(Boolean)
      if (rawTaskIds.length > 0) {
        const { data: separateTasks } = await supabase
          .from('project_tasks')
          .select('*, projects(*)')
          .in('task_id', rawTaskIds)

        ;(separateTasks || []).forEach(pt => {
          if (loadedTaskIds.has(pt.task_id)) return
          loadedTaskIds.add(pt.task_id)

          const assignMeta = (rawAssigns || []).find(r => r.task_id === pt.task_id) || {}
          const proj = pt.projects || {}
          const startDate = pt.start_date || assignMeta.assigned_at || pt.created_at
          const deadline = pt.due_date || proj.end_date || null
          const leadName = proj.manager_lead_name || 'Creative Lead'

          const taskObj = {
            assignment_id: assignMeta.assignment_id || `assign-${pt.task_id}`,
            task_id: pt.task_id,
            task_name: pt.task_name || 'Task Deliverable',
            description: pt.description || '',
            status: pt.status || 'Pending',
            priority: pt.priority || 'Medium',
            start_date: startDate,
            deadline: deadline,
            project_id: pt.project_id,
            project_name: proj.project_name || 'Project',
            client_name: proj.client_name || '',
            lead_name: leadName,
            created_at: pt.created_at || assignMeta.assigned_at,
            assigned_at: assignMeta.assigned_at || pt.created_at,
          }
          taskObj.timeline = getTaskTimelineInfo(taskObj)
          taskList.push(taskObj)
        })
      }
    }

    // Tier 3: Also include tasks from projects assigned to this designer by name
    const possibleNames = [
      userData?.name,
      authStore.user?.user_metadata?.name,
      authStore.user?.email?.split('@')[0],
      authStore.user?.email
    ].filter(Boolean)

    if (possibleNames.length > 0) {
      const { data: allProjects } = await supabase
        .from('projects')
        .select('*')

      const matchingProjects = (allProjects || []).filter(p => {
        if (!p.designer_name) return false
        const pDes = p.designer_name.trim().toLowerCase()
        return possibleNames.some(name => {
          const n = name.trim().toLowerCase()
          return pDes === n || pDes.includes(n) || n.includes(pDes)
        })
      })

      if (matchingProjects.length > 0) {
        const nameProjIds = matchingProjects.map(p => p.project_id)
        const { data: projTasks } = await supabase
          .from('project_tasks')
          .select('*')
          .in('project_id', nameProjIds)
          .order('created_at', { ascending: false })

        ;(projTasks || []).forEach(pt => {
          if (loadedTaskIds.has(pt.task_id)) return
          loadedTaskIds.add(pt.task_id)

          const proj = matchingProjects.find(p => p.project_id === pt.project_id) || {}
          const startDate = pt.start_date || pt.created_at
          const deadline = pt.due_date || proj.end_date || null
          const leadName = proj.manager_lead_name || 'Creative Lead'

          const taskObj = {
            assignment_id: `proj-${pt.task_id}`,
            task_id: pt.task_id,
            task_name: pt.task_name || 'Task Deliverable',
            description: pt.description || '',
            status: pt.status || 'Pending',
            priority: pt.priority || 'Medium',
            start_date: startDate,
            deadline: deadline,
            project_id: pt.project_id,
            project_name: proj.project_name || 'Project',
            client_name: proj.client_name || '',
            lead_name: leadName,
            created_at: pt.created_at,
            assigned_at: pt.created_at,
          }
          taskObj.timeline = getTaskTimelineInfo(taskObj)
          taskList.push(taskObj)
        })
      }
    }

    tasks.value = taskList
    autoSyncTasksToPersonalNotes(taskList)

    // 3. Fetch assets uploaded by this designer
    const { data: assetsData } = await supabase
      .from('assets')
      .select('*, projects(project_name)')
      .eq('uploaded_by', currentUserId.value)
      .order('created_at', { ascending: false })

    assets.value = (assetsData || []).map(a => ({
      ...a,
      project_name: a.projects?.project_name || 'Project',
    }))

    // 4. Fetch all projects handled by this designer (via task assignments, uploaded assets, or designer_name)
    const { data: assignedTasks } = await supabase
      .from('task_assignments')
      .select('project_tasks(project_id)')
      .eq('designer_id', currentUserId.value)

    const { data: uploadedAssets } = await supabase
      .from('assets')
      .select('project_id')
      .eq('uploaded_by', currentUserId.value)

    const idSet = new Set()
    ;(assignedTasks || []).forEach(a => {
      if (a.project_tasks?.project_id) idSet.add(a.project_tasks.project_id)
    })
    ;(uploadedAssets || []).forEach(a => {
      if (a.project_id) idSet.add(a.project_id)
    })

    if (currentName) {
      const { data: nameAssigned } = await supabase
        .from('projects')
        .select('project_id')
        .ilike('designer_name', `%${currentName.trim()}%`)
      ;(nameAssigned || []).forEach(p => {
        if (p.project_id) idSet.add(p.project_id)
      })
    }

    const allProjectIds = Array.from(idSet)
    if (allProjectIds.length > 0) {
      const { data: pData } = await supabase
        .from('projects')
        .select('*')
        .in('project_id', allProjectIds)
        .order('created_at', { ascending: false })

      projects.value = pData || []
    } else {
      projects.value = []
    }

    // 5. Fetch recent comments on designer's assets
    const assetIds = assets.value.map(a => a.asset_id).filter(Boolean)
    if (assetIds.length > 0) {
      const { data: commentsData } = await supabase
        .from('comments')
        .select('*, users!comments_comment_by_fkey(name, role, avatar_url), assets(asset_name, project_id, projects(project_name))')
        .in('asset_id', assetIds)
        .order('created_at', { ascending: false })
        .limit(50)

      recentComments.value = (commentsData || []).map(c => ({
        comment_id: c.comment_id,
        comment_text: c.comment || c.comment_text || c.content || '',
        created_at: c.created_at,
        author_name: c.users?.name || 'Reviewer',
        author_role: c.users?.role || 'Creative Lead',
        author_avatar: c.users?.avatar_url || '',
        asset_name: c.assets?.asset_name || 'Asset',
        project_name: c.assets?.projects?.project_name || '',
        asset_id: c.asset_id,
        project_id: c.project_id || c.assets?.project_id,
      }))
    }
  } catch (err) {
    console.error('loadDesignerDashboard error:', err)
  } finally {
    loading.value = false
  }
}

// Display top 5 comments by default with See More expansion
const displayedComments = computed(() => {
  if (showAllComments.value) {
    return recentComments.value
  }
  return recentComments.value.slice(0, 5)
})

// Filtered tasks computed
const filteredAssignedTasks = computed(() => {
  let list = tasks.value.map(t => ({
    ...t,
    timeline: getTaskTimelineInfo(t)
  }))

  if (taskStatusFilter.value === 'Progressing' || taskStatusFilter.value === 'In Progress') {
    list = list.filter(t => t.status === 'In Progress' || t.status === 'Progressing')
  } else if (taskStatusFilter.value === 'Pending') {
    list = list.filter(t => t.status === 'Pending' || t.status === 'Planning')
  } else if (taskStatusFilter.value === 'Approval') {
    list = list.filter(t => ['Approved', 'Approval', 'Review Required', 'Under Review'].includes(t.status))
  } else if (taskStatusFilter.value === 'Feedback') {
    list = list.filter(t => ['Revision', 'Revision Requested', 'Feedback'].includes(t.status))
  } else if (taskStatusFilter.value === 'Complete' || taskStatusFilter.value === 'Completed') {
    list = list.filter(t => t.status === 'Completed' || t.status === 'Complete' || t.status === 'Approved')
  } else if (taskStatusFilter.value === 'Active') {
    list = list.filter(t => t.status !== 'Completed' && t.status !== 'Complete')
  } else if (taskStatusFilter.value === 'Urgent') {
    list = list.filter(t => t.status !== 'Completed' && (t.timeline.isOverdue || (t.timeline.daysLeft !== null && t.timeline.daysLeft <= 3)))
  }

  if (taskSearchQuery.value.trim()) {
    const q = taskSearchQuery.value.toLowerCase().trim()
    list = list.filter(t =>
      t.task_name.toLowerCase().includes(q) ||
      t.project_name.toLowerCase().includes(q) ||
      t.lead_name.toLowerCase().includes(q) ||
      (t.description && t.description.toLowerCase().includes(q))
    )
  }

  return list
})

// Counts for filter pills
const taskFilterCounts = computed(() => {
  const all = tasks.value.map(t => ({ ...t, timeline: getTaskTimelineInfo(t) }))
  return {
    all: all.length,
    active: all.filter(t => t.status !== 'Completed').length,
    urgent: all.filter(t => t.status !== 'Completed' && (t.timeline.isOverdue || (t.timeline.daysLeft !== null && t.timeline.daysLeft <= 3))).length,
    inProgress: all.filter(t => t.status === 'In Progress').length,
    pending: all.filter(t => t.status === 'Pending' || t.status === 'Planning').length,
    completed: all.filter(t => t.status === 'Completed').length
  }
})

// Timeline Schedule Groups
const timelineScheduleGroups = computed(() => {
  const list = filteredAssignedTasks.value

  const overdue = list.filter(t => t.status !== 'Completed' && t.timeline.isOverdue)
  const dueSoon = list.filter(t => t.status !== 'Completed' && !t.timeline.isOverdue && t.timeline.daysLeft !== null && t.timeline.daysLeft <= 3)
  const inProgress = list.filter(t => t.status === 'In Progress' && (t.timeline.daysLeft === null || t.timeline.daysLeft > 3))
  const upcoming = list.filter(t => (t.status === 'Pending' || t.status === 'Planning') && (t.timeline.daysLeft === null || t.timeline.daysLeft > 3))
  const completed = list.filter(t => t.status === 'Completed')

  return [
    { title: 'Overdue Deliverables', icon: '⚠️', badge: 'Action Required', class: 'grp-overdue', items: overdue, show: overdue.length > 0 },
    { title: 'Due Soon (Next 3 Days)', icon: '⏱️', badge: 'High Priority', class: 'grp-duesoon', items: dueSoon, show: dueSoon.length > 0 },
    { title: 'Active In Progress', icon: '⚡', badge: 'In Production', class: 'grp-inprogress', items: inProgress, show: inProgress.length > 0 },
    { title: 'Pending Queue / Backlog', icon: '⏳', badge: 'Upcoming', class: 'grp-pending', items: upcoming, show: upcoming.length > 0 },
    { title: 'Completed Deliverables Archive', icon: '✅', badge: 'Done', class: 'grp-completed', items: completed, show: completed.length > 0 }
  ].filter(g => g.show)
})

// Quick inline task status update
async function changeTaskStatus(task, newStatus) {
  if (!task || task.status === newStatus) return
  updatingTaskId.value = task.task_id
  try {
    const { error } = await supabase
      .from('project_tasks')
      .update({ status: newStatus })
      .eq('task_id', task.task_id)

    if (error) throw error
    task.status = newStatus
    task.timeline = getTaskTimelineInfo(task)
  } catch (err) {
    console.error('Failed to update task status:', err)
    alert('Could not update task status: ' + (err.message || err))
  } finally {
    updatingTaskId.value = null
  }
}

// Quick Deliverable Upload modal actions
function openTaskUploadModal(task) {
  selectedTaskForUpload.value = task || null
  taskUploadName.value = task ? task.task_name : ''
  taskUploadFile.value = null
  taskAutoMoveStatus.value = true
  showTaskUploadModal.value = true
}

function onSelectDashboardTask(taskId) {
  if (taskId && taskId !== '__custom__') {
    const t = (tasks.value || []).find(x => x.task_id === taskId || x.assignment_id === taskId)
    if (t) {
      selectedTaskForUpload.value = t
      taskUploadName.value = t.task_name
      return
    }
  }
  if (taskId === '__custom__') {
    taskUploadName.value = ''
  }
}

function handleTaskUploadFileChange(e) {
  const file = e.target.files && e.target.files[0]
  if (file) {
    taskUploadFile.value = file
  }
}

async function submitTaskDeliverable() {
  if (!taskUploadFile.value || !selectedTaskForUpload.value) {
    alert('Please select a deliverable file to upload.')
    return
  }
  taskUploadLoading.value = true
  try {
    const file = taskUploadFile.value
    const task = selectedTaskForUpload.value
    const timestamp = Date.now()
    const storagePath = `${task.project_id}/${timestamp}-${file.name}`

    const { error: uploadError } = await supabase.storage
      .from('assets')
      .upload(storagePath, file, { contentType: file.type || 'application/octet-stream', upsert: true })

    if (uploadError) throw uploadError

    const { data: urlData } = supabase.storage.from('assets').getPublicUrl(storagePath)
    const publicUrl = urlData?.publicUrl || storagePath

    const { data: insertedAsset, error: insertError } = await supabase
      .from('assets')
      .insert({
        asset_name: taskUploadName.value || task.task_name,
        project_id: task.project_id,
        file_name: file.name,
        file_path: publicUrl,
        file_size: file.size,
        file_type: file.type,
        uploaded_by: currentUserId.value,
        status: 'Pending',
        current_version: 1,
      })
      .select()
      .single()

    if (insertError) throw insertError

    // Dispatch Telegram notification directly to Creative Lead & Broadcast
    notifyTelegramAssetUploaded({
      assetId: insertedAsset?.asset_id,
      assetName: taskUploadName.value || task.task_name,
      projectId: task.project_id,
      uploaderId: currentUserId.value,
      uploaderName: userProfile.value?.name || authStore.userName || authStore.user?.email,
      version: 1,
    }).catch(e => console.warn('Telegram notification error:', e))

    if (taskAutoMoveStatus.value && task.status !== 'Completed') {
      await changeTaskStatus(task, 'In Progress')
    }

    showTaskUploadModal.value = false
    selectedTaskForUpload.value = null
    taskUploadFile.value = null
    await loadDesignerDashboard()
  } catch (err) {
    console.error('Submit task deliverable error:', err)
    alert('Failed to upload deliverable: ' + (err.message || err))
  } finally {
    taskUploadLoading.value = false
  }
}

// Computed Metrics
const activeTasksCount = computed(() => tasks.value.filter(t => t.status !== 'Completed').length)
const pendingReviewCount = computed(() => assets.value.filter(a => a.status === 'Pending' || a.status === 'Review Required' || a.status === 'In Progress').length)
const revisionCount = computed(() => assets.value.filter(a => a.status === 'Revision' || a.status === 'Revision Requested').length)
const approvedCount = computed(() => assets.value.filter(a => a.status === 'Approved').length)
const completedProjectsCount = computed(() => projects.value.filter(p => p.status === 'Completed').length)

// Urgent revision assets
const revisionAssets = computed(() => assets.value.filter(a => a.status === 'Revision' || a.status === 'Revision Requested'))

// Recent assets preview
const recentAssets = computed(() => assets.value.slice(0, 4))

// Completed Project History preview
const completedProjectsList = computed(() => projects.value.filter(p => p.status === 'Completed').slice(0, 3))

function timeAgo(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  const diffMs = Date.now() - d.getTime()
  const mins = Math.floor(diffMs / 60000)
  const hours = Math.floor(diffMs / 3600000)
  const days = Math.floor(diffMs / 86400000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  if (hours < 24) return `${hours}h ago`
  return `${days}d ago`
}

function getFileIcon(fileType, fileName = '') {
  const type = (fileType || '').toLowerCase()
  const name = (fileName || '').toLowerCase()
  if (type.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|svg|avif|bmp|ico)$/i.test(name)) return '🖼️'
  if (type.startsWith('video/') || /\.(mp4|mov|avi|mkv|webm)$/i.test(name)) return '🎬'
  if (type.includes('pdf') || name.endsWith('.pdf')) return '📕'
  if (type.includes('audio/') || /\.(mp3|wav|ogg|m4a)$/i.test(name)) return '🎵'
  if (type.includes('zip') || type.includes('rar') || /\.(zip|rar|7z|tar|gz)$/i.test(name)) return '📦'
  return '📄'
}

function getPublicUrl(storagePath) {
  if (!storagePath) return ''
  if (storagePath.startsWith('http://') || storagePath.startsWith('https://') || storagePath.startsWith('blob:') || storagePath.startsWith('data:')) {
    return storagePath
  }
  const { data } = supabase.storage.from('assets').getPublicUrl(storagePath)
  return data?.publicUrl || storagePath
}

function isImage(fileType, filePath = '', fileName = '') {
  if (fileType && (fileType.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|svg|avif|bmp|ico)$/i.test(fileType))) return true
  if (filePath && /\.(jpg|jpeg|png|webp|gif|svg|avif|bmp|ico)(\?.*)?$/i.test(filePath)) return true
  if (fileName && /\.(jpg|jpeg|png|webp|gif|svg|avif|bmp|ico)$/i.test(fileName)) return true
  return false
}

function getAssetCoverUrl(asset) {
  if (!asset) return ''
  if (asset.cover_url) {
    return getPublicUrl(asset.cover_url)
  }
  if (isImage(asset.file_type, asset.file_path, asset.file_name)) {
    return getPublicUrl(asset.file_path)
  }
  return ''
}

const failedAssetImages = ref(new Set())

function onAssetImageError(assetId) {
  failedAssetImages.value.add(assetId)
}

function openAsset(assetId) {
  router.push({ name: 'designer-asset-detail', params: { assetId } })
}

function goToAssets() {
  router.push({ name: 'designer-assets' })
}

function goToProjects() {
  router.push({ name: 'designer-projects' })
}

function goToSettings() {
  router.push({ name: 'designer-settings' })
}

function goToNotes() {
  router.push({ name: 'designer-notes' })
}

// Automatically synchronize assigned pending tasks to personal notes 'To Do' column
async function autoSyncTasksToPersonalNotes(loadedTasks) {
  try {
    if (!notesStore.isLoaded) {
      await notesStore.loadBoard()
    }
    const todoCol = notesStore.columns.find(c => c.id === 'col-todo') || notesStore.columns[0]
    if (!todoCol || !notesStore.cards) return

    const existingTitles = new Set(
      Object.values(notesStore.cards)
        .map(c => (c.title || '').trim().toLowerCase())
        .filter(Boolean)
    )

    loadedTasks.forEach(task => {
      if (task.status === 'Completed') return
      const titleKey = (task.task_name || '').trim().toLowerCase()
      if (titleKey && !existingTitles.has(titleKey)) {
        const cleanDueDate = task.deadline ? String(task.deadline).split('T')[0] : ''
        notesStore.addCard(todoCol.id, {
          title: task.task_name,
          description: `Project: ${task.project_name}${task.client_name ? ' · ' + task.client_name : ''}${task.description ? '\n' + task.description : ''}`,
          priority: task.priority || 'Medium',
          dueDate: cleanDueDate
        })
        existingTitles.add(titleKey)
      }
    })
  } catch (e) {
    console.warn('Auto sync to personal notes failed:', e)
  }
}

watch(currentUserId, (newId) => {
  if (newId) {
    loadDesignerDashboard()
    setupRealtime()
  }
}, { immediate: true })
onMounted(() => {
  if (currentUserId.value) {
    loadDesignerDashboard()
    setupRealtime()
  }
  notesStore.loadBoard()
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
    <div class="designer-dashboard-page">
      <!-- Loading State -->
      <div v-if="loading" class="dashboard-loading">
        <div class="spinner"></div>
        <p>Loading your creative workspace...</p>
      </div>

      <template v-else>
        <!-- Breadcrumbs Navigation -->
        <Breadcrumbs :items="[{ label: 'Designer', to: '/designer/dashboard' }, { label: 'Dashboard' }]" />

        <!-- 1. Hero Card -->
        <div class="dashboard-hero-card">
          <div class="hero-left">
            <div class="hero-role-pill">
              <span class="pulse-dot"></span>
              <span>Designer Workspace</span>
            </div>
            <h1 class="hero-greeting">Welcome back, {{ userName }}! 👋</h1>
            <p class="hero-sub">
              Manage your deliverable queue, track project timelines, and submit creative artwork.
            </p>
          </div>

          <div class="hero-right">
            <button class="btn-hero-action" @click="goToAssets" title="Upload new deliverable asset">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="17 8 12 3 7 8"/>
                <line x1="12" y1="3" x2="12" y2="15"/>
              </svg>
              <span>Upload Asset</span>
            </button>
          </div>
        </div>

        <!-- 2. Urgent Revisions Banner (if any) -->
        <div v-if="revisionAssets.length > 0" class="urgent-revisions-banner">
          <div class="revision-banner-header">
            <div class="banner-title-wrap">
              <span class="badge-revision-pulse">⚠️ REVISION REQUIRED ({{ revisionAssets.length }})</span>
              <h3 class="banner-title">Creative Lead requested changes on your deliverables</h3>
            </div>
            <button class="btn-view-all-revisions" @click="goToAssets">
              View in Assets ↗
            </button>
          </div>

          <div class="revision-cards-row">
            <div
              v-for="rev in revisionAssets"
              :key="rev.asset_id"
              class="revision-item-card"
              @click="openAsset(rev.asset_id)"
            >
              <div class="rev-card-thumb">
                <img v-if="rev.file_path && isImage(rev.file_type)" :src="rev.file_path" :alt="rev.asset_name" />
                <span v-else class="rev-file-icon">{{ getFileIcon(rev.file_type) }}</span>
              </div>
              <div class="rev-card-details">
                <span class="rev-asset-name">{{ rev.asset_name }}</span>
                <span class="rev-project-name">📁 {{ rev.project_name }} · v{{ rev.current_version || 1 }}</span>
                <span class="rev-action-hint">Click to inspect feedback & upload fix ↗</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 3. KPI Metrics Grid (4 Clean Cards) -->
        <div class="metrics-grid">
          <!-- 1. Active Tasks -->
          <div class="metric-card" @click="taskStatusFilter = 'Active'">
            <div class="metric-icon-box blue">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>
                <rect x="8" y="2" width="8" height="4" rx="1" ry="1"/>
              </svg>
            </div>
            <div class="metric-info">
              <span class="metric-label">Active Tasks</span>
              <div class="metric-num-row">
                <span class="metric-num">{{ activeTasksCount }}</span>
                <span class="metric-sub">{{ tasks.length }} total</span>
              </div>
            </div>
          </div>

          <!-- 2. In Review -->
          <div class="metric-card" @click="goToAssets">
            <div class="metric-icon-box amber">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"/>
                <polyline points="12 6 12 12 16 14"/>
              </svg>
            </div>
            <div class="metric-info">
              <span class="metric-label">Waiting for Feedback</span>
              <div class="metric-num-row">
                <span class="metric-num">{{ pendingReviewCount }}</span>
                <span class="metric-sub">Under Lead review</span>
              </div>
            </div>
          </div>

          <!-- 3. Needs Revision -->
          <div class="metric-card" :class="{ alert: revisionCount > 0 }" @click="goToAssets">
            <div class="metric-icon-box red">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="23 4 23 10 17 10"/>
                <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
              </svg>
            </div>
            <div class="metric-info">
              <span class="metric-label">Needs Revision</span>
              <div class="metric-num-row">
                <span class="metric-num">{{ revisionCount }}</span>
                <span class="metric-sub">Action required</span>
              </div>
            </div>
          </div>

          <!-- 4. Projects History -->
          <div class="metric-card" @click="goToProjects">
            <div class="metric-icon-box green">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
                <polyline points="22 4 12 14.01 9 11.01"/>
              </svg>
            </div>
            <div class="metric-info">
              <span class="metric-label">History</span>
              <div class="metric-num-row">
                <span class="metric-num">{{ completedProjectsCount }}</span>
                <span class="metric-sub">Projects completed</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 4. Main Two-Column Layout -->
        <div class="dashboard-columns-grid">
          <!-- Left Column: Tasks -->
          <div class="col-main">
            <div class="dashboard-panel">
              <!-- Panel Header with View Switcher -->
              <div class="panel-header">
                <div class="panel-header-left">
                  <div class="panel-title-row">
                    <h3 class="panel-title">My Assigned Tasks</h3>
                    <span class="tasks-count-pill">{{ filteredAssignedTasks.length }}</span>
                  </div>
                  <p class="panel-desc">Deliverables & production tasks assigned to you with deadline tracking.</p>
                </div>
                
                <div class="panel-header-right">
                  <!-- Layout Switcher (Cards / Timeline) -->
                  <div class="task-layout-toggle">
                    <button
                      class="toggle-layout-btn"
                      :class="{ active: taskViewLayout === 'cards' }"
                      @click="taskViewLayout = 'cards'"
                    >
                      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2">
                        <rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>
                      </svg>
                      <span>Cards</span>
                    </button>
                    <button
                      class="toggle-layout-btn"
                      :class="{ active: taskViewLayout === 'timeline' }"
                      @click="taskViewLayout = 'timeline'"
                    >
                      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                      </svg>
                      <span>Timeline</span>
                    </button>
                  </div>
                </div>
              </div>

              <!-- Task Toolbar (Filter Pills + Search) -->
              <div class="task-toolbar-row">
                <div class="task-filter-pills">
                  <button
                    v-for="filter in ['All', 'Pending', 'Progressing', 'Approval', 'Feedback', 'Complete']"
                    :key="filter"
                    class="task-pill-btn"
                    :class="{ active: taskStatusFilter === filter }"
                    @click="taskStatusFilter = filter"
                  >
                    <span>{{ filter }}</span>
                  </button>
                </div>

                <div class="task-search-box">
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                  </svg>
                  <input
                    v-model="taskSearchQuery"
                    type="text"
                    placeholder="Search deliverables, projects..."
                    class="task-search-input"
                  />
                  <button v-if="taskSearchQuery" class="btn-clear-search" @click="taskSearchQuery = ''">✕</button>
                </div>
              </div>

              <!-- Empty state -->
              <div v-if="filteredAssignedTasks.length === 0" class="panel-empty-state">
                <div class="empty-icon-text">✨</div>
                <h4>No assigned deliverables</h4>
                <p>All tasks are cleared or none have been assigned yet.</p>
              </div>

              <!-- Cards List -->
              <div v-else-if="taskViewLayout === 'cards'" class="tasks-queue-list">
                <div
                  v-for="task in filteredAssignedTasks"
                  :key="task.assignment_id"
                  class="task-queue-card"
                  :class="{
                    'task-card-overdue': task.timeline.isOverdue && task.status !== 'Completed',
                    'task-card-completed': task.status === 'Completed'
                  }"
                >
                  <div class="task-card-body">
                    <!-- Top Row -->
                    <div class="task-top-row">
                      <div class="task-top-left-tags">
                        <span class="task-project-tag" @click="goToProjects" title="View in Projects">
                          <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
                          <span>{{ task.project_name }}</span>
                          <span v-if="task.client_name" class="proj-client-sub">· {{ task.client_name }}</span>
                        </span>

                        <span class="task-lead-chip" :title="'Creative Lead: ' + task.lead_name">
                          <span class="lead-dot"></span>
                          <span>Lead: {{ task.lead_name }}</span>
                        </span>
                      </div>

                      <span class="deadline-chip" :class="task.timeline.badgeClass">
                        {{ task.timeline.badgeText }}
                      </span>
                    </div>

                    <div class="task-heading-row">
                      <h4 class="task-title-text">{{ task.task_name }}</h4>
                    </div>

                    <div v-if="task.description" class="task-brief-box">
                      <span class="brief-icon">💬</span>
                      <p class="brief-text">{{ task.description }}</p>
                    </div>

                    <!-- Progress Bar -->
                    <div class="task-timeline-visual-row">
                      <div class="timeline-bar-labels">
                        <span class="t-label">Start: <strong>{{ task.timeline.startFormatted }}</strong></span>
                        <span class="t-label" :class="{ 'overdue-text': task.timeline.isOverdue && task.status !== 'Completed' }">Deadline: <strong>{{ task.timeline.endFormatted }}</strong></span>
                      </div>
                      <div class="timeline-progress-track">
                        <div
                          class="timeline-progress-fill"
                          :class="[task.status.toLowerCase().replace(/\s+/g, '-'), { overdue: task.timeline.isOverdue }]"
                          :style="{ width: `${task.timeline.percent}%` }"
                        >
                          <span class="progress-glow-tip"></span>
                        </div>
                      </div>
                    </div>

                    <!-- Task Footer -->
                    <div class="task-footer-row" @click.stop>
                      <div class="task-footer-left">
                        <div class="task-status-selector-wrap">
                          <select
                            :value="task.status"
                            :disabled="updatingTaskId === task.task_id"
                            @change="changeTaskStatus(task, $event.target.value)"
                            class="task-status-dropdown"
                            :class="task.status.toLowerCase().replace(/\s+/g, '-')"
                          >
                            <option value="Pending">⏳ Pending</option>
                            <option value="In Progress">⚡ In Progress</option>
                            <option value="Completed">✅ Completed</option>
                          </select>
                          <span v-if="updatingTaskId === task.task_id" class="updating-spinner"></span>
                        </div>

                        <span class="task-priority-badge" :class="task.priority.toLowerCase()">
                          {{ task.priority === 'Urgent' ? '🔥 Urgent' : task.priority }} Priority
                        </span>
                      </div>

                      <div class="task-footer-actions">
                        <button class="btn-task-upload-action" @click.stop="openTaskUploadModal(task)">
                          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
                          </svg>
                          <span>Submit Deliverable</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Timeline List -->
              <div v-else class="tasks-timeline-schedule-view">
                <div v-for="group in timelineScheduleGroups" :key="group.title" class="timeline-group-section">
                  <div class="timeline-group-header">
                    <div class="group-header-left">
                      <span class="group-icon">{{ group.icon }}</span>
                      <h4 class="group-title">{{ group.title }}</h4>
                      <span class="group-count-pill">{{ group.items.length }}</span>
                    </div>
                    <span class="group-status-badge">{{ group.badge }}</span>
                  </div>

                  <div class="timeline-group-items">
                    <div v-for="task in group.items" :key="task.assignment_id" class="timeline-schedule-item-card">
                      <div class="t-node-indicator" :class="task.timeline.badgeClass">
                        <span class="node-dot"></span>
                      </div>
                      <div class="schedule-item-content">
                        <div class="schedule-item-header">
                          <div class="schedule-task-titles">
                            <span class="schedule-proj-chip" @click="goToProjects">📁 {{ task.project_name }} · Lead: {{ task.lead_name }}</span>
                            <h5 class="schedule-task-name">{{ task.task_name }}</h5>
                          </div>
                          <span class="deadline-chip" :class="task.timeline.badgeClass">{{ task.timeline.badgeText }}</span>
                        </div>
                        <div class="schedule-dates-bar">
                          <span>📅 {{ task.timeline.startFormatted }} ➔ {{ task.timeline.endFormatted }}</span>
                          <span class="schedule-priority-pill" :class="task.priority.toLowerCase()">{{ task.priority }}</span>
                        </div>
                        <div class="schedule-actions-row">
                          <select :value="task.status" @change="changeTaskStatus(task, $event.target.value)" class="task-status-dropdown mini">
                            <option value="Pending">Pending</option><option value="In Progress">In Progress</option><option value="Completed">Completed</option>
                          </select>
                          <div class="schedule-btn-group">
                            <button class="btn-task-upload-action mini" @click.stop="openTaskUploadModal(task)">Deliver</button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Recent Assets -->
            <div class="dashboard-panel mt-lg">
              <div class="panel-header">
                <div>
                  <h3 class="panel-title">My Recent Deliverables</h3>
                  <p class="panel-desc">Latest files you uploaded.</p>
                </div>
                <button v-if="assets.length > 0" class="btn-panel-header-link" @click="goToAssets">
                  <span>View All ({{ assets.length }})</span>
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
                </button>
              </div>

              <div v-if="recentAssets.length === 0" class="panel-empty-state">
                <div class="empty-icon-text">📁</div>
                <h4>No deliverables yet</h4>
                <p>Deliverables uploaded for assigned tasks will appear here.</p>
              </div>

              <div v-else class="recent-assets-grid">
                <div v-for="a in recentAssets" :key="a.asset_id" class="recent-asset-card" @click="openAsset(a.asset_id)">
                  <div class="recent-asset-thumb">
                    <img
                      v-if="getAssetCoverUrl(a) && !failedAssetImages.has(a.asset_id)"
                      :src="getAssetCoverUrl(a)"
                      :alt="a.asset_name"
                      loading="lazy"
                      @error="onAssetImageError(a.asset_id)"
                    />
                    <span v-else class="recent-icon-preview">{{ getFileIcon(a.file_type, a.file_name) }}</span>
                    <span class="version-tag">v{{ a.current_version || 1 }}</span>
                  </div>
                  <div class="recent-asset-meta">
                    <span class="recent-asset-title" :title="a.asset_name">{{ a.asset_name }}</span>
                    <span class="recent-asset-project">{{ a.project_name }}</span>
                    <div class="recent-asset-status-row">
                      <span class="asset-status-dot" :class="a.status.toLowerCase().replace(/\s+/g, '-')"></span>
                      <span class="status-name-text">{{ a.status }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Sidebar -->
          <div class="col-side">
            <!-- Creative Lead Feedback Stream -->
            <div class="dashboard-panel feedback-panel">
              <div class="panel-header">
                <div>
                  <div class="panel-title-row">
                    <h3 class="panel-title">Creative Lead Feedback</h3>
                    <span v-if="recentComments.length > 0" class="comments-count-pill">{{ recentComments.length }}</span>
                  </div>
                  <p class="panel-desc">Recent review notes & feedback on your files.</p>
                </div>
              </div>

              <div v-if="recentComments.length === 0" class="panel-empty-state">
                <div class="empty-icon-text">💬</div>
                <p>No feedback received yet.</p>
              </div>

              <div v-else class="comments-stream-container">
                <div class="comments-stream-list">
                  <div
                    v-for="c in displayedComments"
                    :key="c.comment_id"
                    class="comment-stream-item"
                    @click="openAsset(c.asset_id)"
                    :title="'Click to open ' + c.asset_name"
                  >
                    <div class="comment-stream-top">
                      <span class="commenter-name">{{ c.author_name }}</span>
                      <span class="comment-time-ago">{{ timeAgo(c.created_at) }}</span>
                    </div>

                    <div class="comment-asset-ref" v-if="c.asset_name">
                      <span>🎨 On <strong>{{ c.asset_name }}</strong></span>
                    </div>

                    <p class="comment-quote-text">"{{ c.comment_text }}"</p>
                  </div>
                </div>

                <!-- See More / See Less Toggle -->
                <div v-if="recentComments.length > 5" class="comments-see-more-row">
                  <button class="btn-see-more-comments" @click="showAllComments = !showAllComments">
                    <span v-if="!showAllComments">See More ({{ recentComments.length - 5 }} older) ▾</span>
                    <span v-else>Show Less (Top 5) ▴</span>
                  </button>
                </div>
              </div>
            </div>

            <!-- History -->
            <div class="dashboard-panel">
              <div class="panel-header">
                <div>
                  <h3 class="panel-title">🏆 Project History</h3>
                  <p class="panel-desc">Past projects handled.</p>
                </div>
              </div>
              <div v-if="completedProjectsList.length === 0" class="panel-empty-state">
                <div class="empty-icon-text">📁</div>
                <p>No completed projects yet.</p>
              </div>
              <div v-else class="history-projects-list">
                <div v-for="p in completedProjectsList" :key="p.project_id" class="history-project-item">
                  <div class="history-project-top">
                    <span class="history-project-title">{{ p.project_name }}</span>
                    <span class="history-completed-tag">✓ Done</span>
                  </div>
                </div>
              </div>
            </div>

            <!-- Tip -->
            <div class="designer-tip-card">
              <div class="tip-header">
                <span class="tip-icon">💡</span>
                <span class="tip-title">Workflow Tip</span>
              </div>
              <p class="tip-body">
                Keep your deliverables organized by uploading direct revisions and updating task statuses to <strong>In Progress</strong> as soon as you begin work.
              </p>
            </div>
          </div>
        </div>
      </template>

      <!-- Upload Modal -->
      <div v-if="showTaskUploadModal" class="modal-backdrop" @click.self="showTaskUploadModal = false">
        <div class="modal-card">
          <div class="modal-header">
            <div>
              <span class="modal-badge-pill">Deliverable</span>
              <h3 class="modal-title">Upload Asset</h3>
            </div>
            <button class="btn-modal-close" @click="showTaskUploadModal = false">✕</button>
          </div>
          <div class="modal-body">
            <div class="form-group">
              <label class="form-label">Deliverable Name</label>
              <input v-model="taskUploadName" type="text" class="form-input" placeholder="e.g. Hero Banner v1" required />
            </div>
            <div class="form-group">
              <label class="form-label">File</label>
              <div class="file-drop-area">
                <input type="file" id="taskDeliverableFile" class="file-input-hidden" @change="handleTaskUploadFileChange" />
                <label for="taskDeliverableFile" class="file-drop-label">
                  <span v-if="!taskUploadFile">Select file to upload</span>
                  <span v-else class="file-selected-name">{{ taskUploadFile.name }}</span>
                </label>
              </div>
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn-modal-cancel" @click="showTaskUploadModal = false">Cancel</button>
            <button class="btn-modal-submit" :disabled="taskUploadLoading" @click="submitTaskDeliverable">
              <span v-if="taskUploadLoading" class="btn-spinner"></span>
              <span>Submit</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </DashboardLayout>
</template>

<style scoped>
.designer-dashboard-page {
  padding: 30px 36px 60px;
  background-color: #f8fafc;
  min-height: 100vh;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  color: #0f172a;
}

/* Loading */
.dashboard-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 120px 0;
  gap: 16px;
  color: #64748b;
}

.spinner {
  width: 36px;
  height: 36px;
  border: 3px solid #e2e8f0;
  border-top-color: #2563eb;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

/* 1. Hero Card */
.dashboard-hero-card {
  background: #ffffff;
  border-radius: 16px;
  padding: 24px 28px;
  border: 1px solid #e2e8f0;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.03), 0 4px 12px rgba(15, 23, 42, 0.02);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  margin-bottom: 22px;
}

.hero-role-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  background: rgba(1, 82, 204, 0.05);
  color: #0152cc;
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid rgba(1, 82, 204, 0.15);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.4px;
  text-transform: uppercase;
  margin-bottom: 6px;
}

.pulse-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background-color: #0152cc;
  box-shadow: 0 0 0 rgba(1, 82, 204, 0.4);
  animation: pulseRing 2s infinite;
}

@keyframes pulseRing {
  0% { box-shadow: 0 0 0 0 rgba(1, 82, 204, 0.5); }
  70% { box-shadow: 0 0 0 7px rgba(1, 82, 204, 0); }
  100% { box-shadow: 0 0 0 0 rgba(1, 82, 204, 0); }
}

.hero-greeting {
  font-size: 22px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.3px;
}

.hero-sub {
  font-size: 13px;
  color: #64748b;
  margin: 4px 0 0;
}

.hero-right {
  display: flex;
  align-items: center;
  gap: 12px;
}

.btn-hero-action {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  border-radius: 10px;
  border: none;
  background: #2563eb;
  color: white;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 3px 10px rgba(37, 99, 235, 0.25);
  transition: all 0.18s ease;
  font-family: inherit;
}

.btn-hero-action:hover {
  background: #1d4ed8;
  transform: translateY(-1px);
  box-shadow: 0 5px 14px rgba(37, 99, 235, 0.35);
}

/* 2. Urgent Revisions Banner */
.urgent-revisions-banner {
  background: #fff1f2;
  border: 1px solid #fecdd3;
  border-radius: 14px;
  padding: 18px 22px;
  margin-bottom: 22px;
}

.revision-banner-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 14px;
}

.badge-revision-pulse {
  display: inline-block;
  background: #e11d48;
  color: white;
  font-size: 10px;
  font-weight: 800;
  padding: 2px 8px;
  border-radius: 6px;
  letter-spacing: 0.5px;
  margin-bottom: 4px;
}

.banner-title {
  font-size: 14.5px;
  font-weight: 800;
  color: #9f1239;
  margin: 0;
}

.btn-view-all-revisions {
  background: none;
  border: none;
  color: #e11d48;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  padding: 4px 8px;
  border-radius: 6px;
}

.btn-view-all-revisions:hover {
  background: #ffe4e6;
}

.revision-cards-row {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 12px;
}

.revision-item-card {
  background: white;
  border: 1px solid #fecdd3;
  border-radius: 10px;
  padding: 12px;
  display: flex;
  align-items: center;
  gap: 12px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.revision-item-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 4px 10px rgba(225, 29, 72, 0.1);
  border-color: #fb7185;
}

.rev-card-thumb {
  width: 44px;
  height: 44px;
  border-radius: 8px;
  background: #fff1f2;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.rev-card-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.rev-file-icon {
  font-size: 20px;
}

.rev-card-details {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.rev-asset-name {
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.rev-project-name {
  font-size: 11.5px;
  color: #64748b;
}

.rev-action-hint {
  font-size: 11px;
  font-weight: 700;
  color: #e11d48;
  margin-top: 2px;
}

/* 3. Metrics Grid */
.metrics-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 18px;
  margin-bottom: 24px;
}

.metric-card {
  background: #ffffff;
  border-radius: 14px;
  padding: 18px 20px;
  border: 1px solid #e2e8f0;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
  display: flex;
  align-items: center;
  gap: 16px;
  cursor: pointer;
  transition: all 0.18s ease;
}

.metric-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 16px rgba(15, 23, 42, 0.05);
  border-color: #cbd5e1;
}

.metric-card.alert {
  border-color: #fecdd3;
  background: #fff8f8;
}

.metric-icon-box {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.metric-icon-box.blue {
  background: #eff6ff;
  color: #2563eb;
}

.metric-icon-box.amber {
  background: #fffbeb;
  color: #d97706;
}

.metric-icon-box.red {
  background: #fef2f2;
  color: #e11d48;
}

.metric-icon-box.green {
  background: #f0fdf4;
  color: #16a34a;
}

.metric-info {
  display: flex;
  flex-direction: column;
}

.metric-label {
  font-size: 12px;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.3px;
}

.metric-num-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.metric-num {
  font-size: 24px;
  font-weight: 800;
  color: #0f172a;
  line-height: 1.2;
}

.metric-sub {
  font-size: 11.5px;
  color: #94a3b8;
  font-weight: 600;
}

/* 4. Columns Grid */
.dashboard-columns-grid {
  display: grid;
  grid-template-columns: 1fr 340px;
  gap: 24px;
  align-items: start;
}

.dashboard-panel {
  background: #ffffff;
  border-radius: 16px;
  padding: 22px 24px;
  border: 1px solid #e2e8f0;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
}

.mt-lg {
  margin-top: 22px;
}

.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 18px;
  gap: 16px;
}

.panel-title-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.panel-title {
  font-size: 16.5px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.2px;
}

.tasks-count-pill {
  background: #eff6ff;
  color: #2563eb;
  font-size: 11.5px;
  font-weight: 800;
  padding: 2px 9px;
  border-radius: 999px;
}

.panel-desc {
  font-size: 12.5px;
  color: #64748b;
  margin: 3px 0 0;
}

.panel-header-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

/* Layout Switcher (Cards / Timeline) */
.task-layout-toggle {
  display: flex;
  background: #f1f5f9;
  padding: 3px;
  border-radius: 10px;
  gap: 2px;
}

.toggle-layout-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 7px;
  border: none;
  background: transparent;
  color: #64748b;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
  font-family: inherit;
}

.toggle-layout-btn.active {
  background: #ffffff;
  color: #0f172a;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
}

/* Task Toolbar (Filter Pills + Search) */
.task-toolbar-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-bottom: 18px;
  flex-wrap: wrap;
}

.task-filter-pills {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.task-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #475569;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
  font-family: inherit;
}

.task-pill-btn:hover {
  background: #f8fafc;
  border-color: #cbd5e1;
}

.task-pill-btn.active {
  background: #2563eb;
  border-color: #2563eb;
  color: #ffffff;
}

.task-search-box {
  position: relative;
  display: flex;
  align-items: center;
  min-width: 220px;
}

.task-search-box svg {
  position: absolute;
  left: 10px;
  color: #94a3b8;
}

.task-search-input {
  width: 100%;
  padding: 7px 28px 7px 32px;
  border-radius: 999px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  font-size: 12.5px;
  color: #0f172a;
  outline: none;
  font-family: inherit;
  transition: all 0.15s ease;
}

.task-search-input:focus {
  border-color: #2563eb;
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.1);
}

.btn-clear-search {
  position: absolute;
  right: 8px;
  background: none;
  border: none;
  color: #94a3b8;
  cursor: pointer;
  font-size: 12px;
}

/* Empty State */
.panel-empty-state {
  text-align: center;
  padding: 44px 20px;
  color: #64748b;
}

.empty-icon-text {
  font-size: 32px;
  margin-bottom: 8px;
}

.panel-empty-state h4 {
  font-size: 15px;
  font-weight: 800;
  color: #0f172a;
  margin: 0 0 4px;
}

.panel-empty-state p {
  font-size: 12.5px;
  color: #64748b;
  margin: 0;
}

/* ================= 1. CARDS QUEUE LIST ================= */
.tasks-queue-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.task-queue-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  position: relative;
  overflow: hidden;
  transition: all 0.18s ease;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.02);
}

.task-queue-card:hover {
  border-color: #cbd5e1;
  box-shadow: 0 3px 10px rgba(15, 23, 42, 0.04);
}

.task-card-overdue {
  border-color: #fecdd3;
  background: #fffbfb;
}

.task-card-completed {
  opacity: 0.85;
}

.task-card-body {
  padding: 12px 16px;
}

/* Top row */
.task-top-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
  gap: 8px;
}

.task-top-left-tags {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.task-project-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: #f1f5f9;
  color: #1e293b;
  font-size: 11px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 5px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.task-project-tag:hover {
  background: #e2e8f0;
  color: #2563eb;
}

.proj-client-sub {
  color: #64748b;
  font-weight: 500;
}

.task-lead-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10.5px;
  color: #64748b;
  font-weight: 600;
}

.lead-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #3b82f6;
}

.deadline-chip {
  font-size: 10.5px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 5px;
  white-space: nowrap;
}

.deadline-chip.normal {
  background: #f1f5f9;
  color: #475569;
}

.deadline-chip.warning {
  background: #fffbeb;
  color: #d97706;
}

.deadline-chip.urgent, .deadline-chip.due-today {
  background: #fff1f2;
  color: #e11d48;
}

.deadline-chip.overdue {
  background: #fee2e2;
  color: #dc2626;
  font-weight: 800;
}

.deadline-chip.completed {
  background: #ecfdf5;
  color: #059669;
}

.deadline-chip.neutral {
  background: #f8fafc;
  color: #94a3b8;
}

.task-heading-row {
  margin-bottom: 3px;
}

.task-title-text {
  font-size: 14px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
  line-height: 1.3;
}

.task-brief-box {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  background: #f8fafc;
  border-radius: 6px;
  padding: 5px 8px;
  margin-bottom: 6px;
  border-left: 2.5px solid #cbd5e1;
}

.brief-icon {
  font-size: 11px;
}

.brief-text {
  font-size: 11.5px;
  color: #475569;
  margin: 0;
  line-height: 1.35;
}

/* Timeline bar */
.task-timeline-visual-row {
  margin: 5px 0 8px;
}

.timeline-bar-labels {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 10.5px;
  color: #64748b;
  margin-bottom: 3px;
}

.t-label strong {
  color: #0f172a;
}

.overdue-text {
  color: #dc2626 !important;
  font-weight: 800;
}

.t-complete-tag {
  color: #059669;
  font-weight: 700;
}

.timeline-progress-track {
  height: 4px;
  background: #f1f5f9;
  border-radius: 999px;
  overflow: hidden;
  position: relative;
}

.timeline-progress-fill {
  height: 100%;
  border-radius: 999px;
  transition: width 0.3s ease;
}

.timeline-progress-fill.pending {
  background: #f59e0b;
}

.timeline-progress-fill.in-progress {
  background: #2563eb;
}

.timeline-progress-fill.completed {
  background: #10b981;
}

.timeline-progress-fill.overdue {
  background: #ef4444;
}

/* Task Footer */
.task-footer-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 8px;
  border-top: 1px solid #f1f5f9;
  gap: 10px;
}

.task-footer-left {
  display: flex;
  align-items: center;
  gap: 8px;
}

.task-status-selector-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.task-status-dropdown {
  padding: 3px 8px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #0f172a;
  outline: none;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.15s ease;
}

.task-status-dropdown.pending {
  background: #fffbeb;
  border-color: #fde68a;
  color: #b45309;
}

.task-status-dropdown.in-progress {
  background: #eff6ff;
  border-color: #bfdbfe;
  color: #1d4ed8;
}

.task-status-dropdown.completed {
  background: #ecfdf5;
  border-color: #a7f3d0;
  color: #047857;
}

.updating-spinner {
  margin-left: 5px;
  width: 11px;
  height: 11px;
  border: 2px solid #cbd5e1;
  border-top-color: #2563eb;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

.task-priority-badge {
  font-size: 10.5px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 5px;
  background: #f1f5f9;
  color: #475569;
}

.task-priority-badge.urgent {
  background: #fff1f2;
  color: #e11d48;
}

.task-priority-badge.high {
  background: #fff7ed;
  color: #ea580c;
}

.task-footer-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.btn-task-upload-action {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 12px;
  border-radius: 7px;
  border: none;
  background: #2563eb;
  color: white;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
  font-family: inherit;
}

.btn-task-upload-action:hover {
  background: #1d4ed8;
  transform: translateY(-1px);
}

/* ================= 2. TIMELINE SCHEDULE VIEW ================= */
.tasks-timeline-schedule-view {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.timeline-group-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.timeline-group-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-bottom: 6px;
  border-bottom: 1px solid #f1f5f9;
}

.group-header-left {
  display: flex;
  align-items: center;
  gap: 8px;
}

.group-icon {
  font-size: 14px;
}

.group-title {
  font-size: 13.5px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}

.group-count-pill {
  font-size: 11px;
  font-weight: 700;
  background: #f1f5f9;
  color: #64748b;
  padding: 1px 7px;
  border-radius: 999px;
}

.group-status-badge {
  font-size: 11px;
  font-weight: 700;
  color: #64748b;
}

.timeline-group-items {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.timeline-schedule-item-card {
  display: flex;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 14px 16px;
  gap: 14px;
  transition: all 0.15s ease;
}

.timeline-schedule-item-card:hover {
  border-color: #cbd5e1;
}

.t-node-indicator {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: 4px;
}

.node-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #cbd5e1;
}

.t-node-indicator.urgent .node-dot,
.t-node-indicator.overdue .node-dot {
  background: #e11d48;
}

.t-node-indicator.completed .node-dot {
  background: #10b981;
}

.schedule-item-content {
  flex: 1;
  min-width: 0;
}

.schedule-item-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
  margin-bottom: 6px;
}

.schedule-task-titles {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.schedule-proj-chip {
  font-size: 11px;
  font-weight: 700;
  color: #64748b;
  cursor: pointer;
}

.schedule-proj-chip:hover {
  color: #2563eb;
}

.schedule-task-name {
  font-size: 14px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}

.schedule-dates-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11.5px;
  color: #64748b;
  margin: 6px 0 10px;
  flex-wrap: wrap;
}

.date-arrow {
  color: #94a3b8;
}

.schedule-priority-pill {
  font-size: 10.5px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 4px;
  background: #f1f5f9;
  color: #475569;
}

.schedule-actions-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding-top: 8px;
  border-top: 1px dashed #f1f5f9;
}

.task-status-dropdown.mini {
  padding: 2px 8px;
  font-size: 11px;
}

.schedule-btn-group {
  display: flex;
  gap: 6px;
}

.btn-task-upload-action.mini,
.btn-task-pin-notes.mini {
  padding: 4px 8px;
  font-size: 11px;
}

/* Recent Assets Grid */
.recent-assets-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 14px;
}

.recent-asset-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  overflow: hidden;
  cursor: pointer;
  transition: all 0.15s ease;
}

.recent-asset-card:hover {
  border-color: #cbd5e1;
  transform: translateY(-2px);
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.03);
}

.recent-asset-thumb {
  height: 100px;
  background: #f8fafc;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.recent-asset-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.btn-panel-header-link {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: transparent;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 5px 10px;
  font-size: 12px;
  font-weight: 600;
  color: #2563eb;
  cursor: pointer;
  transition: all 0.15s ease;
  font-family: inherit;
}

.btn-panel-header-link:hover {
  background: #eff6ff;
  border-color: #bfdbfe;
}

.recent-icon-preview {
  font-size: 28px;
}

.version-tag {
  position: absolute;
  top: 6px;
  right: 6px;
  background: rgba(15, 23, 42, 0.75);
  color: white;
  font-size: 10px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 4px;
}

.recent-asset-meta {
  padding: 10px 12px;
}

.recent-asset-title {
  font-size: 12.5px;
  font-weight: 700;
  color: #0f172a;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  display: block;
}

.recent-asset-project {
  font-size: 11px;
  color: #64748b;
  display: block;
  margin: 2px 0 6px;
}

.recent-asset-status-row {
  display: flex;
  align-items: center;
  gap: 5px;
}

.asset-status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.asset-status-dot.approved { background: #10b981; }
.asset-status-dot.pending { background: #f59e0b; }
.asset-status-dot.revision { background: #ef4444; }

.status-name-text {
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
}

/* Right Column (Sidebar) */
.col-side {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.comments-count-pill {
  background: #eff6ff;
  color: #2563eb;
  font-size: 11px;
  font-weight: 800;
  padding: 1px 7px;
  border-radius: 999px;
}

.comments-stream-container {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.comments-stream-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.comment-stream-item {
  background: #f8fafc;
  border: 1px solid #eef2f6;
  border-radius: 10px;
  padding: 10px 12px;
  cursor: pointer;
  transition: all 0.15s ease;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.comment-stream-item:hover {
  background: #ffffff;
  border-color: #cbd5e1;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
}

.comment-stream-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.commenter-name {
  font-size: 12.5px;
  font-weight: 700;
  color: #0f172a;
}

.comment-time-ago {
  font-size: 11px;
  color: #94a3b8;
}

.comment-asset-ref {
  font-size: 11px;
  color: #64748b;
}

.comment-asset-ref strong {
  color: #334155;
}

.comment-quote-text {
  font-size: 12px;
  color: #334155;
  margin: 0;
  line-height: 1.4;
  font-style: italic;
}

.comments-see-more-row {
  display: flex;
  justify-content: center;
  padding-top: 2px;
}

.btn-see-more-comments {
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  color: #475569;
  padding: 5px 14px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
  font-family: inherit;
}

.btn-see-more-comments:hover {
  background: #e2e8f0;
  color: #0f172a;
}

/* Completed Project History */
.history-projects-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.history-project-item {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 10px 12px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.history-project-item:hover {
  background: #f1f5f9;
  border-color: #cbd5e1;
}

.history-project-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 2px;
}

.history-project-title {
  font-size: 12.5px;
  font-weight: 700;
  color: #0f172a;
}

.history-completed-tag {
  font-size: 10.5px;
  font-weight: 700;
  color: #059669;
}

.history-project-client {
  font-size: 11px;
  color: #64748b;
}

/* Tip Card */
.designer-tip-card {
  background: #f8fafc;
  border: 1px dashed #cbd5e1;
  border-radius: 12px;
  padding: 14px 16px;
}

.tip-header {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
}

.tip-icon { font-size: 14px; }

.tip-title {
  font-size: 12px;
  font-weight: 800;
  color: #334155;
}

.tip-body {
  font-size: 11.5px;
  color: #64748b;
  margin: 0;
  line-height: 1.45;
}

/* Modal */
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.5);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 999;
  padding: 20px;
}

.modal-card {
  background: #ffffff;
  border-radius: 16px;
  width: 100%;
  max-width: 480px;
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1);
  overflow: hidden;
}

.modal-header {
  padding: 18px 22px;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  border-bottom: 1px solid #f1f5f9;
}

.modal-badge-pill {
  font-size: 10px;
  font-weight: 800;
  background: #eff6ff;
  color: #2563eb;
  padding: 2px 7px;
  border-radius: 4px;
  text-transform: uppercase;
}

.modal-title {
  font-size: 16px;
  font-weight: 800;
  color: #0f172a;
  margin: 4px 0 2px;
}

.modal-sub {
  font-size: 12px;
  color: #64748b;
  margin: 0;
}

.btn-modal-close {
  background: none;
  border: none;
  color: #94a3b8;
  font-size: 16px;
  cursor: pointer;
  padding: 4px;
}

.modal-body {
  padding: 20px 22px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.form-label {
  font-size: 12px;
  font-weight: 700;
  color: #334155;
}

.form-input {
  padding: 9px 12px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  font-size: 13px;
  color: #0f172a;
  outline: none;
  font-family: inherit;
  transition: border-color 0.15s ease;
}

.form-input:focus {
  border-color: #2563eb;
}

.form-input.readonly {
  background: #f8fafc;
  color: #64748b;
  cursor: not-allowed;
}

.file-drop-area {
  border: 2px dashed #cbd5e1;
  border-radius: 10px;
  padding: 18px;
  text-align: center;
  background: #f8fafc;
  cursor: pointer;
  transition: all 0.15s ease;
}

.file-drop-area:hover {
  border-color: #2563eb;
  background: #eff6ff;
}

.file-input-hidden {
  display: none;
}

.file-drop-label {
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.file-drop-icon {
  font-size: 24px;
}

.file-drop-prompt {
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
}

.file-drop-hint {
  font-size: 11px;
  color: #64748b;
}

.file-selected-box {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.file-selected-name {
  font-size: 13px;
  font-weight: 700;
  color: #2563eb;
}

.file-selected-size {
  font-size: 11px;
  color: #64748b;
}

.form-group-checkbox {
  padding-top: 2px;
}

.checkbox-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: #475569;
  cursor: pointer;
}

.modal-footer {
  padding: 14px 22px;
  background: #f8fafc;
  border-top: 1px solid #f1f5f9;
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.btn-modal-cancel {
  padding: 8px 16px;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 600;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #475569;
  cursor: pointer;
  font-family: inherit;
}

.btn-modal-cancel:hover {
  background: #f1f5f9;
}

.btn-modal-submit {
  padding: 8px 18px;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 700;
  border: none;
  background: #2563eb;
  color: #ffffff;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: inherit;
}

.btn-modal-submit:hover:not(:disabled) {
  background: #1d4ed8;
}

.btn-modal-submit:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.btn-spinner {
  width: 13px;
  height: 13px;
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-top-color: #ffffff;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

/* Responsive adjustments */
@media (max-width: 1024px) {
  .designer-dashboard-page {
    padding: 20px 20px 48px;
  }
  .metrics-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  .dashboard-columns-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .dashboard-hero-card {
    flex-direction: column;
    align-items: flex-start;
  }
  .metrics-grid {
    grid-template-columns: 1fr;
  }
  .task-toolbar-row {
    flex-direction: column;
    align-items: stretch;
  }
  .task-search-box {
    min-width: 100%;
  }
}
</style>
