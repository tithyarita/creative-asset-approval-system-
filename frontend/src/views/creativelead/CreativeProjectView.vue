<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { supabase } from '../../lib/supabase.js'
import { useAuthStore } from '../../stores/auth'
import ProjectGantt from '../../components/ProjectGantt.vue'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()

const projects = ref([])
const searchQuery = ref('')
const loading = ref(false)
const usersList = ref([])
const currentUserName = ref('')

// Modal states
const showCreateModal = ref(false)
const showEditModal = ref(false)
const showDetailModal = ref(false)
const editingProject = ref(null)
const viewingProject = ref(null)
const projectFiles = ref([])

// Assets for project detail
const projectAssets = ref([])
const projectAssetsLoading = ref(false)
// Asset comments map: asset_id -> comments[]
const assetCommentsMap = ref({})
const assetCommentsLoading = ref(false)
// Asset comment modal
const showAssetCommentModal = ref(false)
const commentingAsset = ref(null)
const newAssetComment = ref('')
const assetCommentLoading = ref(false)
// Track expanded assets
const expandedAssetId = ref(null)
// Track which assets the current user (creative lead) has commented on
const currentUserCommentedAssets = ref(new Set())

// Helper to check if the current user has commented on a specific asset
function hasCurrentUserCommented(assetId) {
  return currentUserCommentedAssets.value.has(assetId)
}
const projectFilePreviews = ref([])
const editProjectFiles = ref([])
const editProjectFilePreviews = ref([])
const editExistingFiles = ref([])

// Project-level comments
const projectComments = ref([])
const projectCommentsLoading = ref(false)
const showProjectCommentModal = ref(false)
const newProjectComment = ref('')
const projectCommentLoading = ref(false)

const statsCards = computed(() => [
  { 
    label: 'Total Projects', 
    value: projects.value.length.toString(), 
    icon: 'active' 
  },
  { 
    label: 'Planning', 
    value: projects.value.filter(p => p.status === 'Planning').length.toString().padStart(1, '0'), 
    icon: 'review' 
  },
  { 
    label: 'Completed', 
    value: projects.value.filter(p => p.status === 'Completed').length.toString().padStart(1, '0'), 
    icon: 'approved' 
  },
])

// ===== TASK MANAGEMENT STATE =====
const showTaskModal = ref(false)
const editingTask = ref(null)
const taskViewMode = ref('list')
const taskForm = ref({
  task_name: '',
  description: '',
  status: 'Pending',
  start_date: '',
  due_date: '',
  designer_ids: [],
})
const projectTasks = ref([])
const taskDesignersMap = ref({}) // task_id -> designer names array
const designersList = ref([])
const tasksLoading = ref(false)

const newProject = ref({
  project_name: '',
  client_name: '',
  description: '',
  manager_lead_name: '',
  designer_name: '',
  status: 'Planning',
  start_date: '',
})

const editForm = ref({
  project_name: '',
  client_name: '',
  description: '',
  manager_lead_name: '',
  designer_name: '',
  status: 'Planning',
  start_date: '',
})

// Filter
const filteredProjects = computed(() => {
  if (!searchQuery.value.trim()) return projects.value
  const q = searchQuery.value.toLowerCase()
  return projects.value.filter(p =>
    p.name.toLowerCase().includes(q) ||
    p.client.toLowerCase().includes(q) ||
    p.status.toLowerCase().includes(q)
  )
})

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

// Store earliest task due dates per project: project_id -> date string
const projectEarliestTaskDueDate = ref({})

async function fetchProjects() {
  loading.value = true
  try {
    const userId = authStore.user?.id
    
    // Only fetch projects where creative_lead_id matches the current user's id
    const { data, error } = await supabase
      .from('projects')
      .select('*')
      .eq('creative_lead_id', userId)
      .order('created_at', { ascending: false })
    if (error) throw error
    
    const projectIds = (data || []).map(p => p.project_id).filter(Boolean)
    
    // Fetch earliest due date from tasks for all projects
    const dueDateMap = {}
    if (projectIds.length > 0) {
      const { data: tasks, error: tasksError } = await supabase
        .from('project_tasks')
        .select('project_id, due_date')
        .in('project_id', projectIds)
        .not('due_date', 'is', null)
      if (!tasksError && tasks) {
        for (const task of tasks) {
          const pid = task.project_id
          if (!dueDateMap[pid] || task.due_date < dueDateMap[pid]) {
            dueDateMap[pid] = task.due_date
          }
        }
      }
    }
    projectEarliestTaskDueDate.value = dueDateMap
    
    projects.value = (data || []).map(p => {
      // Parse projects_file: stored as JSON array of URLs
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
      const earliestTaskDue = dueDateMap[pid]
      
      return {
        id: p.project_id || p.id,
        project_id: p.project_id,
        name: p.project_name || '',
        client: p.client_name || '',
        description: p.description || '',
        status: p.status || 'Planning',
        statusClass: getStatusClass(p.status),
        startDate: p.start_date || null,
        progress: getProgressFromStatus(p.status),
        barColor: getStatusColor(p.status),
        manager: p.manager_lead_name || 'Unassigned',
        designer: p.designer_name || '',
        projects_files: files,
        teamCount: 1,
        raw: p,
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

function getStatusClass(status) {
  const map = {
    'Pending': 'pending',
    'In Progress': 'progress',
    'Completed': 'completed',
  }
  return map[status] || 'pending'
}

function getStatusColor(status) {
  const map = {
    'Pending': '#6b7280',
    'In Progress': '#3b82f6',
    'Completed': '#10b981',
  }
  return map[status] || '#6b7280'
}

function getProgressFromStatus(status) {
  const map = {
    'Pending': 0,
    'In Progress': 50,
    'Completed': 100,
  }
  return map[status] || 0
}

function formatDate(dateStr) {
  if (!dateStr) return 'No Due Date'
  const d = new Date(dateStr)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function formatDateFull(dateStr) {
  if (!dateStr) return 'N/A'
  return new Date(dateStr).toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric'
  })
}

function isImage(url) {
  return url && /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(url)
}

function isVideo(url) {
  return url && /\.(mp4|webm|ogg|mov|avi)$/i.test(url)
}

function isFile(url) {
  return url && !isImage(url) && !isVideo(url)
}

function getFileName(url) {
  if (!url) return ''
  return url.split('/').pop()
}

function openFileInNewTab(url) {
  window.open(url, '_blank')
}

function getFileIcon(url) {
  if (isImage(url)) return '🖼️'
  if (isVideo(url)) return '🎬'
  return '📄'
}

// === FILE UPLOAD ===
async function uploadProjectFiles(files, projectId) {
  if (!files || files.length === 0) return []
  const uploadedUrls = []
  for (const file of files) {
    try {
      const filename = `project-${projectId}/${Date.now()}-${file.name}`
      const { data, error } = await supabase.storage
        .from('projects')
        .upload(filename, file, {
          contentType: file.type || 'application/octet-stream',
          upsert: true,
        })
      if (error) throw error
      const { data: urlData } = supabase.storage
        .from('projects')
        .getPublicUrl(data.path)
      if (urlData.publicUrl) {
        uploadedUrls.push(urlData.publicUrl)
      }
    } catch (err) {
      console.error('upload error for', file.name, err)
    }
  }
  return uploadedUrls
}

function handleProjectFilesChange(e) {
  const files = e.target.files
  if (!files || files.length === 0) return
  projectFiles.value = Array.from(files)
  projectFilePreviews.value = projectFiles.value.map(f => {
    if (f.type.startsWith('image/')) {
      return URL.createObjectURL(f)
    }
    return null
  })
}

function handleEditProjectFilesChange(e) {
  const files = e.target.files
  if (!files || files.length === 0) return
  editProjectFiles.value = Array.from(files)
  editProjectFilePreviews.value = editProjectFiles.value.map(f => {
    if (f.type.startsWith('image/')) {
      return URL.createObjectURL(f)
    }
    return null
  })
}

function removeEditExistingFile(index) {
  editExistingFiles.value.splice(index, 1)
}

function removeNewCreateFile(index) {
  projectFiles.value.splice(index, 1)
  projectFilePreviews.value.splice(index, 1)
}

function removeNewEditFile(index) {
  editProjectFiles.value.splice(index, 1)
  editProjectFilePreviews.value.splice(index, 1)
}

// === CREATE ===
function openCreateModal() {
  newProject.value = {
    project_name: '', client_name: '', description: '',
    manager_lead_name: '', designer_name: '',
    status: 'Planning', start_date: '',
  }
  projectFiles.value = []
  projectFilePreviews.value = []
  showCreateModal.value = true
}

async function createProject() {
  if (!newProject.value.project_name.trim()) return
  loading.value = true
  try {
    const userId = authStore.user?.id

    const payload = {
      project_name: newProject.value.project_name,
      client_name: newProject.value.client_name || 'Internal Client',
      description: newProject.value.description || null,
      manager_lead_name: newProject.value.manager_lead_name || null,
      creative_lead_id: userId,
      designer_name: newProject.value.designer_name || null,
      status: newProject.value.status || 'Planning',
      start_date: newProject.value.start_date || null,
    }
    const { data: inserted, error } = await supabase
      .from('projects')
      .insert(payload)
      .select()
      .single()
    if (error) throw error

    // Upload files if selected
    const projectId = inserted.project_id
    if (projectFiles.value.length > 0) {
      const urls = await uploadProjectFiles(projectFiles.value, projectId)
      if (urls.length > 0) {
        await supabase.from('projects').update({ projects_file: JSON.stringify(urls) }).eq('project_id', projectId)
      }
    }

    showCreateModal.value = false
    await fetchProjects()
  } catch (err) {
    console.error('createProject error', err)
    alert('Failed to create project: ' + (err.message || err))
  } finally {
    loading.value = false
  }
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

function isImageFileType(fileType) {
  return fileType && fileType.startsWith('image/')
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

// Derive project status from assets table statuses
function getDerivedProjectStatusFromAssets(assets) {
  if (!assets || assets.length === 0) return { label: 'Pending', class: 'planning' }
  
  const statuses = assets.map(a => a.status)
  const allApproved = statuses.every(s => s === 'Approved')
  const anyRevision = statuses.some(s => s === 'Revision')
  const anyPending = statuses.some(s => s === 'Pending' || s === 'Draft')
  
  if (allApproved) return { label: 'Completed', class: 'completed' }
  if (anyRevision) return { label: 'In Progress', class: 'progress' }
  if (anyPending) return { label: 'In Progress', class: 'progress' }
  return { label: 'Pending', class: 'planning' }
}

const derivedProjectStatus = computed(() => {
  if (!viewingProject.value || !projectAssets.value) return { label: 'Planning', class: 'planning' }
  return getDerivedProjectStatusFromAssets(projectAssets.value)
})

// Sync project status in the database based on assets
async function syncProjectStatusFromAssets(projectId) {
  if (!projectId) return
  try {
    const { data: assets, error } = await supabase
      .from('assets')
      .select('status')
      .eq('project_id', projectId)
    if (error) throw error
    
    const derived = getDerivedProjectStatusFromAssets(assets || [])
    
    // Build update payload
    const updatePayload = { status: derived.label }
    
    // If status is becoming "Completed", set the completed_date
    if (derived.label === 'Completed') {
      updatePayload.completed_date = new Date().toISOString()
    }
    
    // Update the project status in the database if it's different
    const { error: updateError } = await supabase
      .from('projects')
      .update(updatePayload)
      .eq('project_id', projectId)
    if (updateError) throw updateError
    
    // Update the local projects list to reflect the new status
    const proj = projects.value.find(p => p.project_id === projectId)
    if (proj) {
      proj.status = derived.label
      proj.statusClass = derived.class
    }
  } catch (err) {
    console.error('syncProjectStatusFromAssets error', err)
  }
}

function viewAssetDetail(asset) {
  showDetailModal.value = false
  router.push({ name: 'creativelead-asset-detail', params: { assetId: asset.asset_id } })
}

// === VIEW DETAILS ===
function openDetailModal(proj) {
  viewingProject.value = proj
  showDetailModal.value = true
  fetchProjectAssets(proj.project_id)
  fetchProjectTasks(proj.project_id)
  fetchProjectComments(proj.project_id)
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
    }))
    
    // Sync project status based on fetched assets
    await syncProjectStatusFromAssets(projectId)
    
    // Fetch comments for all assets in this project
    await fetchAssetComments(projectId)
  } catch (err) {
    console.error('fetchProjectAssets error', err)
    projectAssets.value = []
  } finally {
    projectAssetsLoading.value = false
  }
}

// ===== ASSET-LEVEL COMMENTS (for project detail modal) =====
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
    
    // Group comments by asset_id
    const map = {}
    for (const c of data || []) {
      if (!map[c.asset_id]) map[c.asset_id] = []
      map[c.asset_id].push({
        ...c,
        author: c.users?.name || 'Unknown',
      })
    }
    assetCommentsMap.value = map
    
    // Build set of asset IDs that the current user (creative lead) has commented on
    const userId = authStore.user?.id
    const commentedSet = new Set()
    for (const assetId in map) {
      const assetComments = map[assetId] || []
      const hasCurrentUserComment = assetComments.some(c => c.comment_by === userId)
      if (hasCurrentUserComment) {
        commentedSet.add(assetId)
      }
    }
    currentUserCommentedAssets.value = commentedSet
  } catch (err) {
    console.error('fetchAssetComments error', err)
    assetCommentsMap.value = {}
  } finally {
    assetCommentsLoading.value = false
  }
}

function toggleAssetComments(asset) {
  if (expandedAssetId.value === asset.asset_id) {
    expandedAssetId.value = null
  } else {
    expandedAssetId.value = asset.asset_id
  }
}

function openAssetCommentModal(asset) {
  commentingAsset.value = asset
  newAssetComment.value = ''
  showAssetCommentModal.value = true
}

async function submitAssetComment() {
  if (!newAssetComment.value.trim() || !commentingAsset.value || !viewingProject.value) {
    alert('Please enter a comment.')
    return
  }
  assetCommentLoading.value = true
  try {
    const userId = authStore.user?.id
    if (!userId) throw new Error('User not authenticated')

    const { data, error } = await supabase
      .from('comments')
      .insert({
        asset_id: commentingAsset.value.asset_id,
        project_id: viewingProject.value.project_id,
        comment_by: userId,
        comment: newAssetComment.value.trim(),
      })
      .select('*, users!comments_comment_by_fkey(name)')
      .single()
    if (error) throw error

    // Add comment to the map
    const assetId = commentingAsset.value.asset_id
    if (!assetCommentsMap.value[assetId]) {
      assetCommentsMap.value[assetId] = []
    }
    assetCommentsMap.value[assetId].push({
      ...data,
      author: data.users?.name || 'Unknown',
    })

    showAssetCommentModal.value = false
    newAssetComment.value = ''
    commentingAsset.value = null
  } catch (err) {
    console.error('submitAssetComment error', err)
    alert('Failed to submit comment: ' + (err.message || err))
  } finally {
    assetCommentLoading.value = false
  }
}

async function deleteAssetComment(commentId, assetId) {
  try {
    const { error } = await supabase
      .from('comments')
      .delete()
      .eq('comment_id', commentId)
    if (error) throw error
    if (assetCommentsMap.value[assetId]) {
      assetCommentsMap.value[assetId] = assetCommentsMap.value[assetId].filter(c => c.comment_id !== commentId)
    }
  } catch (err) {
    console.error('deleteAssetComment error', err)
    alert('Failed to delete comment: ' + (err.message || err))
  }
}

// === EDIT ===
function openEditModal(proj) {
  editingProject.value = proj
  editForm.value = {
    project_name: proj.name,
    client_name: proj.client,
    description: proj.description || '',
    manager_lead_name: proj.manager === 'Unassigned' ? '' : proj.manager,
    designer_name: proj.designer || '',
    status: proj.status,
    start_date: proj.startDate || '',
  }
  editProjectFiles.value = []
  editProjectFilePreviews.value = []
  editExistingFiles.value = [...(proj.projects_files || [])]
  showEditModal.value = true
}

async function updateProject() {
  if (!editingProject.value) return
  loading.value = true
  try {
    const projectId = editingProject.value.project_id || editingProject.value.id
    const payload = {
      project_name: editForm.value.project_name,
      client_name: editForm.value.client_name,
      description: editForm.value.description || null,
      manager_lead_name: editForm.value.manager_lead_name || null,
      designer_name: editForm.value.designer_name || null,
      status: editForm.value.status,
      start_date: editForm.value.start_date || null,
    }

    // If status is being set to "Completed", set the completed_date
    if (editForm.value.status === 'Completed') {
      payload.completed_date = new Date().toISOString()
    }

    // Upload new files if selected
    let finalFiles = [...editExistingFiles.value]
    if (editProjectFiles.value.length > 0) {
      const urls = await uploadProjectFiles(editProjectFiles.value, projectId)
      finalFiles = finalFiles.concat(urls)
    }
    payload.projects_file = JSON.stringify(finalFiles)

    const { error } = await supabase.from('projects').update(payload).eq('project_id', projectId)
    if (error) throw error
    showEditModal.value = false
    editingProject.value = null
    await fetchProjects()
  } catch (err) {
    console.error('updateProject error', err)
    alert('Failed to update project: ' + (err.message || err))
  } finally {
    loading.value = false
  }
}

// === DELETE ===
async function deleteProject(proj) {
  const ok = confirm(`Delete project "${proj.name}"? This cannot be undone.`)
  if (!ok) return
  loading.value = true
  try {
    const projectId = proj.project_id || proj.id
    
    // First, delete all related comments for assets in this project
    const { data: projectAssets } = await supabase
      .from('assets')
      .select('asset_id')
      .eq('project_id', projectId)
    
    if (projectAssets && projectAssets.length > 0) {
      const assetIds = projectAssets.map(a => a.asset_id)
      
      // Delete comments for these assets
      await supabase.from('comments').delete().in('asset_id', assetIds)
      
      // Delete asset_versions for these assets
      await supabase.from('asset_versions').delete().in('asset_id', assetIds)
      
      // Delete the assets themselves
      await supabase.from('assets').delete().in('asset_id', assetIds)
    }
    
    // Delete any remaining comments directly referencing the project
    await supabase.from('comments').delete().eq('project_id', projectId)
    
    // Finally, delete the project itself
    const { error } = await supabase.from('projects').delete().eq('project_id', projectId)
    if (error) throw error
    await fetchProjects()
  } catch (err) {
    console.error('deleteProject error', err)
    alert('Failed to delete project: ' + (err.message || err))
  } finally {
    loading.value = false
  }
}

// ===== TASK MANAGEMENT FUNCTIONS =====
async function fetchDesigners() {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('user_id, name, email')
      .eq('role', 'Designer')
      .eq('active', true)
      .order('name', { ascending: true })
    if (error) throw error
    designersList.value = data || []
  } catch (err) {
    console.error('fetchDesigners error', err)
  }
}

async function fetchProjectTasks(projectId) {
  if (!projectId) return
  tasksLoading.value = true
  try {
    // Fetch tasks for the project
    const { data: tasks, error: tasksError } = await supabase
      .from('project_tasks')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: true })
    if (tasksError) throw tasksError
    projectTasks.value = tasks || []

    // Fetch all task assignments for these tasks
    if (projectTasks.value.length > 0) {
      const taskIds = projectTasks.value.map(t => t.task_id)
      const { data: assignments, error: assignError } = await supabase
        .from('task_assignments')
        .select('*, users!task_assignments_designer_id_fkey(name)')
        .in('task_id', taskIds)
      if (assignError) throw assignError

      // Build a map: task_id -> designer names
      const map = {}
      for (const task of projectTasks.value) {
        const taskAssignments = (assignments || []).filter(a => a.task_id === task.task_id)
        map[task.task_id] = taskAssignments.map(a => a.users?.name || 'Unknown Designer')
      }
      taskDesignersMap.value = map
    }
  } catch (err) {
    console.error('fetchProjectTasks error', err)
    projectTasks.value = []
  } finally {
    tasksLoading.value = false
  }
}

function openCreateTaskModal(projectId) {
  editingTask.value = { project_id: projectId }
  taskForm.value = {
    task_name: '',
    description: '',
    status: 'Pending',
    start_date: '',
    due_date: '',
    designer_ids: [],
  }
  showTaskModal.value = true
}

function openEditTaskModal(task) {
  editingTask.value = { ...task }
  taskForm.value = {
    task_name: task.task_name,
    description: task.description || '',
    status: task.status,
    start_date: task.start_date ? task.start_date.split('T')[0] : '',
    due_date: task.due_date ? task.due_date.split('T')[0] : '',
    designer_ids: [],
  }
  // Fetch existing assignments for this task
  supabase
    .from('task_assignments')
    .select('designer_id')
    .eq('task_id', task.task_id)
    .then(({ data }) => {
      taskForm.value.designer_ids = (data || []).map(a => a.designer_id)
    })
  showTaskModal.value = true
}

async function updateTaskStatus(task, newStatus) {
  try {
    const { error } = await supabase
      .from('project_tasks')
      .update({ status: newStatus })
      .eq('task_id', task.task_id)
    if (error) throw error
    task.status = newStatus

    const projectId = task.project_id
    if (!projectId) return

    const { data: allTasks, error: tasksError } = await supabase
      .from('project_tasks')
      .select('status')
      .eq('project_id', projectId)
    if (tasksError) throw tasksError

    const taskStatuses = (allTasks || []).map(t => t.status)
    let newProjectStatus = 'Pending'

    if (taskStatuses.some(s => s === 'In Progress')) {
      newProjectStatus = 'In Progress'
    }

    if (newStatus === 'Completed' && taskStatuses.every(s => s === 'Completed')) {
      newProjectStatus = 'Completed'
    }

    const { error: updateError } = await supabase
      .from('projects')
      .update({ status: newProjectStatus })
      .eq('project_id', projectId)
    if (updateError) throw updateError

    const proj = projects.value.find(p => p.project_id === projectId)
    if (proj) {
      proj.status = newProjectStatus
      proj.statusClass = getStatusClass(newProjectStatus)
      proj.progress = getProgressFromStatus(newProjectStatus)
      proj.barColor = getStatusColor(newProjectStatus)
    }
  } catch (err) {
    console.error('updateTaskStatus error', err)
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
    const task = projectTasks.value.find(t => t.task_id === task_id)
    if (task && task.status !== columnStatus) {
      await updateTaskStatus(task, columnStatus)
    }
  } catch (err) {
    console.error('handleTaskDrop error', err)
  }
}

async function handleTaskDatesUpdate({ task_id, start_date, due_date }) {
  try {
    const { error } = await supabase
      .from('project_tasks')
      .update({ start_date, due_date })
      .eq('task_id', task_id)
    if (error) throw error
    
    // Update local dates immediately
    const t = projectTasks.value.find(task => task.task_id === task_id)
    if (t) {
      t.start_date = start_date
      t.due_date = due_date
      t.parsedStart = new Date(start_date)
      t.parsedDue = new Date(due_date)
    }
  } catch (err) {
    console.error('handleTaskDatesUpdate error', err)
  }
}

async function saveTask() {
  if (!taskForm.value.task_name.trim()) {
    alert('Please enter a task name.')
    return
  }
  tasksLoading.value = true
  try {
    const userId = authStore.user?.id
    const isEditing = !!editingTask.value?.task_id
    const projectId = editingTask.value?.project_id

    if (!projectId) throw new Error('No project selected')

    if (isEditing) {
      // Update existing task
      const { error: updateError } = await supabase
        .from('project_tasks')
        .update({
          task_name: taskForm.value.task_name,
          description: taskForm.value.description || null,
          status: taskForm.value.status,
          start_date: taskForm.value.start_date || null,
          due_date: taskForm.value.due_date || null,
        })
        .eq('task_id', editingTask.value.task_id)
      if (updateError) throw updateError
    } else {
      // Create new task
      const { data: newTask, error: insertError } = await supabase
        .from('project_tasks')
        .insert({
          project_id: projectId,
          task_name: taskForm.value.task_name,
          description: taskForm.value.description || null,
          status: taskForm.value.status,
          start_date: taskForm.value.start_date || null,
          due_date: taskForm.value.due_date || null,
          created_by: userId,
        })
        .select()
        .single()
      if (insertError) throw insertError
      editingTask.value = newTask
    }

    // Update task assignments (designers)
    const taskId = editingTask.value.task_id
    // Delete existing assignments
    await supabase
      .from('task_assignments')
      .delete()
      .eq('task_id', taskId)

    // Insert new assignments
    if (taskForm.value.designer_ids.length > 0) {
      const newAssignments = taskForm.value.designer_ids.map(designerId => ({
        task_id: taskId,
        designer_id: designerId,
      }))
      const { error: assignError } = await supabase
        .from('task_assignments')
        .insert(newAssignments)
      if (assignError) throw assignError
    }

    // Refresh tasks
    await fetchProjectTasks(projectId)
    showTaskModal.value = false
  } catch (err) {
    console.error('saveTask error', err)
    alert('Failed to save task: ' + (err.message || err))
  } finally {
    tasksLoading.value = false
  }
}

async function deleteTask(task) {
  const ok = confirm(`Delete task "${task.task_name}"? This cannot be undone.`)
  if (!ok) return
  try {
    // Delete related assignments first
    await supabase
      .from('task_assignments')
      .delete()
      .eq('task_id', task.task_id)

    // Delete the task
    const { error } = await supabase
      .from('project_tasks')
      .delete()
      .eq('task_id', task.task_id)
    if (error) throw error

    await fetchProjectTasks(task.project_id)
  } catch (err) {
    console.error('deleteTask error', err)
    alert('Failed to delete task: ' + (err.message || err))
  }
}

function getTaskStatusClass(status) {
  const map = {
    'Pending': 'planning',
    'In Progress': 'progress',
    'Completed': 'completed',
    'On Hold': 'planning',
  }
  return map[status] || 'planning'
}

function formatTaskDate(dateStr) {
  if (!dateStr) return 'No date'
  return new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function formatDateTime(dateStr) {
  if (!dateStr) return 'N/A'
  return new Date(dateStr).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  })
}

// ===== PROJECT COMMENTS =====
async function fetchProjectComments(projectId) {
  if (!projectId) return
  projectCommentsLoading.value = true
  try {
    const { data, error } = await supabase
      .from('comments')
      .select('*, users!comments_comment_by_fkey(name)')
      .eq('project_id', projectId)
      .order('created_at', { ascending: true })
    if (error) throw error
    projectComments.value = (data || []).map(c => ({
      ...c,
      author: c.users?.name || 'Unknown',
    }))
  } catch (err) {
    console.error('fetchProjectComments error', err)
  } finally {
    projectCommentsLoading.value = false
  }
}

function openProjectCommentModal() {
  newProjectComment.value = ''
  showProjectCommentModal.value = true
}

async function submitProjectComment() {
  if (!newProjectComment.value.trim() || !viewingProject.value) {
    alert('Please enter a comment.')
    return
  }
  projectCommentLoading.value = true
  try {
    const userId = authStore.user?.id
    if (!userId) throw new Error('User not authenticated')

    const { data, error } = await supabase
      .from('comments')
      .insert({
        project_id: viewingProject.value.project_id,
        comment_by: userId,
        comment: newProjectComment.value.trim(),
      })
      .select('*, users!comments_comment_by_fkey(name)')
      .single()
    if (error) throw error

    projectComments.value.push({
      ...data,
      author: data.users?.name || 'Unknown',
    })
    showProjectCommentModal.value = false
    newProjectComment.value = ''
  } catch (err) {
    console.error('submitProjectComment error', err)
    alert('Failed to submit comment: ' + (err.message || err))
  } finally {
    projectCommentLoading.value = false
  }
}

async function deleteProjectComment(commentId) {
  try {
    const { error } = await supabase
      .from('comments')
      .delete()
      .eq('comment_id', commentId)
    if (error) throw error
    projectComments.value = projectComments.value.filter(c => c.comment_id !== commentId)
  } catch (err) {
    console.error('deleteProjectComment error', err)
    alert('Failed to delete comment: ' + (err.message || err))
  }
}


watch(() => route.query.projectId, (newProjectId) => {
  if (newProjectId) {
    const proj = projects.value.find(p => p.project_id === newProjectId)
    if (proj) {
      openDetailModal(proj)
    }
  } else {
    showDetailModal.value = false
  }
})

onMounted(() => {
  fetchProjects()
  fetchUsers()
  fetchDesigners()
  
  // Real-time subscription for projects and assets changes
  const realtimeSubscription = supabase
    .channel('project-changes')
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'projects' },
      () => {
        fetchProjects()
      }
    )
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'assets' },
      () => {
        // If detail modal is open, refresh project assets
        if (viewingProject.value) {
          fetchProjectAssets(viewingProject.value.project_id)
        } else {
          fetchProjects()
        }
      }
    )
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'comments' },
      () => {
        // If detail modal is open, refresh project comments and asset comments
        if (viewingProject.value) {
          fetchProjectComments(viewingProject.value.project_id)
          fetchAssetComments(viewingProject.value.project_id)
        }
      }
    )
    .subscribe()
  
  // Cleanup on unmount
  onBeforeUnmount(() => {
    supabase.removeChannel(realtimeSubscription)
  })
})
</script>

<template>
  <DashboardLayout>
    <div class="project-management-container">
      <!-- Header -->
      <div class="page-header-box">
        <div>
          <h1 class="main-title">Project Management</h1>
          <p class="sub-title">Browse active projects and review their progress without making changes.</p>
        </div>
      </div>

      <!-- Search & Filter -->
      <div class="toolbar-row">
        <div class="search-wrapper">
          <svg viewBox="0 0 24 24" width="16" height="16" class="search-icon">
            <circle cx="11" cy="11" r="8" stroke="#9ca3af" stroke-width="1.5" fill="none"/>
            <path d="M21 21L16.65 16.65" stroke="#9ca3af" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          <input v-model="searchQuery" type="text" placeholder="Search projects, clients, or status..." class="search-input" />
        </div>
      </div>

      <!-- Metrics -->
      <div class="metrics-grid">
        <div v-for="card in statsCards" :key="card.label" class="metric-card">
          <div class="metric-icon-wrap" :class="card.icon">
            <span v-if="card.icon === 'active'">📁</span>
            <span v-if="card.icon === 'review'">⏳</span>
            <span v-if="card.icon === 'approved'">✓</span>
            <span v-if="card.icon === 'overdue'">⚠️</span>
          </div>
          <div class="metric-info">
            <span class="metric-label-text">{{ card.label }}</span>
            <div class="metric-value-num">{{ card.value }}</div>
          </div>
        </div>
      </div>

      <!-- Loading -->
      <div v-if="loading && projects.length === 0" class="loading-state">
        <p>Loading projects...</p>
      </div>

      <!-- Project Grid -->
      <div v-else class="projects-masonry-grid">
        
        <div v-for="proj in filteredProjects" :key="proj.id" class="project-board-card" @click="openDetailModal(proj)" style="cursor: pointer;">
          <div class="card-top-row">
            <span class="pill-badge-status" :class="proj.statusClass">{{ proj.status }}</span>
            <div class="card-actions-top">
              <button class="icon-btn view-btn" title="View Details" @click.stop="openDetailModal(proj)">
                <svg viewBox="0 0 24 24" width="15" height="15"><path d="M1 12S4 4 12 4S23 12 23 12S20 20 12 20S1 12 1 12Z" stroke="currentColor" stroke-width="1.5" fill="none"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.5" fill="none"/></svg>
              </button>
            </div>
          </div>

          <h3 class="card-project-title">{{ proj.name }}</h3>
          <p class="card-client-desc">Client: {{ proj.client }}</p>
          <p v-if="proj.description" class="card-description">{{ proj.description }}</p>

          <div class="card-meta-mid-row">
            <div class="meta-chip">
              <span class="meta-label">Creative Lead</span>
              <span class="meta-value">{{ proj.manager }}</span>
            </div>
          </div>

          <div class="progress-section-container">
            <div class="progress-header-labels">
              <span>Project Progress</span>
              <span :style="{ color: proj.barColor, fontWeight: 700 }">{{ proj.progress }}%</span>
            </div>
            <div class="progress-track-line">
              <div class="progress-fill-line" :style="{ width: proj.progress + '%', backgroundColor: proj.barColor }"></div>
            </div>
          </div>
        </div>

      </div>

      <!-- ====== CREATE MODAL ====== -->
      <div v-if="showCreateModal" class="modal-overlay" @click.self="showCreateModal = false">
        <div class="modal-card">
          <div class="modal-header">
            <h2>Create New Project</h2>
            <button class="modal-close" @click="showCreateModal = false">✕</button>
          </div>
          <form @submit.prevent="createProject" class="modal-body-form">
            <div class="form-row">
              <div class="form-group">
                <label>Project Name <span class="req">*</span></label>
                <input v-model="newProject.project_name" type="text" placeholder="e.g., Q1 Rebrand Campaign" required />
              </div>
              <div class="form-group">
                <label>Client Name <span class="req">*</span></label>
                <input v-model="newProject.client_name" type="text" placeholder="e.g., Zenith Electronics" required />
              </div>
            </div>
            <div class="form-group">
              <label>Description</label>
              <textarea v-model="newProject.description" placeholder="Brief description..." rows="2"></textarea>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label>Status</label>
                <select v-model="newProject.status">
                  <option value="Planning">Planning</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Review Required">Review Required</option>
                  <option value="Urgent Attention">Urgent Attention</option>
                  <option value="Completed">Completed</option>
                  <option value="On Hold">On Hold</option>
                </select>
              </div>
              <div class="form-group">
                <label>Manager Lead</label>
                <select v-model="newProject.manager_lead_name">
                  <option value="">-- Select --</option>
                  <option v-for="u in usersList" :key="u.user_id" :value="u.name">{{ u.name }}</option>
                </select>
              </div>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label>Start Date</label>
                <input v-model="newProject.start_date" type="date" />
              </div>
            </div>

            <div class="form-row">
              <div class="form-group">
                <label>Assign Designer</label>
                <select v-model="newProject.designer_name">
                  <option value="">-- Select --</option>
                  <option v-for="u in usersList" :key="u.user_id" :value="u.name">{{ u.name }}</option>
                </select>
              </div>
              <div class="form-group">
                <label>Project Files (Image/Video/Doc)</label>
                <div class="file-upload-wrapper">
                  <input type="file" multiple accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.zip" @change="handleProjectFilesChange" class="file-input" id="createFiles" />
                  <label for="createFiles" class="file-upload-label">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 15V19C21 20.1 20.1 21 19 21H5C3.9 21 3 20.1 3 19V15"/><path d="M17 8L12 3L7 8"/><path d="M12 3V15"/></svg>
                    {{ projectFiles.length > 0 ? projectFiles.length + ' file(s) selected' : 'Choose files' }}
                  </label>
                  <div v-if="projectFiles.length > 0" class="file-list">
                    <div v-for="(f, idx) in projectFiles" :key="idx" class="file-list-item">
                      <span>{{ f.name }}</span>
                      <button type="button" class="file-remove-btn" @click="removeNewCreateFile(idx)">✕</button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div class="modal-actions">
              <button type="button" class="btn-cancel" @click="showCreateModal = false">Cancel</button>
              <button type="submit" class="btn-primary" :disabled="loading">{{ loading ? 'Creating...' : 'Create Project' }}</button>
            </div>
          </form>
        </div>
      </div>

      <!-- ====== VIEW DETAIL MODAL ====== -->
      <div v-if="showDetailModal && viewingProject" class="modal-overlay" @click.self="showDetailModal = false">
        <div class="modal-card detail-card">
          <div class="modal-header">
            <h2>Project Details</h2>
            <button class="modal-close" @click="showDetailModal = false">✕</button>
          </div>
          <div class="detail-body">
            <div class="detail-hero">
              <div class="detail-title-row">
                <h3>{{ viewingProject.name }}</h3>
                <span class="pill-badge-status" :class="viewingProject.statusClass">{{ viewingProject.status }}</span>
              </div>
              <p class="detail-client">Client: <strong>{{ viewingProject.client }}</strong></p>
              <!-- Derived status from assets -->
              <div class="asset-status-summary">
                <span class="detail-label" style="display:block;margin-bottom:6px;">Project Status (from Assets)</span>
                <span class="pill-badge-status" :class="derivedProjectStatus.class">{{ derivedProjectStatus.label }}</span>
              </div>
            </div>

            <!-- Project Files Display -->
            <div v-if="viewingProject.projects_files && viewingProject.projects_files.length > 0" class="detail-file-section">
              <span class="detail-label">Project Files ({{ viewingProject.projects_files.length }})</span>
              <div v-for="(fileUrl, idx) in viewingProject.projects_files" :key="idx" class="file-display-item">
                <div v-if="isImage(fileUrl)" class="file-preview-image">
                  <img :src="fileUrl" :alt="'File ' + (idx + 1)" @click="openFileInNewTab(fileUrl)" style="cursor:pointer" />
                </div>
                <div v-else-if="isVideo(fileUrl)" class="file-preview-video">
                  <video :src="fileUrl" controls style="width:100%;max-height:300px;border-radius:8px;"></video>
                </div>
                <div v-else class="file-preview-doc">
                  <span class="file-icon">{{ getFileIcon(fileUrl) }}</span>
                  <a :href="fileUrl" target="_blank" class="file-link">{{ getFileName(fileUrl) }}</a>
                </div>
              </div>
            </div>

            <div class="detail-grid">
              <div class="detail-item">
                <span class="detail-label">Description</span>
                <p class="detail-value">{{ viewingProject.description || 'No description provided' }}</p>
              </div>
              <div class="detail-item">
                <span class="detail-label">Manager Lead</span>
                <span class="detail-value">{{ viewingProject.manager }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Designer</span>
                <span class="detail-value">{{ viewingProject.designer || 'Not assigned' }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Start Date</span>
                <span class="detail-value">{{ formatDateFull(viewingProject.startDate) }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Completed Date</span>
                <span class="detail-value" v-if="viewingProject.status === 'Completed' && viewingProject.raw?.completed_date">
                  {{ formatDateFull(viewingProject.raw.completed_date) }}
                </span>
                <span class="detail-value" v-else>
                  Not yet completed
                </span>
              </div>
            </div>
            <!-- Tasks Section -->
            <div class="project-tasks-section">
              <div class="tasks-section-header" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 16px;">
                <div style="display: flex; align-items: center; gap: 16px;">
                  <span class="detail-label" style="margin-bottom: 0;">Tasks ({{ projectTasks.length }})</span>
                  
                  <!-- List/Timeline View Toggle -->
                  <div class="view-toggle-group" style="display: flex; background: #e2e8f0; padding: 2px; border-radius: 6px;">
                    <button 
                      type="button"
                      class="toggle-btn"
                      :style="taskViewMode === 'list' ? 'background: white; color: #0f172a; font-weight: 800; font-size: 10px; border: none; padding: 4px 10px; border-radius: 4px; cursor: pointer;' : 'background: transparent; color: #64748b; font-weight: 800; font-size: 10px; border: none; padding: 4px 10px; border-radius: 4px; cursor: pointer;'"
                      @click="taskViewMode = 'list'"
                    >
                      LIST
                    </button>
                    <button 
                      type="button"
                      class="toggle-btn"
                      :style="taskViewMode === 'kanban' ? 'background: white; color: #0f172a; font-weight: 800; font-size: 10px; border: none; padding: 4px 10px; border-radius: 4px; cursor: pointer;' : 'background: transparent; color: #64748b; font-weight: 800; font-size: 10px; border: none; padding: 4px 10px; border-radius: 4px; cursor: pointer;'"
                      @click="taskViewMode = 'kanban'"
                    >
                      KANBAN
                    </button>
                    <button 
                      type="button"
                      class="toggle-btn"
                      :style="taskViewMode === 'timeline' ? 'background: white; color: #0f172a; font-weight: 800; font-size: 10px; border: none; padding: 4px 10px; border-radius: 4px; cursor: pointer;' : 'background: transparent; color: #64748b; font-weight: 800; font-size: 10px; border: none; padding: 4px 10px; border-radius: 4px; cursor: pointer;'"
                      @click="taskViewMode = 'timeline'"
                    >
                      TIMELINE
                    </button>
                  </div>
                </div>

                <button class="btn-add-task" @click="openCreateTaskModal(viewingProject.project_id)">
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5V19"/><path d="M5 12H19"/></svg>
                  Add Task
                </button>
              </div>

              <div v-if="tasksLoading" class="tasks-loading">Loading tasks...</div>
              <div v-else-if="projectTasks.length === 0" class="tasks-empty">No tasks defined yet. Create tasks and assign designers.</div>
              <div v-else>
                <!-- List View -->
                <div v-if="taskViewMode === 'list'" class="tasks-list">
                  <div v-for="task in projectTasks" :key="task.task_id" class="task-item-row">
                    <div class="task-item-left">
                      <span class="task-status-dot" :class="getTaskStatusClass(task.status)"></span>
                      <div class="task-item-info">
                        <span class="task-item-name">{{ task.task_name }}</span>
                        <span class="task-item-meta">
                          <span class="task-status-text" :class="getTaskStatusClass(task.status)">{{ task.status }}</span>
                          <span v-if="task.due_date" class="task-due"> · Due: {{ formatTaskDate(task.due_date) }}</span>
                        </span>
                        <div v-if="taskDesignersMap[task.task_id] && taskDesignersMap[task.task_id].length > 0" class="task-designers">
                          <span class="task-designer-label">Designers:</span>
                          <div class="task-designer-tags">
                            <span v-for="(name, idx) in taskDesignersMap[task.task_id]" :key="idx" class="designer-tag">{{ name }}</span>
                          </div>
                        </div>
                        <div v-else class="task-no-designers">No designers assigned</div>
                      </div>
                    </div>
                    <div class="task-item-actions">
                      <button class="task-action-btn edit" title="Edit Task" @click="openEditTaskModal(task)">
                        <svg viewBox="0 0 24 24" width="13" height="13"><path d="M11 4H4C3.46957 4 2.96086 4.21071 2.58579 4.58579C2.21071 4.96086 2 5.46957 2 6V20C2 20.5304 2.21071 21.0391 2.58579 21.4142C2.96086 21.7893 3.46957 22 4 22H18C18.5304 22 19.0391 21.7893 19.4142 21.4142C19.7893 21.0391 20 20.5304 20 20V13" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M18.5 2.5C18.8978 2.10217 19.4374 1.87868 20 1.87868C20.5626 1.87868 21.1022 2.10217 21.5 2.5C21.8978 2.89782 22.1213 3.43739 22.1213 4C22.1213 4.56261 21.8978 5.10217 21.5 5.5L12 15L8 16L9 12L18.5 2.5Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>
                      </button>
                      <button class="task-action-btn delete" title="Delete Task" @click="deleteTask(task)">
                        <svg viewBox="0 0 24 24" width="13" height="13"><path d="M3 6H21" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M19 6V20C19 21 18 22 17 22H7C6 22 5 21 5 20V6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M8 6V4C8 3 9 2 10 2H14C15 2 16 3 16 4V6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>
                      </button>
                    </div>
                  </div>
                </div>

                <!-- Kanban Board View -->
                <div v-else-if="taskViewMode === 'kanban'" class="kanban-board-container">
                  <div class="kanban-board">
                    <div 
                      v-for="col in ['Pending', 'In Progress', 'Completed']" 
                      :key="col" 
                      class="kanban-column"
                      @dragover.prevent
                      @drop="handleTaskDrop($event, col)"
                    >
                      <div class="kanban-column-header">
                        <span class="kanban-column-dot" :class="col.toLowerCase().replace(' ', '-')"></span>
                        <h4>{{ col }}</h4>
                        <span class="kanban-card-count">{{ projectTasks.filter(t => t.status === col).length }}</span>
                      </div>
                      
                      <div class="kanban-column-body">
                        <div v-if="projectTasks.filter(t => t.status === col).length === 0" class="kanban-column-empty">
                          No tasks here
                        </div>
                        <div 
                          v-for="task in projectTasks.filter(t => t.status === col)" 
                          :key="task.task_id"
                          class="kanban-card"
                          draggable="true"
                          @dragstart="handleTaskDragStart($event, task)"
                        >
                          <div class="kanban-card-title">{{ task.task_name }}</div>
                          <p v-if="task.description" class="kanban-card-desc">{{ task.description }}</p>
                          <div class="kanban-card-meta">
                            <span v-if="task.due_date" class="kanban-card-date">
                              📅 {{ formatTaskDate(task.due_date) }}
                            </span>
                            <div v-if="taskDesignersMap[task.task_id] && taskDesignersMap[task.task_id].length > 0" class="kanban-card-designers">
                              👤 {{ taskDesignersMap[task.task_id].join(', ') }}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Timeline View -->
                <ProjectGantt 
                  v-else
                  :tasks="projectTasks"
                  :designers-map="taskDesignersMap"
                  @update-dates="handleTaskDatesUpdate"
                />
              </div>
            </div>

            <!-- Assets Section -->
            <div class="project-assets-section">
              <span class="detail-label">Assets ({{ projectAssets.length }})</span>
              <div v-if="projectAssetsLoading" class="assets-loading">Loading assets...</div>
              <div v-else-if="projectAssets.length === 0" class="assets-empty">No assets in this project yet.</div>
              <div v-else class="assets-list">
                <div v-for="asset in projectAssets" :key="asset.asset_id" class="asset-wrapper">
                  <div class="asset-item-row clickable" :class="{ 'has-creative-lead-comment': hasCurrentUserCommented(asset.asset_id) }" @click="viewAssetDetail(asset)">
                    <div class="asset-item-icon">{{ getFileIconForType(asset.file_type) }}</div>
                    <div class="asset-item-info">
                      <span class="asset-item-name">
                        {{ asset.asset_name }}
                        <span v-if="hasCurrentUserCommented(asset.asset_id)" class="creative-lead-comment-badge" title="You have commented on this asset">
                          <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M21 15C21 15.5304 20.7893 16.0391 20.4142 16.4142C20.0391 16.7893 19.5304 17 19 17H7L3 21V5C3 4.46957 3.21071 3.96086 3.58579 3.58579C3.96086 3.21071 4.46957 3 5 3H19C19.5304 3 20.0391 3.21071 20.4142 3.58579C20.7893 3.96086 21 4.46957 21 5V15Z"/></svg>
                          You commented
                        </span>
                      </span>
                      <span class="asset-item-meta">{{ asset.file_name }} · {{ asset.author }}</span>
                    </div>
                    <span class="asset-item-status pill-badge-status" :class="getStatusClassFromAssets(asset.status)">{{ asset.status }}</span>
                  </div>
                  <!-- Asset Comments Toggle -->
                  <div class="asset-comments-toggle">
                    <button class="btn-toggle-comments" @click.stop="toggleAssetComments(asset)">
                      <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15C21 15.5304 20.7893 16.0391 20.4142 16.4142C20.0391 16.7893 19.5304 17 19 17H7L3 21V5C3 4.46957 3.21071 3.96086 3.58579 3.58579C3.96086 3.21071 4.46957 3 5 3H19C19.5304 3 20.0391 3.21071 20.4142 3.58579C20.7893 3.96086 21 4.46957 21 5V15Z"/></svg>
                      Comments ({{ (assetCommentsMap[asset.asset_id] || []).length }})
                      <span v-if="expandedAssetId === asset.asset_id" class="toggle-arrow">▲</span>
                      <span v-else class="toggle-arrow">▼</span>
                    </button>
                    <button class="btn-add-asset-comment" @click.stop="openAssetCommentModal(asset)" title="Add comment on this asset">
                      <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5V19"/><path d="M5 12H19"/></svg>
                      Add
                    </button>
                  </div>
                  <!-- Expanded Comments for this asset -->
                  <div v-if="expandedAssetId === asset.asset_id" class="asset-comments-expanded">
                    <div v-if="assetCommentsLoading" class="asset-comments-loading">Loading comments...</div>
                    <div v-else-if="!assetCommentsMap[asset.asset_id] || assetCommentsMap[asset.asset_id].length === 0" class="asset-comments-empty">No comments on this asset yet.</div>
                    <div v-else class="asset-comments-list">
                      <div v-for="c in (assetCommentsMap[asset.asset_id] || [])" :key="c.comment_id" class="asset-comment-item">
                        <div class="asset-comment-header">
                          <span class="asset-comment-author">{{ c.author }}</span>
                          <span class="asset-comment-date">{{ formatDateTime(c.created_at) }}</span>
                          <button v-if="authStore.user?.id === c.comment_by" class="asset-comment-delete-btn" @click.stop="deleteAssetComment(c.comment_id, asset.asset_id)" title="Delete comment">✕</button>
                        </div>
                        <div class="asset-comment-text">{{ c.comment }}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Comments Section -->
            <div class="project-comments-section">
              <div class="comments-section-header">
                <span class="detail-label">Comments ({{ projectComments.length }})</span>
                <button class="btn-add-comment" @click="openProjectCommentModal">
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5V19"/><path d="M5 12H19"/></svg>
                  Add Comment
                </button>
              </div>
              <div v-if="projectCommentsLoading" class="comments-loading">Loading comments...</div>
              <div v-else-if="projectComments.length === 0" class="comments-empty">No comments on this project yet.</div>
              <div v-else class="comments-list">
                <div v-for="c in projectComments" :key="c.comment_id" class="comment-item">
                  <div class="comment-header">
                    <span class="comment-author">{{ c.author }}</span>
                    <span class="comment-date">{{ formatDateTime(c.created_at) }}</span>
                    <button v-if="authStore.user?.id === c.comment_by" class="comment-delete-btn" @click="deleteProjectComment(c.comment_id)" title="Delete comment">✕</button>
                  </div>
                  <div class="comment-text">{{ c.comment }}</div>
                </div>
              </div>
            </div>

            <div class="detail-actions">
              <button class="btn-secondary" @click="showDetailModal = false">Close</button>
            </div>
          </div>
        </div>
      </div>

      <!-- ====== EDIT MODAL ====== -->
      <div v-if="showEditModal && editingProject" class="modal-overlay" @click.self="showEditModal = false">
        <div class="modal-card">
          <div class="modal-header">
            <h2>Edit Project</h2>
            <button class="modal-close" @click="showEditModal = false">✕</button>
          </div>
          <form @submit.prevent="updateProject" class="modal-body-form">
            <div class="form-row">
              <div class="form-group">
                <label>Project Name <span class="req">*</span></label>
                <input v-model="editForm.project_name" type="text" required />
              </div>
              <div class="form-group">
                <label>Client Name <span class="req">*</span></label>
                <input v-model="editForm.client_name" type="text" required />
              </div>
            </div>
            <div class="form-group">
              <label>Description</label>
              <textarea v-model="editForm.description" placeholder="Brief description..." rows="2"></textarea>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label>Status</label>
                <select v-model="editForm.status">
                  <option value="Planning">Planning</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Review Required">Review Required</option>
                  <option value="Urgent Attention">Urgent Attention</option>
                  <option value="Completed">Completed</option>
                  <option value="On Hold">On Hold</option>
                </select>
              </div>
              <div class="form-group">
                <label>Manager Lead</label>
                <select v-model="editForm.manager_lead_name">
                  <option value="">-- Select --</option>
                  <option v-for="u in usersList" :key="u.user_id" :value="u.name">{{ u.name }}</option>
                </select>
              </div>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label>Start Date</label>
                <input v-model="editForm.start_date" type="date" />
              </div>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label>Assign Designer</label>
                <select v-model="editForm.designer_name">
                  <option value="">-- Select --</option>
                  <option v-for="u in usersList" :key="u.user_id" :value="u.name">{{ u.name }}</option>
                </select>
              </div>
              <div class="form-group">
                <label>Project Files (Image/Video/Doc)</label>
                
                <!-- Existing files list -->
                <div v-if="editExistingFiles.length > 0" class="file-list existing-files">
                  <span class="file-list-label">Current files:</span>
                  <div v-for="(fileUrl, idx) in editExistingFiles" :key="'exist-'+idx" class="file-list-item">
                    <span class="file-icon-sm">{{ getFileIcon(fileUrl) }}</span>
                    <a :href="fileUrl" target="_blank" class="file-link-sm">{{ getFileName(fileUrl) }}</a>
                    <button type="button" class="file-remove-btn" @click="removeEditExistingFile(idx)">✕</button>
                  </div>
                </div>

                <!-- New file upload -->
                <div class="file-upload-wrapper">
                  <input type="file" multiple accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.zip" @change="handleEditProjectFilesChange" class="file-input" id="editFiles" />
                  <label for="editFiles" class="file-upload-label">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 15V19C21 20.1 20.1 21 19 21H5C3.9 21 3 20.1 3 19V15"/><path d="M17 8L12 3L7 8"/><path d="M12 3V15"/></svg>
                    {{ editProjectFiles.length > 0 ? editProjectFiles.length + ' new file(s)' : 'Add more files' }}
                  </label>
                  <div v-if="editProjectFiles.length > 0" class="file-list">
                    <div v-for="(f, idx) in editProjectFiles" :key="'new-'+idx" class="file-list-item">
                      <span>{{ f.name }}</span>
                      <button type="button" class="file-remove-btn" @click="removeNewEditFile(idx)">✕</button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div class="modal-actions">
              <button type="button" class="btn-cancel" @click="showEditModal = false">Cancel</button>
              <button type="submit" class="btn-primary" :disabled="loading">{{ loading ? 'Saving...' : 'Save Changes' }}</button>
            </div>
          </form>
        </div>
      </div>

      <!-- ====== TASK MODAL (Create/Edit) ====== -->
      <div v-if="showTaskModal" class="modal-overlay" @click.self="showTaskModal = false">
        <div class="modal-card">
          <div class="modal-header">
            <h2>{{ editingTask?.task_id ? 'Edit Task' : 'Create Task' }}</h2>
            <button class="modal-close" @click="showTaskModal = false">✕</button>
          </div>
          <form @submit.prevent="saveTask" class="modal-body-form">
            <div class="form-row">
              <div class="form-group" style="grid-column: span 2">
                <label>Task Name <span class="req">*</span></label>
                <input v-model="taskForm.task_name" type="text" placeholder="e.g., Design homepage banner" required />
              </div>
            </div>
            <div class="form-group" style="grid-column: span 2">
              <label>Description</label>
              <textarea v-model="taskForm.description" placeholder="Brief description of the task..." rows="2"></textarea>
            </div>
            <div class="form-row" style="grid-template-columns: 1fr 1fr 1fr;">
              <div class="form-group">
                <label>Status</label>
                <select v-model="taskForm.status">
                  <option value="Pending">Pending</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Completed">Completed</option>
                  <option value="On Hold">On Hold</option>
                </select>
              </div>
              <div class="form-group">
                <label>Start Date</label>
                <input v-model="taskForm.start_date" type="date" />
              </div>
              <div class="form-group">
                <label>Due Date</label>
                <input v-model="taskForm.due_date" type="date" />
              </div>
            </div>
            <div class="form-group" style="grid-column: span 2">
              <label>Assign Designers (select multiple)</label>
              <div class="designer-checkbox-list">
                <label v-for="designer in designersList" :key="designer.user_id" class="designer-checkbox-item">
                  <input type="checkbox" :value="designer.user_id" v-model="taskForm.designer_ids" />
                  <span class="designer-checkbox-name">{{ designer.name }}</span>
                  <span class="designer-checkbox-email">{{ designer.email }}</span>
                </label>
                <div v-if="designersList.length === 0" class="no-designers-msg">No active designers available.</div>
              </div>
            </div>
            <div class="modal-actions">
              <button type="button" class="btn-cancel" @click="showTaskModal = false">Cancel</button>
              <button type="submit" class="btn-primary" :disabled="tasksLoading">{{ tasksLoading ? 'Saving...' : 'Save Task' }}</button>
            </div>
          </form>
        </div>
      </div>

      <!-- ====== ASSET COMMENT MODAL ====== -->
      <div v-if="showAssetCommentModal && commentingAsset && viewingProject" class="modal-overlay" @click.self="showAssetCommentModal = false">
        <div class="modal-card comment-card">
          <div class="modal-header">
            <h2>Add Comment on Asset</h2>
            <button class="modal-close" @click="showAssetCommentModal = false">✕</button>
          </div>
          <div class="modal-body-form">
            <div class="form-group">
              <label>Asset</label>
              <div class="comment-asset-info">{{ commentingAsset.asset_name }}</div>
            </div>
            <div class="form-group">
              <label>Your Comment <span class="req">*</span></label>
              <textarea v-model="newAssetComment" rows="4" placeholder="Enter your comment or feedback about this asset..." class="comment-textarea"></textarea>
            </div>
            <div class="modal-actions">
              <button type="button" class="btn-cancel" @click="showAssetCommentModal = false">Cancel</button>
              <button type="button" class="btn-primary" :disabled="assetCommentLoading || !newAssetComment.trim()" @click="submitAssetComment">
                {{ assetCommentLoading ? 'Submitting...' : 'Submit Comment' }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- ====== PROJECT COMMENT MODAL ====== -->
      <div v-if="showProjectCommentModal && viewingProject" class="modal-overlay" @click.self="showProjectCommentModal = false">
        <div class="modal-card comment-card">
          <div class="modal-header">
            <h2>Add Comment to Project</h2>
            <button class="modal-close" @click="showProjectCommentModal = false">✕</button>
          </div>
          <div class="modal-body-form">
            <div class="form-group">
              <label>Your Comment <span class="req">*</span></label>
              <textarea v-model="newProjectComment" rows="4" placeholder="Enter your comment or feedback about this project..." class="comment-textarea"></textarea>
            </div>
            <div class="modal-actions">
              <button type="button" class="btn-cancel" @click="showProjectCommentModal = false">Cancel</button>
              <button type="button" class="btn-primary" :disabled="projectCommentLoading || !newProjectComment.trim()" @click="submitProjectComment">
                {{ projectCommentLoading ? 'Submitting...' : 'Submit Comment' }}
              </button>
            </div>
          </div>
        </div>
      </div>

    </div>
  </DashboardLayout>
</template>

<style scoped>
.project-management-container {
  padding: 32px 40px;
  background-color: #fafbfc;
  min-height: 100vh;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

.page-header-box {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
}
.main-title { font-size: 24px; font-weight: 700; color: #111827; margin: 0; }
.sub-title { font-size: 13px; color: #64748b; margin: 4px 0 0; }
.btn-create-project {
  display: inline-flex; align-items: center; gap: 8px;
  background-color: #0152cc; color: white;
  border: none; padding: 10px 18px; border-radius: 8px;
  font-size: 13px; font-weight: 600; cursor: pointer;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif; 
}
.btn-create-project:hover { background-color: #0043aa; }

/* Toolbar */
.toolbar-row { margin-bottom: 24px; }
.search-wrapper { position: relative; width: 100%; max-width: 400px; }
.search-icon { position: absolute; left: 12px; top: 50%; transform: translateY(-50%); color: #9ca3af; }
.search-input {
  width: 100%; padding: 10px 12px 10px 38px; border-radius: 8px;
  border: 1px solid #e5e7eb; font-size: 13px; outline: none; box-sizing: border-box;
}

/* Metrics */
.metrics-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 24px; }
.metric-card {
  background: white; border: 1px solid #edf0f4; border-radius: 12px;
  padding: 16px 20px; display: flex; align-items: center; gap: 16px;
}
.metric-icon-wrap { width: 42px; height: 42px; border-radius: 10px; display: flex; align-items: center; justify-content: center; font-size: 16px; }
.metric-icon-wrap.active { background-color: #eff6ff; color: #0152cc; }
.metric-icon-wrap.review { background-color: #fef9c3; color: #854d0e; }
.metric-icon-wrap.approved { background-color: #f0fdf4; color: #10b981; }
.metric-icon-wrap.overdue { background-color: #fef2f2; color: #ef4444; }
.metric-info { display: flex; flex-direction: column; gap: 2px; }
.metric-label-text { font-size: 12px; color: #64748b; font-weight: 500; }
.metric-value-num { font-size: 22px; font-weight: 700; color: #0f172a; }

.loading-state { text-align: center; padding: 60px; color: #64748b; }

/* Project Grid */
.projects-masonry-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; }
@media (max-width: 1100px) { .projects-masonry-grid { grid-template-columns: repeat(2, 1fr); } }
@media (max-width: 750px) { .projects-masonry-grid { grid-template-columns: 1fr; } }

.project-board-card {
  background: white; border: 1px solid #edf0f4; border-radius: 14px;
  padding: 24px; display: flex; flex-direction: column; box-shadow: 0 1px 3px rgba(0,0,0,0.01);
}

.card-top-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }

.pill-badge-status { font-size: 11px; font-weight: 600; padding: 4px 10px; border-radius: 12px; }
.pill-badge-status.pending { background-color: #f1f5f9; color: #6b7280; }
.pill-badge-status.progress { background-color: #eff6ff; color: #3b82f6; }
.pill-badge-status.completed { background-color: #f0fdf4; color: #10b981; }

.card-actions-top { display: flex; gap: 4px; }
.icon-btn {
  width: 30px; height: 30px; border-radius: 6px; border: none;
  display: flex; align-items: center; justify-content: center;
  cursor: pointer; background: transparent; color: #9ca3af; transition: all 0.15s;
}
.icon-btn:hover { background: #f1f5f9; }
.view-btn:hover { background: #f0fdf4; color: #22c55e; }
.edit-btn:hover { background: #eff6ff; color: #3b82f6; }
.delete-btn:hover { background: #fef2f2; color: #ef4444; }

.card-project-title { font-size: 16px; font-weight: 700; color: #0f172a; margin: 0 0 4px; }
.card-client-desc { font-size: 13px; color: #64748b; margin: 0 0 4px; }
.card-description {
  font-size: 12px; color: #94a3b8; margin: 0 0 16px;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; line-height: 1.4;
}

.card-meta-mid-row { display: flex; justify-content: space-between; margin-bottom: 16px; }
.meta-chip { display: flex; flex-direction: column; gap: 2px; }
.meta-chip.right { align-items: flex-end; }
.meta-label { font-size: 11px; color: #94a3b8; text-transform: uppercase; }
.meta-value { font-size: 12px; font-weight: 600; color: #334155; }
.text-danger { color: #ef4444; }

.progress-section-container { margin-bottom: 0; }
.progress-header-labels { display: flex; justify-content: space-between; font-size: 11px; font-weight: 500; color: #94a3b8; margin-bottom: 6px; }
.progress-track-line { width: 100%; height: 6px; background-color: #f1f5f9; border-radius: 3px; overflow: hidden; }
.progress-fill-line { height: 100%; border-radius: 3px; }

/* Create placeholder */
.create-placeholder-box {
  border: 2px dashed #e2e8f0; background: transparent; cursor: pointer;
  display: flex; align-items: center; justify-content: center; text-align: center; min-height: 250px;
}
.create-placeholder-box:hover { background-color: #f8fafc; border-color: #cbd5e1; }
.dashed-inner-wrap { display: flex; flex-direction: column; align-items: center; padding: 20px; }
.plus-circle-icon {
  width: 36px; height: 36px; border-radius: 50%; background-color: #f1f5f9;
  color: #64748b; display: flex; align-items: center; justify-content: center;
  font-size: 20px; font-weight: 600; margin-bottom: 12px;
}
.placeholder-title-heading { font-size: 15px; font-weight: 700; color: #334155; margin: 0 0 4px; }
.placeholder-subtext-heading { font-size: 12px; color: #94a3b8; margin: 0; max-width: 200px; }

/* ===== MODAL COMMON ===== */
.modal-overlay {
  position: fixed; inset: 0; background: rgba(15, 23, 42, 0.4);
  backdrop-filter: blur(4px); display: flex; align-items: center;
  justify-content: center; z-index: 1000;
}
.modal-card {
  background: white; border-radius: 14px; width: 520px; max-width: 90vw;
  max-height: 85vh; overflow-y: auto; box-shadow: 0 25px 50px rgba(0,0,0,0.15);
  animation: slideUp 0.25s ease;
}
@keyframes slideUp {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}
.detail-card { width: 620px; }

.modal-header {
  display: flex; justify-content: space-between; align-items: center;
  padding: 20px 24px; border-bottom: 1px solid #f1f5f9;
}
.modal-header h2 { font-size: 16px; font-weight: 700; color: #0f172a; margin: 0; }
.modal-close {
  width: 32px; height: 32px; border-radius: 8px; border: none;
  background: #f3f4f6; color: #6b7280; cursor: pointer; font-size: 14px;
  display: flex; align-items: center; justify-content: center;
}
.modal-close:hover { background: #e5e7eb; }

.modal-body-form { padding: 24px; display: flex; flex-direction: column; gap: 16px; }
.form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.form-group { display: flex; flex-direction: column; gap: 6px; }
.form-group label { font-size: 12px; font-weight: 600; color: #475569; }
.req { color: #ef4444; }
.form-group input, .form-group select, .form-group textarea {
  border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 12px;
  font-size: 13px; outline: none; font-family: inherit; width: 100%; box-sizing: border-box;
}
.form-group textarea { resize: vertical; min-height: 50px; }
.form-group input:focus, .form-group select:focus, .form-group textarea:focus { border-color: #0152cc; }

/* File Upload */
.file-upload-wrapper { position: relative; }
.file-input { position: absolute; opacity: 0; width: 0; height: 0; }
.file-upload-label {
  display: flex; align-items: center; gap: 8px;
  padding: 8px 12px; border: 1px dashed #cbd5e1; border-radius: 6px;
  background: #f8fafc; font-size: 12px; color: #64748b; cursor: pointer;
  transition: all 0.15s; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
}
.file-upload-label:hover { border-color: #0152cc; background: #eff6ff; color: #0152cc; }

/* File list */
.file-list { display: flex; flex-direction: column; gap: 4px; margin-top: 4px; }
.file-list.existing-files { margin-bottom: 8px; }
.file-list-label { font-size: 11px; font-weight: 600; color: #64748b; text-transform: uppercase; }
.file-list-item {
  display: flex; align-items: center; gap: 6px;
  padding: 4px 8px; background: #f8fafc; border-radius: 4px;
  font-size: 12px; color: #334155;
}
.file-list-item .file-link-sm {
  font-size: 12px; color: #0152cc; text-decoration: none; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.file-list-item .file-link-sm:hover { text-decoration: underline; }
.file-icon-sm { font-size: 14px; }
.file-remove-btn {
  background: none; border: none; color: #ef4444; cursor: pointer;
  font-size: 12px; padding: 0 2px; margin-left: auto;
}
.file-remove-btn:hover { color: #dc2626; }

.modal-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 4px; }
.btn-cancel {
  padding: 8px 16px; border-radius: 6px; border: 1px solid #e2e8f0;
  background: white; font-size: 12px; font-weight: 600; color: #64748b; cursor: pointer;
}
.btn-primary {
  padding: 8px 16px; border-radius: 6px; border: none;
  background: #0152cc; font-size: 12px; font-weight: 600; color: white; cursor: pointer;
}
.btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }
.btn-secondary {
  padding: 8px 16px; border-radius: 6px; border: 1px solid #e2e8f0;
  background: white; font-size: 12px; font-weight: 600; color: #475569; cursor: pointer;
}

/* ===== DETAIL MODAL ===== */
.detail-body { padding: 24px; }
.detail-hero { margin-bottom: 20px; padding-bottom: 16px; border-bottom: 1px solid #f1f5f9; }
.detail-title-row { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; }
.detail-title-row h3 { font-size: 20px; font-weight: 700; color: #0f172a; margin: 0; }
.detail-client { font-size: 14px; color: #64748b; margin: 0; }

/* File display in detail */
.detail-file-section { margin-bottom: 20px; padding-bottom: 16px; border-bottom: 1px solid #f1f5f9; }
.detail-file-section .detail-label { margin-bottom: 8px; display: block; }
.file-display-item { margin-bottom: 12px; }
.file-display-item:last-child { margin-bottom: 0; }
.file-preview-image img { width: 100%; max-height: 300px; object-fit: cover; border-radius: 8px; }
.file-preview-video video { width: 100%; max-height: 300px; border-radius: 8px; }
.file-preview-doc {
  display: flex; align-items: center; gap: 8px;
  padding: 10px 12px; background: #f8fafc; border-radius: 8px;
}
.file-preview-doc .file-icon { font-size: 20px; }
.file-link { font-size: 13px; color: #0152cc; font-weight: 500; text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.file-link:hover { text-decoration: underline; }

.detail-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 24px; }
.detail-item { display: flex; flex-direction: column; gap: 4px; }
.detail-label { font-size: 11px; font-weight: 600; color: #9ca3af; text-transform: uppercase; letter-spacing: 0.3px; }
.detail-value { font-size: 14px; color: #334155; margin: 0; }
.detail-item:first-child { grid-column: span 2; }
.asset-status-summary { margin-top: 12px; }

/* Assets Section in Detail */
.project-assets-section { margin-bottom: 20px; padding-bottom: 16px; border-bottom: 1px solid #f1f5f9; }
.project-assets-section .detail-label { margin-bottom: 12px; display: block; }
.assets-loading, .assets-empty { font-size: 13px; color: #94a3b8; padding: 20px; text-align: center; }
.assets-list { display: flex; flex-direction: column; gap: 8px; }
.asset-item-row {
  display: flex; align-items: center; gap: 12px;
  padding: 10px 12px; background: #f8fafc; border-radius: 8px;
}
.asset-item-row.clickable { cursor: pointer; }
.asset-item-row.clickable:hover { background: #eff6ff; }
.asset-item-icon { font-size: 20px; flex-shrink: 0; }
.asset-item-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.asset-item-name { font-size: 13px; font-weight: 600; color: #334155; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.asset-item-meta { font-size: 11px; color: #94a3b8; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.asset-item-status { flex-shrink: 0; }
.creative-lead-comment-badge {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 10px;
  font-weight: 600;
  color: #0152cc;
  background: #e0edff;
  padding: 2px 6px;
  border-radius: 4px;
  white-space: nowrap;
  flex-shrink: 0;
}
.has-creative-lead-comment {
  background: #eef4ff !important;
  border-left: 3px solid #0152cc;
}
.has-creative-lead-comment:hover {
  background: #dbeafe !important;
}
.asset-wrapper {
  display: flex;
  flex-direction: column;
  gap: 0;
  border-radius: 8px;
  overflow: hidden;
}
.asset-comments-toggle {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 12px 4px 12px;
  background: #f8fafc;
  border-top: 1px solid #eef2f6;
}
.btn-toggle-comments {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: none;
  border: none;
  font-size: 11px;
  color: #64748b;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 4px;
  font-family: inherit;
}
.btn-toggle-comments:hover {
  background: #eef2f6;
  color: #0152cc;
}
.toggle-arrow {
  font-size: 8px;
  margin-left: 2px;
}
.btn-add-asset-comment {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: auto;
  background: none;
  border: 1px dashed #cbd5e1;
  font-size: 10px;
  color: #0152cc;
  cursor: pointer;
  padding: 2px 8px;
  border-radius: 4px;
  font-family: inherit;
  font-weight: 600;
}
.btn-add-asset-comment:hover {
  border-color: #0152cc;
  background: #eff6ff;
}
.asset-comments-expanded {
  background: #f1f5f9;
  padding: 8px 12px;
  border-top: 1px solid #e2e8f0;
}
.asset-comments-loading,
.asset-comments-empty {
  font-size: 11px;
  color: #94a3b8;
  padding: 8px;
  text-align: center;
}
.asset-comments-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.asset-comment-item {
  padding: 8px 10px;
  background: white;
  border-radius: 6px;
  border-left: 3px solid #0152cc;
}
.asset-comment-header {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
}
.asset-comment-author {
  font-size: 11px;
  font-weight: 700;
  color: #334155;
}
.asset-comment-date {
  font-size: 10px;
  color: #94a3b8;
}
.asset-comment-delete-btn {
  margin-left: auto;
  background: none;
  border: none;
  color: #9ca3af;
  cursor: pointer;
  font-size: 10px;
  padding: 1px 4px;
  border-radius: 3px;
}
.asset-comment-delete-btn:hover {
  background: #fef2f2;
  color: #ef4444;
}
.asset-comment-text {
  font-size: 12px;
  color: #475569;
  line-height: 1.4;
  white-space: pre-wrap;
}
.comment-asset-info {
  font-size: 13px;
  font-weight: 600;
  color: #334155;
  padding: 6px 10px;
  background: #f8fafc;
  border-radius: 6px;
}

.detail-actions { display: flex; justify-content: flex-end; gap: 10px; padding-top: 16px; border-top: 1px solid #f1f5f9; }

/* ===== TASKS SECTION ===== */
.project-tasks-section { margin-bottom: 20px; padding-bottom: 16px; border-bottom: 1px solid #f1f5f9; }
.tasks-section-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.tasks-section-header .detail-label { margin-bottom: 0; }
.btn-add-task {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 5px 10px; border-radius: 6px; border: 1px solid #e2e8f0;
  background: white; font-size: 11px; font-weight: 600; color: #0152cc; cursor: pointer;
  transition: all 0.15s;
}
.btn-add-task:hover { background: #eff6ff; border-color: #0152cc; }
.tasks-loading, .tasks-empty { font-size: 13px; color: #94a3b8; padding: 16px; text-align: center; }
.tasks-list { display: flex; flex-direction: column; gap: 8px; }
.task-item-row {
  display: flex; align-items: flex-start; justify-content: space-between;
  padding: 10px 12px; background: #f8fafc; border-radius: 8px; gap: 8px;
}
.task-item-left { display: flex; align-items: flex-start; gap: 10px; flex: 1; min-width: 0; }
.task-status-dot {
  width: 8px; height: 8px; border-radius: 50%; margin-top: 5px; flex-shrink: 0;
}
.task-status-dot.planning { background: #94a3b8; }
.task-status-dot.progress { background: #0152cc; }
.task-status-dot.completed { background: #10b981; }
.task-item-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.task-item-name { font-size: 13px; font-weight: 600; color: #334155; }
.task-item-meta { font-size: 11px; color: #94a3b8; }
.task-status-text { font-weight: 600; }
.task-status-text.planning { color: #94a3b8; }
.task-status-text.progress { color: #0152cc; }
.task-status-text.completed { color: #10b981; }
.task-due { color: #94a3b8; }
.task-designers { display: flex; align-items: center; gap: 6px; margin-top: 4px; flex-wrap: wrap; }
.task-designer-label { font-size: 10px; color: #94a3b8; text-transform: uppercase; }
.task-designer-tags { display: flex; gap: 4px; flex-wrap: wrap; }
.designer-tag {
  font-size: 10px; padding: 2px 6px; border-radius: 4px;
  background: #e0f2fe; color: #0369a1; font-weight: 500;
}
.task-no-designers { font-size: 11px; color: #f59e0b; margin-top: 2px; }
.task-item-actions { display: flex; gap: 2px; flex-shrink: 0; }
.task-action-btn {
  width: 26px; height: 26px; border-radius: 4px; border: none;
  display: flex; align-items: center; justify-content: center;
  cursor: pointer; background: transparent; color: #9ca3af; transition: all 0.15s;
}
.task-action-btn.edit:hover { background: #eff6ff; color: #3b82f6; }
.task-action-btn.delete:hover { background: #fef2f2; color: #ef4444; }

/* ===== COMMENTS SECTION ===== */
.project-comments-section { margin-bottom: 20px; padding-bottom: 16px; border-bottom: 1px solid #f1f5f9; }
.comments-section-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.comments-section-header .detail-label { margin-bottom: 0; }
.btn-add-comment {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 5px 10px; border-radius: 6px; border: 1px solid #e2e8f0;
  background: white; font-size: 11px; font-weight: 600; color: #0152cc; cursor: pointer;
  transition: all 0.15s;
}
.btn-add-comment:hover { background: #eff6ff; border-color: #0152cc; }
.comments-loading, .comments-empty { font-size: 13px; color: #94a3b8; padding: 16px; text-align: center; }
.comments-list { display: flex; flex-direction: column; gap: 10px; }
.comment-item {
  padding: 12px; background: #f8fafc; border-radius: 8px;
  border-left: 3px solid #e2e8f0;
}
.comment-header { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; flex-wrap: wrap; }
.comment-author { font-size: 12px; font-weight: 600; color: #334155; }
.comment-date { font-size: 11px; color: #94a3b8; }
.comment-delete-btn {
  margin-left: auto; background: none; border: none; color: #ef4444;
  cursor: pointer; font-size: 12px; padding: 2px 4px; border-radius: 4px;
}
.comment-delete-btn:hover { background: #fef2f2; }
.comment-text { font-size: 13px; color: #475569; line-height: 1.5; white-space: pre-wrap; }
.comment-card { width: 480px; }
.comment-textarea { resize: vertical; min-height: 100px; }

/* Designer Checkbox List */
.designer-checkbox-list {
  display: flex; flex-direction: column; gap: 6px;
  max-height: 200px; overflow-y: auto;
  border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px;
}
.designer-checkbox-item {
  display: flex; align-items: center; gap: 8px;
  padding: 6px 8px; border-radius: 6px; cursor: pointer;
  transition: background 0.15s;
}
.designer-checkbox-item:hover { background: #f1f5f9; }
.designer-checkbox-item input[type="checkbox"] { margin: 0; }
.designer-checkbox-name { font-size: 13px; font-weight: 500; color: #334155; }
.designer-checkbox-email { font-size: 11px; color: #94a3b8; }
.no-designers-msg { font-size: 13px; color: #94a3b8; padding: 12px; text-align: center; }

/* Kanban Board */
.kanban-board-container {
  margin-top: 16px;
  overflow-x: auto;
  padding-bottom: 8px;
}
.kanban-board {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
  min-width: 600px;
}
.kanban-column {
  background: #f8fafc;
  border: 1px solid #edf2f7;
  border-radius: 10px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  min-height: 320px;
}
.kanban-column-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}
.kanban-column-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
.kanban-column-dot.pending { background: #d97706; }
.kanban-column-dot.in-progress { background: #0152cc; }
.kanban-column-dot.completed { background: #16a34a; }
.kanban-column-header h4 {
  font-size: 13px;
  font-weight: 700;
  color: #1e293b;
  margin: 0;
  flex: 1;
}
.kanban-card-count {
  font-size: 10px;
  font-weight: 700;
  padding: 2px 6px;
  background: #cbd5e1;
  color: #475569;
  border-radius: 99px;
}
.kanban-column-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1;
}
.kanban-column-empty {
  border: 2px dashed #e2e8f0;
  border-radius: 8px;
  padding: 16px;
  text-align: center;
  font-size: 11px;
  color: #94a3b8;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1;
  background: #fff;
}
.kanban-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 12px;
  cursor: grab;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
  transition: transform 0.15s, box-shadow 0.15s, border-color 0.15s;
}
.kanban-card:hover {
  transform: translateY(-1px);
  box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);
  border-color: #cbd5e1;
}
.kanban-card:active {
  cursor: grabbing;
}
.kanban-card-title {
  font-size: 12px;
  font-weight: 600;
  color: #334155;
  margin-bottom: 4px;
}
.kanban-card-desc {
  font-size: 11px;
  color: #64748b;
  margin-bottom: 8px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.kanban-card-meta {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 10px;
  color: #94a3b8;
}
.kanban-card-designers {
  font-weight: 600;
  color: #64748b;
}

@media (max-width: 768px) {
  .project-management-container { padding: 20px; }
  .page-header-box { flex-direction: column; align-items: flex-start; gap: 12px; }
  .metrics-grid { grid-template-columns: 1fr 1fr; }
  .form-row { grid-template-columns: 1fr; }
  .detail-grid { grid-template-columns: 1fr; }
  .detail-item:first-child { grid-column: span 1; }
}
</style>