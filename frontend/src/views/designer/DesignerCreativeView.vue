<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DesignerSidebarNav from '../../components/DesignerSidebarNav.vue'
import TopNav from '../../components/TopNav.vue'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/auth'
import { notifyTelegramAssetUploaded } from '../../services/telegramService'

const route = useRoute()
const router = useRouter()

const authStore = useAuthStore()

const assets = ref([])
const projects = ref([])
const loading = ref(false)
const selectedProjectId = ref('')
const searchQuery = ref('')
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

// Detail / History modal
const showDetailModal = ref(false)
const viewingAsset = ref(null)
const assetVersions = ref([])
const versionsLoading = ref(false)

// Comment modal
const showCommentModal = ref(false)
const commentingAsset = ref(null)
const newComment = ref('')
const commentLoading = ref(false)
const assetComments = ref([])
const commentsLoading = ref(false)

// Delete confirmation
const showDeleteConfirm = ref(false)
const deletingAsset = ref(null)
const deleteLoading = ref(false)

// Status Filter Tabs
const statusFilterTab = ref('All')

const filteredAssets = computed(() => {
  let result = assets.value
  if (selectedProjectId.value) {
    result = result.filter(a => a.project_id === selectedProjectId.value)
  }

  // Filter by workflow status tab
  if (statusFilterTab.value === 'Needs Revision') {
    result = result.filter(a => a.status === 'Revision' || a.status === 'Revision Requested')
  } else if (statusFilterTab.value === 'Under Review') {
    result = result.filter(a => ['Pending', 'Review Required', 'In Progress'].includes(a.status))
  } else if (statusFilterTab.value === 'Approved') {
    result = result.filter(a => a.status === 'Approved')
  } else if (statusFilterTab.value === 'Draft') {
    result = result.filter(a => a.status === 'Draft')
  }

  if (searchQuery.value.trim()) {
    const q = searchQuery.value.toLowerCase()
    result = result.filter(a =>
      a.asset_name.toLowerCase().includes(q) ||
      a.file_name.toLowerCase().includes(q) ||
      a.status.toLowerCase().includes(q) ||
      (a.project_name && a.project_name.toLowerCase().includes(q))
    )
  }
  return result
})

const assetSummaryCards = computed(() => {
  const totalAssets = assets.value.length
  const approvedAssets = assets.value.filter(asset => asset.status === 'Approved').length
  const pendingAssets = assets.value.filter(asset => ['Pending', 'Draft', 'Revision'].includes(asset.status)).length

  return [
    {
      title: 'Total Assets',
      value: totalAssets.toLocaleString(),
      helper: 'All creative files in the workspace',
      tone: 'blue',
      icon: 'assets',
    },
    {
      title: 'Total Approvals',
      value: approvedAssets.toLocaleString(),
      helper: 'Assets marked as approved',
      tone: 'green',
      icon: 'approved',
    },
    {
      title: 'Total Pending',
      value: pendingAssets.toLocaleString(),
      helper: 'Assets waiting for review',
      tone: 'amber',
      icon: 'pending',
    },
  ]
})

function getStatusClass(status) {
  const map = {
    'Approved': 'approved',
    'Pending': 'pending',
    'Revision': 'revision',
    'Draft': 'pending',
  }
  return map[status] || 'pending'
}

function formatDate(dateStr) {
  if (!dateStr) return 'N/A'
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric'
  })
}

function formatDateTime(dateStr) {
  if (!dateStr) return 'N/A'
  return new Date(dateStr).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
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
  return '📄'
}

function isImage(fileType) {
  return fileType && fileType.startsWith('image/')
}

function getPublicUrl(storagePath) {
  if (!storagePath) return ''
  // If it's already a full URL, return as-is
  if (storagePath.startsWith('http://') || storagePath.startsWith('https://')) return storagePath
  // Convert storage path to public URL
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

    const { data: assignedTasks, error: assignError } = await supabase
      .from('task_assignments')
      .select('project_tasks!task_assignments_task_id_fkey(project_id)')
      .eq('designer_id', userId)
    if (assignError) throw assignError

    const projectIds = [...new Set((assignedTasks || [])
      .map(a => a.project_tasks?.project_id)
      .filter(Boolean))]

    if (projectIds.length === 0) {
      projects.value = []
      return
    }

    const { data, error } = await supabase
      .from('projects')
      .select('project_id, project_name, client_name')
      .in('project_id', projectIds)
      .order('project_name', { ascending: true })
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
      project_name: a.projects?.project_name || 'Unknown Project',
      uploaded_by: a.uploaded_by,
      file_name: a.file_name,
      file_path: a.file_path,
      file_type: a.file_type,
      file_size: a.file_size,
      current_version: a.current_version || 1,
      status: a.status || 'Pending',
      author: a.users?.name || 'Unknown',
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
}

function handleUploadCoverChange(e) {
  const f = e.target.files && e.target.files[0]
  if (!f) return
  uploadCoverFile.value = f
}

function openUploadModal() {
  uploadForm.value = { asset_name: '', project_id: '' }
  uploadFile.value = null
  uploadCoverFile.value = null
  showUploadModal.value = true
}

async function uploadAsset() {
  if (!uploadForm.value.asset_name.trim() || !uploadFile.value || !uploadForm.value.project_id) {
    alert('Please fill in all required fields (Asset Name, Project, and file).')
    return
  }
  uploadLoading.value = true
  try {
    // Check for duplicate asset name within the same project
    const { data: existingAsset, error: checkError } = await supabase
      .from('assets')
      .select('asset_id')
      .eq('project_id', uploadForm.value.project_id)
      .eq('asset_name', uploadForm.value.asset_name.trim())
      .maybeSingle()
    if (checkError && checkError.code !== 'PGRST116') throw checkError
    if (existingAsset) {
      alert('An asset with this name already exists in the selected project. Please use a different name.')
      uploadLoading.value = false
      return
    }

    const file = uploadFile.value
    const ext = file.name.split('.').pop()
    const timestamp = Date.now()
    const storagePath = `assets/files/${timestamp}-${file.name}`

    // Upload file to Supabase Storage
    const { data: storageData, error: storageError } = await supabase.storage
      .from('assets')
      .upload(storagePath, file, {
        contentType: file.type || 'application/octet-stream',
        upsert: false,
      })
    if (storageError) throw storageError

    const filePath = storageData.path

    // Upload cover image if selected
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

    // Get current user ID
    const userId = authStore.user?.id
    if (!userId) throw new Error('User not authenticated')

    // Insert into assets table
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

    // Insert into asset_versions table (version 1)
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

    // Dispatch Telegram notification directly to Creative Lead & Broadcast
    notifyTelegramAssetUploaded({
      assetId: assetData.asset_id,
      assetName: uploadForm.value.asset_name.trim(),
      projectId: uploadForm.value.project_id,
      uploaderId: userId,
      uploaderName: authStore.userName || authStore.user?.email,
      version: 1,
    }).catch(e => console.warn('Telegram notification error:', e))

    await syncProjectStatus(uploadForm.value.project_id)

    showUploadModal.value = false
    await fetchAssets()
  } catch (err) {
    console.error('uploadAsset error', err)
    alert('Failed to upload asset: ' + (err.message || err))
  } finally {
    uploadLoading.value = false
  }
}

// === VERSION UPLOAD ===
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
    const timestamp = Date.now()
    const storagePath = `assets/files/${timestamp}-${file.name}`

    // Upload file to Supabase Storage
    const { data: storageData, error: storageError } = await supabase.storage
      .from('assets')
      .upload(storagePath, file, {
        contentType: file.type || 'application/octet-stream',
        upsert: false,
      })
    if (storageError) throw storageError

    const filePath = storageData.path
    const userId = authStore.user?.id
    if (!userId) throw new Error('User not authenticated')

    const newVersionNumber = (versionAsset.value.current_version || 1) + 1

    // Update the assets table with new file info, incremented version, and reset status to Pending for review
    const { error: updateError } = await supabase
      .from('assets')
      .update({
        file_name: file.name,
        file_path: filePath,
        file_type: file.type || 'application/octet-stream',
        file_size: file.size,
        current_version: newVersionNumber,
        status: 'Pending',
      })
      .eq('asset_id', versionAsset.value.asset_id)
    if (updateError) throw updateError

    // Insert version record into asset_versions
    const { error: versionError } = await supabase
      .from('asset_versions')
      .insert({
        asset_id: versionAsset.value.asset_id,
        version_number: newVersionNumber,
        uploaded_by: userId,
        file_name: file.name,
        file_path: filePath,
        file_type: file.type || 'application/octet-stream',
        file_size: file.size,
      })
    if (versionError) throw versionError

    // Dispatch Telegram notification directly to Creative Lead & Broadcast
    notifyTelegramAssetUploaded({
      assetId: versionAsset.value.asset_id,
      assetName: versionAsset.value.asset_name,
      projectId: versionAsset.value.project_id,
      uploaderId: userId,
      uploaderName: authStore.userName || authStore.user?.email,
      version: newVersionNumber,
    }).catch(e => console.warn('Telegram notification error:', e))

    await syncProjectStatus(versionAsset.value.project_id)

    showVersionModal.value = false
    await fetchAssets()
  } catch (err) {
    console.error('uploadNewVersion error', err)
    alert('Failed to upload new version: ' + (err.message || err))
  } finally {
    versionUploadLoading.value = false
  }
}

// === DETAIL / VERSION HISTORY ===
async function openDetailModal(asset) {
  viewingAsset.value = asset
  showDetailModal.value = true
  versionsLoading.value = true
  assetVersions.value = []
  assetComments.value = []
  try {
    const { data, error } = await supabase
      .from('asset_versions')
      .select('*, users!asset_versions_uploaded_by_fkey(name)')
      .eq('asset_id', asset.asset_id)
      .order('version_number', { ascending: false })
    if (error) throw error
    assetVersions.value = (data || []).map(v => ({
      ...v,
      author: v.users?.name || 'Unknown',
    }))
  } catch (err) {
    console.error('fetchVersions error', err)
  } finally {
    versionsLoading.value = false
  }
  // Fetch comments
  await fetchComments(asset.asset_id)
}

function closeDetailModal() {
  showDetailModal.value = false
  viewingAsset.value = null
  assetVersions.value = []
  assetComments.value = []
}

// === COMMENTS ===
async function fetchComments(assetId) {
  commentsLoading.value = true
  try {
    const { data, error } = await supabase
      .from('comments')
      .select('*, users!comments_comment_by_fkey(name)')
      .eq('asset_id', assetId)
      .order('created_at', { ascending: true })
    if (error) throw error
    assetComments.value = (data || []).map(c => ({
      ...c,
      author: c.users?.name || 'Unknown',
    }))
  } catch (err) {
    console.error('fetchComments error', err)
  } finally {
    commentsLoading.value = false
  }
}

function openCommentModal(asset) {
  commentingAsset.value = asset
  newComment.value = ''
  showCommentModal.value = true
}

async function submitComment() {
  if (!newComment.value.trim() || !commentingAsset.value) {
    alert('Please enter a comment.')
    return
  }
  commentLoading.value = true
  try {
    const userId = authStore.user?.id
    if (!userId) throw new Error('User not authenticated')

    const currentAssetId = commentingAsset.value.asset_id

    const { data, error } = await supabase
      .from('comments')
      .insert({
        asset_id: currentAssetId,
        project_id: commentingAsset.value.project_id,
        comment_by: userId,
        comment: newComment.value.trim(),
      })
      .select('*, users!comments_comment_by_fkey(name)')
      .single()
    if (error) throw error

    showCommentModal.value = false
    commentingAsset.value = null
    newComment.value = ''

    // Refresh comments in real-time if detail modal is open for the same asset
    if (viewingAsset.value && viewingAsset.value.asset_id === currentAssetId) {
      await fetchComments(currentAssetId)
    }
  } catch (err) {
    console.error('submitComment error', err)
    alert('Failed to submit comment: ' + (err.message || err))
  } finally {
    commentLoading.value = false
  }
}

async function deleteComment(commentId) {
  try {
    const { error } = await supabase
      .from('comments')
      .delete()
      .eq('comment_id', commentId)
    if (error) throw error
    assetComments.value = assetComments.value.filter(c => c.comment_id !== commentId)
  } catch (err) {
    console.error('deleteComment error', err)
    alert('Failed to delete comment: ' + (err.message || err))
  }
}

// === DELETE ASSET ===
function confirmDelete(asset) {
  deletingAsset.value = asset
  showDeleteConfirm.value = true
}

async function deleteAsset() {
  if (!deletingAsset.value) return
  deleteLoading.value = true
  try {
    // Delete version records first
    const { error: versionError } = await supabase
      .from('asset_versions')
      .delete()
      .eq('asset_id', deletingAsset.value.asset_id)
    if (versionError) throw versionError

    // Delete the asset record
    const { error: assetError } = await supabase
      .from('assets')
      .delete()
      .eq('asset_id', deletingAsset.value.asset_id)
    if (assetError) throw assetError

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

function cancelDelete() {
  showDeleteConfirm.value = false
  deletingAsset.value = null
}

function formatAssetStatusLabel(status) {
  const map = {
    'Pending': 'Waiting for Feedback',
    'Draft': 'Waiting for Feedback',
    'Revision': 'Needs Revision',
    'Approved': 'Approved',
  }
  return map[status] || status || 'Waiting for Feedback'
}

// Derive project status from assets table statuses
function getDerivedProjectStatusFromAssets(assets, existingStatus = null) {
  if (!assets || assets.length === 0) return 'Planning'
  
  const statuses = assets.map(a => a.status)
  const allApproved = statuses.every(s => s === 'Approved')
  const anyRevision = statuses.some(s => s === 'Revision')
  const anyPending = statuses.some(s => s === 'Pending' || s === 'Draft')
  
  if (existingStatus === 'Completed') return 'Completed'
  if (allApproved) return 'Approved'
  if (anyRevision) return 'In Progress'
  if (anyPending) return 'In Progress'
  return 'Planning'
}

// Sync project status in the database based on all assets in the project
async function syncProjectStatus(projectId) {
  if (!projectId) return
  try {
    const { data: assets, error } = await supabase
      .from('assets')
      .select('status')
      .eq('project_id', projectId)
    if (error) throw error
    
    const { data: curProj } = await supabase
      .from('projects')
      .select('status, completed_date')
      .eq('project_id', projectId)
      .single()

    const derivedStatus = getDerivedProjectStatusFromAssets(assets || [], curProj?.status)
    const updatePayload = { status: derivedStatus }
    if (derivedStatus === 'Completed' && !curProj?.completed_date) {
      updatePayload.completed_date = new Date().toISOString()
    }
    
    await supabase
      .from('projects')
      .update(updatePayload)
      .eq('project_id', projectId)
  } catch (err) {
    console.error('syncProjectStatus error', err)
  }
}

// === STATUS UPDATE ===
async function updateStatus(asset, newStatus) {
  try {
    const userId = authStore.user?.id
    const updateData = { status: newStatus }
    // If approving, track who approved
    if (newStatus === 'Approved' && userId) {
      updateData.approved_by = userId
    }
    const { error } = await supabase
      .from('assets')
      .update(updateData)
      .eq('asset_id', asset.asset_id)
    if (error) throw error
    
    // Sync project status based on all assets
    await syncProjectStatus(asset.project_id)
    
    await fetchAssets()
  } catch (err) {
    console.error('updateStatus error', err)
    alert('Failed to update status: ' + (err.message || err))
  }
}

// Auto-open detail modal when navigating with assetId query parameter
watch(() => route.query.assetId, (newAssetId) => {
  if (newAssetId && assets.value.length > 0) {
    const asset = assets.value.find(a => a.asset_id === newAssetId)
    if (asset) {
      openDetailModal(asset)
    }
  }
})

onMounted(() => {
  fetchProjects()
  fetchAssets()
  
  // Real-time subscription for assets changes
  const assetsSubscription = supabase
    .channel('assets-changes')
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'assets' },
      () => {
        fetchAssets()
      }
    )
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'projects' },
      () => {
        fetchProjects()
      }
    )
    .subscribe()
  
  // Cleanup subscription on unmount
  onBeforeUnmount(() => {
    supabase.removeChannel(assetsSubscription)
  })
})
</script>

<template>
  <div class="dashboard-layout">
    <DesignerSidebarNav />
    <main class="dashboard-main">
      <TopNav />
      <div class="dashboard-content">
        <div class="creative-assets-workspace">
      <!-- ====== CLEAN HEADER ====== -->
      <div class="page-header">
        <div class="page-header-top">
          <div>
            <h1 class="page-title">Creative Assets</h1>
            <p class="page-subtitle">Manage, review, and organize all your creative files in one place.</p>
          </div>
        </div>

        <div class="page-toolbar">
          <div class="toolbar-left">
            <div class="search-box">
              <svg class="search-box-icon" viewBox="0 0 24 24" width="16" height="16">
                <circle cx="11" cy="11" r="8" stroke="currentColor" stroke-width="1.5" fill="none"/>
                <path d="M21 21L16.65 16.65" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
              </svg>
              <input v-model="searchQuery" type="text" placeholder="Search assets by name, file, project, or status..." class="search-box-input" />
            </div>
          </div>
          <div class="toolbar-right">
            <div class="filter-group">
              <div class="filter-select-wrap">
                <svg class="filter-select-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M22 3H2L10 13.46V19L14 21V13.46L22 3Z"/>
                </svg>
                <select v-model="selectedProjectId" @change="fetchAssets">
                  <option value="">All Projects</option>
                  <option v-for="p in projects" :key="p.project_id" :value="p.project_id">
                    {{ p.project_name }}
                  </option>
                </select>
              </div>
            </div>
            <div class="view-toggle">
              <button class="toggle-btn" :class="{ active: isGridView }" @click="isGridView = true" title="Grid view">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
              </button>
              <button class="toggle-btn" :class="{ active: !isGridView }" @click="isGridView = false" title="List view">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
              </button>
            </div>
            <button class="btn-upload" @click="openUploadModal">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg>
              Upload
            </button>
          </div>
        </div>
      </div>

      <!-- Summary Cards -->
      <div class="summary-row">
        <div v-for="card in assetSummaryCards" :key="card.title" class="summary-card" :class="card.tone">
          <div class="summary-card-top">
            <div class="summary-icon-wrap">
              <svg v-if="card.icon === 'assets'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M4 7.5L12 3L20 7.5V16.5L12 21L4 16.5V7.5Z"/>
                <path d="M12 21V12"/>
                <path d="M20 7.5L12 12L4 7.5"/>
              </svg>
              <svg v-else-if="card.icon === 'approved'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.3">
                <path d="M20 6L9 17L4 12" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
              <svg v-else viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 8V12" stroke-linecap="round"/>
                <path d="M12 16H12.01" stroke-linecap="round"/>
                <path d="M10.29 3.86L1.82 18A2 2 0 0 0 3.54 21H20.46A2 2 0 0 0 22.18 18L13.71 3.86A2 2 0 0 0 10.29 3.86Z"/>
              </svg>
            </div>
            <span class="summary-pill">{{ card.title }}</span>
          </div>
          <div class="summary-value">{{ card.value }}</div>
          <p class="summary-helper">{{ card.helper }}</p>
        </div>
      </div>

      <!-- Workflow Filter Tabs -->
      <div class="workflow-tabs-container">
        <div class="workflow-tabs-pills">
          <button
            v-for="tab in [
              { id: 'All', label: 'All Assets', count: assets.length },
              { id: 'Needs Revision', label: '⚠️ Needs Revision', count: assets.filter(a => a.status === 'Revision' || a.status === 'Revision Requested').length },
              { id: 'Under Review', label: '⏳ Under Review', count: assets.filter(a => ['Pending', 'Review Required', 'In Progress'].includes(a.status)).length },
              { id: 'Approved', label: '✅ Approved', count: assets.filter(a => a.status === 'Approved').length },
              { id: 'Draft', label: '📝 Drafts', count: assets.filter(a => a.status === 'Draft').length }
            ]"
            :key="tab.id"
            class="workflow-tab-btn"
            :class="{ active: statusFilterTab === tab.id, alert: tab.id === 'Needs Revision' && tab.count > 0 }"
            @click="statusFilterTab = tab.id"
          >
            <span>{{ tab.label }}</span>
            <span class="tab-badge-num">{{ tab.count }}</span>
          </button>
        </div>
      </div>

      <!-- Loading -->
      <div v-if="loading" class="loading-state">
        <p>Loading assets...</p>
      </div>

      <!-- Empty state -->
      <div v-else-if="filteredAssets.length === 0" class="empty-state">
        <div class="empty-icon">📂</div>
        <h3>No assets found</h3>
        <p v-if="selectedProjectId">Try selecting a different project or upload a new asset.</p>
        <p v-else>Upload your first creative asset to get started.</p>
        <button class="btn-upload" @click="openUploadModal">Upload Asset</button>
      </div>

      <!-- Assets Grid -->
      <div v-else :class="['assets-display-structure', isGridView ? 'grid-format' : 'list-format']">
        <div v-for="asset in filteredAssets" :key="asset.asset_id" class="asset-item-card" :class="{ 'needs-revision-card': asset.status === 'Revision' || asset.status === 'Revision Requested' }">
          
          <div class="preview-thumbnail-wrapper" @click="router.push({ name: 'designer-asset-detail', params: { assetId: asset.asset_id } })">
            <img v-if="asset.cover_url" :src="getPublicUrl(asset.cover_url)" :alt="asset.asset_name + ' cover'" class="thumbnail-img" />
            <img v-else-if="isImage(asset.file_type)" :src="getPublicUrl(asset.file_path)" :alt="asset.asset_name" class="thumbnail-img" />
            <div v-else class="file-type-preview">
              <span class="file-type-icon-large">{{ getFileIcon(asset.file_type) }}</span>
              <span class="file-type-label">{{ asset.file_type?.split('/').pop()?.toUpperCase() || 'FILE' }}</span>
            </div>
            <span class="status-badge-indicator" :class="getStatusClass(asset.status)">
              <span class="dot"></span>{{ formatAssetStatusLabel(asset.status) }}
            </span>
          </div>

          <!-- Revision Quick Action Banner -->
          <div v-if="asset.status === 'Revision' || asset.status === 'Revision Requested'" class="revision-action-bar">
            <span class="rev-urgent-tag">⚠️ Revision Required</span>
            <button class="btn-quick-revision" @click.stop="openVersionModal(asset)" title="Upload fixed version for Lead review">
              + Upload v{{ (asset.current_version || 1) + 1 }}
            </button>
          </div>

          <div class="asset-meta-details">
            <div class="title-version-row">
              <h3 class="asset-title-text" :title="asset.asset_name">{{ asset.asset_name }}</h3>
              <span class="version-tag">v{{ asset.current_version }}</span>
            </div>

            <div class="attribution-row">
              <div class="attr-block">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                <span>{{ asset.author }}</span>
              </div>
              <div class="attr-block">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M22 19C22 20.1 21.1 21 20 21H4C2.9 21 2 20.1 2 19V5C2 3.9 2.9 3 4 3H9L11 5H20C21.1 5 22 5.9 22 7V19Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>
                <span>{{ asset.project_name }}</span>
              </div>
              <div class="attr-block">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                <span>{{ asset.date }}</span>
              </div>
            </div>

            <div class="asset-footer-metrics">
              <div class="footer-actions">
                <button class="btn-history-link" @click="router.push({ name: 'designer-asset-detail', params: { assetId: asset.asset_id } })">View History</button>
                <button class="btn-version-link" @click="openVersionModal(asset)" title="Upload new version">+ New Version</button>
              </div>
              <span class="file-size-indicator">{{ formatFileSize(asset.file_size) }}</span>
            </div>

            <!-- Quick actions row -->
            <div class="quick-actions-row">
              <button class="icon-btn-sm view-file-btn" title="Open file" @click="openFileInNewTab(asset.file_path)">
                <svg viewBox="0 0 24 24" width="14" height="14"><path d="M1 12S4 4 12 4S23 12 23 12S20 20 12 20S1 12 1 12Z" stroke="currentColor" stroke-width="1.5" fill="none"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.5" fill="none"/></svg>
              </button>
              <button class="icon-btn-sm delete-btn-sm" title="Delete" @click="confirmDelete(asset)">
                <svg viewBox="0 0 24 24" width="14" height="14"><path d="M3 6H21" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M19 6V20C19 21 18 22 17 22H7C6 22 5 21 5 20V6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M8 6V4C8 3 9 2 10 2H14C15 2 16 3 16 4V6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>
              </button>
            </div>
          </div>

        </div>
      </div>

      <!-- ====== UPLOAD MODAL ====== -->
      <div v-if="showUploadModal" class="modal-overlay" @click.self="showUploadModal = false">
        <div class="modal-card">
          <div class="modal-header">
            <h2>Upload New Asset</h2>
            <button class="modal-close" @click="showUploadModal = false">✕</button>
          </div>
          <form @submit.prevent="uploadAsset" class="modal-body-form">
            <div class="form-group">
              <label>Asset Name <span class="req">*</span></label>
              <input v-model="uploadForm.asset_name" type="text" placeholder="e.g., Hero Banner v1" required />
            </div>
            <div class="form-group">
              <label>Project <span class="req">*</span></label>
              <select v-model="uploadForm.project_id" required>
                <option value="">-- Select Project --</option>
                <option v-for="p in projects" :key="p.project_id" :value="p.project_id">
                  {{ p.project_name }}
                </option>
              </select>
            </div>
            <div class="form-group">
              <label>File <span class="req">*</span></label>
              <div 
                class="file-upload-wrapper"
                :class="{ 'dragging': isDraggingMain }"
                @dragover.prevent="handleDragOverMain"
                @dragenter.prevent="isDraggingMain = true"
                @dragleave.prevent="handleDragLeaveMain"
                @drop.prevent="handleDropMain"
              >
                <input type="file" accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.zip,.psd,.ai,.svg" @change="handleUploadFileChange" class="file-input" id="assetUploadFile" />
                <label for="assetUploadFile" class="file-upload-label">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 15V19C21 20.1 20.1 21 19 21H5C3.9 21 3 20.1 3 19V15"/><path d="M17 8L12 3L7 8"/><path d="M12 3V15"/></svg>
                  {{ uploadFile ? uploadFile.name : 'Choose file' }}
                </label>
              </div>
              <div v-if="uploadFile" class="file-info">
                <span>{{ getFileIcon(uploadFile.type) }} {{ uploadFile.name }}</span>
                <span class="file-size">{{ formatFileSize(uploadFile.size) }}</span>
              </div>
            </div>
            <div class="form-group">
              <label>Cover Image (optional)</label>
              <div class="file-upload-wrapper">
                <input type="file" accept="image/*" @change="handleUploadCoverChange" class="file-input" id="assetCoverUpload" />
                <label for="assetCoverUpload" class="file-upload-label">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 15V19C21 20.1 20.1 21 19 21H5C3.9 21 3 20.1 3 19V15"/><path d="M17 8L12 3L7 8"/><path d="M12 3V15"/></svg>
                  {{ uploadCoverFile ? uploadCoverFile.name : 'Choose cover image' }}
                </label>
              </div>
              <div v-if="uploadCoverFile" class="file-info">
                <span>🖼️ {{ uploadCoverFile.name }}</span>
                <span class="file-size">{{ formatFileSize(uploadCoverFile.size) }}</span>
              </div>
            </div>
            <div class="modal-actions">
              <button type="button" class="btn-cancel" @click="showUploadModal = false">Cancel</button>
              <button type="submit" class="btn-primary" :disabled="uploadLoading">
                {{ uploadLoading ? 'Uploading...' : 'Upload Asset' }}
              </button>
            </div>
          </form>
        </div>
      </div>

      <!-- ====== VERSION UPLOAD MODAL ====== -->
      <div v-if="showVersionModal && versionAsset" class="modal-overlay sub-modal" @click.self="showVersionModal = false">
        <div class="modal-card">
          <div class="modal-header">
            <h2>Upload New Version</h2>
            <button class="modal-close" @click="showVersionModal = false">✕</button>
          </div>
          <form @submit.prevent="uploadNewVersion" class="modal-body-form">
            <div class="version-info-box">
              <p><strong>Asset:</strong> {{ versionAsset.asset_name }}</p>
              <p><strong>Current Version:</strong> v{{ versionAsset.current_version }}</p>
              <p><strong>New Version:</strong> v{{ (versionAsset.current_version || 1) + 1 }}</p>
            </div>
            <div class="form-group">
              <label>New File <span class="req">*</span></label>
              <div 
                class="file-upload-wrapper"
                :class="{ 'dragging': isDraggingVersion }"
                @dragover.prevent="handleDragOverVersion"
                @dragenter.prevent="isDraggingVersion = true"
                @dragleave.prevent="handleDragLeaveVersion"
                @drop.prevent="handleDropVersion"
              >
                <input type="file" accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.zip,.psd,.ai,.svg" @change="handleVersionFileChange" class="file-input" id="versionFileUpload" />
                <label for="versionFileUpload" class="file-upload-label">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 15V19C21 20.1 20.1 21 19 21H5C3.9 21 3 20.1 3 19V15"/><path d="M17 8L12 3L7 8"/><path d="M12 3V15"/></svg>
                  {{ versionFile ? versionFile.name : 'Choose file' }}
                </label>
              </div>
              <div v-if="versionFile" class="file-info">
                <span>{{ getFileIcon(versionFile.type) }} {{ versionFile.name }}</span>
                <span class="file-size">{{ formatFileSize(versionFile.size) }}</span>
              </div>
            </div>
            <div class="modal-actions">
              <button type="button" class="btn-cancel" @click="showVersionModal = false">Cancel</button>
              <button type="submit" class="btn-primary" :disabled="versionUploadLoading">
                {{ versionUploadLoading ? 'Uploading...' : 'Upload Version' }}
              </button>
            </div>
          </form>
        </div>
      </div>

      <!-- ====== COMMENT MODAL ====== -->
      <div v-if="showCommentModal && commentingAsset" class="modal-overlay sub-modal" @click.self="showCommentModal = false">
        <div class="modal-card comment-card">
          <div class="modal-header">
            <h2>Add Comment</h2>
            <button class="modal-close" @click="showCommentModal = false">✕</button>
          </div>
          <div class="modal-body-form">
            <div class="form-group">
              <label>Asset</label>
              <div class="comment-asset-info">{{ commentingAsset.asset_name }}</div>
            </div>
            <div class="form-group">
              <label>Your Comment <span class="req">*</span></label>
              <textarea v-model="newComment" rows="4" placeholder="Enter your comment or feedback..." class="comment-textarea"></textarea>
            </div>
            <div class="modal-actions">
              <button type="button" class="btn-cancel" @click="showCommentModal = false">Cancel</button>
              <button type="button" class="btn-primary" :disabled="commentLoading || !newComment.trim()" @click="submitComment">
                {{ commentLoading ? 'Submitting...' : 'Submit Comment' }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- ====== DETAIL / VERSION HISTORY MODAL ====== -->
      <div v-if="showDetailModal && viewingAsset" class="modal-overlay" @click.self="closeDetailModal">
        <div class="modal-card detail-card">
          <div class="modal-header">
            <h2>{{ viewingAsset.asset_name }}</h2>
            <button class="modal-close" @click="closeDetailModal">✕</button>
          </div>
          <div class="detail-body">
            <!-- Current file preview -->
            <div class="detail-file-preview">
              <span class="detail-label">Current File (v{{ viewingAsset.current_version }})</span>
              <div v-if="isImage(viewingAsset.file_type)" class="file-preview-image">
                <img :src="getPublicUrl(viewingAsset.file_path)" :alt="viewingAsset.asset_name" @click="openFileInNewTab(viewingAsset.file_path)" style="cursor:pointer" />
              </div>
              <div v-else class="file-preview-doc">
                <span class="file-icon-large">{{ getFileIcon(viewingAsset.file_type) }}</span>
                <div class="file-info-text">
                  <a :href="getPublicUrl(viewingAsset.file_path)" target="_blank" class="file-link">{{ viewingAsset.file_name }}</a>
                  <span class="file-meta">{{ formatFileSize(viewingAsset.file_size) }} · {{ viewingAsset.file_type }}</span>
                </div>
              </div>
            </div>

            <!-- Details grid -->
            <div class="detail-grid">
              <div class="detail-item">
                <span class="detail-label">Status</span>
                <span class="detail-value">
                  <span class="status-badge-indicator" :class="getStatusClass(viewingAsset.status)">
                    <span class="dot"></span>{{ viewingAsset.status }}
                  </span>
                </span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Project</span>
                <span class="detail-value">{{ viewingAsset.project_name || 'N/A' }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Uploaded By</span>
                <span class="detail-value">{{ viewingAsset.author }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Created</span>
                <span class="detail-value">{{ viewingAsset.date }}</span>
              </div>
              <div v-if="viewingAsset.approved_by_name" class="detail-item">
                <span class="detail-label">Approved By</span>
                <span class="detail-value approved-by-value">✅ {{ viewingAsset.approved_by_name }}</span>
              </div>
              <div v-if="viewingAsset.approved_by" class="detail-item">
                <span class="detail-label">Approved Date</span>
                <span class="detail-value">{{ formatDate(viewingAsset.raw?.updated_at) }}</span>
              </div>
            </div>

            <!-- Quick actions -->
            <div class="detail-quick-actions">
              <button class="btn-secondary" @click="openFileInNewTab(viewingAsset.file_path)">Open File</button>
              <button class="btn-secondary" @click="openVersionModal(viewingAsset)">New Version</button>
              <button class="btn-secondary" @click="openCommentModal(viewingAsset)">Add Comment</button>
              <button v-if="viewingAsset.status !== 'Approved'" class="btn-primary-sm" @click="updateStatus(viewingAsset, 'Approved')">Approve</button>
              <button class="btn-danger" @click="confirmDelete(viewingAsset)">Delete</button>
            </div>

            <!-- Comments Section -->
            <div class="detail-comments-section">
              <span class="detail-label">Comments</span>
              <div v-if="commentsLoading" class="comments-loading">Loading comments...</div>
              <div v-else-if="assetComments.length === 0" class="comments-empty">No comments yet.</div>
              <div v-else class="comments-list">
                <div v-for="c in assetComments" :key="c.comment_id" class="comment-item">
                  <div class="comment-header">
                    <span class="comment-author">{{ c.author }}</span>
                    <span class="comment-date">{{ formatDateTime(c.created_at) }}</span>
                    <button v-if="authStore.user?.id === c.comment_by" class="comment-delete-btn" @click="deleteComment(c.comment_id)" title="Delete comment">✕</button>
                  </div>
                  <div class="comment-text">{{ c.comment }}</div>
                </div>
              </div>
              <button class="btn-add-comment" @click="openCommentModal(viewingAsset)">+ Add Comment</button>
            </div>

            <!-- Version History -->
            <div class="version-history-section">
              <span class="detail-label">Version History</span>
              
              <!-- Approval info -->
              <div v-if="viewingAsset.approved_by_name" class="approval-info-card">
                <span class="approval-info-icon">✅</span>
                <div class="approval-info-text">
                  <span class="approval-info-label">Approved by <strong>{{ viewingAsset.approved_by_name }}</strong></span>
                  <span v-if="viewingAsset.raw?.updated_at" class="approval-info-date">{{ formatDateTime(viewingAsset.raw.updated_at) }}</span>
                </div>
              </div>

              <div v-if="versionsLoading" class="versions-loading">Loading versions...</div>
              <div v-else-if="assetVersions.length === 0" class="versions-empty">No version history available.</div>
              <div v-else class="version-list">
                <div v-for="ver in assetVersions" :key="ver.version_id" class="version-item">
                  <div class="version-number-badge">v{{ ver.version_number }}</div>
                  <div class="version-details">
                    <a :href="getPublicUrl(ver.file_path)" target="_blank" class="version-file-name">{{ ver.file_name }}</a>
                    <div class="version-meta-row">
                      <span>{{ getFileIcon(ver.file_type) }} {{ formatFileSize(ver.file_size) }}</span>
                      <span class="version-separator">·</span>
                      <span>{{ ver.author }}</span>
                      <span class="version-separator">·</span>
                      <span>{{ formatDate(ver.created_at) }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ====== DELETE CONFIRM MODAL ====== -->
      <div v-if="showDeleteConfirm && deletingAsset" class="modal-overlay sub-modal" @click.self="cancelDelete">
        <div class="modal-card confirm-card">
          <div class="modal-header">
            <h2>Delete Asset</h2>
            <button class="modal-close" @click="cancelDelete">✕</button>
          </div>
          <div class="confirm-body">
            <div class="confirm-icon">⚠️</div>
            <p>Are you sure you want to delete <strong>{{ deletingAsset.asset_name }}</strong>?</p>
            <p class="confirm-subtext">This will permanently delete the asset and all its versions. This action cannot be undone.</p>
            <div class="modal-actions">
              <button class="btn-cancel" @click="cancelDelete">Cancel</button>
              <button class="btn-danger-confirm" :disabled="deleteLoading" @click="deleteAsset">
                {{ deleteLoading ? 'Deleting...' : 'Delete Permanently' }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Floating action button -->
      <div class="floating-action-trigger" @click="openUploadModal" title="Upload Asset">
        <span>+</span>
      </div>

        </div>
      </div>
    </main>
  </div>
</template>

<style scoped>
.dashboard-layout { display: flex; min-height: 100vh; background: #f9fafb; }
.dashboard-main { flex: 1; overflow-y: auto; display: flex; flex-direction: column; }
.dashboard-content { padding: 0; }

.creative-assets-workspace {
  padding: 32px 40px 64px;
  background-color: #f8fafc;
  min-height: 100vh;
  position: relative;
}

/* ============================================================ */
/* PAGE HEADER — Clean & Minimal                                */
/* ============================================================ */
.page-header {
  margin-bottom: 24px;
}

.page-header-top {
  margin-bottom: 20px;
}

.page-title {
  font-size: 26px;
  font-weight: 800;
  color: #0f172a;
  margin: 0 0 4px;
  letter-spacing: -0.03em;
  line-height: 1.2;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

.page-subtitle {
  font-size: 14px;
  color: #64748b;
  margin: 0;
  line-height: 1.5;
}

.page-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.toolbar-left {
  flex: 1;
  min-width: 0;
  max-width: 420px;
}

.search-box {
  position: relative;
  width: 100%;
}

.search-box-icon {
  position: absolute;
  left: 14px;
  top: 50%;
  transform: translateY(-50%);
  color: #94a3b8;
  pointer-events: none;
}

.search-box-input {
  width: 100%;
  padding: 10px 14px 10px 42px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  font-size: 13px;
  font-family: inherit;
  color: #0f172a;
  outline: none;
  box-sizing: border-box;
  transition: all 0.2s ease;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
}

.search-box-input::placeholder {
  color: #94a3b8;
}

.search-box-input:focus {
  border-color: #0152cc;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.08);
}

.toolbar-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.filter-group {
  display: flex;
  align-items: center;
}

.filter-select-wrap {
  position: relative;
}

.filter-select-icon {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: #94a3b8;
  pointer-events: none;
}

.filter-select-wrap select {
  padding: 9px 32px 9px 36px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  font-size: 13px;
  font-family: inherit;
  color: #334155;
  cursor: pointer;
  outline: none;
  min-width: 160px;
  appearance: none;
  -webkit-appearance: none;
  transition: all 0.2s ease;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
}

.filter-select-wrap select:focus {
  border-color: #0152cc;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.08);
}

.view-toggle {
  display: flex;
  background: #f1f5f9;
  border-radius: 8px;
  padding: 3px;
  gap: 2px;
}

.toggle-btn {
  background: transparent;
  border: none;
  padding: 6px 9px;
  border-radius: 6px;
  color: #94a3b8;
  cursor: pointer;
  display: flex;
  align-items: center;
  transition: all 0.2s ease;
}

.toggle-btn.active {
  background: #ffffff;
  color: #0152cc;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
}

.toggle-btn:hover:not(.active) {
  color: #64748b;
}

.btn-upload {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: #0152cc;
  color: #ffffff;
  border: none;
  padding: 10px 20px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.2s ease;
  white-space: nowrap;
  box-shadow: 0 1px 3px rgba(1, 82, 204, 0.2);
}

.btn-upload:hover {
  background: #0043b0;
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(1, 82, 204, 0.25);
}

/* Summary Cards */
.summary-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  margin-bottom: 24px;
}

.summary-card {
  position: relative;
  overflow: hidden;
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 14px;
  padding: 20px 22px;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
  transition: box-shadow 0.2s ease;
}

.summary-card:hover {
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.06);
}

.summary-card::after {
  content: '';
  position: absolute;
  inset: auto -24px -24px auto;
  width: 88px;
  height: 88px;
  border-radius: 999px;
  background: radial-gradient(circle, rgba(1, 82, 204, 0.1) 0%, rgba(1, 82, 204, 0) 68%);
  pointer-events: none;
}

.summary-card.green::after {
  background: radial-gradient(circle, rgba(16, 185, 129, 0.12) 0%, rgba(16, 185, 129, 0) 68%);
}

.summary-card.amber::after {
  background: radial-gradient(circle, rgba(245, 158, 11, 0.12) 0%, rgba(245, 158, 11, 0) 68%);
}

.summary-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.summary-icon-wrap {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.summary-card.blue .summary-icon-wrap {
  color: #0152cc;
  background: #eff6ff;
}

.summary-card.green .summary-icon-wrap {
  color: #10b981;
  background: #ecfdf5;
}

.summary-card.amber .summary-icon-wrap {
  color: #f59e0b;
  background: #fffbeb;
}

.summary-pill {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: 999px;
  background: #f8fafc;
  color: #64748b;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.02em;
  white-space: nowrap;
}

.summary-value {
  font-size: 28px;
  line-height: 1;
  font-weight: 800;
  color: #0f172a;
  letter-spacing: -0.03em;
  margin-bottom: 6px;
}

.summary-helper {
  margin: 0;
  font-size: 13px;
  color: #94a3b8;
}

@media (max-width: 1100px) {
  .summary-row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 720px) {
  .summary-row {
    grid-template-columns: 1fr;
  }
}

/* ============================================================ */
/* Asset Cards (unchanged logic, refined spacing)                */
/* ============================================================ */
.loading-state {
  text-align: center;
  padding: 60px;
  color: #64748b;
}

.empty-state {
  text-align: center;
  padding: 80px 20px;
  color: #64748b;
}
.empty-icon {
  font-size: 48px;
  margin-bottom: 16px;
}
.empty-state h3 {
  font-size: 18px;
  color: #334155;
  margin: 0 0 8px;
}
.empty-state p {
  font-size: 14px;
  margin: 0 0 20px;
  color: #94a3b8;
}

/* Assets Grid */
.assets-display-structure.grid-format {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 20px;
}

@media (max-width: 1280px) {
  .assets-display-structure.grid-format { grid-template-columns: repeat(3, 1fr); }
}
@media (max-width: 900px) {
  .assets-display-structure.grid-format { grid-template-columns: repeat(2, 1fr); }
}

.asset-item-card {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  transition: box-shadow 0.2s ease, transform 0.2s ease;
}

.asset-item-card:hover {
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.08);
  transform: translateY(-2px);
}

.preview-thumbnail-wrapper {
  position: relative;
  width: 100%;
  height: 150px;
  background-color: #f8fafc;
  cursor: pointer;
  overflow: hidden;
}

.thumbnail-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.file-type-preview {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: #f1f5f9;
}

.file-type-icon-large {
  font-size: 36px;
  line-height: 1;
}

.file-type-label {
  font-size: 11px;
  font-weight: 600;
  color: #94a3b8;
  margin-top: 6px;
}

.status-badge-indicator {
  position: absolute;
  top: 12px;
  left: 12px;
  font-size: 11px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 20px;
  display: flex;
  align-items: center;
  gap: 6px;
}

.status-badge-indicator.approved { background-color: #f0fdf4; color: #166534; }
.status-badge-indicator.pending { background-color: #fffbeb; color: #92400e; }
.status-badge-indicator.revision { background-color: #fef2f2; color: #991b1b; }

.status-badge-indicator .dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  display: inline-block;
}
.status-badge-indicator.approved .dot { background-color: #10b981; }
.status-badge-indicator.pending .dot { background-color: #f59e0b; }
.status-badge-indicator.revision .dot { background-color: #ef4444; }

.approved-by-badge {
  position: absolute;
  bottom: 8px;
  left: 8px;
  font-size: 10px;
  font-weight: 600;
  color: #166534;
  background: rgba(240, 253, 244, 0.9);
  padding: 2px 8px;
  border-radius: 10px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: calc(100% - 16px);
}

.asset-meta-details {
  padding: 16px;
  display: flex;
  flex-direction: column;
  flex-grow: 1;
}

.title-version-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.asset-title-text {
  font-size: 14px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
  min-width: 0;
  margin-right: 8px;
}

.version-tag {
  font-size: 11px;
  font-weight: 600;
  color: #94a3b8;
  justify-content: flex-start;
  padding: 2px 6px;
  border-radius: 4px;
  white-space: nowrap;
}

.attribution-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
  border-bottom: 1px solid #f8fafc;
  padding-bottom: 10px;
}

.attr-block {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #64748b;
}

.asset-footer-metrics {
  margin-top: auto;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.footer-actions {
  display: flex;
  gap: 8px;
}

.btn-history-link {
  background: transparent;
  border: none;
  font-size: 12px;
  font-weight: 600;
  color: #0152cc;
  cursor: pointer;
  padding: 0;
}

.btn-version-link {
  background: transparent;
  border: none;
  font-size: 12px;
  font-weight: 600;
  color: #10b981;
  cursor: pointer;
  padding: 0;
}

.file-size-indicator {
  font-size: 11px;
  color: #94a3b8;
  font-weight: 500;
}

.quick-actions-row {
  display: flex;
  gap: 4px;
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid #f1f5f9;
}

.icon-btn-sm {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: none;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  background: transparent;
  color: #9ca3af;
  transition: all 0.15s;
}
.icon-btn-sm:hover { background: #f1f5f9; }
.view-file-btn:hover { background: #f0fdf4; color: #22c55e; }
.approve-btn:hover { background: #f0fdf4; color: #10b981; }
.revise-btn:hover { background: #fef9c3; color: #854d0e; }
.comment-btn-sm:hover { background: #eff6ff; color: #0152cc; }
.delete-btn-sm:hover { background: #fef2f2; color: #ef4444; }

/* Modal styles */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.4);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}
/* Sub-modals (version, comment, delete) need higher z-index to appear above detail modal */
.modal-overlay.sub-modal {
  z-index: 1100;
}
.modal-card {
  background: white;
  border-radius: 14px;
  width: 520px;
  max-width: 90vw;
  max-height: 85vh;
  overflow-y: auto;
  box-shadow: 0 25px 50px rgba(0,0,0,0.15);
  animation: slideUp 0.25s ease;
}
@keyframes slideUp {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}
.detail-card { width: 620px; }
.confirm-card { width: 440px; }
.comment-card { width: 480px; }

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 20px 24px;
  border-bottom: 1px solid #f1f5f9;
}
.modal-header h2 { font-size: 16px; font-weight: 700; color: #0f172a; margin: 0; }
.modal-close {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  border: none;
  background: #f3f4f6;
  color: #6b7280;
  cursor: pointer;
  font-size: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.modal-close:hover { background: #e5e7eb; }

.modal-body-form {
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.form-group label {
  font-size: 12px;
  font-weight: 600;
  color: #475569;
}
.req { color: #ef4444; }

.form-group input, .form-group select, .form-group textarea {
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 8px 12px;
  font-size: 13px;
  outline: none;
  font-family: inherit;
  width: 100%;
  box-sizing: border-box;
}
.form-group input:focus, .form-group select:focus, .form-group textarea:focus {
  border-color: #0152cc;
}

.comment-textarea {
  resize: vertical;
  min-height: 80px;
}

.comment-asset-info {
  font-size: 13px;
  color: #334155;
  padding: 6px 0;
  font-weight: 500;
}

/* File Upload */
.file-upload-wrapper { position: relative; }
.file-upload-wrapper.dragging .file-upload-label {
  border-color: #22c55e;
  background: #f0fdf4;
  color: #16a34a;
  transform: scale(1.02);
}
.file-input { position: absolute; opacity: 0; width: 0; height: 0; }
.file-upload-label {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: 1px dashed #cbd5e1;
  border-radius: 6px;
  background: #f8fafc;
  font-size: 12px;
  color: #64748b;
  cursor: pointer;
  transition: all 0.15s;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.file-upload-label:hover {
  border-color: #0152cc;
  background: #eff6ff;
  color: #0152cc;
}
.file-info {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 6px 10px;
  background: #f8fafc;
  border-radius: 4px;
  font-size: 12px;
  color: #475569;
}
.file-size {
  color: #94a3b8;
  font-size: 11px;
}

.version-info-box {
  background: #f8fafc;
  border-radius: 8px;
  padding: 12px 16px;
}
.version-info-box p {
  margin: 4px 0;
  font-size: 13px;
  color: #475569;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 4px;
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
.btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }
.btn-primary-sm {
  padding: 6px 12px;
  border-radius: 6px;
  border: none;
  background: #10b981;
  font-size: 12px;
  font-weight: 600;
  color: white;
  cursor: pointer;
}
.btn-secondary {
  padding: 8px 16px;
  border-radius: 6px;
  border: 1px solid #e2e8f0;
  background: white;
  font-size: 12px;
  font-weight: 600;
  color: #475569;
  cursor: pointer;
}
.btn-danger {
  padding: 6px 12px;
  border-radius: 6px;
  border: 1px solid #fecaca;
  background: #fef2f2;
  font-size: 12px;
  font-weight: 600;
  color: #dc2626;
  cursor: pointer;
}
.btn-danger:hover {
  background: #fee2e2;
}
.btn-danger-confirm {
  padding: 8px 16px;
  border-radius: 6px;
  border: none;
  background: #ef4444;
  font-size: 12px;
  font-weight: 600;
  color: white;
  cursor: pointer;
}
.btn-danger-confirm:disabled { opacity: 0.6; cursor: not-allowed; }

/* Detail Modal */
.detail-body { padding: 24px; }

.detail-file-preview {
  margin-bottom: 20px;
  padding-bottom: 16px;
  border-bottom: 1px solid #f1f5f9;
}
.detail-file-preview .detail-label {
  margin-bottom: 8px;
  display: block;
}

.file-preview-image img {
  width: 100%;
  max-height: 300px;
  object-fit: cover;
  border-radius: 8px;
}
.file-preview-doc {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px;
  background: #f8fafc;
  border-radius: 8px;
}
.file-icon-large {
  font-size: 28px;
}
.file-info-text {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  min-width: 0;
}
.file-link {
  font-size: 14px;
  color: #0152cc;
  font-weight: 600;
  text-decoration: none;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.file-link:hover { text-decoration: underline; }
.file-meta {
  font-size: 12px;
  color: #94a3b8;
}

.detail-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  margin-bottom: 20px;
  padding-bottom: 16px;
  border-bottom: 1px solid #f1f5f9;
}
.detail-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.detail-label {
  font-size: 11px;
  font-weight: 600;
  color: #9ca3af;
  text-transform: uppercase;
  letter-spacing: 0.3px;
}
.detail-value {
  font-size: 14px;
  color: #334155;
  margin: 0;
}
.approved-by-value {
  color: #166534;
  font-weight: 600;
}

.detail-quick-actions {
  display: flex;
  gap: 8px;
  margin-bottom: 20px;
  padding-bottom: 16px;
  border-bottom: 1px solid #f1f5f9;
  flex-wrap: wrap;
}

/* Comments Section */
.detail-comments-section {
  margin-bottom: 20px;
  padding-bottom: 16px;
  border-bottom: 1px solid #f1f5f9;
}
.detail-comments-section .detail-label {
  margin-bottom: 12px;
  display: block;
}

.comments-loading, .comments-empty {
  font-size: 13px;
  color: #94a3b8;
  padding: 16px;
  text-align: center;
}

.comments-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 12px;
}
.comment-item {
  padding: 12px;
  background: #f8fafc;
  border-radius: 8px;
  border-left: 3px solid #0152cc;
}
.comment-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
.comment-author {
  font-size: 12px;
  font-weight: 700;
  color: #334155;
}
.comment-date {
  font-size: 11px;
  color: #94a3b8;
}
.comment-delete-btn {
  margin-left: auto;
  width: 20px;
  height: 20px;
  border-radius: 4px;
  border: none;
  background: transparent;
  color: #9ca3af;
  cursor: pointer;
  font-size: 11px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.comment-delete-btn:hover {
  background: #fef2f2;
  color: #ef4444;
}
.comment-text {
  font-size: 13px;
  color: #475569;
  line-height: 1.5;
  white-space: pre-wrap;
}

.btn-add-comment {
  background: transparent;
  border: 1px dashed #cbd5e1;
  border-radius: 6px;
  padding: 8px 16px;
  font-size: 12px;
  font-weight: 600;
  color: #0152cc;
  cursor: pointer;
  width: 100%;
  transition: all 0.15s;
}
.btn-add-comment:hover {
  border-color: #0152cc;
  background: #eff6ff;
}

/* Version History */
.version-history-section {
  margin-top: 0;
}
.version-history-section .detail-label {
  margin-bottom: 12px;
  display: block;
}

.approval-info-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  background: #f0fdf4;
  border: 1px solid #bbf7d0;
  border-radius: 8px;
  margin-bottom: 12px;
}
.approval-info-icon {
  font-size: 18px;
}
.approval-info-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.approval-info-label {
  font-size: 13px;
  color: #166534;
}
.approval-info-date {
  font-size: 11px;
  color: #6b7280;
}

.versions-loading, .versions-empty {
  font-size: 13px;
  color: #94a3b8;
  padding: 20px;
  text-align: center;
}

.version-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.version-item {
  display: flex;
  gap: 12px;
  padding: 12px;
  background: #f8fafc;
  border-radius: 8px;
  align-items: flex-start;
}
.version-number-badge {
  background: #0152cc;
  color: white;
  font-size: 11px;
  font-weight: 700;
  padding: 4px 8px;
  border-radius: 4px;
  white-space: nowrap;
  min-width: fit-content;
}
.version-details {
  flex: 1;
  min-width: 0;
}
.version-file-name {
  font-size: 13px;
  font-weight: 600;
  color: #0152cc;
  text-decoration: none;
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.version-file-name:hover { text-decoration: underline; }
.version-meta-row {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: #94a3b8;
  margin-top: 4px;
  flex-wrap: wrap;
}
.version-separator {
  color: #d1d5db;
}

/* Confirm modal */
.confirm-body {
  padding: 24px;
  text-align: center;
}
.confirm-icon {
  font-size: 40px;
  margin-bottom: 12px;
}
.confirm-body p {
  font-size: 14px;
  color: #475569;
  margin: 0 0 8px;
}
.confirm-subtext {
  font-size: 13px !important;
  color: #94a3b8 !important;
  margin-bottom: 20px !important;
}
.confirm-body .modal-actions {
  justify-content: center;
}

/* Floating action button */
.floating-action-trigger {
  position: fixed;
  bottom: 32px;
  right: 40px;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background-color: #0152cc;
  color: #ffffff;
  font-size: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(1, 82, 204, 0.3);
  z-index: 90;
}

/* Workflow Filter Tabs */
.workflow-tabs-container {
  margin-bottom: 20px;
}

.workflow-tabs-pills {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.workflow-tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 30px;
  font-size: 13px;
  font-weight: 600;
  color: #475569;
  cursor: pointer;
  transition: all 0.15s ease;
}

.workflow-tab-btn:hover {
  background: #f8fafc;
  color: #0f172a;
}

.workflow-tab-btn.active {
  background: #0152cc;
  border-color: #0152cc;
  color: #ffffff;
  box-shadow: 0 2px 8px rgba(1, 82, 204, 0.25);
}

.workflow-tab-btn.alert {
  border-color: #fca5a5;
  background: #fff1f2;
  color: #e11d48;
}

.workflow-tab-btn.alert.active {
  background: #e11d48;
  border-color: #e11d48;
  color: #ffffff;
}

.tab-badge-num {
  font-size: 11px;
  font-weight: 700;
  background: rgba(0, 0, 0, 0.08);
  padding: 2px 7px;
  border-radius: 12px;
}

.workflow-tab-btn.active .tab-badge-num {
  background: rgba(255, 255, 255, 0.25);
  color: #ffffff;
}

/* Revision Action Bar */
.needs-revision-card {
  border: 2px solid #fda4af !important;
  box-shadow: 0 4px 14px rgba(225, 29, 72, 0.08) !important;
}

.revision-action-bar {
  background: #fff1f2;
  border-bottom: 1px solid #fecdd3;
  padding: 8px 12px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.rev-urgent-tag {
  font-size: 11px;
  font-weight: 800;
  color: #be123c;
  text-transform: uppercase;
}

.btn-quick-revision {
  padding: 4px 10px;
  font-size: 11px;
  font-weight: 700;
  border-radius: 6px;
  border: none;
  background: #e11d48;
  color: #ffffff;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-quick-revision:hover {
  background: #be123c;
  transform: translateY(-1px);
}
</style>