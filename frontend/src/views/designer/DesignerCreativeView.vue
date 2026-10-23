<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import Breadcrumbs from '../../components/common/Breadcrumbs.vue'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/auth'
import { notifyTelegramAssetUploaded } from '../../services/telegramService'
import { deleteAssetStorage } from '../../utils/storageCleanup'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const assets = ref([])
const projects = ref([])
const loading = ref(false)
const selectedProjectId = ref('')
const searchQuery = ref('')
const sortOption = ref('newest') // 'newest' | 'oldest' | 'name' | 'size' | 'status'
const isGridView = ref(true)
const currentUserId = ref(null)

// Upload modal
const showUploadModal = ref(false)
const uploadLoading = ref(false)
const uploadForm = ref({
  asset_name: '',
  project_id: '',
})
const uploadFile = ref(null)
const uploadCoverFile = ref(null)
const assignedTasksForUpload = ref([])
const allAssignedTasks = ref([])
const tasksForUploadLoading = ref(false)
const selectedTaskIdForUpload = ref('')
const selectedTaskObject = ref(null)
const isCustomAssetNameMode = ref(false)

// Drag-and-drop states
const isDraggingMain = ref(false)
const isDraggingVersion = ref(false)

function handleDragOverMain(e) {
  e.preventDefault()
  isDraggingMain.value = true
}

function handleDragLeaveMain() {
  isDraggingMain.value = false
}

function handleDropMain(e) {
  e.preventDefault()
  isDraggingMain.value = false
  const files = e.dataTransfer.files
  if (files && files.length > 0) {
    uploadFile.value = files[0]
  }
}

function handleDragOverVersion(e) {
  e.preventDefault()
  isDraggingVersion.value = true
}

function handleDragLeaveVersion() {
  isDraggingVersion.value = false
}

function handleDropVersion(e) {
  e.preventDefault()
  isDraggingVersion.value = false
  const files = e.dataTransfer.files
  if (files && files.length > 0) {
    versionFile.value = files[0]
  }
}

// Version upload modal
const showVersionModal = ref(false)
const versionAsset = ref(null)
const versionUploadLoading = ref(false)
const versionFile = ref(null)

// Delete confirmation
const showDeleteConfirm = ref(false)
const deletingAsset = ref(null)
const deleteLoading = ref(false)

// Standardized Status Filter Tabs: All, Pending, Progressing, Approval, Feedback, Complete
const statusFilterTab = ref('All')

function formatAssetStatusLabel(status) {
  const map = {
    'Pending': 'Waiting for Feedback',
    'Draft': 'Waiting for Feedback',
    'Revision': 'Needs Revision',
    'Approved': 'Approved',
  }
  if (status && map[status]) return map[status]
  if (!status) return 'Waiting for Feedback'
  const s = String(status).toLowerCase().trim()
  if (s === 'pending' || s === 'draft' || s === 'waiting for feedback') return 'Waiting for Feedback'
  if (s === 'in progress' || s === 'progressing') return 'Progressing'
  if (s === 'approved' || s === 'approval' || s === 'review required' || s === 'under review') return 'Approved'
  if (s === 'revision' || s === 'revision requested' || s === 'needs revision' || s === 'feedback') return 'Feedback'
  if (s === 'completed' || s === 'complete') return 'Complete'
  return status
}

function getStatusDotColor(status) {
  const map = {
    'Approved': '#10b981',
    'Pending': '#f59e0b',
    'Revision': '#ef4444',
    'Draft': '#94a3b8',
    'Waiting for Feedback': '#f59e0b',
  }
  const s = String(status || '').toLowerCase().trim()
  if (s === 'pending' || s === 'draft' || s === 'waiting for feedback') return '#f59e0b'
  if (s === 'revision' || s === 'revision requested' || s === 'needs revision' || s === 'feedback') return '#ef4444'
  if (s === 'approved' || s === 'complete' || s === 'completed') return '#10b981'
  if (s === 'in progress' || s === 'progressing') return '#0284c7'
  return map[status] || '#f59e0b'
}

function getStatusClass(status) {
  const s = (status || '').toLowerCase()
  if (s === 'pending' || s === 'draft' || s === 'waiting for feedback') return 'status-pending'
  if (s === 'in progress' || s === 'progressing') return 'status-progress'
  if (s === 'approved' || s === 'approval' || s === 'review required' || s === 'under review') return 'status-approved'
  if (s === 'revision' || s === 'revision requested' || s === 'needs revision' || s === 'feedback') return 'status-feedback'
  if (s === 'completed' || s === 'complete') return 'status-completed'
  return 'status-pending'
}

const filteredAssets = computed(() => {
  let result = [...assets.value]

  // 1. Filter by selected project
  if (selectedProjectId.value) {
    result = result.filter(a => a.project_id === selectedProjectId.value)
  }

  // 2. Filter by standardized workflow status tab
  if (statusFilterTab.value === 'Pending' || statusFilterTab.value === 'Waiting for Feedback') {
    result = result.filter(a => ['Pending', 'Draft', 'Waiting for Feedback'].includes(a.status))
  } else if (statusFilterTab.value === 'Progressing') {
    result = result.filter(a => ['In Progress', 'Progressing'].includes(a.status))
  } else if (statusFilterTab.value === 'Approval' || statusFilterTab.value === 'Approved') {
    result = result.filter(a => ['Approved', 'Approval', 'Review Required', 'Under Review'].includes(a.status))
  } else if (statusFilterTab.value === 'Feedback') {
    result = result.filter(a => ['Revision', 'Revision Requested', 'Needs Revision', 'Feedback'].includes(a.status))
  } else if (statusFilterTab.value === 'Complete') {
    result = result.filter(a => ['Completed', 'Complete'].includes(a.status))
  }

  // 3. Filter by search query
  if (searchQuery.value.trim()) {
    const q = searchQuery.value.toLowerCase().trim()
    result = result.filter(a =>
      (a.asset_name && a.asset_name.toLowerCase().includes(q)) ||
      (a.file_name && a.file_name.toLowerCase().includes(q)) ||
      (a.status && a.status.toLowerCase().includes(q)) ||
      (a.project_name && a.project_name.toLowerCase().includes(q))
    )
  }

  // 4. Sorting
  result.sort((a, b) => {
    if (sortOption.value === 'newest') {
      return new Date(b.created_at || 0) - new Date(a.created_at || 0)
    }
    if (sortOption.value === 'oldest') {
      return new Date(a.created_at || 0) - new Date(b.created_at || 0)
    }
    if (sortOption.value === 'name') {
      return (a.asset_name || '').localeCompare(b.asset_name || '')
    }
    if (sortOption.value === 'size') {
      return (b.file_size || 0) - (a.file_size || 0)
    }
    if (sortOption.value === 'status') {
      return (a.status || '').localeCompare(b.status || '')
    }
    return 0
  })

  return result
})

const totalApprovedCount = computed(() => {
  return assets.value.filter(a => ['Approved', 'Approval', 'Completed', 'Complete'].includes(a.status)).length
})

const totalProgressingCount = computed(() => {
  return assets.value.filter(a => ['In Progress', 'Progressing', 'Under Review', 'Review Required', 'Pending', 'Draft'].includes(a.status)).length
})

const totalFeedbackCount = computed(() => {
  return assets.value.filter(a => ['Revision', 'Revision Requested', 'Needs Revision', 'Feedback'].includes(a.status)).length
})

function formatDate(dateStr) {
  if (!dateStr) return 'N/A'
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric'
  })
}

function formatFileSize(bytes) {
  if (!bytes) return 'N/A'
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

function getFileIcon(fileType) {
  if (!fileType) return '📄'
  if (fileType.startsWith('image/')) return '🖼️'
  if (fileType.startsWith('video/')) return '🎬'
  if (fileType.startsWith('audio/')) return '🎵'
  if (fileType.includes('pdf')) return '📕'
  if (fileType.includes('zip') || fileType.includes('rar')) return '📦'
  if (fileType.includes('photoshop') || fileType.includes('psd')) return '🎨'
  if (fileType.includes('illustrator') || fileType.includes('ai')) return '✒️'
  if (fileType.includes('figma')) return '📐'
  return '📄'
}

function getFileTypeLabel(fileType) {
  if (!fileType) return 'FILE'
  if (fileType.includes('photoshop') || fileType.includes('psd')) return 'PSD'
  if (fileType.includes('illustrator') || fileType.includes('ai')) return 'AI'
  if (fileType.includes('pdf')) return 'PDF'
  if (fileType.includes('svg')) return 'SVG'
  if (fileType.includes('png')) return 'PNG'
  if (fileType.includes('jpeg') || fileType.includes('jpg')) return 'JPG'
  if (fileType.includes('mp4') || fileType.includes('video')) return 'MP4'
  if (fileType.includes('zip') || fileType.includes('rar')) return 'ZIP'
  return fileType.split('/').pop()?.toUpperCase() || 'FILE'
}

function isImage(fileType) {
  return fileType && fileType.startsWith('image/')
}

function getPublicUrl(storagePath) {
  if (!storagePath) return ''
  if (storagePath.startsWith('http://') || storagePath.startsWith('https://')) return storagePath
  const { data } = supabase.storage.from('assets').getPublicUrl(storagePath)
  return data?.publicUrl || storagePath
}

function openFileInNewTab(url) {
  window.open(getPublicUrl(url), '_blank')
}

// === FETCH DATA ===
async function fetchProjects() {
  try {
    const userId = authStore.user?.id
    if (!userId) return

    const { data: assignedTasks } = await supabase
      .from('task_assignments')
      .select('project_tasks!task_assignments_task_id_fkey(project_id)')
      .eq('designer_id', userId)

    const idSet = new Set((assignedTasks || []).map(a => a.project_tasks?.project_id).filter(Boolean))

    const { data: uploadedAssets } = await supabase
      .from('assets')
      .select('project_id')
      .eq('uploaded_by', userId)
    ;(uploadedAssets || []).forEach(a => {
      if (a.project_id) idSet.add(a.project_id)
    })

    const designerName = authStore.userName || authStore.user?.email?.split('@')[0]
    if (designerName) {
      const { data: directProjects } = await supabase
        .from('projects')
        .select('project_id')
        .ilike('designer_name', `%${designerName.trim()}%`)
      ;(directProjects || []).forEach(p => {
        if (p.project_id) idSet.add(p.project_id)
      })
    }

    let query = supabase
      .from('projects')
      .select('project_id, project_name, client_name')
      .order('project_name', { ascending: true })

    if (idSet.size > 0) {
      query = query.in('project_id', [...idSet])
    }

    const { data, error } = await query
    if (error) throw error
    projects.value = data || []
  } catch (err) {
    console.error('fetchProjects error', err)
  }
}

async function fetchAssets() {
  loading.value = true
  try {
    const userId = authStore.user?.id

    let query = supabase
      .from('assets')
      .select('*, users!assets_uploaded_by_fkey(name), projects!assets_project_id_fkey(project_name), approvedBy:users!assets_approved_by_fkey(name)')
      .eq('uploaded_by', userId)
      .order('created_at', { ascending: false })

    if (selectedProjectId.value) {
      query = query.eq('project_id', selectedProjectId.value)
    }

    const { data, error } = await query
    if (error) throw error

    assets.value = (data || []).map(a => ({
      asset_id: a.asset_id,
      asset_name: a.asset_name,
      project_id: a.project_id,
      project_name: a.projects?.project_name || 'Project',
      uploaded_by: a.uploaded_by,
      file_name: a.file_name,
      file_path: a.file_path,
      file_type: a.file_type,
      file_size: a.file_size,
      current_version: a.current_version || 1,
      status: a.status || 'Pending',
      author: a.users?.name || 'Designer',
      approved_by: a.approved_by || null,
      approved_by_name: a.approvedBy?.name || null,
      date: formatDate(a.created_at),
      created_at: a.created_at,
      cover_url: a.cover_url || null,
      raw: a,
    }))
  } catch (err) {
    console.error('fetchAssets error', err)
  } finally {
    loading.value = false
  }
}

// === UPLOAD ASSET ===
function handleUploadFileChange(e) {
  const f = e.target.files && e.target.files[0]
  if (!f) return
  uploadFile.value = f
  if (!uploadForm.value.asset_name) {
    uploadForm.value.asset_name = f.name.replace(/\.[^/.]+$/, '')
  }
}

function handleUploadCoverChange(e) {
  const f = e.target.files && e.target.files[0]
  if (!f) return
  uploadCoverFile.value = f
}

async function fetchAssignedTasksForUpload(projectId = null) {
  tasksForUploadLoading.value = true
  try {
    const userId = authStore.user?.id
    if (!userId) return

    const { data: assignments, error: assignErr } = await supabase
      .from('task_assignments')
      .select(`
        task_id,
        project_tasks!inner(
          task_id,
          project_id,
          task_name,
          description,
          status,
          due_date,
          start_date,
          projects!inner(project_id, project_name)
        )
      `)
      .eq('designer_id', userId)

    if (assignErr) throw assignErr

    let tasks = (assignments || [])
      .map(a => ({
        ...a.project_tasks,
        projectName: a.project_tasks?.projects?.project_name || 'Project'
      }))
      .filter(t => t && t.task_name)

    allAssignedTasks.value = tasks

    if (projectId) {
      assignedTasksForUpload.value = tasks.filter(t => t.project_id === projectId)
    } else {
      assignedTasksForUpload.value = tasks
    }
  } catch (err) {
    console.error('fetchAssignedTasksForUpload error:', err)
    allAssignedTasks.value = []
    assignedTasksForUpload.value = []
  } finally {
    tasksForUploadLoading.value = false
  }
}

function onProjectChangeForUpload() {
  if (uploadForm.value.project_id) {
    assignedTasksForUpload.value = allAssignedTasks.value.filter(t => t.project_id === uploadForm.value.project_id)
  } else {
    assignedTasksForUpload.value = allAssignedTasks.value
  }
  if (selectedTaskObject.value && uploadForm.value.project_id && selectedTaskObject.value.project_id !== uploadForm.value.project_id) {
    selectedTaskIdForUpload.value = ''
    selectedTaskObject.value = null
    uploadForm.value.asset_name = ''
  }
}

function onSelectTaskForAssetName(taskId) {
  selectedTaskIdForUpload.value = taskId
  if (taskId && taskId !== '__custom__') {
    const task = allAssignedTasks.value.find(t => t.task_id === taskId)
    if (task) {
      selectedTaskObject.value = task
      uploadForm.value.asset_name = task.task_name
      if (!uploadForm.value.project_id && task.project_id) {
        uploadForm.value.project_id = task.project_id
        onProjectChangeForUpload()
      }
      return
    }
  }
  selectedTaskObject.value = null
  if (taskId === '__custom__') {
    isCustomAssetNameMode.value = true
    uploadForm.value.asset_name = ''
  } else {
    uploadForm.value.asset_name = ''
  }
}

function openUploadModal() {
  const defaultProjectId = selectedProjectId.value || ''
  uploadForm.value = { asset_name: '', project_id: defaultProjectId }
  uploadFile.value = null
  uploadCoverFile.value = null
  selectedTaskIdForUpload.value = ''
  selectedTaskObject.value = null
  isCustomAssetNameMode.value = false
  showUploadModal.value = true

  fetchAssignedTasksForUpload(defaultProjectId)
}

async function uploadAsset() {
  if (!uploadForm.value.asset_name.trim() || !uploadFile.value || !uploadForm.value.project_id) {
    alert('Please fill in all required fields (Asset Name, Project, and Artwork File).')
    return
  }
  uploadLoading.value = true
  try {
    const { data: existingAsset, error: checkError } = await supabase
      .from('assets')
      .select('asset_id')
      .eq('project_id', uploadForm.value.project_id)
      .eq('asset_name', uploadForm.value.asset_name.trim())
      .maybeSingle()
    if (checkError && checkError.code !== 'PGRST116') throw checkError
    if (existingAsset) {
      alert('An asset with this name already exists in the selected project. Please use a unique name.')
      uploadLoading.value = false
      return
    }

    const file = uploadFile.value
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
    if (uploadCoverFile.value) {
      const coverStoragePath = `assets/covers/${Date.now()}-${uploadCoverFile.value.name}`
      const { data: coverData, error: coverError } = await supabase.storage
        .from('assets')
        .upload(coverStoragePath, uploadCoverFile.value, {
          contentType: uploadCoverFile.value.type || 'image/jpeg',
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
        asset_name: uploadForm.value.asset_name.trim(),
        project_id: uploadForm.value.project_id,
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

    if (selectedTaskObject.value && selectedTaskObject.value.status === 'Pending') {
      try {
        await supabase
          .from('project_tasks')
          .update({ status: 'In Progress' })
          .eq('task_id', selectedTaskObject.value.task_id)
      } catch (taskErr) {
        console.warn('Could not auto-advance task status:', taskErr)
      }
    }

    const targetProject = projects.value.find(p => p.project_id === uploadForm.value.project_id)
    notifyTelegramAssetUploaded({
      assetId: assetData.asset_id,
      assetName: uploadForm.value.asset_name.trim(),
      projectId: uploadForm.value.project_id,
      projectName: targetProject?.project_name || 'Project',
      uploaderId: userId,
      uploaderName: authStore.userName || authStore.user?.email,
      version: 1,
    }).catch(e => console.warn('Telegram notification error:', e))

    showUploadModal.value = false
    uploadForm.value = { asset_name: '', project_id: '' }
    uploadFile.value = null
    uploadCoverFile.value = null
    selectedTaskIdForUpload.value = ''
    selectedTaskObject.value = null
    await fetchAssets()
  } catch (err) {
    console.error('uploadAsset error', err)
    alert('Failed to upload asset: ' + (err.message || err))
  } finally {
    uploadLoading.value = false
  }
}

// === VERSION MODAL ===
function openVersionModal(asset) {
  versionAsset.value = asset
  versionFile.value = null
  showVersionModal.value = true
}

function handleVersionFileChange(e) {
  const f = e.target.files && e.target.files[0]
  if (!f) return
  versionFile.value = f
}

async function uploadNewVersion() {
  if (!versionFile.value || !versionAsset.value) {
    alert('Please select a file to upload.')
    return
  }
  versionUploadLoading.value = true
  try {
    const file = versionFile.value
    const asset = versionAsset.value
    const currentVersion = Number(asset.current_version) || 1

    // Query existing versions to find highest version number
    const { data: existingVersions } = await supabase
      .from('asset_versions')
      .select('version_id, version_number')
      .eq('asset_id', asset.asset_id)

    const existingNums = (existingVersions || []).map(v => Number(v.version_number) || 0)
    existingNums.push(currentVersion)
    const maxVer = Math.max(0, ...existingNums)
    const newVersionNumber = maxVer + 1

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
    const userId = authStore.user?.id

    // Ensure previous/current version is recorded in asset_versions if missing
    const hasCur = (existingVersions || []).some(v => Number(v.version_number) === currentVersion)
    if (!hasCur) {
      await supabase
        .from('asset_versions')
        .insert({
          asset_id: asset.asset_id,
          version_number: currentVersion,
          uploaded_by: asset.uploaded_by || userId,
          file_name: asset.file_name,
          file_path: asset.file_path,
          file_type: asset.file_type,
          file_size: asset.file_size,
        })
    }

    const { error: versionError } = await supabase
      .from('asset_versions')
      .insert({
        asset_id: asset.asset_id,
        version_number: newVersionNumber,
        uploaded_by: userId,
        file_name: file.name,
        file_path: filePath,
        file_type: file.type || 'application/octet-stream',
        file_size: file.size,
      })
    if (versionError) throw versionError

    const { error: assetUpdateError } = await supabase
      .from('assets')
      .update({
        current_version: newVersionNumber,
        file_name: file.name,
        file_path: filePath,
        file_type: file.type || 'application/octet-stream',
        file_size: file.size,
        status: 'Pending',
      })
      .eq('asset_id', asset.asset_id)
    if (assetUpdateError) throw assetUpdateError

    notifyTelegramAssetUploaded({
      assetId: asset.asset_id,
      assetName: asset.asset_name,
      projectId: asset.project_id,
      projectName: asset.project_name,
      uploaderId: userId,
      uploaderName: authStore.userName || authStore.user?.email,
      version: newVersionNumber,
    }).catch(e => console.warn('Telegram notification error:', e))

    showVersionModal.value = false
    versionAsset.value = null
    versionFile.value = null
    await fetchAssets()
  } catch (err) {
    console.error('uploadNewVersion error', err)
    alert('Failed to upload new version: ' + (err.message || err))
  } finally {
    versionUploadLoading.value = false
  }
}

// === DELETE ASSET ===
function confirmDelete(asset) {
  deletingAsset.value = asset
  showDeleteConfirm.value = true
}

function cancelDelete() {
  showDeleteConfirm.value = false
  deletingAsset.value = null
}

async function deleteAsset() {
  if (!deletingAsset.value) return
  deleteLoading.value = true
  try {
    const assetId = deletingAsset.value.asset_id
    const targetFilePath = deletingAsset.value.file_path
    const targetCoverUrl = deletingAsset.value.cover_url

    // Clean up all storage files (versions and covers) before DB delete
    await deleteAssetStorage(assetId, targetFilePath, targetCoverUrl)

    // Delete associated comments and versions
    await supabase.from('comments').delete().eq('asset_id', assetId)
    await supabase.from('asset_versions').delete().eq('asset_id', assetId)

    const { error } = await supabase
      .from('assets')
      .delete()
      .eq('asset_id', assetId)
    if (error) throw error
    showDeleteConfirm.value = false
    deletingAsset.value = null
    await fetchAssets()
  } catch (err) {
    console.error('deleteAsset error', err)
    alert('Failed to delete asset: ' + (err.message || err))
  } finally {
    deleteLoading.value = false
  }
}

let assetsSubscription = null

onMounted(async () => {
  currentUserId.value = authStore.user?.id
  await fetchProjects()
  await fetchAssets()

  assetsSubscription = supabase
    .channel('designer_creative_assets_changes')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'assets' }, () => {
      fetchAssets()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => {
      fetchProjects()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'task_assignments' }, () => {
      fetchAssignedTasksForUpload(uploadForm.value?.project_id || null)
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'project_tasks' }, () => {
      fetchAssignedTasksForUpload(uploadForm.value?.project_id || null)
    })
    .subscribe()
})

onBeforeUnmount(() => {
  if (assetsSubscription) {
    supabase.removeChannel(assetsSubscription)
  }
})
</script>

<template>
  <DashboardLayout>
    <div class="designer-assets-wrapper">
      <!-- Breadcrumbs Navigation -->
      <Breadcrumbs :items="[{ label: 'Designer', to: '/designer/dashboard' }, { label: 'Creative Assets' }]" />

      <!-- ====== 1. TOP CONTROL BAR ====== -->
          <div class="projects-top-bar">
            <div class="top-title-group">
              <div class="title-badge-row">
                <h1 class="page-title">Creative Assets</h1>
                <span class="projects-counter-badge">{{ assets.length }} total</span>
              </div>
              <p class="page-subtitle">Manage, review, and organize all your creative files in one place.</p>
            </div>

            <div class="top-actions-cluster">
              <button class="btn-refresh" @click="fetchAssets" :disabled="loading" :class="{ 'is-spinning': loading }" title="Refresh assets">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M23 4v6h-6M1 20v-6h6"/>
                  <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
                </svg>
                <span>Refresh</span>
              </button>

              <div class="view-switch-box">
                <button class="view-btn" :class="{ active: isGridView }" @click="isGridView = true" title="Grid view">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <rect x="3" y="3" width="7" height="7"/>
                    <rect x="14" y="3" width="7" height="7"/>
                    <rect x="14" y="14" width="7" height="7"/>
                    <rect x="3" y="14" width="7" height="7"/>
                  </svg>
                </button>
                <button class="view-btn" :class="{ active: !isGridView }" @click="isGridView = false" title="List view">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="8" y1="6" x2="21" y2="6"/>
                    <line x1="8" y1="12" x2="21" y2="12"/>
                    <line x1="8" y1="18" x2="21" y2="18"/>
                    <line x1="3" y1="6" x2="3.01" y2="6"/>
                    <line x1="3" y1="12" x2="3.01" y2="12"/>
                    <line x1="3" y1="18" x2="3.01" y2="18"/>
                  </svg>
                </button>
              </div>

              <button class="btn-upload-primary" @click="openUploadModal">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>
                </svg>
                <span>+ Upload Asset</span>
              </button>
            </div>
          </div>

          <!-- ====== 2. METRICS STATS BANNER ====== -->
          <div class="metrics-grid">
            <div class="metric-card">
              <div class="metric-icon-box blue">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M4 7.5L12 3L20 7.5V16.5L12 21L4 16.5V7.5Z"/>
                  <path d="M12 21V12"/>
                  <path d="M20 7.5L12 12L4 7.5"/>
                </svg>
              </div>
              <div class="metric-info">
                <span class="metric-label">Total Assets</span>
                <div class="metric-num-row">
                  <span class="metric-num">{{ assets.length }}</span>
                  <span class="metric-sub">Creative files</span>
                </div>
              </div>
            </div>

            <div class="metric-card">
              <div class="metric-icon-box green">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
                  <polyline points="22 4 12 14.01 9 11.01"/>
                </svg>
              </div>
              <div class="metric-info">
                <span class="metric-label">Approved</span>
                <div class="metric-num-row">
                  <span class="metric-num">{{ totalApprovedCount }}</span>
                  <span class="metric-sub">Client approved</span>
                </div>
              </div>
            </div>

            <div class="metric-card" :class="{ alert: totalFeedbackCount > 0 }">
              <div class="metric-icon-box" :class="totalFeedbackCount > 0 ? 'red' : 'amber'">
                <svg v-if="totalFeedbackCount > 0" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="23 4 23 10 17 10"/>
                  <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
                </svg>
                <svg v-else viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="10"/>
                  <polyline points="12 6 12 12 16 14"/>
                </svg>
              </div>
              <div class="metric-info">
                <span class="metric-label">{{ totalFeedbackCount > 0 ? 'Needs Revision' : 'In Pipeline' }}</span>
                <div class="metric-num-row">
                  <span class="metric-num">{{ totalFeedbackCount > 0 ? totalFeedbackCount : totalProgressingCount }}</span>
                  <span class="metric-sub">{{ totalFeedbackCount > 0 ? 'Action required' : 'Under review' }}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- ====== 3. INTEGRATED FILTER BAR ====== -->
          <div class="projects-filter-bar">
            <div class="search-wrap">
              <svg class="search-svg" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="11" cy="11" r="8"></circle>
                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
              </svg>
              <input
                v-model="searchQuery"
                type="text"
                placeholder="Search assets by name, file, project..."
                class="search-input"
              />
              <button v-if="searchQuery" class="clear-search-btn" @click="searchQuery = ''">✕</button>
            </div>

            <div class="filter-controls-right">
              <div class="select-project-wrap">
                <select v-model="selectedProjectId" @change="fetchAssets" class="select-dropdown">
                  <option value="">📁 All Projects ({{ projects.length }})</option>
                  <option v-for="p in projects" :key="p.project_id" :value="p.project_id">
                    {{ p.project_name }}
                  </option>
                </select>
              </div>

              <div class="sort-wrap">
                <select v-model="sortOption" class="select-dropdown">
                  <option value="newest">Newest First</option>
                  <option value="oldest">Oldest First</option>
                  <option value="name">Name (A-Z)</option>
                  <option value="size">File Size</option>
                  <option value="status">Status</option>
                </select>
              </div>
            </div>

            <div class="filter-pills-row">
              <button
                v-for="tab in [
                  { id: 'All', label: 'All', count: assets.length },
                  { id: 'Pending', label: 'Waiting for Feedback', count: assets.filter(a => ['Pending', 'Draft', 'Waiting for Feedback'].includes(a.status)).length },
                  { id: 'Progressing', label: 'Progressing', count: assets.filter(a => ['In Progress', 'Progressing'].includes(a.status)).length },
                  { id: 'Approved', label: 'Approved', count: assets.filter(a => ['Approved', 'Approval', 'Review Required', 'Under Review'].includes(a.status)).length },
                  { id: 'Feedback', label: 'Feedback', count: assets.filter(a => ['Revision', 'Revision Requested', 'Needs Revision', 'Feedback'].includes(a.status)).length },
                  { id: 'Complete', label: 'Complete', count: assets.filter(a => ['Completed', 'Complete'].includes(a.status)).length }
                ]"
                :key="tab.id"
                class="filter-pill"
                :class="[
                  'pill-' + tab.id.toLowerCase(),
                  { active: statusFilterTab === tab.id }
                ]"
                @click="statusFilterTab = tab.id"
              >
                <span>{{ tab.label }}</span>
                <span class="pill-number">{{ tab.count }}</span>
              </button>
            </div>
          </div>

          <!-- ====== 4. MAIN CONTENT AREA ====== -->
          <!-- Loading State -->
          <div v-if="loading" class="loading-state-card">
            <div class="spinner-circle"></div>
            <p>Loading creative assets...</p>
          </div>

          <!-- Empty State -->
          <div v-else-if="filteredAssets.length === 0" class="empty-state-card">
            <div class="empty-icon-text">📂</div>
            <h3>No assets found</h3>
            <p v-if="searchQuery">
              No results match "<strong>{{ searchQuery }}</strong>". Try adjusting your search query or status filter.
            </p>
            <p v-else-if="selectedProjectId">
              No creative assets in this project yet.
            </p>
            <p v-else>
              Upload your first creative asset to get started.
            </p>
            <button class="btn-empty-upload" @click="openUploadModal">
              + Upload Asset
            </button>
          </div>

          <!-- VIEW 1: GRID VIEW -->
          <div v-else-if="isGridView" class="projects-grid">
            <div
              v-for="asset in filteredAssets"
              :key="asset.asset_id"
              class="asset-item-card"
              :class="{ 'card-feedback-border': ['Revision', 'Revision Requested', 'Needs Revision', 'Feedback'].includes(asset.status) }"
              @click="router.push({ name: 'designer-asset-detail', params: { assetId: asset.asset_id } })"
            >
              <!-- Card Preview -->
              <div
                class="card-media-box"
              >
                <img
                  v-if="asset.cover_url"
                  :src="getPublicUrl(asset.cover_url)"
                  :alt="asset.asset_name + ' cover'"
                  class="thumb-img"
                  loading="lazy"
                />
                <img
                  v-else-if="isImage(asset.file_type)"
                  :src="getPublicUrl(asset.file_path)"
                  :alt="asset.asset_name"
                  class="thumb-img"
                  loading="lazy"
                />
                <div v-else class="thumb-doc-box">
                  <span class="doc-icon">{{ getFileIcon(asset.file_type) }}</span>
                  <span class="doc-type-label">{{ getFileTypeLabel(asset.file_type) }}</span>
                </div>

                <div class="card-media-overlay">
                  <span class="btn-view-overlay">View Details</span>
                </div>

                <span class="status-badge" :class="getStatusClass(asset.status)">
                  <span class="status-dot" :style="{ backgroundColor: getStatusDotColor(asset.status) }"></span>
                  {{ formatAssetStatusLabel(asset.status) }}
                </span>

                <span class="file-format-chip">
                  {{ getFileTypeLabel(asset.file_type) }}
                </span>
              </div>

              <!-- Urgent Revision Bar -->
              <div
                v-if="['Revision', 'Revision Requested', 'Needs Revision', 'Feedback'].includes(asset.status)"
                class="card-revision-stripe"
              >
                <span class="rev-stripe-text">⚠️ Revision Required</span>
                <button
                  class="btn-stripe-action"
                  @click.stop="openVersionModal(asset)"
                  title="Upload fixed version for Lead review"
                >
                  + Upload v{{ (asset.current_version || 1) + 1 }}
                </button>
              </div>

              <!-- Card Content Body -->
              <div class="card-content-body">
                <div class="card-title-row">
                  <h3 class="proj-title" :title="asset.asset_name">{{ asset.asset_name }}</h3>
                  <span class="version-tag">v{{ asset.current_version }}</span>
                </div>

                <div class="card-info-row">
                  <span class="proj-tag-badge">📁 {{ asset.project_name }}</span>
                  <span class="meta-date">{{ asset.date }}</span>
                </div>

                <div class="card-details-row">
                  <span>📦 {{ formatFileSize(asset.file_size) }}</span>
                  <span>👤 {{ asset.author }}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- VIEW 2: LIST TABLE VIEW -->
          <div v-else class="assets-table-card">
            <table class="assets-table">
              <thead>
                <tr>
                  <th>Deliverable & Project</th>
                  <th>Status</th>
                  <th>Version</th>
                  <th>Date</th>
                  <th>Size</th>
                  <th class="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="asset in filteredAssets"
                  :key="asset.asset_id"
                  class="table-row-item"
                  @click="router.push({ name: 'designer-asset-detail', params: { assetId: asset.asset_id } })"
                >
                  <td class="col-title-thumb">
                    <div class="tbl-media-wrap">
                      <img
                        v-if="asset.cover_url"
                        :src="getPublicUrl(asset.cover_url)"
                        class="tbl-thumb"
                      />
                      <img
                        v-else-if="isImage(asset.file_type)"
                        :src="getPublicUrl(asset.file_path)"
                        class="tbl-thumb"
                      />
                      <div v-else class="tbl-doc-icon">
                        {{ getFileIcon(asset.file_type) }}
                      </div>
                      <div class="tbl-title-meta">
                        <span class="tbl-asset-name">{{ asset.asset_name }}</span>
                        <span class="tbl-project-name">📁 {{ asset.project_name }}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span class="status-badge" :class="getStatusClass(asset.status)">
                      <span class="status-dot" :style="{ backgroundColor: getStatusDotColor(asset.status) }"></span>
                      {{ formatAssetStatusLabel(asset.status) }}
                    </span>
                  </td>
                  <td>
                    <span class="version-tag">v{{ asset.current_version }}</span>
                  </td>
                  <td>
                    <span class="tbl-date">{{ asset.date }}</span>
                  </td>
                  <td>
                    <span class="tbl-size">{{ formatFileSize(asset.file_size) }}</span>
                  </td>
                  <td class="text-right" @click.stop>
                    <div class="tbl-actions">
                      <button
                        class="btn-action-solid"
                        @click="openVersionModal(asset)"
                        title="Upload New Version"
                      >
                        + Version
                      </button>
                      <button
                        class="btn-icon-link"
                        @click="openFileInNewTab(asset.file_path)"
                        title="Open file"
                      >
                        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2">
                          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                          <polyline points="15 3 21 3 21 9"/>
                          <line x1="10" y1="14" x2="21" y2="3"/>
                        </svg>
                      </button>
                      <button
                        class="btn-icon-link del-link"
                        @click="confirmDelete(asset)"
                        title="Delete"
                      >
                        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2">
                          <polyline points="3 6 5 6 21 6"/>
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/>
                        </svg>
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

        </div>

    <!-- ====== UPLOAD MODAL ====== -->
    <div v-if="showUploadModal" class="modal-overlay" @click.self="showUploadModal = false">
      <div class="modal-card">
        <div class="modal-header">
          <h2>Upload New Asset</h2>
          <button class="btn-modal-close" @click="showUploadModal = false">✕</button>
        </div>

        <form @submit.prevent="uploadAsset" class="modal-form-body">
          <div class="form-group">
            <label>Project <span class="req">*</span></label>
            <select v-model="uploadForm.project_id" @change="onProjectChangeForUpload" class="form-input" required>
              <option value="">-- Select Target Project --</option>
              <option v-for="p in projects" :key="p.project_id" :value="p.project_id">
                📁 {{ p.project_name }}
              </option>
            </select>
          </div>

          <div class="form-group">
            <div class="label-row">
              <label>Asset / Task Name <span class="req">*</span></label>
              <button
                v-if="assignedTasksForUpload.length > 0"
                type="button"
                class="btn-mode-toggle"
                @click="isCustomAssetNameMode = !isCustomAssetNameMode; if (isCustomAssetNameMode) { selectedTaskIdForUpload = ''; selectedTaskObject = null; }"
              >
                {{ isCustomAssetNameMode ? '🎯 Select from Assigned Tasks' : '✏️ Type Custom Name' }}
              </button>
            </div>

            <select
              v-if="!isCustomAssetNameMode && assignedTasksForUpload.length > 0"
              :value="selectedTaskIdForUpload"
              @change="onSelectTaskForAssetName($event.target.value)"
              class="form-input"
              required
            >
              <option value="">-- Select Asset Name from Assigned Tasks --</option>
              <option
                v-for="t in assignedTasksForUpload"
                :key="t.task_id"
                :value="t.task_id"
              >
                🎯 {{ t.task_name }} {{ !uploadForm.project_id && t.projectName ? '(' + t.projectName + ')' : '' }} ({{ t.status }})
              </option>
              <option value="__custom__">✏️ Custom Asset Name (Enter manually)...</option>
            </select>

            <input
              v-else
              v-model="uploadForm.asset_name"
              type="text"
              placeholder="e.g., Hero Banner v1, Social Story Card"
              class="form-input"
              required
            />

            <div v-if="selectedTaskObject" class="task-preview-box">
              <div class="task-preview-top">
                <span class="preview-title">{{ selectedTaskObject.task_name }}</span>
                <span class="status-badge status-progress">{{ selectedTaskObject.status }}</span>
              </div>
              <p v-if="selectedTaskObject.description" class="preview-desc">{{ selectedTaskObject.description }}</p>
              <div v-if="selectedTaskObject.due_date" class="preview-deadline">
                <span>📅 Deadline: {{ formatDate(selectedTaskObject.due_date) }}</span>
              </div>
            </div>
          </div>

          <div class="form-group">
            <label>Artwork / Deliverable File <span class="req">*</span></label>
            <div
              class="upload-dropzone"
              :class="{ dragging: isDraggingMain }"
              @dragover.prevent="handleDragOverMain"
              @dragenter.prevent="isDraggingMain = true"
              @dragleave.prevent="handleDragLeaveMain"
              @drop.prevent="handleDropMain"
            >
              <input
                type="file"
                accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.zip,.psd,.ai,.svg"
                @change="handleUploadFileChange"
                class="hidden-file-input"
                id="mainAssetUpload"
              />
              <label for="mainAssetUpload" class="dropzone-label">
                <div class="dropzone-icon">📤</div>
                <div class="dropzone-text">
                  <span class="drop-main-txt">{{ uploadFile ? uploadFile.name : 'Click to select or drag & drop artwork file' }}</span>
                  <span class="drop-sub-txt">Supports PSD, AI, FIGMA, PNG, JPG, MP4, PDF, ZIP up to 500MB</span>
                </div>
              </label>
            </div>

            <div v-if="uploadFile" class="file-chosen-strip">
              <span>📎 {{ uploadFile.name }}</span>
              <span>{{ formatFileSize(uploadFile.size) }}</span>
            </div>
          </div>

          <div class="form-group">
            <label>Cover Thumbnail Image <span class="opt">(Optional)</span></label>
            <div class="cover-input-wrap">
              <input
                type="file"
                accept="image/*"
                @change="handleUploadCoverChange"
                class="hidden-file-input"
                id="coverAssetUpload"
              />
              <label for="coverAssetUpload" class="btn-cover-pick">
                <span>📷 {{ uploadCoverFile ? uploadCoverFile.name : 'Choose Cover Image' }}</span>
              </label>
            </div>
          </div>

          <div class="modal-actions">
            <button type="button" class="btn-modal-cancel" @click="showUploadModal = false">Cancel</button>
            <button type="submit" class="btn-modal-submit" :disabled="uploadLoading">
              {{ uploadLoading ? 'Uploading...' : 'Upload Asset' }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- ====== VERSION UPLOAD MODAL ====== -->
    <div v-if="showVersionModal && versionAsset" class="modal-overlay" @click.self="showVersionModal = false">
      <div class="modal-card modal-card-sm">
        <div class="modal-header">
          <h2>Upload New Version</h2>
          <button class="btn-modal-close" @click="showVersionModal = false">✕</button>
        </div>

        <form @submit.prevent="uploadNewVersion" class="modal-form-body">
          <div class="version-stepper-box">
            <div class="step-col">
              <span class="step-label">Current Version</span>
              <span class="step-val old">v{{ versionAsset.current_version }}</span>
            </div>
            <div class="step-arrow">➔</div>
            <div class="step-col">
              <span class="step-label">New Version</span>
              <span class="step-val new">v{{ (versionAsset.current_version || 1) + 1 }}</span>
            </div>
          </div>

          <div class="form-group">
            <label>Updated Artwork File <span class="req">*</span></label>
            <div
              class="upload-dropzone"
              :class="{ dragging: isDraggingVersion }"
              @dragover.prevent="handleDragOverVersion"
              @dragenter.prevent="isDraggingVersion = true"
              @dragleave.prevent="handleDragLeaveVersion"
              @drop.prevent="handleDropVersion"
            >
              <input
                type="file"
                accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.zip,.psd,.ai,.svg"
                @change="handleVersionFileChange"
                class="hidden-file-input"
                id="versionFileUploadInput"
              />
              <label for="versionFileUploadInput" class="dropzone-label">
                <div class="dropzone-icon">📤</div>
                <div class="dropzone-text">
                  <span class="drop-main-txt">{{ versionFile ? versionFile.name : 'Select updated artwork file' }}</span>
                  <span class="drop-sub-txt">All comments and audit history will be preserved</span>
                </div>
              </label>
            </div>

            <div v-if="versionFile" class="file-chosen-strip">
              <span>📎 {{ versionFile.name }}</span>
              <span>{{ formatFileSize(versionFile.size) }}</span>
            </div>
          </div>

          <div class="modal-actions">
            <button type="button" class="btn-modal-cancel" @click="showVersionModal = false">Cancel</button>
            <button type="submit" class="btn-modal-submit" :disabled="versionUploadLoading">
              {{ versionUploadLoading ? 'Uploading...' : 'Submit v' + ((versionAsset.current_version || 1) + 1) }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- ====== DELETE CONFIRMATION MODAL ====== -->
    <div v-if="showDeleteConfirm && deletingAsset" class="modal-overlay" @click.self="cancelDelete">
      <div class="modal-card modal-card-sm">
        <div class="modal-header">
          <h2>Delete Asset</h2>
          <button class="btn-modal-close" @click="cancelDelete">✕</button>
        </div>
        <div class="delete-dialog-content">
          <div class="dialog-icon-danger">⚠️</div>
          <h4>Permanently delete this asset?</h4>
          <p>
            Are you sure you want to delete <strong>{{ deletingAsset.asset_name }}</strong>? This will permanently remove the file and all previous versions.
          </p>
          <div class="modal-actions">
            <button class="btn-modal-cancel" @click="cancelDelete">Cancel</button>
            <button class="btn-modal-danger" :disabled="deleteLoading" @click="deleteAsset">
              {{ deleteLoading ? 'Deleting...' : 'Delete Permanently' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </DashboardLayout>
</template>

<style scoped>
/* =========================================================================
   PAGE CONTAINER & TYPOGRAPHY (CONSISTENT WITH OTHER PAGES)
   ========================================================================= */

.designer-assets-wrapper {
  padding: 24px 32px 64px 32px;
  background-color: #f8fafc;
  min-height: 100vh;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  color: #0f172a;
  box-sizing: border-box;
}

button, input, select, textarea {
  font-family: inherit;
}

/* =========================================================================
   1. TOP CONTROL BAR
   ========================================================================= */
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

.btn-upload-primary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  background: #0152cc;
  border: none;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 700;
  color: #ffffff;
  cursor: pointer;
  box-shadow: 0 2px 6px rgba(1, 82, 204, 0.25);
  transition: all 0.15s ease;
}

.btn-upload-primary:hover {
  background: #0143a3;
  transform: translateY(-1px);
}

/* =========================================================================
   2. METRICS STATS BANNER
   ========================================================================= */
.metrics-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
  margin-bottom: 20px;
}

.metric-card {
  background: #ffffff;
  border-radius: 14px;
  padding: 16px 18px;
  border: 1px solid #e2e8f0;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
  display: flex;
  align-items: center;
  gap: 14px;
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
  width: 42px;
  height: 42px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.metric-icon-box.blue {
  background: #eff6ff;
  color: #2563eb;
}

.metric-icon-box.green {
  background: #f0fdf4;
  color: #16a34a;
}

.metric-icon-box.amber {
  background: #fffbeb;
  color: #d97706;
}

.metric-icon-box.red {
  background: #fff1f2;
  color: #e11d48;
}

.metric-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.metric-label {
  font-size: 11.5px;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.3px;
}

.metric-num-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-top: 2px;
}

.metric-num {
  font-size: 24px;
  font-weight: 800;
  color: #0f172a;
  line-height: 1;
}

.metric-sub {
  font-size: 11.5px;
  color: #94a3b8;
  white-space: nowrap;
}

/* =========================================================================
   3. INTEGRATED FILTER BAR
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
  max-width: 360px;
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
  box-sizing: border-box;
}

.search-input:focus {
  background: #ffffff;
  border-color: #0152cc;
  box-shadow: 0 0 0 2px rgba(1, 82, 204, 0.12);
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

.filter-controls-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.select-dropdown {
  height: 34px;
  padding: 0 24px 0 10px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 600;
  color: #334155;
  outline: none;
  cursor: pointer;
  appearance: none;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 8px center;
}

.select-dropdown:focus {
  border-color: #0152cc;
  background-color: #ffffff;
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

.filter-pill.pill-approval.active,
.filter-pill.pill-approved.active {
  background: #10b981;
}

.filter-pill.pill-feedback.active {
  background: #ec4899;
}

.filter-pill.pill-complete.active {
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

/* =========================================================================
   4. GRID VIEW CARDS
   ========================================================================= */
.projects-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 16px;
}

.asset-item-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 14px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  transition: all 0.18s ease;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.02);
  cursor: pointer;
}

.asset-item-card:hover {
  transform: translateY(-2px);
  border-color: #cbd5e1;
  box-shadow: 0 8px 18px -4px rgba(15, 23, 42, 0.06);
}

.asset-item-card.card-feedback-border {
  border-color: #fecdd3;
}

.card-media-box {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 10;
  background: #f1f5f9;
  overflow: hidden;
  cursor: pointer;
}

.thumb-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.2s ease;
}

.asset-item-card:hover .thumb-img {
  transform: scale(1.02);
}

.thumb-doc-box {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  background: linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%);
}

.doc-icon {
  font-size: 28px;
}

.doc-type-label {
  font-size: 9.5px;
  font-weight: 800;
  padding: 2px 6px;
  border-radius: 4px;
  background: #ffffff;
  color: #475569;
  border: 1px solid #cbd5e1;
}

.card-media-overlay {
  position: absolute;
  inset: 0;
  background: rgba(15, 23, 42, 0.35);
  backdrop-filter: blur(2px);
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.18s ease;
}

.asset-item-card:hover .card-media-overlay {
  opacity: 1;
}

.btn-view-overlay {
  background: #ffffff;
  color: #0f172a;
  font-size: 11px;
  font-weight: 700;
  padding: 6px 12px;
  border-radius: 999px;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.15);
}

/* Status Badges */
.status-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  z-index: 2;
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

.assets-table .status-badge {
  position: static;
  display: inline-flex;
}

.file-format-chip {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 2;
  font-size: 9px;
  font-weight: 800;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(15, 23, 42, 0.65);
  color: #ffffff;
}

/* Revision Banner */
.card-revision-stripe {
  background: #fff1f2;
  border-top: 1px solid #fecdd3;
  border-bottom: 1px solid #fecdd3;
  padding: 6px 10px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.rev-stripe-text {
  font-size: 10.5px;
  font-weight: 700;
  color: #be123c;
}

.btn-stripe-action {
  background: #e11d48;
  color: #ffffff;
  border: none;
  padding: 2px 7px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 700;
  cursor: pointer;
}

.btn-stripe-action:hover {
  background: #be123c;
}

/* Content Body */
.card-content-body {
  padding: 14px 16px 16px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1;
}

.card-title-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 6px;
}

.proj-title {
  font-size: 14.5px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
  line-height: 1.35;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.version-tag {
  font-size: 10px;
  font-weight: 800;
  padding: 2px 6px;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  border-radius: 4px;
  color: #475569;
  flex-shrink: 0;
}

.card-info-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11.5px;
  color: #64748b;
}

.proj-tag-badge {
  color: #0284c7;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.meta-date {
  color: #94a3b8;
  flex-shrink: 0;
}

.card-details-row {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: #94a3b8;
  margin-top: 2px;
}

/* Card Footer */
.card-footer-row {
  padding: 10px 14px;
  border-top: 1px solid #f1f5f9;
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: #ffffff;
}

.card-footer-left {
  display: flex;
  align-items: center;
  gap: 6px;
}

.btn-action-outline {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  padding: 5px 10px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
  color: #334155;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-action-outline:hover {
  background: #f8fafc;
  color: #0f172a;
}

.btn-action-solid {
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  padding: 5px 10px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
  color: #1d4ed8;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-action-solid:hover {
  background: #dbeafe;
}

.card-footer-right {
  display: flex;
  align-items: center;
  gap: 4px;
}

.btn-icon-link {
  background: transparent;
  border: 1px solid transparent;
  width: 26px;
  height: 26px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #64748b;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-icon-link:hover {
  background: #f1f5f9;
  color: #0f172a;
  border-color: #e2e8f0;
}

.btn-icon-link.del-link:hover {
  background: #fee2e2;
  color: #ef4444;
  border-color: #fecaca;
}

/* =========================================================================
   5. LIST VIEW TABLE
   ========================================================================= */
.assets-table-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 14px;
  overflow: hidden;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.02);
}

.assets-table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}

.assets-table th {
  background: #f8fafc;
  padding: 11px 16px;
  font-size: 11px;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  border-bottom: 1px solid #e2e8f0;
}

.table-row-item {
  border-bottom: 1px solid #f1f5f9;
  cursor: pointer;
  transition: background 0.15s ease;
}

.table-row-item:hover {
  background: #f8fafc;
}

.assets-table td {
  padding: 11px 16px;
  font-size: 12.5px;
  color: #334155;
  vertical-align: middle;
}

.col-title-thumb {
  min-width: 220px;
}

.tbl-media-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}

.tbl-thumb {
  width: 38px;
  height: 38px;
  border-radius: 6px;
  object-fit: cover;
  border: 1px solid #e2e8f0;
}

.tbl-doc-icon {
  width: 38px;
  height: 38px;
  border-radius: 6px;
  background: #f1f5f9;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
}

.tbl-title-meta {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.tbl-asset-name {
  font-weight: 700;
  color: #0f172a;
  font-size: 13px;
}

.tbl-project-name {
  font-size: 11px;
  color: #0284c7;
  font-weight: 600;
}

.tbl-date, .tbl-size {
  font-size: 11.5px;
  color: #64748b;
}

.tbl-actions {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 4px;
}

.text-right {
  text-align: right;
}

/* =========================================================================
   6. STATE BOXES
   ========================================================================= */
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
  border-top-color: #0152cc;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  margin-bottom: 8px;
}

.empty-icon-text {
  font-size: 38px;
  margin-bottom: 4px;
}

.empty-state-card h3 {
  font-size: 16px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}

.empty-state-card p {
  font-size: 12.5px;
  color: #64748b;
  max-width: 400px;
  margin: 4px 0 0;
}

.btn-empty-upload {
  margin-top: 12px;
  padding: 7px 16px;
  background: #0152cc;
  color: #ffffff;
  border: none;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

/* =========================================================================
   7. MODALS
   ========================================================================= */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.45);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 16px;
}

.modal-card {
  background: #ffffff;
  border-radius: 14px;
  width: 520px;
  max-width: 95vw;
  max-height: 90vh;
  overflow-y: auto;
  box-shadow: 0 20px 40px -10px rgba(0, 0, 0, 0.2);
  display: flex;
  flex-direction: column;
}

.modal-card-sm {
  width: 460px;
}

.modal-header {
  padding: 16px 20px;
  border-bottom: 1px solid #f1f5f9;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.modal-header h2 {
  font-size: 16px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}

.btn-modal-close {
  background: #f1f5f9;
  border: none;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  color: #64748b;
  font-size: 11px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.modal-form-body {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.label-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.form-group label {
  font-size: 11.5px;
  font-weight: 700;
  color: #475569;
  text-transform: uppercase;
  letter-spacing: 0.02em;
}

.req {
  color: #ef4444;
}

.opt {
  font-size: 10.5px;
  color: #94a3b8;
  text-transform: none;
  font-weight: normal;
}

.btn-mode-toggle {
  background: transparent;
  border: none;
  color: #0152cc;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  text-decoration: underline;
  padding: 0;
}

.form-input {
  padding: 8px 12px;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 7px;
  font-size: 12.5px;
  color: #0f172a;
  outline: none;
  box-sizing: border-box;
}

.form-input:focus {
  border-color: #0152cc;
  box-shadow: 0 0 0 2px rgba(1, 82, 204, 0.12);
}

.task-preview-box {
  margin-top: 4px;
  padding: 8px 12px;
  background: #f0f7ff;
  border: 1px solid #bae6fd;
  border-radius: 7px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.task-preview-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.preview-title {
  font-size: 12px;
  font-weight: 700;
  color: #0369a1;
}

.preview-desc {
  font-size: 11px;
  color: #475569;
  margin: 1px 0 0;
}

.preview-deadline {
  font-size: 10.5px;
  color: #0284c7;
  font-weight: 600;
}

.upload-dropzone {
  border: 2px dashed #cbd5e1;
  background: #f8fafc;
  border-radius: 8px;
  padding: 16px;
  transition: all 0.18s ease;
  cursor: pointer;
}

.upload-dropzone:hover,
.upload-dropzone.dragging {
  border-color: #0152cc;
  background: #eff6ff;
}

.hidden-file-input {
  display: none;
}

.dropzone-label {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 6px;
  cursor: pointer;
}

.dropzone-icon {
  font-size: 24px;
}

.dropzone-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.drop-main-txt {
  font-size: 12px;
  font-weight: 700;
  color: #334155;
}

.drop-sub-txt {
  font-size: 10.5px;
  color: #94a3b8;
}

.file-chosen-strip {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: #f1f5f9;
  border-radius: 6px;
  padding: 6px 10px;
  font-size: 11.5px;
  font-weight: 600;
  color: #334155;
  margin-top: 4px;
}

.cover-input-wrap {
  display: flex;
}

.btn-cover-pick {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 12px;
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  border-radius: 7px;
  font-size: 11.5px;
  font-weight: 600;
  color: #475569;
  cursor: pointer;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 6px;
}

.btn-modal-cancel {
  background: #ffffff;
  border: 1px solid #cbd5e1;
  color: #475569;
  padding: 7px 14px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.btn-modal-submit {
  background: #0152cc;
  border: none;
  color: #ffffff;
  padding: 7px 16px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.btn-modal-submit:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.version-stepper-box {
  display: flex;
  align-items: center;
  justify-content: space-around;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 10px;
}

.step-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

.step-label {
  font-size: 9.5px;
  font-weight: 700;
  text-transform: uppercase;
  color: #94a3b8;
}

.step-val.old {
  font-size: 15px;
  font-weight: 800;
  color: #64748b;
}

.step-val.new {
  font-size: 15px;
  font-weight: 800;
  color: #0152cc;
}

.step-arrow {
  color: #cbd5e1;
  font-size: 15px;
}

.delete-dialog-content {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 8px;
}

.dialog-icon-danger {
  font-size: 32px;
}

.delete-dialog-content h4 {
  font-size: 15px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}

.delete-dialog-content p {
  font-size: 12px;
  color: #64748b;
  margin: 0;
}

.btn-modal-danger {
  background: #ef4444;
  border: none;
  color: #ffffff;
  padding: 7px 14px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

@media (max-width: 1024px) {
  .designer-assets-wrapper {
    padding: 16px 16px 40px;
  }
  .metrics-grid {
    grid-template-columns: 1fr;
  }
  .projects-filter-bar {
    flex-direction: column;
    align-items: stretch;
  }
  .search-wrap {
    max-width: 100%;
  }
}
</style>