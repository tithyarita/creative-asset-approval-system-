<script setup>
import { onMounted, ref, computed, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { useAdminStore } from '../../stores/admin'
import { useAuthStore } from '../../stores/auth'
import { supabase } from '../../lib/supabase'

const router = useRouter()

const adminStore = useAdminStore()
const authStore = useAuthStore()

const metrics = computed(() => [
  { title: 'Total Users', value: adminStore.stats.activeUsers.toLocaleString(), change: '+12%', isPositive: true, icon: 'users' },
  { title: 'Total Projects', value: adminStore.stats.totalProjects.toLocaleString(), change: '+8%', isPositive: true, icon: 'projects' },
  { title: 'Pending Approvals', value: adminStore.stats.pendingApprovals.toLocaleString(), change: '-2%', isPositive: false, icon: 'pending' },
  { title: 'Assets Approved', value: adminStore.stats.assetsApproved.toLocaleString(), change: '+24%', isPositive: true, icon: 'approved' }
])

// ── Pending Assets from Supabase ───────────────────────────────────
const pendingAssets = ref([])
const pendingLoading = ref(false)

// ── Upload Asset Modal ─────────────────────────────────────────────
const showUploadAssetModal = ref(false)
const uploadAssetLoading = ref(false)
const uploadAssetForm = ref({
  asset_name: '',
  project_id: '',
})
const uploadAssetFile = ref(null)
const uploadAssetCoverFile = ref(null)
const uploadProjects = ref([])

async function fetchPendingAssets() {
  pendingLoading.value = true
  try {
    const { data, error } = await supabase
      .from('assets')
      .select('*, users!assets_uploaded_by_fkey(name, role, avatar_url), projects!assets_project_id_fkey(project_name)')
      .in('status', ['Pending', 'Draft', 'Revision'])
      .order('created_at', { ascending: false })
      .limit(10)
    if (error) throw error

    pendingAssets.value = (data || []).map(a => ({
      id: a.asset_id,
      asset_id: a.asset_id,
      fileName: a.asset_name,
      file_name: a.file_name,
      file_path: a.file_path,
      file_type: a.file_type,
      file_size: a.file_size,
      project: a.projects?.project_name || 'Unknown Project',
      project_id: a.project_id,
      uploader: a.users?.name || 'Unknown',
      uploaderInitials: getInitials(a.users?.name || 'U'),
      uploaderAvatar: a.users?.avatar_url || null,
      role: a.users?.role || 'User',
      cover_url: a.cover_url,
      status: a.status || 'Pending',
      submitted: formatRelativeTime(a.created_at),
      created_at: a.created_at,
    }))
  } catch (err) {
    console.error('fetchPendingAssets error', err)
  } finally {
    pendingLoading.value = false
  }
}

function getInitials(name) {
  if (!name) return 'U'
  return name.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase()
}

function formatRelativeTime(dateStr) {
  if (!dateStr) return 'N/A'
  const d = new Date(dateStr)
  const now = new Date()
  const diffMs = now - d
  const mins = Math.floor(diffMs / 60000)
  const hours = Math.floor(diffMs / 3600000)
  const days = Math.floor(diffMs / 86400000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  if (hours < 24) return `${hours}h ago`
  if (days < 7) return `${days}d ago`
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function formatFileSize(bytes) {
  if (!bytes) return 'N/A'
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

function getFileTypeLabel(fileType) {
  if (!fileType) return 'File'
  if (fileType.startsWith('image/')) return 'Image'
  if (fileType.startsWith('video/')) return 'Video'
  if (fileType.startsWith('audio/')) return 'Audio'
  if (fileType.includes('pdf')) return 'Document'
  if (fileType.includes('zip') || fileType.includes('rar')) return 'Archive'
  if (fileType.includes('photoshop') || fileType.includes('psd')) return 'Design'
  if (fileType.includes('illustrator') || fileType.includes('ai')) return 'Design'
  if (fileType.includes('sketch')) return 'Design'
  return 'File'
}

function handleUploadAssetFileChange(e) {
  const f = e.target.files && e.target.files[0]
  if (!f) return
  uploadAssetFile.value = f
}

function handleUploadAssetCoverChange(e) {
  const f = e.target.files && e.target.files[0]
  if (!f) return
  uploadAssetCoverFile.value = f
}

async function fetchProjectsForUpload() {
  try {
    const { data, error } = await supabase
      .from('projects')
      .select('project_id, project_name')
      .order('project_name', { ascending: true })
    if (error) throw error
    uploadProjects.value = data || []
  } catch (err) {
    console.error('fetchProjectsForUpload error', err)
  }
}

function openUploadAssetModal() {
  uploadAssetForm.value = { asset_name: '', project_id: '' }
  uploadAssetFile.value = null
  uploadAssetCoverFile.value = null
  showUploadAssetModal.value = true
  fetchProjectsForUpload()
}

async function uploadAssetFromDashboard() {
  if (!uploadAssetForm.value.asset_name.trim() || !uploadAssetFile.value || !uploadAssetForm.value.project_id) {
    alert('Please fill in all required fields (Asset Name, Project, and file).')
    return
  }

  uploadAssetLoading.value = true
  try {
    const { data: existingAsset, error: checkError } = await supabase
      .from('assets')
      .select('asset_id')
      .eq('project_id', uploadAssetForm.value.project_id)
      .eq('asset_name', uploadAssetForm.value.asset_name.trim())
      .maybeSingle()
    if (checkError && checkError.code !== 'PGRST116') throw checkError
    if (existingAsset) {
      alert('An asset with this name already exists in the selected project. Please use a different name.')
      uploadAssetLoading.value = false
      return
    }

    const file = uploadAssetFile.value
    const timestamp = Date.now()
    const storagePath = `assets/files/${timestamp}-${file.name}`

    const { data: storageData, error: storageError } = await supabase.storage
      .from('assets')
      .upload(storagePath, file, {
        contentType: file.type || 'application/octet-stream',
        upsert: false,
      })
    if (storageError) throw storageError

    const filePath = storageData.path

    let coverPath = null
    if (uploadAssetCoverFile.value) {
      const coverStoragePath = `assets/covers/${Date.now()}-${uploadAssetCoverFile.value.name}`
      const { data: coverData, error: coverError } = await supabase.storage
        .from('assets')
        .upload(coverStoragePath, uploadAssetCoverFile.value, {
          contentType: uploadAssetCoverFile.value.type || 'image/jpeg',
          upsert: false,
        })
      if (!coverError) {
        coverPath = coverData.path
      }
    }

    const userId = authStore.user?.id
    if (!userId) throw new Error('User not authenticated')

    const { data: assetData, error: assetError } = await supabase
      .from('assets')
      .insert({
        asset_name: uploadAssetForm.value.asset_name.trim(),
        project_id: uploadAssetForm.value.project_id,
        uploaded_by: userId,
        file_name: file.name,
        file_path: filePath,
        file_type: file.type || 'application/octet-stream',
        file_size: file.size,
        current_version: 1,
        status: 'Pending',
        cover_url: coverPath,
      })
      .select()
      .single()
    if (assetError) throw assetError

    const { error: versionError } = await supabase
      .from('asset_versions')
      .insert({
        asset_id: assetData.asset_id,
        version_number: 1,
        uploaded_by: userId,
        file_name: file.name,
        file_path: filePath,
        file_type: file.type || 'application/octet-stream',
        file_size: file.size,
      })
    if (versionError) throw versionError

    showUploadAssetModal.value = false
    await Promise.all([
      fetchPendingAssets(),
      adminStore.fetchStats(),
    ])
  } catch (err) {
    console.error('uploadAssetFromDashboard error', err)
    alert('Failed to upload asset: ' + (err.message || err))
  } finally {
    uploadAssetLoading.value = false
  }
}

function getTypeIcon(type) {
  const map = {
    Image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15L16 10L5 21"/>',
    Document: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
    Design: '<path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
    Video: '<polygon points="23 7 16 12 23 17 23 7" stroke="currentColor" stroke-width="1.5" fill="none"/><rect x="1" y="5" width="15" height="14" rx="2" stroke="currentColor" stroke-width="1.5" fill="none"/>',
    Audio: '<path d="M9 18V5l12-2v13" stroke="currentColor" stroke-width="1.5" fill="none"/><circle cx="6" cy="18" r="3" stroke="currentColor" stroke-width="1.5" fill="none"/><circle cx="18" cy="16" r="3" stroke="currentColor" stroke-width="1.5" fill="none"/>',
    Archive: '<path d="M21 8v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M3 8V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M10 12h4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  }
  return map[type] || map.File || '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>'
}

function getPublicUrl(storagePath) {
  if (!storagePath) return ''
  if (storagePath.startsWith('http://') || storagePath.startsWith('https://')) return storagePath
  const { data } = supabase.storage.from('assets').getPublicUrl(storagePath)
  return data?.publicUrl || storagePath
}

function isImage(fileType) {
  return fileType && fileType.startsWith('image/')
}

async function updateAssetStatus(asset, newStatus) {
  try {
    const userId = authStore.user?.id
    const updateData = { status: newStatus }
    if (newStatus === 'Approved' && userId) {
      updateData.approved_by = userId
    }
    const { error } = await supabase
      .from('assets')
      .update(updateData)
      .eq('asset_id', asset.asset_id)
    if (error) throw error
    await fetchPendingAssets()
    await adminStore.fetchStats()
  } catch (err) {
    console.error('updateAssetStatus error', err)
    alert('Failed to update status: ' + (err.message || err))
  }
}

// ── Asset Activity (last 7 days) ───────────────────────────────────
const assetActivity = ref([])
const assetActivityLoading = ref(false)

async function fetchAssetActivity() {
  assetActivityLoading.value = true
  try {
    const now = new Date()
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    const dayMap = {}
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now)
      d.setDate(d.getDate() - i)
      const dateKey = d.toISOString().split('T')[0]
      const dayName = dayNames[d.getDay()]
      dayMap[dateKey] = { name: dayName, count: 0, date: dateKey }
    }

    const startDate = new Date(now)
    startDate.setDate(startDate.getDate() - 6)
    startDate.setHours(0, 0, 0, 0)

    const endDate = new Date(now)
    endDate.setHours(23, 59, 59, 999)

    const { data, error } = await supabase
      .from('audit_logs')
      .select('created_at')
      .gte('created_at', startDate.toISOString())
      .lte('created_at', endDate.toISOString())
      .in('table_name', ['assets', 'asset_versions'])

    if (!error && data) {
      data.forEach(log => {
        const dateKey = new Date(log.created_at).toISOString().split('T')[0]
        if (dayMap[dateKey]) {
          dayMap[dateKey].count++
        }
      })
    }

    const counts = Object.values(dayMap).map(d => d.count)
    const maxCount = Math.max(...counts, 1)

    assetActivity.value = Object.values(dayMap).map(d => ({
      ...d,
      heightPercent: Math.max(5, Math.round((d.count / maxCount) * 100)),
      isToday: d.date === now.toISOString().split('T')[0],
    }))
  } catch (err) {
    console.error('fetchAssetActivity error', err)
    assetActivity.value = []
  }
  assetActivityLoading.value = false
}

// ── Recent Projects from Supabase ──────────────────────────────────
const recentProjects = ref([])
const projectsLoading = ref(false)

async function fetchRecentProjects() {
  projectsLoading.value = true
  try {
    const { data, error } = await supabase
      .from('projects')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(5)
    if (error) throw error

    const { data: usersData } = await supabase
      .from('users')
      .select('name, role, avatar_url')
    const userMap = {}
    if (usersData) {
      usersData.forEach(u => {
        userMap[u.name] = u
      })
    }

    recentProjects.value = (data || []).map(p => {
      const statusClass = getProjectStatusClass(p.status)
      const teamMembers = []
      if (p.manager_lead_name && p.manager_lead_name !== 'Unassigned') {
        const userInfo = userMap[p.manager_lead_name]
        teamMembers.push({
          name: p.manager_lead_name,
          role: userInfo?.role || 'Manager',
          initials: getInitials(p.manager_lead_name),
          avatar_url: userInfo?.avatar_url || null,
        })
      }
      if (p.designer_name && p.designer_name !== 'Not assigned' && p.designer_name !== p.manager_lead_name) {
        const userInfo = userMap[p.designer_name]
        teamMembers.push({
          name: p.designer_name,
          role: userInfo?.role || 'Designer',
          initials: getInitials(p.designer_name),
          avatar_url: userInfo?.avatar_url || null,
        })
      }

      return {
        id: p.project_id || p.id,
        project_id: p.project_id,
        name: p.project_name || '',
        client: p.client_name || '',
        status: p.status || 'Planning',
        statusClass: statusClass,
        barColor: getProjectStatusColor(p.status),
        manager: p.manager_lead_name || 'Unassigned',
        designer: p.designer_name || '',
        teamMembers: teamMembers,
        teamCount: teamMembers.length || 1,
        dueDate: 'No Due Date',
        startDate: p.start_date || null,
        assets: '—',
        progress: p.status === 'Completed' ? 100 : p.status === 'Planning' ? 15 : 50,
      }
    })
  } catch (err) {
    console.error('fetchRecentProjects error', err)
  } finally {
    projectsLoading.value = false
  }
}

function getProjectStatusClass(status) {
  const map = {
    'Planning': 'planning',
    'In Progress': 'progress',
    'Review Required': 'review',
    'Urgent Attention': 'urgent',
    'Completed': 'completed',
    'On Hold': 'planning',
  }
  return map[status] || 'planning'
}

function getProjectStatusColor(status) {
  const map = {
    'Planning': '#475569',
    'In Progress': '#0152cc',
    'Completed': '#10b981',
  }
  return map[status] || '#475569'
}

function formatProjectDate(dateStr) {
  if (!dateStr) return 'No Due Date'
  return new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

const teamAvatarColors = ['#4f46e5', '#0891b2', '#7c3aed', '#dc2626', '#16a34a']

// ── Create New Project Modal (same as ProjectView) ────────────────
const showCreateModal = ref(false)
const creativeLeadsList = ref([])
const designersList = ref([])
const createLoading = ref(false)
const projectFiles = ref([])
const projectFilePreviews = ref([])

const newProject = ref({
  project_name: '',
  client_name: '',
  description: '',
  manager_lead_name: '',
  designer_name: '',
  status: 'Pending',
  start_date: '',
})

async function fetchUsersForModal() {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('name, email, role, user_id')
      .order('name', { ascending: true })
    if (error) throw error
    creativeLeadsList.value = (data || []).filter(u => u.role === 'Creative Lead')
    designersList.value = (data || []).filter(u => u.role === 'Designer')
  } catch (err) {
    console.error('fetchUsersForModal error', err)
  }
}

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

function removeNewCreateFile(index) {
  projectFiles.value.splice(index, 1)
  projectFilePreviews.value.splice(index, 1)
}

function openCreateModal() {
  newProject.value = {
    project_name: '', client_name: '', description: '',
    manager_lead_name: '', designer_name: '',
    status: 'Pending', start_date: '',
  }
  projectFiles.value = []
  projectFilePreviews.value = []
  showCreateModal.value = true
  fetchUsersForModal()
}

async function createProject() {
  if (!newProject.value.project_name.trim()) return
  createLoading.value = true
  try {
    let creativeLeadId = null
    if (newProject.value.manager_lead_name) {
      const { data: leadUser } = await supabase
        .from('users')
        .select('user_id')
        .eq('name', newProject.value.manager_lead_name)
        .single()
      if (leadUser) {
        creativeLeadId = leadUser.user_id
      }
    }

    const payload = {
      project_name: newProject.value.project_name,
      client_name: newProject.value.client_name || 'Internal Client',
      description: newProject.value.description || null,
      manager_lead_name: newProject.value.manager_lead_name || null,
      creative_lead_id: creativeLeadId,
      designer_name: newProject.value.designer_name || null,
      status: newProject.value.status || 'Pending',
      start_date: newProject.value.start_date || null,
    }

    // Insert the project and get back the id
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
    await Promise.all([
      adminStore.fetchStats(),
      fetchRecentProjects(),
      fetchProjectStatus(),
    ])
  } catch (err) {
    console.error('createProject error', err)
    alert('Failed to create project: ' + (err.message || err))
  } finally {
    createLoading.value = false
  }
}

// ── Project Status (from Supabase) ─────────────────────────────────
const projectStatus = ref({
  inProgress: 0,
  completed: 0,
  onHold: 0,
  total: 0,
  inProgressPct: 0,
  completedPct: 0,
  onHoldPct: 0,
})
const projectStatusLoading = ref(false)

async function fetchProjectStatus() {
  projectStatusLoading.value = true
  try {
    const { data, error } = await supabase
      .from('projects')
      .select('status')
    if (error) throw error

    const statuses = data || []
    const total = statuses.length
    let inProgress = 0
    let completed = 0
    let onHold = 0

    statuses.forEach(p => {
      const s = (p.status || '').trim()
      if (s === 'Completed') completed++
      else if (s === 'On Hold') onHold++
      else inProgress++
    })

    projectStatus.value = {
      total,
      inProgress,
      completed,
      onHold,
      inProgressPct: total > 0 ? Math.round((inProgress / total) * 100) : 0,
      completedPct: total > 0 ? Math.round((completed / total) * 100) : 0,
      onHoldPct: total > 0 ? Math.round((onHold / total) * 100) : 0,
    }
  } catch (err) {
    console.error('fetchProjectStatus error', err)
  }
  projectStatusLoading.value = false
}

let realtimeSubscription = null

onMounted(() => {
  adminStore.fetchStats()
  adminStore.fetchRecentActivity()
  fetchPendingAssets()
  fetchRecentProjects()
  fetchAssetActivity()
  fetchProjectStatus()
  fetchProjectsForUpload()

  // Realtime updates for Dashboard stats and activities
  realtimeSubscription = supabase
    .channel('dashboard-changes')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => {
      adminStore.fetchStats()
      fetchRecentProjects()
      fetchProjectStatus()
      fetchProjectsForUpload()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'assets' }, () => {
      adminStore.fetchStats()
      fetchPendingAssets()
      fetchAssetActivity()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'audit_logs' }, () => {
      adminStore.fetchRecentActivity()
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
    <div class="dashboard-container">

      <div class="dashboard-header">
        <div>
          <h1 class="main-title">Dashboard Overview</h1>
          <p class="sub-title">Welcome back. Here's what's happening with your creative assets today.</p>
        </div>
        <div class="action-buttons">
          <button class="btn btn-secondary" @click="openCreateModal">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
            New Project
          </button>
          <button class="btn btn-primary" @click="openUploadAssetModal">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg>
            Upload Asset
          </button>
        </div>
      </div>

      <div class="metrics-grid">
        <div v-for="card in metrics" :key="card.title" class="metric-card">
          <div class="metric-top">
            <span class="metric-title">{{ card.title }}</span>
            <span class="metric-badge" :class="{ negative: !card.isPositive }">
              {{ card.isPositive ? '↗' : '↘' }} {{ card.change }}
            </span>
          </div>
          <div class="metric-value">{{ card.value }}</div>
        </div>
      </div>

      <div class="workspace-layout">

        <div class="main-column">

          <div class="content-card">
            <div class="card-header-inline">
              <h3 class="card-title-text">Asset Activity</h3>
              <select class="selector-dropdown">
                <option>Last 7 Days</option>
              </select>
            </div>
            <div v-if="assetActivityLoading" class="chart-loading">
              <p>Loading activity data...</p>
            </div>
            <div v-else class="chart-container-mock">
              <div v-for="day in assetActivity" :key="day.date" class="bar-col">
                <span class="bar-count-label">{{ day.count }}</span>
                <div
                  class="bar-fill"
                  :class="{ highlighted: day.isToday }"
                  :style="{ height: day.heightPercent + '%' }"
                  :title="day.count + ' activities'"
                ></div>
                <span>{{ day.name }}</span>
              </div>
            </div>
          </div>

          <div class="content-card pending-table-card">
            <div class="card-header-inline">
              <h3 class="card-title-text">Pending Approvals</h3>
              <a href="#" class="view-all-link">View All</a>
            </div>
            <div v-if="pendingLoading" class="pending-loading">
              <p>Loading pending assets...</p>
            </div>
            <div v-else-if="pendingAssets.length === 0" class="pending-empty">
              <p>No pending assets awaiting review.</p>
            </div>
            <div v-else class="responsive-table-wrapper">
              <table class="approvals-table">
                <thead>
                  <tr>
                    <th>Asset</th>
                    <th>Size</th>
                    <th>Uploader</th>
                    <th>Submitted</th>
                    <th>Status</th>
                    <th class="actions-col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in pendingAssets" :key="item.id" class="pending-row">
                    <td>
                      <div class="approval-asset-cell">
                        <img
                          v-if="item.cover_url"
                          :src="getPublicUrl(item.cover_url)"
                          class="item-thumb-sm"
                          alt="cover"
                        />
                        <img
                          v-else-if="isImage(item.file_type)"
                          :src="getPublicUrl(item.file_path)"
                          class="item-thumb-sm"
                          alt="preview"
                        />
                        <div v-else class="item-thumb-sm file-thumb-placeholder">
                          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#94a3b8" stroke-width="1.5">
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>
                          </svg>
                        </div>
                        <div class="approval-asset-meta">
                          <span class="filename-text-sm">{{ item.fileName }}</span>
                          <span class="project-text">{{ item.project }}</span>
                        </div>
                      </div>
                    </td>
                    <td class="size-cell">{{ formatFileSize(item.file_size) }}</td>
                    <td>
                      <div class="uploader-cell">
                        <div v-if="item.uploaderAvatar" class="uploader-avatar" style="overflow:hidden;background:transparent">
                          <img :src="item.uploaderAvatar" :alt="item.uploader" class="uploader-avatar-img" />
                        </div>
                        <div v-else class="uploader-avatar">{{ item.uploaderInitials }}</div>
                        <div class="uploader-info">
                          <span class="uploader-name">{{ item.uploader }}</span>
                          <span class="uploader-role">{{ item.role }}</span>
                        </div>
                      </div>
                    </td>
                    <td class="time-cell">{{ item.submitted }}</td>
                    <td>
                      <span class="status-badge-sm" :class="item.status.toLowerCase()">
                        {{ item.status }}
                      </span>
                    </td>
                    <td>
                      <div class="action-cell">
                        <button class="action-btn-sm reject-btn" title="Reject" @click="updateAssetStatus(item, 'Revision')">
                          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18"/><path d="M6 6l12 12"/></svg>
                        </button>
                        <button class="action-btn-sm approve-btn" title="Approve" @click="updateAssetStatus(item, 'Approved')">
                          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6L9 17l-5-5"/></svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

        </div>

        <div class="side-column">

          <div class="content-card">
            <h3 class="card-title-text">Project Status</h3>
            <div v-if="projectStatusLoading" class="chart-loading">
              <p>Loading...</p>
            </div>
            <div v-else class="radial-chart-wrapper">
              <div class="circle-chart" :style="{ background: 'conic-gradient(#0152cc 0% ' + projectStatus.inProgressPct + '%, #10b981 ' + projectStatus.inProgressPct + '% ' + (projectStatus.inProgressPct + projectStatus.completedPct) + '%, #f59e0b ' + (projectStatus.inProgressPct + projectStatus.completedPct) + '% 100%)' }">
                <div class="circle-inner">
                  <span class="inner-num">{{ projectStatus.total }}</span>
                  <span class="inner-lbl">Total</span>
                </div>
              </div>
              <div class="chart-legend-list">
                <div class="legend-item"><span class="dot blue"></span> In Progress <span class="val">{{ projectStatus.inProgressPct }}%</span></div>
                <div class="legend-item"><span class="dot green"></span> Completed <span class="val">{{ projectStatus.completedPct }}%</span></div>
                <div class="legend-item"><span class="dot orange"></span> On Hold <span class="val">{{ projectStatus.onHoldPct }}%</span></div>
              </div>
            </div>
          </div>

          <div class="content-card">
            <h3 class="card-title-text">Recent Activities</h3>
            <div class="activity-timeline">
              <div v-for="(act, idx) in adminStore.recentActivity" :key="idx" class="timeline-row">
                <div class="icon-avatar-wrap" :class="act.type">
                  <span v-if="act.type==='approved'">✓</span>
                  <span v-if="act.type==='uploaded'">⭳</span>
                  <span v-if="act.type==='comment'">≡</span>
                </div>
                <div class="timeline-info">
                  <p class="timeline-text"><strong class="dark-strong">{{ act.user }}</strong> {{ act.detail }}</p>
                  <span class="timeline-time">{{ act.time }}</span>
                </div>
              </div>
            </div>
          </div>

        </div>
      </div>

      <div class="content-card table-card-margin">
        <div class="table-header-box">
          <h3 class="card-title-text">Recent Projects</h3>
          <div class="table-utility-actions">
            <button class="icon-util-btn">⦾</button>
            <button class="icon-util-btn">☰</button>
          </div>
        </div>
        <div class="responsive-table-wrapper">
          <table class="data-sheet">
            <thead>
              <tr>
                <th>PROJECT NAME</th>
                <th>STATUS</th>
                <th>ASSIGNED TEAM</th>
                <th>START</th>
                <th>PROGRESS</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(project, idx) in recentProjects" :key="idx">
                <td class="proj-name-cell">{{ project.name }}</td>
                <td>
                  <span class="pill-badge-status" :class="project.statusClass">{{ project.status }}</span>
                </td>
                <td>
                  <div class="assigned-team-cell">
                    <div
                      v-for="(member, mIdx) in project.teamMembers.slice(0, 3)"
                      :key="mIdx"
                      class="team-avatar"
                      :style="member.avatar_url ? {} : { background: teamAvatarColors[mIdx % teamAvatarColors.length], marginLeft: mIdx > 0 ? '-6px' : '0' }"
                      :title="member.name + ' — ' + member.role"
                    >
                      <img v-if="member.avatar_url" :src="member.avatar_url" :alt="member.name" class="team-avatar-img" />
                      <span v-else>{{ member.initials }}</span>
                    </div>
                    <span v-if="project.teamCount > 3" class="team-count-badge">+{{ project.teamCount - 3 }}</span>
                    <span v-if="project.teamMembers.length === 0" class="unassigned-text">Unassigned</span>
                  </div>
                </td>
                <td class="deadline-cell-text">{{ project.startDate }}</td>
                <td>
                  <div class="progress-bar-container-inline">
                    <div class="progress-bar-track">
                      <div class="progress-bar-fill" :style="{ width: project.progress + '%', backgroundColor: project.barColor }"></div>
                    </div>
                    <span class="progress-pct-lbl">{{ project.progress }}%</span>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

    </div>

    <!-- ====== UPLOAD ASSET MODAL ====== -->
    <div v-if="showUploadAssetModal" class="modal-overlay" @click.self="showUploadAssetModal = false">
      <div class="modal-card">
        <div class="modal-header">
          <div>
            <h2>Upload New Asset</h2>
            <p class="modal-subtitle">Add a creative file and keep it aligned with your project workflow.</p>
          </div>
          <button class="modal-close" @click="showUploadAssetModal = false">✕</button>
        </div>
        <form @submit.prevent="uploadAssetFromDashboard" class="modal-body-form">
          <div class="form-group">
            <label>Asset Name <span class="req">*</span></label>
            <input v-model="uploadAssetForm.asset_name" type="text" placeholder="e.g., Hero Banner v1" required />
          </div>
          <div class="form-group">
            <label>Project <span class="req">*</span></label>
            <select v-model="uploadAssetForm.project_id" required>
              <option value="">-- Select Project --</option>
              <option v-for="project in uploadProjects" :key="project.project_id" :value="project.project_id">
                {{ project.project_name }}
              </option>
            </select>
          </div>
          <div class="form-group">
            <label>File <span class="req">*</span></label>
            <div class="file-upload-wrapper">
              <input type="file" accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.zip,.psd,.ai,.svg" @change="handleUploadAssetFileChange" class="file-input" id="dashboardAssetUpload" />
              <label for="dashboardAssetUpload" class="file-upload-label">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 15V19C21 20.1 20.1 21 19 21H5C3.9 21 3 20.1 3 19V15"/><path d="M17 8L12 3L7 8"/><path d="M12 3V15"/></svg>
                {{ uploadAssetFile ? uploadAssetFile.name : 'Choose file' }}
              </label>
            </div>
            <div v-if="uploadAssetFile" class="file-info">
              <span>{{ getFileTypeLabel(uploadAssetFile.type) }} {{ uploadAssetFile.name }}</span>
              <span class="file-size">{{ formatFileSize(uploadAssetFile.size) }}</span>
            </div>
          </div>
          <div class="form-group">
            <label>Cover Image (optional)</label>
            <div class="file-upload-wrapper">
              <input type="file" accept="image/*" @change="handleUploadAssetCoverChange" class="file-input" id="dashboardAssetCover" />
              <label for="dashboardAssetCover" class="file-upload-label">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 15V19C21 20.1 20.1 21 19 21H5C3.9 21 3 20.1 3 19V15"/><path d="M17 8L12 3L7 8"/><path d="M12 3V15"/></svg>
                {{ uploadAssetCoverFile ? uploadAssetCoverFile.name : 'Choose cover image' }}
              </label>
            </div>
            <div v-if="uploadAssetCoverFile" class="file-info">
              <span>🖼️ {{ uploadAssetCoverFile.name }}</span>
              <span class="file-size">{{ formatFileSize(uploadAssetCoverFile.size) }}</span>
            </div>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn-cancel" @click="showUploadAssetModal = false">Cancel</button>
            <button type="submit" class="btn-primary" :disabled="uploadAssetLoading">
              {{ uploadAssetLoading ? 'Uploading...' : 'Upload Asset' }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- ====== CREATE PROJECT MODAL ====== -->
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
                <option value="Pending">Pending</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
              </select>
            </div>
            <div class="form-group">
              <label>Creative Lead</label>
              <select v-model="newProject.manager_lead_name">
                <option value="">-- Select --</option>
                <option v-for="u in creativeLeadsList" :key="u.user_id" :value="u.name">{{ u.name }}</option>
              </select>
            </div>
          </div>
          <div class="form-group" style="max-width: 280px;">
            <label>Start Date</label>
            <input v-model="newProject.start_date" type="date" />
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>Assign Designer</label>
              <select v-model="newProject.designer_name">
                <option value="">-- Select --</option>
                <option v-for="u in designersList" :key="u.user_id" :value="u.name">{{ u.name }}</option>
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
            <button type="submit" class="btn-primary" :disabled="createLoading">{{ createLoading ? 'Creating...' : 'Create Project' }}</button>
          </div>
        </form>
      </div>
    </div>

  </DashboardLayout>
</template>

<style scoped>
.dashboard-container {
  padding: 32px 40px;
  background-color: #fafbfc;
  min-height: 100vh;
}

.dashboard-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 28px;
}

.main-title {
  font-size: 24px;
  font-weight: 700;
  color: #111827;
  margin: 0;
}

.sub-title {
  font-size: 13px;
  color: #64748b;
  margin: 4px 0 0 0;
}

.action-buttons {
  display: flex;
  gap: 12px;
}

.btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-primary {
  background-color: #0152cc;
  color: #ffffff;
  border: none;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

.btn-primary:hover {
  background-color: #0043aa;
}

.btn-secondary {
  background-color: #ffffff;
  color: #0152cc;
  border: 1px solid #e2e8f0;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

.btn-secondary:hover {
  background-color: #f8fafc;
}

/* Metrics Top Grid */
.metrics-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin-bottom: 24px;
}

.metric-card {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  padding: 20px 24px;
}

.metric-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.metric-title {
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  color: #94a3b8;
  letter-spacing: 0.3px;
}

.metric-badge {
  font-size: 11px;
  font-weight: 700;
  color: #10b981;
  background-color: #f0fdf4;
  padding: 2px 6px;
  border-radius: 4px;
}

.metric-badge.negative {
  color: #ef4444;
  background-color: #fef2f2;
}

.metric-value {
  font-size: 26px;
  font-weight: 700;
  color: #0f172a;
  margin-top: 10px;
}

/* Base Two-Column Layout Structures */
.workspace-layout {
  display: grid;
  grid-template-columns: 1.6fr 1fr;
  gap: 24px;
}

.main-column, .side-column {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.content-card {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  padding: 24px;
}

.card-header-inline {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}

.card-title-text {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}

.selector-dropdown {
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 6px 12px;
  font-size: 12px;
  color: #64748b;
  background-color: #ffffff;
  outline: none;
}

.view-all-link {
  font-size: 12px;
  font-weight: 600;
  color: #0152cc;
  text-decoration: none;
}

/* Mock Bar Charts Style */
.chart-loading {
  text-align: center;
  padding: 40px 0;
  color: #94a3b8;
  font-size: 13px;
}

.chart-container-mock {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  height: 200px;
  padding-top: 12px;
}

.bar-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 10%;
  height: 100%;
  justify-content: flex-end;
  position: relative;
}

.bar-col:hover .bar-count-label {
  opacity: 1;
}

.bar-count-label {
  position: absolute;
  top: -18px;
  font-size: 10px;
  font-weight: 700;
  color: #64748b;
  opacity: 0;
  transition: opacity 0.15s;
}

.bar-fill {
  width: 100%;
  background-color: #cbd5e1;
  border-radius: 4px;
  transition: height 0.3s ease;
  min-height: 5%;
}

.bar-fill.highlighted {
  background-color: #0152cc;
}

.bar-col span {
  font-size: 11px;
  color: #94a3b8;
  margin-top: 12px;
}

/* Approvals rows item entries styling */
.approvals-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.approval-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-bottom: 16px;
  border-bottom: 1px solid #f1f5f9;
}

.approval-row:last-child {
  border-bottom: none;
  padding-bottom: 0;
}

.approval-left {
  display: flex;
  align-items: center;
  gap: 14px;
}

.item-thumb {
  width: 44px;
  height: 44px;
  border-radius: 8px;
  object-fit: cover;
  background-color: #f1f5f9;
}

.item-meta {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.filename-text {
  font-size: 13px;
  font-weight: 600;
  color: #1e293b;
}

.project-desc {
  font-size: 12px;
  color: #64748b;
}

.dark-strong {
  color: #334155;
  font-weight: 600;
}

.approval-actions {
  display: flex;
  gap: 8px;
}

.approval-actions button {
  padding: 6px 14px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.btn-action-reject {
  background: transparent;
  color: #ef4444;
  border: 1px solid #fecaca;
}

.btn-action-reject:hover {
  background: #fef2f2;
}

.btn-action-approve {
  background: #0152cc;
  color: #ffffff;
  border: none;
}

.btn-action-approve:hover {
  background: #0043aa;
}

/* Radial Donut Progress Styling definitions */
.radial-chart-wrapper {
  display: flex;
  align-items: center;
  justify-content: space-around;
  padding: 16px 0 8px;
}

.circle-chart {
  width: 110px;
  height: 110px;
  border-radius: 50%;
  background: conic-gradient(#0152cc 0% 65%, #10b981 65% 90%, #f59e0b 90% 100%);
  display: flex;
  align-items: center;
  justify-content: center;
}

.circle-inner {
  width: 86px;
  height: 86px;
  background: #ffffff;
  border-radius: 50%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.inner-num {
  font-size: 20px;
  font-weight: 700;
  color: #0f172a;
}

.inner-lbl {
  font-size: 11px;
  color: #94a3b8;
}

.chart-legend-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.legend-item {
  font-size: 12px;
  color: #64748b;
  display: flex;
  align-items: center;
  width: 130px;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  display: inline-block;
  margin-right: 8px;
}

.dot.blue { background-color: #0152cc; }
.dot.green { background-color: #10b981; }
.dot.orange { background-color: #f59e0b; }

.legend-item .val {
  margin-left: auto;
  font-weight: 700;
  color: #1e293b;
}

/* Activity flow timeline lists */
.activity-timeline {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-top: 16px;
}

.timeline-row {
  display: flex;
  gap: 12px;
  align-items: flex-start;
}

.icon-avatar-wrap {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  flex-shrink: 0;
}

.icon-avatar-wrap.approved { background-color: #f0fdf4; color: #10b981; }
.icon-avatar-wrap.uploaded { background-color: #eff6ff; color: #3b82f6; }
.icon-avatar-wrap.comment { background-color: #fff7ed; color: #f97316; }

.timeline-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.timeline-text {
  font-size: 12px;
  color: #475569;
  margin: 0;
  line-height: 1.4;
}

.timeline-time {
  font-size: 11px;
  color: #94a3b8;
}

/* Table Card structure styles */
.table-card-margin {
  margin-top: 24px;
}

.table-header-box {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 18px;
}

.table-utility-actions {
  display: flex;
  gap: 6px;
}

.icon-util-btn {
  background: transparent;
  border: 1px solid #e2e8f0;
  border-radius: 4px;
  width: 28px;
  height: 28px;
  cursor: pointer;
  color: #64748b;
}

.responsive-table-wrapper {
  overflow-x: auto;
}

.data-sheet {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}

.data-sheet th {
  font-size: 11px;
  font-weight: 700;
  color: #94a3b8;
  padding: 12px 8px;
  border-bottom: 1px solid #edf0f4;
  letter-spacing: 0.5px;
}

.data-sheet td {
  padding: 16px 8px;
  border-bottom: 1px solid #f1f5f9;
  font-size: 13px;
}

.proj-name-cell {
  font-weight: 600;
  color: #0f172a;
}

.pill-badge-status {
  font-size: 11px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 12px;
}

.pill-badge-status.progress { background-color: #eff6ff; color: #0152cc; }
.pill-badge-status.completed { background-color: #f0fdf4; color: #10b981; }
.pill-badge-status.hold { background-color: #fff7ed; color: #d97706; }
.pill-badge-status.planning { background-color: #f3f4f6; color: #475569; }
.pill-badge-status.review { background-color: #fffbeb; color: #854d0e; }
.pill-badge-status.urgent { background-color: #fef2f2; color: #ef4444; }

.asset-cell-text, .deadline-cell-text {
  color: #64748b;
}

/* Horizontal Table Inner Tracking Bar line indicators */
.progress-bar-container-inline {
  display: flex;
  align-items: center;
  gap: 10px;
}

.progress-bar-track {
  width: 80px;
  height: 6px;
  background-color: #f1f5f9;
  border-radius: 3px;
  overflow: hidden;
}

.progress-bar-fill {
  height: 100%;
  border-radius: 3px;
}

.progress-pct-lbl {
  font-size: 12px;
  font-weight: 600;
  color: #1e293b;
  min-width: 30px;
}

/* ═══ Pending Approvals Table Styles ═══ */
.pending-table-card {
  padding-bottom: 0;
}

.approvals-table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}

.approvals-table thead th {
  font-size: 10px;
  font-weight: 700;
  color: #94a3b8;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  padding: 10px 8px;
  border-bottom: 1px solid #edf0f4;
  background: #fafbfc;
  white-space: nowrap;
}

.approvals-table tbody td {
  padding: 14px 8px;
  border-bottom: 1px solid #f1f5f9;
  font-size: 12px;
  vertical-align: middle;
}

.approvals-table tbody tr:last-child td {
  border-bottom: none;
}

.pending-row {
  transition: background-color 0.1s;
}

.pending-row:hover {
  background-color: #f8fafc;
}

/* Asset Cell */
.approval-asset-cell {
  display: flex;
  align-items: center;
  gap: 10px;
}

.item-thumb-sm {
  width: 36px;
  height: 36px;
  border-radius: 6px;
  object-fit: cover;
  background-color: #f1f5f9;
  flex-shrink: 0;
}

.approval-asset-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.filename-text-sm {
  font-size: 12px;
  font-weight: 600;
  color: #1e293b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 160px;
}

.project-text {
  font-size: 11px;
  color: #94a3b8;
}

/* Type Badge */
.type-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 500;
  color: #64748b;
}

.type-icon {
  width: 24px;
  height: 24px;
  border-radius: 5px;
  background: #f1f5f9;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #64748b;
}

.type-icon :deep(svg) {
  width: 12px;
  height: 12px;
}

/* Size Cell */
.size-cell {
  color: #64748b;
  font-size: 12px;
}

/* Uploader Cell */
.uploader-cell {
  display: flex;
  align-items: center;
  gap: 8px;
}

.uploader-avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: #e2e8f0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  font-weight: 700;
  color: #475569;
  flex-shrink: 0;
}

.uploader-avatar-img {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  object-fit: cover;
}

.uploader-info {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.uploader-name {
  font-size: 12px;
  font-weight: 600;
  color: #1e293b;
}

.uploader-role {
  font-size: 10px;
  color: #94a3b8;
}

/* Time Cell */
.time-cell {
  color: #64748b;
  font-size: 12px;
  white-space: nowrap;
}

/* Priority Badge */
.priority-badge {
  display: inline-block;
  padding: 3px 8px;
  border-radius: 5px;
  font-size: 10px;
  font-weight: 600;
}

/* Action Cell */
.action-cell {
  display: flex;
  gap: 4px;
}

.action-btn-sm {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: none;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s;
  background: transparent;
}

.reject-btn {
  color: #9ca3af;
}

.reject-btn:hover {
  background: #fef2f2;
  color: #ef4444;
}

.approve-btn {
  color: #9ca3af;
}

.approve-btn:hover {
  background: #f0fdf4;
  color: #16a34a;
}

.actions-col {
  width: 72px;
  text-align: center;
}

/* ── Loading & Empty States ──────────────────── */
.pending-loading,
.pending-empty {
  padding: 32px 16px;
  text-align: center;
}

.pending-loading p,
.pending-empty p {
  font-size: 13px;
  color: #94a3b8;
  margin: 0;
}

/* ── File Thumbnail Placeholder ──────────────── */
.file-thumb-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f1f5f9;
}

/* ── Status Badge (small) ────────────────────── */
.status-badge-sm {
  display: inline-block;
  padding: 3px 8px;
  border-radius: 5px;
  font-size: 10px;
  font-weight: 600;
}

.status-badge-sm.pending {
  background: #fff7ed;
  color: #d97706;
}

.status-badge-sm.draft {
  background: #f3f4f6;
  color: #6b7280;
}

.status-badge-sm.revision {
  background: #fef2f2;
  color: #dc2626;
}

.status-badge-sm.approved {
  background: #f0fdf4;
  color: #16a34a;
}

/* ── Assigned Team Avatars ──────────────────── */
.assigned-team-cell {
  display: flex;
  align-items: center;
}

.team-avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  font-weight: 700;
  color: #fff;
  border: 2px solid #fff;
  flex-shrink: 0;
  cursor: default;
  transition: transform 0.15s;
  overflow: hidden;
}

.team-avatar-img {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  object-fit: cover;
}

.team-avatar:hover {
  transform: translateY(-2px);
  z-index: 2;
}

.team-count-badge {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: #f1f5f9;
  border: 2px solid #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  font-weight: 700;
  color: #64748b;
  margin-left: -6px;
}

.unassigned-text {
  font-size: 12px;
  color: #94a3b8;
  font-style: italic;
}

/* ═══ Modal Overlay & Card ═══ */
.modal-subtitle {
  margin: 4px 0 0;
  font-size: 12px;
  color: #64748b;
}

.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: rgba(0, 0, 0, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
}

.modal-card {
  background: #fff;
  border-radius: 16px;
  width: 600px;
  max-width: 94vw;
  max-height: 92vh;
  overflow-y: auto;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.2);
  padding: 0;
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 24px 28px 16px;
  border-bottom: 1px solid #edf0f4;
}

.modal-header h2 {
  font-size: 18px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}

.modal-close {
  background: none;
  border: none;
  font-size: 20px;
  color: #94a3b8;
  cursor: pointer;
  padding: 4px 8px;
  border-radius: 6px;
  transition: background 0.15s;
}

.modal-close:hover {
  background: #f1f5f9;
  color: #475569;
}

.modal-body-form {
  padding: 24px 28px 28px;
}

.form-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  margin-bottom: 16px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 16px;
}

.form-group label {
  font-size: 12px;
  font-weight: 600;
  color: #334155;
}

.form-group .req {
  color: #ef4444;
}

.form-group input,
.form-group select,
.form-group textarea {
  padding: 10px 12px;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  font-size: 13px;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  outline: none;
  transition: border-color 0.15s;
  width: 100%;
  box-sizing: border-box;
}

.form-group input:focus,
.form-group select:focus,
.form-group textarea:focus {
  border-color: #0152cc;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 24px;
  padding-top: 16px;
  border-top: 1px solid #edf0f4;
}

.btn-cancel {
  padding: 10px 20px;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  background: #fff;
  color: #64748b;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

.btn-cancel:hover {
  background: #f8fafc;
}

/* ═══ File Upload (matching ProjectView) ═══ */
.file-upload-wrapper {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.file-input {
  display: none;
}

.file-upload-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border: 1px dashed #cbd5e1;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 500;
  color: #64748b;
  cursor: pointer;
  transition: all 0.15s;
  background: #fafbfc;
}

.file-upload-label:hover {
  border-color: #0152cc;
  color: #0152cc;
  background: #f0f7ff;
}

.file-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 4px;
}

.file-list-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  background: #f8fafc;
  border-radius: 6px;
  font-size: 12px;
  color: #334155;
}

.file-remove-btn {
  background: none;
  border: none;
  color: #94a3b8;
  font-size: 14px;
  cursor: pointer;
  padding: 0 4px;
  line-height: 1;
}

.file-remove-btn:hover {
  color: #ef4444;
}
</style>