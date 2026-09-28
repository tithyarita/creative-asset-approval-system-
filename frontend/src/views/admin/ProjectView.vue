<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import Breadcrumbs from '../../components/common/Breadcrumbs.vue'
import { supabase } from '../../lib/supabase'
import { resolveProjectStatus, getLocalDateString } from '../../utils/projectStatus'
import { notifyTelegramProjectAssigned } from '../../services/telegramService'

const router = useRouter()
const route = useRoute()

// Main state
const projects = ref([])
const searchQuery = ref('')
const selectedStatusFilter = ref('All')
const sortOption = ref('newest')
const viewMode = ref('grid') // 'grid' | 'list' | 'kanban'
const loading = ref(false)
const isRefreshing = ref(false)

// Team members lists
const usersList = ref([])
const creativeLeadsList = ref([])
const designersList = ref([])

// Modal states
const showCreateModal = ref(false)
const showEditModal = ref(false)
const showDetailModal = ref(false)
const editingProject = ref(null)
const viewingProject = ref(null)

// Project creation / editing files
const projectFiles = ref([])
const projectFilePreviews = ref([])
const editProjectFiles = ref([])
const editProjectFilePreviews = ref([])
const editExistingFiles = ref([])

// Assets for project detail
const projectAssets = ref([])
const projectAssetsLoading = ref(false)

// Toast feedback
const toast = ref({ show: false, message: '', type: 'success' })
let toastTimer = null

function showToast(message, type = 'success') {
  if (toastTimer) clearTimeout(toastTimer)
  toast.value = { show: true, message, type }
  toastTimer = setTimeout(() => {
    toast.value.show = false
  }, 3500)
}

// Form states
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

// Auto-adjust status when start_date changes in Edit modal
watch(
  () => editForm.value.start_date,
  (newDate) => {
    if (!newDate) return
    if (['Completed', 'Approved', 'On Hold', 'Rejected'].includes(editForm.value.status)) {
      return
    }
    editForm.value.status = resolveProjectStatus(editForm.value.status, newDate)
  }
)

// Auto-adjust status when start_date changes in Create modal
watch(
  () => newProject.value.start_date,
  (newDate) => {
    if (!newDate) {
      newProject.value.status = 'Planning'
      return
    }
    newProject.value.status = resolveProjectStatus('Planning', newDate)
  }
)

// KPI Metrics Cards
const statsCards = computed(() => {
  const all = projects.value || []
  return [
    {
      label: 'Total Projects',
      value: all.length,
      sub: 'active campaigns',
      type: 'blue',
      icon: 'folder',
    },
    {
      label: 'In Production',
      value: all.filter((p) => p.status === 'In Progress').length,
      sub: 'in progress',
      type: 'cyan',
      icon: 'production',
    },
    {
      label: 'Ready for Client',
      value: all.filter((p) => p.status === 'Approved').length,
      sub: 'lead approved',
      type: 'purple',
      icon: 'review',
    },
    {
      label: 'Delivered',
      value: all.filter((p) => p.status === 'Completed').length,
      sub: 'completed',
      type: 'emerald',
      icon: 'check',
    },
  ]
})

// Status Tabs with Live Counts (Creative Lead style)
const statusTabs = computed(() => {
  const all = projects.value || []
  return [
    { label: 'All Projects', value: 'All', count: all.length },
    {
      label: 'In Progress',
      value: 'In Progress',
      count: all.filter((p) => p.status === 'In Progress').length,
      dotColor: '#3b82f6',
    },
    {
      label: 'Ready for Client',
      value: 'Approved',
      count: all.filter((p) => p.status === 'Approved').length,
      dotColor: '#8b5cf6',
    },
    {
      label: 'Planning',
      value: 'Planning',
      count: all.filter((p) => p.status === 'Planning' || p.status === 'Pending').length,
      dotColor: '#f59e0b',
    },
    {
      label: 'Completed',
      value: 'Completed',
      count: all.filter((p) => p.status === 'Completed').length,
      dotColor: '#10b981',
    },
  ]
})

// Filtered & Sorted Projects
const filteredProjects = computed(() => {
  let list = [...projects.value]

  // 1. Status Filter Tab
  if (selectedStatusFilter.value !== 'All') {
    if (selectedStatusFilter.value === 'Planning') {
      list = list.filter((p) => p.status === 'Planning' || p.status === 'Pending')
    } else {
      list = list.filter((p) => p.status === selectedStatusFilter.value)
    }
  }

  // 2. Search Query
  if (searchQuery.value.trim()) {
    const q = searchQuery.value.toLowerCase().trim()
    list = list.filter(
      (p) =>
        (p.name && p.name.toLowerCase().includes(q)) ||
        (p.client && p.client.toLowerCase().includes(q)) ||
        (p.status && p.status.toLowerCase().includes(q)) ||
        (p.manager && p.manager.toLowerCase().includes(q)) ||
        (p.designer && p.designer.toLowerCase().includes(q)) ||
        (p.description && p.description.toLowerCase().includes(q))
    )
  }

  // 3. Sort
  list.sort((a, b) => {
    if (sortOption.value === 'newest') {
      return new Date(b.raw?.created_at || 0) - new Date(a.raw?.created_at || 0)
    }
    if (sortOption.value === 'oldest') {
      return new Date(a.raw?.created_at || 0) - new Date(b.raw?.created_at || 0)
    }
    if (sortOption.value === 'name-asc') {
      return (a.name || '').localeCompare(b.name || '')
    }
    if (sortOption.value === 'name-desc') {
      return (b.name || '').localeCompare(a.name || '')
    }
    if (sortOption.value === 'progress-desc') {
      return (b.progress || 0) - (a.progress || 0)
    }
    if (sortOption.value === 'progress-asc') {
      return (a.progress || 0) - (b.progress || 0)
    }
    if (sortOption.value === 'client') {
      return (a.client || '').localeCompare(b.client || '')
    }
    return 0
  })

  return list
})

// Kanban Columns (Creative Lead Kanban)
const kanbanColumns = computed(() => {
  const groups = [
    { key: 'Planning', label: 'Planning & Specs', color: '#64748b', bg: '#f8fafc' },
    { key: 'In Progress', label: 'In Production', color: '#0152cc', bg: '#eff6ff' },
    { key: 'Approved', label: 'Lead Approved (Client Review)', color: '#8b5cf6', bg: '#faf5ff' },
    { key: 'Completed', label: 'Completed & Delivered', color: '#10b981', bg: '#f0fdf4' },
  ]

  return groups.map((col) => {
    let items = (projects.value || []).filter((p) => {
      if (col.key === 'Planning') {
        return p.status === 'Planning' || p.status === 'Pending'
      }
      return p.status === col.key
    })

    if (searchQuery.value.trim()) {
      const q = searchQuery.value.toLowerCase().trim()
      items = items.filter(
        (p) =>
          (p.name && p.name.toLowerCase().includes(q)) ||
          (p.client && p.client.toLowerCase().includes(q)) ||
          (p.manager && p.manager.toLowerCase().includes(q)) ||
          (p.designer && p.designer.toLowerCase().includes(q))
      )
    }

    return {
      ...col,
      projects: items,
    }
  })
})

// Active Filters Count
const activeFilterCount = computed(() => {
  let count = 0
  if (searchQuery.value.trim()) count++
  if (selectedStatusFilter.value !== 'All') count++
  return count
})

function clearFilters() {
  searchQuery.value = ''
  selectedStatusFilter.value = 'All'
}

// Helpers
function getStatusClass(status) {
  const map = {
    Pending: 'pending',
    Planning: 'planning',
    'In Progress': 'progress',
    Approved: 'approved',
    Completed: 'completed',
  }
  return map[status] || 'pending'
}

function getStatusDotColor(status) {
  const map = {
    Pending: '#f59e0b',
    Planning: '#f59e0b',
    'In Progress': '#3b82f6',
    Approved: '#8b5cf6',
    Completed: '#10b981',
  }
  return map[status] || '#94a3b8'
}

function getProgressFromStatus(status) {
  const map = {
    Pending: 20,
    Planning: 20,
    'In Progress': 50,
    Approved: 80,
    Completed: 100,
  }
  return map[status] || 0
}

function getProgressColor(percent, status) {
  if (status === 'Completed' || percent >= 100)
    return 'linear-gradient(90deg, #10b981 0%, #059669 100%)'
  if (status === 'Approved' || percent >= 80)
    return 'linear-gradient(90deg, #8b5cf6 0%, #7c3aed 100%)'
  if (status === 'In Progress' || percent >= 50)
    return 'linear-gradient(90deg, #0152cc 0%, #3b82f6 100%)'
  return 'linear-gradient(90deg, #f59e0b 0%, #d97706 100%)'
}

function formatDate(dateStr) {
  if (!dateStr) return 'No start date'
  const d = new Date(dateStr)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function getInitials(name) {
  if (!name || name === 'Unassigned') return '?'
  return name
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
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
  return '📄'
}

function getFileName(url) {
  if (!url) return ''
  return url.split('/').pop()
}

function openFileInNewTab(url) {
  window.open(url, '_blank')
}

// --- Data Operations ---
async function fetchUsers() {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('name, email, role, user_id')
      .order('name', { ascending: true })
    if (error) throw error
    usersList.value = data || []
    creativeLeadsList.value = (data || []).filter((u) => u.role === 'Creative Lead')
    designersList.value = (data || []).filter((u) => u.role === 'Designer')
  } catch (err) {
    console.error('fetchUsers error', err)
  }
}

async function fetchProjects() {
  loading.value = true
  try {
    const { data, error } = await supabase
      .from('projects')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) throw error

    // Fetch client approval comments
    const { data: approvalComments } = await supabase
      .from('comments')
      .select('project_id')
      .is('asset_id', null)
      .like('comment', '[Client Approval%')

    const approvedProjectIds = new Set((approvalComments || []).map((c) => c.project_id))

    projects.value = (data || []).map((p) => {
      let files = []
      if (p.projects_file) {
        try {
          const parsed = JSON.parse(p.projects_file)
          files = Array.isArray(parsed) ? parsed : [p.projects_file]
        } catch {
          files = [p.projects_file]
        }
      }

      // Check status against start date:
      // If start date is in the future (> today) -> Planning
      // If start date is today or in the past (<= today) -> In Progress
      const resolvedStatus = resolveProjectStatus(p.status, p.start_date)

      if (
        resolvedStatus !== p.status &&
        !['Completed', 'Approved', 'On Hold', 'Rejected'].includes(p.status)
      ) {
        supabase
          .from('projects')
          .update({ status: resolvedStatus, updated_at: new Date().toISOString() })
          .eq('project_id', p.project_id)
          .then(() => {})
          .catch((err) => console.warn('Auto-sync project status error:', err))
      }

      const progress = getProgressFromStatus(resolvedStatus)

      return {
        id: p.project_id || p.id,
        project_id: p.project_id,
        name: p.project_name || 'Untitled Project',
        client: p.client_name || 'Internal Client',
        description: p.description || '',
        status: resolvedStatus,
        statusClass: getStatusClass(resolvedStatus),
        startDate: p.start_date || null,
        progress,
        barColor: getProgressColor(progress, resolvedStatus),
        manager: p.manager_lead_name || 'Unassigned',
        designer: p.designer_name || 'Unassigned',
        projects_files: files,
        raw: { ...p, status: resolvedStatus },
        clientApproved: approvedProjectIds.has(p.project_id),
      }
    })

    const queryProjectId = route.query.projectId
    if (queryProjectId) {
      router.push({ name: 'admin-project-detail', params: { projectId: queryProjectId } })
    }
  } catch (err) {
    console.error('fetchProjects error', err)
    showToast('Failed to load projects: ' + (err.message || err), 'error')
  } finally {
    loading.value = false
    isRefreshing.value = false
  }
}

async function refreshData() {
  isRefreshing.value = true
  await Promise.all([fetchProjects(), fetchUsers()])
  showToast('Project portfolio refreshed')
}

// File Upload helper
async function uploadProjectFiles(files, projectId) {
  if (!files || files.length === 0) return []
  const uploadedUrls = []
  for (const file of files) {
    try {
      const filename = `project-${projectId}/${Date.now()}-${file.name.replace(/\s+/g, '_')}`
      const { data, error } = await supabase.storage.from('projects').upload(filename, file, {
        contentType: file.type || 'application/octet-stream',
        upsert: true,
      })
      if (error) throw error
      const { data: urlData } = supabase.storage.from('projects').getPublicUrl(data.path)
      if (urlData.publicUrl) uploadedUrls.push(urlData.publicUrl)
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
  projectFilePreviews.value = projectFiles.value.map((f) =>
    f.type.startsWith('image/') ? URL.createObjectURL(f) : null
  )
}

function removeNewCreateFile(index) {
  projectFiles.value.splice(index, 1)
  projectFilePreviews.value.splice(index, 1)
}

function handleEditProjectFilesChange(e) {
  const files = e.target.files
  if (!files || files.length === 0) return
  editProjectFiles.value = Array.from(files)
  editProjectFilePreviews.value = editProjectFiles.value.map((f) =>
    f.type.startsWith('image/') ? URL.createObjectURL(f) : null
  )
}

function removeEditExistingFile(index) {
  editExistingFiles.value.splice(index, 1)
}

function removeNewEditFile(index) {
  editProjectFiles.value.splice(index, 1)
  editProjectFilePreviews.value.splice(index, 1)
}

// Modal Handlers
function openCreateModal() {
  newProject.value = {
    project_name: '',
    client_name: '',
    description: '',
    manager_lead_name: '',
    designer_name: '',
    status: 'Planning',
    start_date: '',
  }
  projectFiles.value = []
  projectFilePreviews.value = []
  showCreateModal.value = true
}

async function createProject() {
  if (!newProject.value.project_name.trim()) {
    showToast('Please enter project name', 'error')
    return
  }

  loading.value = true
  try {
    let creativeLeadId = null
    if (newProject.value.manager_lead_name) {
      const { data: leadUser } = await supabase
        .from('users')
        .select('user_id')
        .eq('name', newProject.value.manager_lead_name)
        .single()
      if (leadUser) creativeLeadId = leadUser.user_id
    }

    const resolvedStatus = resolveProjectStatus('Planning', newProject.value.start_date)
    const payload = {
      project_name: newProject.value.project_name.trim(),
      client_name: newProject.value.client_name.trim() || 'Internal Client',
      description: newProject.value.description || null,
      manager_lead_name: newProject.value.manager_lead_name || null,
      creative_lead_id: creativeLeadId,
      designer_name: newProject.value.designer_name || null,
      status: resolvedStatus,
      start_date: newProject.value.start_date || null,
    }

    const { data: inserted, error } = await supabase
      .from('projects')
      .insert(payload)
      .select()
      .single()
    if (error) throw error

    if (projectFiles.value.length > 0) {
      const urls = await uploadProjectFiles(projectFiles.value, inserted.project_id)
      if (urls.length > 0) {
        await supabase
          .from('projects')
          .update({ projects_file: JSON.stringify(urls) })
          .eq('project_id', inserted.project_id)
      }
    }

    // Dispatch Telegram Notifications for assignments
    if (creativeLeadId) {
      notifyTelegramProjectAssigned({
        projectId: inserted.project_id,
        projectName: payload.project_name,
        userId: creativeLeadId,
        userName: newProject.value.manager_lead_name,
        userRole: 'Creative Lead',
        assignedByName: 'Admin',
      }).catch((err) => console.warn('notifyTelegramProjectAssigned (lead) error:', err))
    }

    if (newProject.value.designer_name && newProject.value.designer_name !== 'Unassigned') {
      const matchedDesigner = designersList.value.find(
        (d) => d.name?.toLowerCase().trim() === newProject.value.designer_name.toLowerCase().trim()
      )
      notifyTelegramProjectAssigned({
        projectId: inserted.project_id,
        projectName: payload.project_name,
        userId: matchedDesigner?.user_id,
        userName: newProject.value.designer_name,
        userRole: 'Designer',
        assignedByName: 'Admin',
      }).catch((err) => console.warn('notifyTelegramProjectAssigned (designer) error:', err))
    }

    showCreateModal.value = false
    showToast(`Project "${newProject.value.project_name}" created successfully!`)
    await fetchProjects()
  } catch (err) {
    console.error('createProject error', err)
    showToast('Failed to create project: ' + (err.message || err), 'error')
  } finally {
    loading.value = false
  }
}

function openEditModal(proj, e) {
  if (e) e.stopPropagation()
  editingProject.value = proj
  const startDateStr = proj.startDate ? proj.startDate.split('T')[0] : ''
  const resolvedStatus = resolveProjectStatus(proj.status, startDateStr)
  editForm.value = {
    project_name: proj.name,
    client_name: proj.client,
    description: proj.description,
    manager_lead_name: proj.manager === 'Unassigned' ? '' : proj.manager,
    designer_name: proj.designer === 'Unassigned' ? '' : proj.designer,
    status: resolvedStatus,
    start_date: startDateStr,
  }
  editExistingFiles.value = [...(proj.projects_files || [])]
  editProjectFiles.value = []
  editProjectFilePreviews.value = []
  showEditModal.value = true
}

async function updateProject() {
  if (!editForm.value.project_name.trim()) {
    showToast('Please enter project name', 'error')
    return
  }

  loading.value = true
  try {
    const projectId = editingProject.value.project_id
    const prevLeadName = editingProject.value.manager
    const prevLeadId = editingProject.value.raw?.creative_lead_id
    const prevDesigner = editingProject.value.designer

    let creativeLeadId = null
    if (editForm.value.manager_lead_name) {
      const { data: leadUser } = await supabase
        .from('users')
        .select('user_id')
        .eq('name', editForm.value.manager_lead_name)
        .single()
      if (leadUser) creativeLeadId = leadUser.user_id
    }

    let allFiles = [...editExistingFiles.value]
    if (editProjectFiles.value.length > 0) {
      const newUrls = await uploadProjectFiles(editProjectFiles.value, projectId)
      allFiles = [...allFiles, ...newUrls]
    }

    const resolvedStatus = resolveProjectStatus(editForm.value.status, editForm.value.start_date)
    const payload = {
      project_name: editForm.value.project_name.trim(),
      client_name: editForm.value.client_name.trim(),
      description: editForm.value.description,
      manager_lead_name: editForm.value.manager_lead_name || null,
      creative_lead_id: creativeLeadId,
      designer_name: editForm.value.designer_name || null,
      status: resolvedStatus,
      start_date: editForm.value.start_date || null,
      projects_file: allFiles.length > 0 ? JSON.stringify(allFiles) : null,
      updated_at: new Date().toISOString(),
    }

    const { error } = await supabase.from('projects').update(payload).eq('project_id', projectId)
    if (error) throw error

    // Dispatch Telegram notification if Creative Lead was newly assigned or changed
    if (creativeLeadId && (creativeLeadId !== prevLeadId || editForm.value.manager_lead_name !== prevLeadName)) {
      notifyTelegramProjectAssigned({
        projectId,
        projectName: payload.project_name,
        userId: creativeLeadId,
        userName: editForm.value.manager_lead_name,
        userRole: 'Creative Lead',
        assignedByName: 'Admin',
      }).catch((err) => console.warn('notifyTelegramProjectAssigned (lead update) error:', err))
    }

    // Dispatch Telegram notification if Designer was newly assigned or changed
    if (
      editForm.value.designer_name &&
      editForm.value.designer_name !== 'Unassigned' &&
      editForm.value.designer_name !== prevDesigner
    ) {
      const matchedDesigner = designersList.value.find(
        (d) => d.name?.toLowerCase().trim() === editForm.value.designer_name.toLowerCase().trim()
      )
      notifyTelegramProjectAssigned({
        projectId,
        projectName: payload.project_name,
        userId: matchedDesigner?.user_id,
        userName: editForm.value.designer_name,
        userRole: 'Designer',
        assignedByName: 'Admin',
      }).catch((err) => console.warn('notifyTelegramProjectAssigned (designer update) error:', err))
    }

    showEditModal.value = false
    editingProject.value = null
    showToast('Project updated successfully')
    await fetchProjects()
  } catch (err) {
    console.error('updateProject error', err)
    showToast('Failed to update project: ' + (err.message || err), 'error')
  } finally {
    loading.value = false
  }
}

async function deleteProject(proj, e) {
  if (e) e.stopPropagation()
  const confirmed = confirm(
    `Are you sure you want to delete project "${proj.name}"?\n\nThis will remove all associated assets, feedback comments, and versions. This cannot be undone.`
  )
  if (!confirmed) return

  loading.value = true
  try {
    const projectId = proj.project_id
    const { data: assets } = await supabase
      .from('assets')
      .select('asset_id')
      .eq('project_id', projectId)

    if (assets && assets.length > 0) {
      const assetIds = assets.map((a) => a.asset_id)
      await supabase.from('comments').delete().in('asset_id', assetIds)
      await supabase.from('asset_versions').delete().in('asset_id', assetIds)
      await supabase.from('assets').delete().in('asset_id', assetIds)
    }

    await supabase.from('comments').delete().eq('project_id', projectId)
    const { error } = await supabase.from('projects').delete().eq('project_id', projectId)
    if (error) throw error

    showToast(`Project "${proj.name}" deleted`)
    await fetchProjects()
  } catch (err) {
    console.error('deleteProject error', err)
    showToast('Failed to delete project: ' + (err.message || err), 'error')
  } finally {
    loading.value = false
  }
}

// Project Details & Full Workspace Inspection
function openDetailModal(proj) {
  const pId = proj.project_id || proj.id
  if (pId) {
    router.push({ name: 'admin-project-detail', params: { projectId: pId } })
  }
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

    projectAssets.value = (data || []).map((a) => ({
      asset_id: a.asset_id,
      asset_name: a.asset_name,
      file_name: a.file_name,
      file_type: a.file_type,
      file_size: a.file_size,
      current_version: a.current_version || 1,
      status: a.status || 'Pending',
      author: a.users?.name || 'Designer',
      created_at: a.created_at,
      file_path: a.file_path,
    }))
  } catch (err) {
    console.error('fetchProjectAssets error', err)
  } finally {
    projectAssetsLoading.value = false
  }
}

function viewAssetDetail(asset) {
  showDetailModal.value = false
  router.push({ name: 'admin-asset-detail', params: { assetId: asset.asset_id } })
}

onMounted(() => {
  fetchProjects()
  fetchUsers()

  const realtimeSubscription = supabase
    .channel('admin-projects-channel')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => {
      fetchProjects()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'users' }, () => {
      fetchUsers()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'project_tasks' }, () => {
      fetchProjects()
    })
    .subscribe()

  onBeforeUnmount(() => {
    supabase.removeChannel(realtimeSubscription)
  })
})
</script>

<template>
  <DashboardLayout>
    <div class="creative-projects-container">
      <!-- Breadcrumbs Navigation -->
      <Breadcrumbs
        :items="[
          { label: 'Admin', to: '/admin/dashboard' },
          { label: 'Project Management' },
        ]"
      />

      <!-- Toast Feedback -->
      <transition name="slide-fade">
        <div v-if="toast.show" class="toast-banner" :class="toast.type">
          <div class="toast-dot"></div>
          <span>{{ toast.message }}</span>
        </div>
      </transition>

      <!-- 1. Creative Hero Header Card -->
      <div class="hero-header-card">
        <div class="hero-text-wrap">
          <div class="hero-badge">
            <span class="pulse-dot"></span>
            Creative Studio Operations & Governance
          </div>
          <div class="hero-title-row">
            <h1 class="hero-main-title">Project Management</h1>
            <span class="assets-count-chip">{{ filteredProjects.length }} active</span>
          </div>
          <p class="hero-subtitle">
            Lead creative production, orchestrate client deliverables, supervise assignments, and ensure on-time delivery across all active accounts.
          </p>
        </div>

        <div class="hero-actions">
          <button
            class="btn-action-refresh"
            :class="{ spinning: isRefreshing }"
            title="Refresh Projects"
            @click="refreshData"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M23 4v6h-6M1 20v-6h6"/>
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
            </svg>
            <span>Sync</span>
          </button>

          <button class="btn-primary-creative" @click="openCreateModal">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5">
              <line x1="12" y1="5" x2="12" y2="19"/>
              <line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
            <span>New Project</span>
          </button>
        </div>
      </div>

      <!-- 2. Studio KPI Metrics Grid (Creative Style) -->
      <div class="metrics-grid">
        <div
          v-for="card in statsCards"
          :key="card.label"
          class="metric-card"
        >
          <div class="metric-icon-wrap" :class="card.type">
            <!-- Icon by type -->
            <svg v-if="card.icon === 'folder'" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
            </svg>
            <svg v-else-if="card.icon === 'production'" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"/>
              <polyline points="12 6 12 12 16 14"/>
            </svg>
            <svg v-else-if="card.icon === 'review'" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="3" width="18" height="18" rx="2"/>
              <circle cx="8.5" cy="8.5" r="1.5"/>
              <polyline points="21 15 16 10 5 21"/>
            </svg>
            <svg v-else viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="20 6 9 17 4 12"/>
            </svg>
          </div>
          <div class="metric-info">
            <span class="metric-label">{{ card.label }}</span>
            <div class="metric-value-row">
              <span class="metric-number">{{ card.value }}</span>
              <span class="metric-sub">{{ card.sub }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- 3. Smart Controls & Segmented Filter Bar -->
      <div class="controls-card">
        <div class="controls-left">
          <!-- Search Field -->
          <div class="search-field-wrapper">
            <svg viewBox="0 0 24 24" width="16" height="16" class="search-input-icon">
              <circle cx="11" cy="11" r="8" stroke="currentColor" stroke-width="2" fill="none"/>
              <path d="M21 21L16.65 16.65" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            </svg>
            <input
              v-model="searchQuery"
              type="text"
              placeholder="Search projects, clients, leads, designers..."
              class="search-input-element"
            />
            <button
              v-if="searchQuery"
              class="search-clear-btn"
              title="Clear search"
              @click="searchQuery = ''"
            >
              ✕
            </button>
          </div>

          <!-- Status Filter Tabs (Creative Lead style) -->
          <div class="status-tab-group">
            <button
              v-for="tab in statusTabs"
              :key="tab.value"
              class="status-tab-btn"
              :class="{ active: selectedStatusFilter === tab.value }"
              @click="selectedStatusFilter = tab.value"
            >
              <span v-if="tab.dotColor" class="status-tab-dot" :style="{ backgroundColor: tab.dotColor }"></span>
              <span>{{ tab.label }}</span>
              <span class="tab-count-badge">{{ tab.count }}</span>
            </button>
          </div>
        </div>

        <div class="controls-right">
          <!-- Sort Selector -->
          <div class="sort-selector-wrapper">
            <span class="sort-label">Sort:</span>
            <select v-model="sortOption" class="sort-select">
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="name-asc">Name (A → Z)</option>
              <option value="name-desc">Name (Z → A)</option>
              <option value="progress-desc">Progress (Highest)</option>
              <option value="progress-asc">Progress (Lowest)</option>
              <option value="client">Client Name</option>
            </select>
          </div>

          <!-- View Mode Toggle: Grid, List, Kanban -->
          <div class="view-mode-toggle">
            <button
              class="view-mode-btn"
              :class="{ active: viewMode === 'grid' }"
              title="Gallery Grid View"
              @click="viewMode = 'grid'"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="3" width="7" height="7" rx="1.5"/>
                <rect x="14" y="3" width="7" height="7" rx="1.5"/>
                <rect x="14" y="14" width="7" height="7" rx="1.5"/>
                <rect x="3" y="14" width="7" height="7" rx="1.5"/>
              </svg>
            </button>
            <button
              class="view-mode-btn"
              :class="{ active: viewMode === 'list' }"
              title="Table List View"
              @click="viewMode = 'list'"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="8" y1="6" x2="21" y2="6"/>
                <line x1="8" y1="12" x2="21" y2="12"/>
                <line x1="8" y1="18" x2="21" y2="18"/>
                <line x1="3" y1="6" x2="3.01" y2="6"/>
                <line x1="3" y1="12" x2="3.01" y2="12"/>
                <line x1="3" y1="18" x2="3.01" y2="18"/>
              </svg>
            </button>
            <button
              class="view-mode-btn"
              :class="{ active: viewMode === 'kanban' }"
              title="Kanban Board View"
              @click="viewMode = 'kanban'"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="3" width="5" height="18" rx="1"/>
                <rect x="10" y="3" width="5" height="12" rx="1"/>
                <rect x="17" y="3" width="5" height="16" rx="1"/>
              </svg>
            </button>
          </div>
        </div>
      </div>

      <!-- Active Filter Banner (Creative Style) -->
      <div v-if="activeFilterCount > 0" class="active-filter-banner">
        <div class="active-filter-text">
          Showing <strong>{{ filteredProjects.length }}</strong> of {{ projects.length }} projects
          <span v-if="selectedStatusFilter !== 'All'"> • Status: <strong>{{ selectedStatusFilter }}</strong></span>
          <span v-if="searchQuery"> • Query: "<strong>{{ searchQuery }}</strong>"</span>
        </div>
        <button class="btn-clear-all-filters" @click="clearFilters">
          Clear Filters ✕
        </button>
      </div>

      <!-- Loading State -->
      <div v-if="loading && projects.length === 0" class="creative-loading-state">
        <div class="spinner"></div>
        <p>Loading project workflows...</p>
      </div>

      <!-- Empty State -->
      <div v-else-if="filteredProjects.length === 0" class="empty-state-card">
        <div class="empty-icon-circle">
          <svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="#94a3b8" stroke-width="1.5">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
          </svg>
        </div>
        <h3 class="empty-title">No projects found</h3>
        <p class="empty-subtext">
          {{ searchQuery ? `No projects matching "${searchQuery}". Try another keyword or clear filters.` : 'No projects found in this category.' }}
        </p>
        <button class="btn-reset-filters" @click="clearFilters">
          Reset Filters
        </button>
      </div>

      <!-- =========================================================
           VIEW 1: GALLERY GRID CARDS
           ========================================================= -->
      <div v-else-if="viewMode === 'grid'" class="projects-cards-grid">
        <div
          v-for="proj in filteredProjects"
          :key="proj.id"
          class="creative-project-card"
          @click="openDetailModal(proj)"
        >
          <!-- Top Row: Status Pill & Actions -->
          <div class="card-header-row">
            <div class="badges-cluster">
              <span class="status-pill" :class="proj.statusClass">
                <span class="status-dot" :style="{ backgroundColor: getStatusDotColor(proj.status) }"></span>
                {{ proj.status }}
              </span>
              <span v-if="proj.clientApproved" class="client-approved-badge">
                ✓ Client Sign-off
              </span>
            </div>

            <div class="card-top-actions" @click.stop>
              <button class="icon-action-btn view" title="Project Details" @click="openDetailModal(proj)">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                  <circle cx="12" cy="12" r="3"/>
                </svg>
              </button>
              <button class="icon-action-btn edit" title="Edit Project" @click="openEditModal(proj, $event)">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                </svg>
              </button>
              <button class="icon-action-btn delete" title="Delete Project" @click="deleteProject(proj, $event)">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="3 6 5 6 21 6"/>
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                </svg>
              </button>
            </div>
          </div>

          <!-- Project Metadata -->
          <div class="card-title-group">
            <div class="client-tag">
              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="2" y="7" width="20" height="14" rx="2" ry="2"/>
                <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>
              </svg>
              <span>{{ proj.client }}</span>
            </div>
            <h3 class="project-title">{{ proj.name }}</h3>
            <p v-if="proj.description" class="project-description">{{ proj.description }}</p>
          </div>

          <!-- Team Avatars Row -->
          <div class="team-assignment-row">
            <div class="assignment-chip">
              <div class="chip-avatar lead">{{ getInitials(proj.manager) }}</div>
              <div class="chip-names">
                <span class="role-caption">Lead</span>
                <span class="name-text">{{ proj.manager }}</span>
              </div>
            </div>
            <div class="assignment-chip">
              <div class="chip-avatar designer">{{ getInitials(proj.designer) }}</div>
              <div class="chip-names">
                <span class="role-caption">Designer</span>
                <span class="name-text">{{ proj.designer || 'Unassigned' }}</span>
              </div>
            </div>
          </div>

          <!-- Progress Section -->
          <div class="card-progress-section">
            <div class="progress-labels">
              <span class="progress-title">Milestone Progress</span>
              <span class="progress-percent" :style="{ color: proj.status === 'Completed' ? '#059669' : '#0152cc' }">
                {{ proj.progress }}%
              </span>
            </div>
            <div class="progress-track">
              <div class="progress-bar-fill" :style="{ width: proj.progress + '%', background: proj.barColor }"></div>
            </div>
          </div>

          <!-- Timeline Footer -->
          <div class="card-timeline-footer">
            <span class="timeline-date">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="4" width="18" height="18" rx="2"/>
                <line x1="16" y1="2" x2="16" y2="6"/>
                <line x1="8" y1="2" x2="8" y2="6"/>
                <line x1="3" y1="10" x2="21" y2="10"/>
              </svg>
              {{ formatDate(proj.startDate) }}
            </span>
            <span v-if="proj.projects_files?.length > 0" class="files-count-badge">
              📎 {{ proj.projects_files.length }} {{ proj.projects_files.length === 1 ? 'file' : 'files' }}
            </span>
          </div>
        </div>

        <!-- Start New Project Dashed Placeholder -->
        <div class="create-placeholder-card" @click="openCreateModal">
          <div class="placeholder-inner">
            <div class="placeholder-icon-circle">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.5">
                <line x1="12" y1="5" x2="12" y2="19"/>
                <line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
            </div>
            <h3 class="placeholder-heading">Start New Campaign</h3>
            <p class="placeholder-sub">Initialize a fresh workflow, assign creative leads, and set client milestones.</p>
          </div>
        </div>
      </div>

      <!-- =========================================================
           VIEW 2: DATA TABLE LIST
           ========================================================= -->
      <div v-else-if="viewMode === 'list'" class="creative-table-card">
        <div class="table-responsive">
          <table class="creative-table">
            <thead>
              <tr>
                <th>Project & Client</th>
                <th>Status</th>
                <th>Creative Lead</th>
                <th>Assigned Designer</th>
                <th>Progress</th>
                <th>Start Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="proj in filteredProjects"
                :key="proj.id"
                class="creative-table-row"
                @click="openDetailModal(proj)"
              >
                <td>
                  <div class="table-project-meta">
                    <span class="project-table-title">{{ proj.name }}</span>
                    <span class="project-table-client">{{ proj.client }}</span>
                  </div>
                </td>

                <td>
                  <span class="status-pill" :class="proj.statusClass">
                    <span class="status-dot" :style="{ backgroundColor: getStatusDotColor(proj.status) }"></span>
                    {{ proj.status }}
                  </span>
                </td>

                <td>
                  <div class="table-team-chip">
                    <div class="chip-avatar lead">{{ getInitials(proj.manager) }}</div>
                    <span>{{ proj.manager }}</span>
                  </div>
                </td>

                <td>
                  <div class="table-team-chip">
                    <div class="chip-avatar designer">{{ getInitials(proj.designer) }}</div>
                    <span>{{ proj.designer || 'Unassigned' }}</span>
                  </div>
                </td>

                <td>
                  <div class="table-progress-wrap">
                    <div class="table-progress-track">
                      <div class="table-progress-fill" :style="{ width: proj.progress + '%', background: proj.barColor }"></div>
                    </div>
                    <span class="table-progress-val">{{ proj.progress }}%</span>
                  </div>
                </td>

                <td>
                  <span class="table-date-text">{{ formatDate(proj.startDate) }}</span>
                </td>

                <td @click.stop>
                  <div class="table-actions-row">
                    <button class="tbl-act-btn view" title="View Details" @click="openDetailModal(proj)">
                      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                        <circle cx="12" cy="12" r="3"/>
                      </svg>
                    </button>
                    <button class="tbl-act-btn edit" title="Edit" @click="openEditModal(proj, $event)">
                      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                      </svg>
                    </button>
                    <button class="tbl-act-btn delete" title="Delete" @click="deleteProject(proj, $event)">
                      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                        <polyline points="3 6 5 6 21 6"/>
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                      </svg>
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- =========================================================
           VIEW 3: KANBAN WORKFLOW BOARD
           ========================================================= -->
      <div v-else class="kanban-workflow-board">
        <div
          v-for="col in kanbanColumns"
          :key="col.key"
          class="kanban-column"
        >
          <div class="kanban-col-head" :style="{ borderTopColor: col.color }">
            <div class="kanban-head-left">
              <span class="kanban-col-dot" :style="{ background: col.color }"></span>
              <h3 class="kanban-col-title">{{ col.label }}</h3>
            </div>
            <span class="kanban-col-count">{{ col.projects.length }}</span>
          </div>

          <div class="kanban-cards-stack">
            <div
              v-for="proj in col.projects"
              :key="proj.id"
              class="kanban-project-card"
              @click="openDetailModal(proj)"
            >
              <div class="kanban-client-row">
                <span class="kanban-client-tag">{{ proj.client }}</span>
                <span v-if="proj.clientApproved" class="client-check">✓</span>
              </div>
              <h4 class="kanban-project-title">{{ proj.name }}</h4>

              <div class="kanban-team-row">
                <div class="mini-avatar-stack">
                  <div class="mini-avatar" :title="'Lead: ' + proj.manager">{{ getInitials(proj.manager) }}</div>
                  <div v-if="proj.designer" class="mini-avatar des" :title="'Designer: ' + proj.designer">
                    {{ getInitials(proj.designer) }}
                  </div>
                </div>
                <span class="kanban-progress-pill" :style="{ color: col.color }">
                  {{ proj.progress }}%
                </span>
              </div>
            </div>

            <div v-if="col.projects.length === 0" class="kanban-empty-col">
              <span>No projects in this stage</span>
            </div>
          </div>
        </div>
      </div>

      <!-- =========================================================
           MODAL 1: CREATE PROJECT (Creative Style)
           ========================================================= -->
      <div v-if="showCreateModal" class="creative-modal-overlay" @click.self="showCreateModal = false">
        <div class="creative-modal-card">
          <div class="modal-top-bar">
            <div>
              <h3 class="modal-form-title">Create New Project</h3>
              <p class="modal-form-sub">Initialize a creative campaign and assign leads</p>
            </div>
            <button class="btn-close-modal" @click="showCreateModal = false">✕</button>
          </div>

          <form @submit.prevent="createProject" class="modal-body-content">
            <div class="modal-form-grid">
              <div class="form-item">
                <label class="item-label">Project Name *</label>
                <input
                  v-model="newProject.project_name"
                  type="text"
                  placeholder="e.g. Autumn Brand Redesign"
                  class="creative-input"
                  required
                />
              </div>

              <div class="form-item">
                <label class="item-label">Client Name *</label>
                <input
                  v-model="newProject.client_name"
                  type="text"
                  placeholder="e.g. Acme Corp"
                  class="creative-input"
                  required
                />
              </div>

              <div class="form-item full-span">
                <label class="item-label">Description</label>
                <textarea
                  v-model="newProject.description"
                  placeholder="Campaign objectives and deliverables overview..."
                  rows="3"
                  class="creative-input"
                ></textarea>
              </div>

              <div class="form-item">
                <label class="item-label">Creative Lead</label>
                <select v-model="newProject.manager_lead_name" class="creative-input">
                  <option value="">Unassigned</option>
                  <option v-for="u in creativeLeadsList" :key="u.name" :value="u.name">
                    {{ u.name }}
                  </option>
                </select>
              </div>

              <div class="form-item">
                <label class="item-label">Start Date</label>
                <input
                  v-model="newProject.start_date"
                  type="date"
                  class="creative-input"
                />
              </div>

              <!-- File Attachments -->
              <div class="form-item full-span">
                <label class="item-label">Campaign Reference Briefs & Assets</label>
                <div class="upload-dropzone-box" @click="$refs.createFileInput.click()">
                  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#0152cc" stroke-width="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="17 8 12 3 7 8"/>
                    <line x1="12" y1="3" x2="12" y2="15"/>
                  </svg>
                  <span class="upload-drop-text">Click to upload brand guidelines or project specs</span>
                  <span class="upload-drop-hint">PDF, DOC, ZIP, or Images up to 25MB</span>
                </div>
                <input
                  ref="createFileInput"
                  type="file"
                  multiple
                  style="display: none"
                  @change="handleProjectFilesChange"
                />

                <!-- Previews -->
                <div v-if="projectFiles.length > 0" class="uploaded-files-list">
                  <div v-for="(f, idx) in projectFiles" :key="idx" class="file-chip">
                    <span>{{ f.name }}</span>
                    <button type="button" class="file-del-btn" @click="removeNewCreateFile(idx)">✕</button>
                  </div>
                </div>
              </div>
            </div>

            <div class="modal-footer-bar">
              <button
                type="button"
                class="btn-modal-secondary"
                :disabled="loading"
                @click="showCreateModal = false"
              >
                Cancel
              </button>
              <button
                type="submit"
                class="btn-primary-creative"
                :disabled="loading"
              >
                {{ loading ? 'Creating...' : 'Create Project' }}
              </button>
            </div>
          </form>
        </div>
      </div>

      <!-- =========================================================
           MODAL 2: EDIT PROJECT
           ========================================================= -->
      <div v-if="showEditModal" class="creative-modal-overlay" @click.self="showEditModal = false">
        <div class="creative-modal-card">
          <div class="modal-top-bar">
            <div>
              <h3 class="modal-form-title">Edit Project Details</h3>
              <p class="modal-form-sub">Update project metadata and team configuration</p>
            </div>
            <button class="btn-close-modal" @click="showEditModal = false">✕</button>
          </div>

          <form @submit.prevent="updateProject" class="modal-body-content">
            <div class="modal-form-grid">
              <div class="form-item">
                <label class="item-label">Project Name *</label>
                <input
                  v-model="editForm.project_name"
                  type="text"
                  class="creative-input"
                  required
                />
              </div>

              <div class="form-item">
                <label class="item-label">Client Name *</label>
                <input
                  v-model="editForm.client_name"
                  type="text"
                  class="creative-input"
                  required
                />
              </div>

              <div class="form-item full-span">
                <label class="item-label">Description</label>
                <textarea
                  v-model="editForm.description"
                  rows="3"
                  class="creative-input"
                ></textarea>
              </div>

              <div class="form-item">
                <label class="item-label">Creative Lead</label>
                <select v-model="editForm.manager_lead_name" class="creative-input">
                  <option value="">Unassigned</option>
                  <option v-for="u in creativeLeadsList" :key="u.name" :value="u.name">
                    {{ u.name }}
                  </option>
                </select>
              </div>

              <div class="form-item">
                <label class="item-label">Assigned Designer</label>
                <select v-model="editForm.designer_name" class="creative-input">
                  <option value="">Unassigned</option>
                  <option v-for="u in designersList" :key="u.name" :value="u.name">
                    {{ u.name }}
                  </option>
                </select>
              </div>

              <div class="form-item full-span">
                <label class="item-label">Start Date</label>
                <input
                  v-model="editForm.start_date"
                  type="date"
                  class="creative-input"
                />
              </div>

              <!-- Existing Files -->
              <div v-if="editExistingFiles.length > 0" class="form-item full-span">
                <label class="item-label">Attached Files</label>
                <div class="uploaded-files-list">
                  <div v-for="(url, idx) in editExistingFiles" :key="idx" class="file-chip">
                    <span @click="openFileInNewTab(url)" style="cursor: pointer; text-decoration: underline;">
                      {{ getFileName(url) }}
                    </span>
                    <button type="button" class="file-del-btn" @click="removeEditExistingFile(idx)">✕</button>
                  </div>
                </div>
              </div>

              <!-- Add More Files -->
              <div class="form-item full-span">
                <label class="item-label">Add Additional Files</label>
                <input
                  type="file"
                  multiple
                  class="creative-input"
                  @change="handleEditProjectFilesChange"
                />
              </div>
            </div>

            <div class="modal-footer-bar">
              <button
                type="button"
                class="btn-modal-secondary"
                :disabled="loading"
                @click="showEditModal = false"
              >
                Cancel
              </button>
              <button
                type="submit"
                class="btn-primary-creative"
                :disabled="loading"
              >
                {{ loading ? 'Saving...' : 'Save Changes' }}
              </button>
            </div>
          </form>
        </div>
      </div>

      <!-- =========================================================
           MODAL 3: PROJECT DETAIL (Creative Style)
           ========================================================= -->
      <div v-if="showDetailModal && viewingProject" class="creative-modal-overlay" @click.self="showDetailModal = false">
        <div class="creative-modal-card lg">
          <div class="modal-top-bar">
            <div class="modal-badge-group">
              <span class="status-pill" :class="viewingProject.statusClass">
                <span class="status-dot" :style="{ backgroundColor: getStatusDotColor(viewingProject.status) }"></span>
                {{ viewingProject.status }}
              </span>
              <span v-if="viewingProject.clientApproved" class="client-approved-badge">
                ✓ Client Approved
              </span>
            </div>
            <button class="btn-close-modal" @click="showDetailModal = false">✕</button>
          </div>

          <div class="modal-body-content">
            <div class="detail-header-block">
              <span class="detail-client-tag">{{ viewingProject.client }}</span>
              <h2 class="detail-project-title">{{ viewingProject.name }}</h2>
              <p v-if="viewingProject.description" class="detail-project-desc">{{ viewingProject.description }}</p>
            </div>

            <div class="detail-meta-grid">
              <div class="detail-box">
                <span class="box-label">Creative Lead</span>
                <span class="box-val">{{ viewingProject.manager }}</span>
              </div>
              <div class="detail-box">
                <span class="box-label">Designer</span>
                <span class="box-val">{{ viewingProject.designer || 'Unassigned' }}</span>
              </div>
              <div class="detail-box">
                <span class="box-label">Start Date</span>
                <span class="box-val">{{ formatDate(viewingProject.startDate) }}</span>
              </div>
              <div class="detail-box">
                <span class="box-label">Milestone Progress</span>
                <span class="box-val highlight">{{ viewingProject.progress }}%</span>
              </div>
            </div>

            <!-- Attached Files Section -->
            <div v-if="viewingProject.projects_files?.length > 0" class="detail-section">
              <h4 class="section-heading">Project Files ({{ viewingProject.projects_files.length }})</h4>
              <div class="detail-files-grid">
                <div
                  v-for="(url, idx) in viewingProject.projects_files"
                  :key="idx"
                  class="detail-file-tile"
                  @click="openFileInNewTab(url)"
                >
                  <span class="tile-icon">{{ getFileIcon(url) }}</span>
                  <span class="tile-name" :title="getFileName(url)">{{ getFileName(url) }}</span>
                  <span class="tile-ext">Download ↗</span>
                </div>
              </div>
            </div>

            <!-- Project Assets List -->
            <div class="detail-section">
              <h4 class="section-heading">
                Associated Deliverables & Creative Assets ({{ projectAssets.length }})
              </h4>
              <div v-if="projectAssetsLoading" class="mini-loading">Loading assets...</div>
              <div v-else-if="projectAssets.length === 0" class="no-assets-hint">
                No creative assets uploaded to this project yet.
              </div>
              <div v-else class="project-assets-table-wrap">
                <table class="creative-table mini">
                  <thead>
                    <tr>
                      <th>Asset Name</th>
                      <th>Status</th>
                      <th>Version</th>
                      <th>Uploaded By</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="asset in projectAssets" :key="asset.asset_id">
                      <td>
                        <span class="asset-table-name">{{ asset.asset_name || asset.file_name }}</span>
                      </td>
                      <td>
                        <span class="status-pill" :class="getStatusClass(asset.status)">
                          <span class="status-dot" :style="{ backgroundColor: getStatusDotColor(asset.status) }"></span>
                          {{ asset.status }}
                        </span>
                      </td>
                      <td>v{{ asset.current_version }}</td>
                      <td>{{ asset.author }}</td>
                      <td>
                        <button class="btn-inspect-small" @click="viewAssetDetail(asset)">
                          Inspect ↗
                        </button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div class="modal-footer-bar">
            <button class="btn-modal-secondary" @click="showDetailModal = false">
              Close
            </button>
            <button class="btn-primary-creative" @click="showDetailModal = false; openEditModal(viewingProject, $event)">
              Edit Project Details
            </button>
          </div>
        </div>
      </div>
    </div>
  </DashboardLayout>
</template>

<style scoped>
/* Main Container matching CreativeLead */
.creative-projects-container {
  padding: 32px 40px;
  background-color: #f8fafc;
  min-height: 100vh;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  color: #0f172a;
}

/* Toast Banner */
.toast-banner {
  position: fixed;
  top: 24px;
  right: 28px;
  z-index: 2000;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 20px;
  border-radius: 12px;
  font-size: 13px;
  font-weight: 700;
  box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.15);
}
.toast-banner.success {
  background: #0f172a;
  color: #f8fafc;
  border: 1px solid #334155;
}
.toast-banner.error {
  background: #ef4444;
  color: #ffffff;
}
.toast-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #10b981;
}
.slide-fade-enter-active, .slide-fade-leave-active {
  transition: all 0.25s ease;
}
.slide-fade-enter-from, .slide-fade-leave-to {
  transform: translateY(-12px);
  opacity: 0;
}

/* 1. Hero Header Card matching Creative Lead */
.hero-header-card {
  background: #ffffff;
  border-radius: 18px;
  padding: 28px 32px;
  border: 1px solid #eef2f6;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02), 0 6px 16px rgba(15, 23, 42, 0.02);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 24px;
  margin-bottom: 24px;
  flex-wrap: wrap;
}

.hero-badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: #eff6ff;
  color: #0152cc;
  padding: 4px 12px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.3px;
  text-transform: uppercase;
  margin-bottom: 8px;
}

.pulse-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background-color: #0152cc;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.25);
  animation: pulseAnimation 2s infinite;
}

@keyframes pulseAnimation {
  0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(1, 82, 204, 0.5); }
  70% { transform: scale(1); box-shadow: 0 0 0 6px rgba(1, 82, 204, 0); }
  100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(1, 82, 204, 0); }
}

.hero-title-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.hero-main-title {
  font-size: 26px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.5px;
}

.assets-count-chip {
  font-size: 12px;
  font-weight: 700;
  padding: 3px 10px;
  border-radius: 999px;
  background: #f1f5f9;
  color: #475569;
}

.hero-subtitle {
  font-size: 13.5px;
  color: #64748b;
  margin: 6px 0 0;
  max-width: 620px;
  line-height: 1.5;
}

.hero-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.btn-action-refresh {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #475569;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.18s ease;
}

.btn-action-refresh:hover {
  background: #f1f5f9;
  color: #0f172a;
  border-color: #cbd5e1;
}

.btn-action-refresh.spinning svg {
  animation: spin 0.6s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.btn-primary-creative {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  border-radius: 10px;
  border: none;
  background: #0152cc;
  color: #ffffff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.18s ease;
  box-shadow: 0 4px 12px rgba(1, 82, 204, 0.25);
}

.btn-primary-creative:hover {
  background: #0143a3;
  transform: translateY(-1px);
  box-shadow: 0 6px 16px rgba(1, 82, 204, 0.35);
}

/* 2. Studio KPI Metrics Grid */
.metrics-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin-bottom: 24px;
}

.metric-card {
  background: #ffffff;
  border-radius: 16px;
  border: 1px solid #edf0f4;
  padding: 18px 20px;
  display: flex;
  align-items: center;
  gap: 16px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.015);
  transition: all 0.2s ease;
}

.metric-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 20px -6px rgba(15, 23, 42, 0.06);
}

.metric-icon-wrap {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.metric-icon-wrap.blue { background: #eff6ff; color: #0152cc; border: 1px solid #dbeafe; }
.metric-icon-wrap.cyan { background: #f0f9ff; color: #0284c7; border: 1px solid #bae6fd; }
.metric-icon-wrap.purple { background: #faf5ff; color: #8b5cf6; border: 1px solid #e9d5ff; }
.metric-icon-wrap.emerald { background: #ecfdf5; color: #059669; border: 1px solid #a7f3d0; }

.metric-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.metric-label {
  font-size: 11.5px;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.3px;
}

.metric-value-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.metric-number {
  font-size: 24px;
  font-weight: 800;
  color: #0f172a;
  line-height: 1;
}

.metric-sub {
  font-size: 12px;
  color: #94a3b8;
  font-weight: 600;
}

/* 3. Controls Card */
.controls-card {
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 16px;
  padding: 14px 20px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 20px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.015);
}

.controls-left {
  display: flex;
  align-items: center;
  gap: 14px;
  flex: 1;
  flex-wrap: wrap;
}

.search-field-wrapper {
  position: relative;
  width: 100%;
  max-width: 290px;
}

.search-input-icon {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: #94a3b8;
  pointer-events: none;
}

.search-input-element {
  width: 100%;
  padding: 9px 34px 9px 36px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  color: #0f172a;
  font-size: 13px;
  font-family: inherit;
  outline: none;
  box-sizing: border-box;
  transition: all 0.18s ease;
}

.search-input-element:focus {
  background: #ffffff;
  border-color: #0152cc;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.1);
}

.search-clear-btn {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  background: none;
  border: none;
  color: #94a3b8;
  cursor: pointer;
  font-size: 12px;
}

.search-clear-btn:hover { color: #ef4444; }

/* Status Tabs */
.status-tab-group {
  display: flex;
  align-items: center;
  gap: 4px;
  background: #f1f5f9;
  padding: 4px;
  border-radius: 10px;
}

.status-tab-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: #64748b;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}

.status-tab-btn:hover { color: #0f172a; }

.status-tab-btn.active {
  background: #ffffff;
  color: #0152cc;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

.status-tab-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.tab-count-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(100, 116, 139, 0.12);
  color: inherit;
}

.controls-right {
  display: flex;
  align-items: center;
  gap: 12px;
}

.sort-selector-wrapper {
  display: flex;
  align-items: center;
  gap: 6px;
}

.sort-label {
  font-size: 12px;
  font-weight: 600;
  color: #64748b;
}

.sort-select {
  padding: 7px 12px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #334155;
  font-size: 12.5px;
  font-weight: 600;
  outline: none;
  cursor: pointer;
}

.sort-select:focus { border-color: #0152cc; }

.view-mode-toggle {
  display: flex;
  align-items: center;
  gap: 2px;
  background: #f1f5f9;
  padding: 3px;
  border-radius: 8px;
}

.view-mode-btn {
  width: 32px;
  height: 32px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: #64748b;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s;
}

.view-mode-btn:hover { color: #0f172a; }

.view-mode-btn.active {
  background: #ffffff;
  color: #0152cc;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
}

/* Active Filter Banner */
.active-filter-banner {
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  border-radius: 12px;
  padding: 10px 18px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
  font-size: 13px;
  color: #1e40af;
}

.btn-clear-all-filters {
  background: none;
  border: none;
  color: #0152cc;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  padding: 4px 8px;
  border-radius: 6px;
}

.btn-clear-all-filters:hover { background: #dbeafe; }

/* Empty & Loading */
.creative-loading-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 60px 20px;
  color: #64748b;
}

.spinner {
  width: 32px;
  height: 32px;
  border: 3px solid #e2e8f0;
  border-top-color: #0152cc;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
  margin-bottom: 12px;
}

.empty-state-card {
  background: #ffffff;
  border: 1px dashed #cbd5e1;
  border-radius: 18px;
  padding: 60px 24px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.empty-icon-circle {
  width: 72px;
  height: 72px;
  border-radius: 20px;
  background: #f1f5f9;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 8px;
}

.empty-title {
  font-size: 18px;
  font-weight: 700;
  color: #1e293b;
  margin: 0;
}

.empty-subtext {
  font-size: 13.5px;
  color: #64748b;
  max-width: 420px;
  margin: 0;
}

.btn-reset-filters {
  padding: 9px 18px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #0152cc;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-reset-filters:hover {
  background: #eff6ff;
  border-color: #bfdbfe;
}

/* =========================================================
   VIEW 1: GALLERY GRID CARDS
   ========================================================= */
.projects-cards-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 20px;
}

.creative-project-card {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 16px;
  padding: 20px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.015);
  cursor: pointer;
  transition: all 0.22s cubic-bezier(0.16, 1, 0.3, 1);
}

.creative-project-card:hover {
  transform: translateY(-4px);
  box-shadow: 0 12px 28px -6px rgba(15, 23, 42, 0.08);
  border-color: #cbd5e1;
}

.card-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 14px;
}

.badges-cluster {
  display: flex;
  align-items: center;
  gap: 8px;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
}

.status-pill.progress { background: #eff6ff; color: #1d4ed8; }
.status-pill.approved { background: #faf5ff; color: #7e22ce; }
.status-pill.completed { background: #ecfdf5; color: #047857; }
.status-pill.planning { background: #fffbeb; color: #b45309; }
.status-pill.pending { background: #fffbeb; color: #b45309; }

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.client-approved-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 999px;
  background: #ecfdf5;
  color: #059669;
  border: 1px solid #a7f3d0;
}

.card-top-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.icon-action-btn {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: #94a3b8;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s ease;
}

.icon-action-btn.view:hover { background: #eff6ff; color: #0152cc; border-color: #bfdbfe; }
.icon-action-btn.edit:hover { background: #f8fafc; color: #0f172a; border-color: #e2e8f0; }
.icon-action-btn.delete:hover { background: #fef2f2; color: #ef4444; border-color: #fecaca; }

.card-title-group {
  margin-bottom: 14px;
}

.client-tag {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 700;
  color: #0152cc;
  margin-bottom: 4px;
  text-transform: uppercase;
  letter-spacing: 0.3px;
}

.project-title {
  font-size: 17px;
  font-weight: 800;
  color: #0f172a;
  margin: 0 0 6px;
  line-height: 1.3;
}

.project-description {
  font-size: 12.5px;
  color: #64748b;
  margin: 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  line-height: 1.45;
}

/* Team Assignment */
.team-assignment-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  background: #f8fafc;
  padding: 8px 10px;
  border-radius: 10px;
  margin-bottom: 14px;
}

.assignment-chip {
  display: flex;
  align-items: center;
  gap: 8px;
}

.chip-avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 800;
  color: #ffffff;
  flex-shrink: 0;
}

.chip-avatar.lead { background: linear-gradient(135deg, #0152cc 0%, #1e40af 100%); }
.chip-avatar.designer { background: linear-gradient(135deg, #0284c7 0%, #0369a1 100%); }

.chip-names {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.role-caption {
  font-size: 9.5px;
  font-weight: 700;
  color: #94a3b8;
  text-transform: uppercase;
}

.name-text {
  font-size: 11.5px;
  font-weight: 700;
  color: #0f172a;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Progress */
.card-progress-section {
  margin-bottom: 14px;
}

.progress-labels {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12px;
  margin-bottom: 6px;
}

.progress-title {
  color: #64748b;
  font-weight: 600;
}

.progress-percent {
  font-weight: 800;
}

.progress-track {
  height: 6px;
  background: #f1f5f9;
  border-radius: 999px;
  overflow: hidden;
}

.progress-bar-fill {
  height: 100%;
  border-radius: 999px;
  transition: width 0.4s ease;
}

/* Timeline Footer */
.card-timeline-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-top: 1px solid #f1f5f9;
  padding-top: 12px;
  font-size: 12px;
  color: #64748b;
}

.timeline-date {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.files-count-badge {
  font-weight: 600;
  color: #475569;
}

/* Placeholder */
.create-placeholder-card {
  border: 2px dashed #cbd5e1;
  border-radius: 16px;
  padding: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.2s ease;
  min-height: 260px;
}

.create-placeholder-card:hover {
  background: #ffffff;
  border-color: #0152cc;
  box-shadow: 0 8px 24px -6px rgba(1, 82, 204, 0.08);
}

.placeholder-inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 8px;
}

.placeholder-icon-circle {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: #eff6ff;
  color: #0152cc;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 4px;
}

.placeholder-heading {
  font-size: 16px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}

.placeholder-sub {
  font-size: 12.5px;
  color: #64748b;
  max-width: 220px;
  margin: 0;
}

/* =========================================================
   VIEW 2: DATA TABLE LIST
   ========================================================= */
.creative-table-card {
  background: #ffffff;
  border-radius: 16px;
  border: 1px solid #eef2f6;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.015);
  overflow: hidden;
}

.table-responsive {
  width: 100%;
  overflow-x: auto;
}

.creative-table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}

.creative-table th {
  padding: 14px 20px;
  background: #f8fafc;
  color: #64748b;
  font-size: 11.5px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  border-bottom: 1px solid #e2e8f0;
}

.creative-table td {
  padding: 14px 20px;
  font-size: 13px;
  vertical-align: middle;
  border-bottom: 1px solid #f1f5f9;
}

.creative-table-row {
  cursor: pointer;
  transition: background 0.15s ease;
}

.creative-table-row:hover { background: #f8fafc; }

.table-project-meta {
  display: flex;
  flex-direction: column;
}

.project-table-title {
  font-weight: 800;
  color: #0f172a;
}

.project-table-client {
  font-size: 12px;
  color: #0152cc;
  font-weight: 700;
}

.table-team-chip {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
  color: #1e293b;
}

.table-progress-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 130px;
}

.table-progress-track {
  flex: 1;
  height: 6px;
  background: #f1f5f9;
  border-radius: 999px;
  overflow: hidden;
}

.table-progress-fill {
  height: 100%;
  border-radius: 999px;
}

.table-progress-val {
  font-size: 12px;
  font-weight: 800;
  color: #0f172a;
}

.table-date-text {
  font-size: 12.5px;
  color: #64748b;
}

.table-actions-row {
  display: flex;
  align-items: center;
  gap: 4px;
}

.tbl-act-btn {
  width: 30px;
  height: 30px;
  border-radius: 6px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s ease;
}

.tbl-act-btn.view:hover { background: #eff6ff; color: #0152cc; border-color: #bfdbfe; }
.tbl-act-btn.edit:hover { background: #f8fafc; color: #0f172a; }
.tbl-act-btn.delete:hover { background: #fef2f2; color: #ef4444; border-color: #fecaca; }

/* =========================================================
   VIEW 3: KANBAN WORKFLOW BOARD
   ========================================================= */
.kanban-workflow-board {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
}

.kanban-column {
  background: #f8fafc;
  border-radius: 14px;
  border: 1px solid #eef2f6;
  padding: 14px;
  display: flex;
  flex-direction: column;
}

.kanban-col-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-bottom: 12px;
  margin-bottom: 12px;
  border-top: 3px solid transparent;
  padding-top: 4px;
}

.kanban-head-left {
  display: flex;
  align-items: center;
  gap: 8px;
}

.kanban-col-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.kanban-col-title {
  font-size: 13.5px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}

.kanban-col-count {
  font-size: 11px;
  font-weight: 800;
  padding: 2px 7px;
  border-radius: 999px;
  background: #e2e8f0;
  color: #475569;
}

.kanban-cards-stack {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.kanban-project-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 14px;
  cursor: pointer;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
  transition: all 0.18s ease;
}

.kanban-project-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 16px rgba(15, 23, 42, 0.06);
  border-color: #cbd5e1;
}

.kanban-client-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}

.kanban-client-tag {
  font-size: 10.5px;
  font-weight: 700;
  text-transform: uppercase;
  color: #0152cc;
}

.client-check {
  font-size: 10.5px;
  font-weight: 800;
  color: #059669;
}

.kanban-project-title {
  font-size: 14px;
  font-weight: 800;
  color: #0f172a;
  margin: 0 0 12px;
}

.kanban-team-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.mini-avatar-stack {
  display: flex;
  align-items: center;
}

.mini-avatar {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: #0152cc;
  color: #ffffff;
  font-size: 9.5px;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1.5px solid #ffffff;
}

.mini-avatar.des {
  background: #0284c7;
  margin-left: -6px;
}

.kanban-progress-pill {
  font-size: 11.5px;
  font-weight: 800;
}

.kanban-empty-col {
  text-align: center;
  padding: 30px 10px;
  color: #94a3b8;
  font-size: 12px;
  border: 1px dashed #cbd5e1;
  border-radius: 10px;
}

/* =========================================================
   CREATIVE MODAL STYLES
   ========================================================= */
.creative-modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.6);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1050;
  padding: 16px;
}

.creative-modal-card {
  background: #ffffff;
  border-radius: 18px;
  width: 580px;
  max-width: 100%;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 25px 60px -15px rgba(0, 0, 0, 0.25);
  animation: modalPop 0.22s ease;
}

.creative-modal-card.lg {
  width: 720px;
}

@keyframes modalPop {
  from { opacity: 0; transform: scale(0.96) translateY(8px); }
  to { opacity: 1; transform: scale(1) translateY(0); }
}

.modal-top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 24px 16px;
  border-bottom: 1px solid #f1f5f9;
}

.modal-badge-group {
  display: flex;
  align-items: center;
  gap: 8px;
}

.btn-close-modal {
  background: transparent;
  border: none;
  font-size: 16px;
  color: #94a3b8;
  cursor: pointer;
  line-height: 1;
  padding: 4px;
}

.btn-close-modal:hover { color: #0f172a; }

.modal-form-title {
  font-size: 17px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}

.modal-form-sub {
  font-size: 12.5px;
  color: #64748b;
  margin: 2px 0 0;
}

.modal-body-content {
  padding: 22px 24px;
  overflow-y: auto;
}

.modal-form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.form-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.form-item.full-span {
  grid-column: span 2;
}

.item-label {
  font-size: 12px;
  font-weight: 700;
  color: #334155;
}

.creative-input {
  width: 100%;
  padding: 9px 12px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  font-size: 13px;
  color: #0f172a;
  outline: none;
  font-family: inherit;
  transition: all 0.18s ease;
  box-sizing: border-box;
}

.creative-input:focus {
  border-color: #0152cc;
  background: #ffffff;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.1);
}

.upload-dropzone-box {
  border: 2px dashed #cbd5e1;
  border-radius: 12px;
  padding: 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  background: #f8fafc;
  transition: all 0.18s ease;
  text-align: center;
  gap: 6px;
}

.upload-dropzone-box:hover {
  background: #ffffff;
  border-color: #0152cc;
}

.upload-drop-text {
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
}

.upload-drop-hint {
  font-size: 11.5px;
  color: #64748b;
}

.uploaded-files-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}

.file-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  border-radius: 6px;
  padding: 4px 10px;
  font-size: 12px;
  font-weight: 600;
  color: #1d4ed8;
}

.file-del-btn {
  background: none;
  border: none;
  color: #ef4444;
  cursor: pointer;
  font-size: 12px;
}

.modal-footer-bar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  padding: 16px 24px 20px;
  border-top: 1px solid #f1f5f9;
}

.btn-modal-secondary {
  padding: 9px 16px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  font-size: 13px;
  font-weight: 700;
  color: #64748b;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-modal-secondary:hover {
  background: #f8fafc;
  color: #0f172a;
}

/* Detail Modal Specifics */
.detail-header-block {
  margin-bottom: 20px;
}

.detail-client-tag {
  font-size: 12px;
  font-weight: 800;
  color: #0152cc;
  text-transform: uppercase;
}

.detail-project-title {
  font-size: 22px;
  font-weight: 800;
  color: #0f172a;
  margin: 4px 0 6px;
}

.detail-project-desc {
  font-size: 13.5px;
  color: #64748b;
  margin: 0;
  line-height: 1.5;
}

.detail-meta-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
  margin-bottom: 24px;
}

.detail-box {
  background: #f8fafc;
  border: 1px solid #f1f5f9;
  border-radius: 10px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.box-label {
  font-size: 11px;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
}

.box-val {
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
}

.box-val.highlight { color: #0152cc; }

.detail-section {
  margin-bottom: 24px;
}

.section-heading {
  font-size: 14px;
  font-weight: 800;
  color: #0f172a;
  margin: 0 0 12px;
}

.detail-files-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}

.detail-file-tile {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 10px 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.detail-file-tile:hover {
  background: #ffffff;
  border-color: #0152cc;
}

.tile-icon { font-size: 18px; }
.tile-name {
  font-size: 12.5px;
  font-weight: 700;
  color: #0f172a;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
}
.tile-ext {
  font-size: 11px;
  font-weight: 700;
  color: #0152cc;
}

.project-assets-table-wrap {
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  overflow: hidden;
}

.creative-table.mini th {
  padding: 10px 14px;
  font-size: 11px;
}

.creative-table.mini td {
  padding: 10px 14px;
  font-size: 12px;
}

.asset-table-name {
  font-weight: 700;
  color: #0f172a;
}

.btn-inspect-small {
  padding: 4px 8px;
  border-radius: 6px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #0152cc;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}

.btn-inspect-small:hover { background: #eff6ff; }
.mini-loading, .no-assets-hint {
  padding: 16px;
  text-align: center;
  color: #64748b;
  font-size: 12.5px;
  background: #f8fafc;
  border-radius: 10px;
}

/* Responsive */
@media (max-width: 1200px) {
  .projects-cards-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  .kanban-workflow-board {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 992px) {
  .metrics-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  .detail-meta-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  .detail-files-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .creative-projects-container {
    padding: 20px 16px;
  }
  .hero-header-card {
    padding: 20px;
  }
  .metrics-grid {
    grid-template-columns: 1fr;
  }
  .projects-cards-grid {
    grid-template-columns: 1fr;
  }
  .kanban-workflow-board {
    grid-template-columns: 1fr;
  }
  .controls-card {
    flex-direction: column;
    align-items: stretch;
  }
  .controls-left, .controls-right {
    width: 100%;
    justify-content: space-between;
  }
  .search-field-wrapper {
    max-width: 100%;
  }
}
</style>