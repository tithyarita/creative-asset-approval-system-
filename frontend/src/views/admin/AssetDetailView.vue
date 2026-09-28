<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/auth'
import { resolveProjectStatus } from '../../utils/projectStatus'
import {
  notifyTelegramAssetApproved,
  notifyTelegramRevisionRequested,
  notifyTelegramCommentAdded
} from '../../services/telegramService'
import AssetAnnotator from '../../components/AssetAnnotator.vue'
import VersionComparer from '../../components/VersionComparer.vue'
import Breadcrumbs from '../../components/common/Breadcrumbs.vue'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const breadcrumbs = computed(() => {
  if (!asset.value) return []
  return [
    { label: 'Admin', to: '/admin/dashboard' },
    { label: 'Creative Assets', to: '/admin/assets' },
    { label: asset.value.project_name || 'Project', to: `/admin/projects?projectId=${asset.value.project_id}` },
    { label: asset.value.asset_name || 'Asset' }
  ]
})

const showCompareModal = ref(false)
const asset = ref(null)
const loading = ref(true)
const assetVersions = ref([])
const versionsLoading = ref(false)
const assetComments = ref([])
const commentsLoading = ref(false)

// Toast feedback
const toast = ref({ show: false, message: '', type: 'success' })
function showToast(message, type = 'success') {
  toast.value = { show: true, message, type }
  setTimeout(() => {
    toast.value.show = false
  }, 3500)
}

// Inline comment submission
const newCommentText = ref('')
const commentSubmitting = ref(false)

const computedVersions = computed(() => {
  if (assetVersions.value.length > 0) {
    return assetVersions.value
  }
  if (asset.value) {
    return [{
      version_id: 'current',
      version_number: asset.value.current_version || 1,
      file_name: asset.value.file_name,
      file_path: asset.value.file_path,
      file_type: asset.value.file_type,
      file_size: asset.value.file_size,
      author: asset.value.author || 'Unknown',
      created_at: asset.value.created_at || new Date().toISOString(),
      isActive: true
    }]
  }
  return []
})

// Version upload modal
const showVersionModal = ref(false)
const versionUploadLoading = ref(false)
const versionFile = ref(null)

// Delete confirmation
const showDeleteConfirm = ref(false)
const deleteLoading = ref(false)

function getStatusClass(status) {
  const map = {
    'Approved': 'approved',
    'Pending': 'pending',
    'Revision': 'revision',
    'Draft': 'pending',
  }
  return map[status] || 'pending'
}

function getVersionStatusInfo(ver) {
  if (!asset.value || !ver) return { label: 'Unknown', class: 'pending', icon: '⏳', code: 'pending' }
  const vNum = Number(ver.version_number) || 1
  const curVerNum = Number(asset.value.current_version) || 1
  const assetStatus = asset.value.status

  if (vNum === curVerNum) {
    if (assetStatus === 'Approved') {
      return { label: 'Approved Final', class: 'approved', icon: '✓', code: 'approved' }
    }
    if (assetStatus === 'Revision') {
      return { label: 'Needs Revision', class: 'revision', icon: '⚠️', code: 'revision' }
    }
    return { label: 'Waiting for Feedback', class: 'pending', icon: '⏳', code: 'pending' }
  }

  if (vNum < curVerNum) {
    return { label: 'Previous (Revised)', class: 'superseded', icon: '↺', code: 'superseded' }
  }

  return { label: 'In Review (Newer)', class: 'pending', icon: '⏳', code: 'pending' }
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
  if (storagePath.startsWith('http://') || storagePath.startsWith('https://')) return storagePath
  const { data } = supabase.storage.from('assets').getPublicUrl(storagePath)
  return data?.publicUrl || storagePath
}

function openFileInNewTab(url) {
  window.open(getPublicUrl(url), '_blank')
}

function goBack() {
  router.push({ name: 'admin-assets' })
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

function getInitials(name) {
  if (!name) return '?'
  return name
    .split(' ')
    .filter(Boolean)
    .map(n => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

// Derive project status from assets table statuses
function getDerivedProjectStatusFromAssets(assets, existingStatus = null, startDate = null) {
  if (existingStatus === 'Completed') return 'Completed'
  if (!assets || assets.length === 0) {
    return resolveProjectStatus(existingStatus || 'Planning', startDate)
  }
  
  const statuses = assets.map(a => a.status)
  const allApproved = statuses.every(s => s === 'Approved')
  const anyRevision = statuses.some(s => s === 'Revision')
  const anyPending = statuses.some(s => s === 'Pending' || s === 'Draft')
  
  if (allApproved) return 'Approved'
  if (anyRevision) return 'In Progress'
  if (anyPending) return 'In Progress'
  return 'In Progress'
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
      .select('status, completed_date, start_date')
      .eq('project_id', projectId)
      .single()

    const derivedStatus = getDerivedProjectStatusFromAssets(assets || [], curProj?.status, curProj?.start_date)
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

async function fetchAsset() {
  const assetId = route.params.assetId
  if (!assetId) {
    goBack()
    return
  }

  loading.value = true
  try {
    const { data, error } = await supabase
      .from('assets')
      .select('*, users!assets_uploaded_by_fkey(name), projects!assets_project_id_fkey(project_name), approvedBy:users!assets_approved_by_fkey(name)')
      .eq('asset_id', assetId)
      .single()

    if (error) throw error
    if (!data) {
      goBack()
      return
    }

    asset.value = {
      asset_id: data.asset_id,
      asset_name: data.asset_name,
      project_id: data.project_id,
      project_name: data.projects?.project_name || 'Unknown Project',
      uploaded_by: data.uploaded_by,
      file_name: data.file_name,
      file_path: data.file_path,
      file_type: data.file_type,
      file_size: data.file_size,
      current_version: data.current_version || 1,
      status: data.status || 'Pending',
      author: data.users?.name || 'Unknown',
      approved_by: data.approved_by || null,
      approved_by_name: data.approvedBy?.name || null,
      date: formatDate(data.created_at),
      created_at: data.created_at,
      cover_url: data.cover_url || null,
      raw: data,
    }

    // Fetch versions
    await fetchVersions(assetId)
    // Fetch comments
    await fetchComments(assetId)
  } catch (err) {
    console.error('fetchAsset error', err)
    goBack()
  } finally {
    loading.value = false
  }
}

async function fetchVersions(assetId) {
  versionsLoading.value = true
  try {
    const { data, error } = await supabase
      .from('asset_versions')
      .select('*, users!asset_versions_uploaded_by_fkey(name)')
      .eq('asset_id', assetId)
      .order('version_number', { ascending: false })
    if (error) throw error
    assetVersions.value = (data || []).map(v => ({
      ...v,
      author: v.users?.name || 'Unknown',
      isActive: v.version_number === (asset.value?.current_version || 1)
    }))
  } catch (err) {
    console.error('fetchVersions error', err)
  } finally {
    versionsLoading.value = false
  }
}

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

// === STATUS UPDATE ===
async function updateStatus(newStatus) {
  if (!asset.value) return
  try {
    const userId = authStore.user?.id
    const updateData = { status: newStatus }
    if (newStatus === 'Approved' && userId) {
      updateData.approved_by = userId
    } else if (newStatus === 'Revision') {
      updateData.approved_by = null
    }

    const { error } = await supabase
      .from('assets')
      .update(updateData)
      .eq('asset_id', asset.value.asset_id)
    if (error) throw error

    // When approving, ensure approved version exists in asset_versions table
    if (newStatus === 'Approved') {
      const curVer = Number(asset.value.current_version) || 1
      const { data: existingApproved } = await supabase
        .from('asset_versions')
        .select('version_id')
        .eq('asset_id', asset.value.asset_id)
        .eq('version_number', curVer)

      if (!existingApproved || existingApproved.length === 0) {
        await supabase.from('asset_versions').insert({
          asset_id: asset.value.asset_id,
          version_number: curVer,
          uploaded_by: asset.value.uploaded_by || userId,
          file_name: asset.value.file_name,
          file_path: asset.value.file_path,
          file_type: asset.value.file_type,
          file_size: asset.value.file_size,
        })
      }

      // Keep all versions (v1, v2, v3...) intact

      notifyTelegramAssetApproved({
        assetId: asset.value.asset_id,
        assetName: asset.value.asset_name,
        projectId: asset.value.project_id,
        approverId: userId,
        approverName: authStore.userName || authStore.user?.email,
      }).catch(e => console.warn('Telegram approval notification error:', e))
      showToast(`Asset marked as Approved!`, 'success')
    } else if (newStatus === 'Revision') {
      notifyTelegramRevisionRequested({
        assetId: asset.value.asset_id,
        assetName: asset.value.asset_name,
        projectId: asset.value.project_id,
        requesterId: userId,
        requesterName: authStore.userName || authStore.user?.email,
      }).catch(e => console.warn('Telegram revision notification error:', e))
      showToast(`Revision requested for this asset`, 'warning')
    }
    
    // Sync project status based on all assets
    await syncProjectStatus(asset.value.project_id)
    await fetchAsset()
  } catch (err) {
    console.error('updateStatus error', err)
    showToast('Failed to update status: ' + (err.message || err), 'error')
  }
}

// === COMMENTS SUBMIT ===
async function submitComment(commentText, annotation = null) {
  if (!commentText || !commentText.trim()) return
  commentSubmitting.value = true
  try {
    const userId = authStore.user?.id
    if (!userId) throw new Error('User not authenticated')

    const newComment = {
      asset_id: asset.value.asset_id,
      comment: commentText.trim(),
      comment_by: userId,
      annotation_data: annotation || null,
    }

    const { error } = await supabase.from('comments').insert(newComment)
    if (error) throw error

    notifyTelegramCommentAdded({
      assetId: asset.value.asset_id,
      assetName: asset.value.asset_name,
      commenterName: authStore.userName || authStore.user?.email,
      commentPreview: commentText.trim().substring(0, 100),
    }).catch(e => console.warn('Telegram comment notification error:', e))

    newCommentText.value = ''
    showToast('Feedback comment added', 'success')
    await fetchComments(asset.value.asset_id)
  } catch (err) {
    console.error('submitComment error', err)
    showToast('Failed to submit comment: ' + (err.message || err), 'error')
  } finally {
    commentSubmitting.value = false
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
    showToast('Comment deleted', 'success')
  } catch (err) {
    console.error('deleteComment error', err)
    showToast('Failed to delete comment: ' + (err.message || err), 'error')
  }
}

// === VERSION UPLOAD ===
function handleVersionFileChange(e) {
  const f = e.target.files && e.target.files[0]
  if (!f) return
  versionFile.value = f
}

function openVersionModal() {
  versionFile.value = null
  showVersionModal.value = true
}

async function uploadNewVersion() {
  if (!versionFile.value || !asset.value) {
    showToast('Please select a file to upload.', 'error')
    return
  }
  versionUploadLoading.value = true
  try {
    const file = versionFile.value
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
    if (!userId) throw new Error('User not authenticated')

    const existingNums = (assetVersions.value || []).map(v => Number(v.version_number) || 0)
    if (asset.value?.current_version) existingNums.push(Number(asset.value.current_version))
    const maxVer = Math.max(0, ...existingNums)
    const newVersionNumber = maxVer + 1

    // First, preserve the current version in asset_versions if not already there
    const curNum = Number(asset.value.current_version) || 1
    const { data: existingVersions } = await supabase
      .from('asset_versions')
      .select('version_id, version_number')
      .eq('asset_id', asset.value.asset_id)
      .eq('version_number', curNum)

    if (!existingVersions || existingVersions.length === 0) {
      const { error: saveOldError } = await supabase
        .from('asset_versions')
        .insert({
          asset_id: asset.value.asset_id,
          version_number: curNum,
          uploaded_by: asset.value.uploaded_by || userId,
          file_name: asset.value.file_name,
          file_path: asset.value.file_path,
          file_type: asset.value.file_type,
          file_size: asset.value.file_size,
        })
      if (saveOldError) throw saveOldError
    }

    // Update the assets table with new version info
    const { error: updateError } = await supabase
      .from('assets')
      .update({
        file_name: file.name,
        file_path: filePath,
        file_type: file.type || 'application/octet-stream',
        file_size: file.size,
        current_version: newVersionNumber,
      })
      .eq('asset_id', asset.value.asset_id)
    if (updateError) throw updateError

    // Insert the new version record
    const { error: versionError } = await supabase
      .from('asset_versions')
      .insert({
        asset_id: asset.value.asset_id,
        version_number: newVersionNumber,
        uploaded_by: userId,
        file_name: file.name,
        file_path: filePath,
        file_type: file.type || 'application/octet-stream',
        file_size: file.size,
      })
    if (versionError) throw versionError

    showVersionModal.value = false
    showToast(`Version v${newVersionNumber} uploaded successfully!`, 'success')
    await fetchAsset()
  } catch (err) {
    console.error('uploadNewVersion error', err)
    showToast('Failed to upload new version: ' + (err.message || err), 'error')
  } finally {
    versionUploadLoading.value = false
  }
}

// === DELETE ASSET ===
function confirmDelete() {
  showDeleteConfirm.value = true
}

async function deleteAsset() {
  if (!asset.value) return
  deleteLoading.value = true
  try {
    const { error: versionError } = await supabase
      .from('asset_versions')
      .delete()
      .eq('asset_id', asset.value.asset_id)
    if (versionError) throw versionError

    const { error: commentsError } = await supabase
      .from('comments')
      .delete()
      .eq('asset_id', asset.value.asset_id)
    if (commentsError) throw commentsError

    const { error: assetError } = await supabase
      .from('assets')
      .delete()
      .eq('asset_id', asset.value.asset_id)
    if (assetError) throw assetError

    showDeleteConfirm.value = false
    goBack()
  } catch (err) {
    console.error('deleteAsset error', err)
    showToast('Failed to delete asset: ' + (err.message || err), 'error')
  } finally {
    deleteLoading.value = false
  }
}

function cancelDelete() {
  showDeleteConfirm.value = false
}

onMounted(() => {
  fetchAsset()
  
  // Real-time subscription for this asset and its comments
  const assetSubscription = supabase
    .channel('admin-asset-detail-changes')
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'assets', filter: `asset_id=eq.${route.params.assetId}` },
      () => {
        if (asset.value) {
          fetchAsset()
        }
      }
    )
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'comments', filter: `asset_id=eq.${route.params.assetId}` },
      () => {
        if (asset.value) {
          fetchComments(asset.value.asset_id)
        }
      }
    )
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'asset_versions', filter: `asset_id=eq.${route.params.assetId}` },
      () => {
        if (asset.value) {
          fetchVersions(asset.value.asset_id)
        }
      }
    )
    .subscribe()
  
  // Cleanup on unmount
  onBeforeUnmount(() => {
    supabase.removeChannel(assetSubscription)
  })
})
</script>

<template>
  <DashboardLayout>
    <div class="asset-detail-page">
      <!-- Loading state -->
      <div v-if="loading" class="loading-state">
        <div class="spinner-large"></div>
        <p>Loading asset details...</p>
      </div>

      <!-- Asset not found -->
      <div v-else-if="!asset" class="empty-state">
        <div class="empty-icon">📁</div>
        <h3>Asset Not Found</h3>
        <p>The requested creative asset could not be located or may have been deleted.</p>
        <button class="btn-primary" @click="goBack">Back to Creative Assets</button>
      </div>

      <template v-else>
        <!-- Breadcrumbs navigation -->
        <Breadcrumbs :items="breadcrumbs" />

        <!-- Toast Notification Alert -->
        <transition name="slide-fade">
          <div v-if="toast.show" class="toast-banner" :class="toast.type">
            <div class="toast-dot"></div>
            <span>{{ toast.message }}</span>
          </div>
        </transition>

        <!-- Executive Hero Header Card -->
        <div class="hero-header-card">
          <div class="hero-text-wrap">
            <div class="hero-badge">
              <span class="pulse-dot"></span>
              Admin Asset Control · v{{ asset.current_version }}
            </div>
            <div class="hero-title-row">
              <span class="file-type-badge-icon">{{ getFileIcon(asset.file_type) }}</span>
              <h1 class="hero-main-title">{{ asset.asset_name }}</h1>
              <span class="status-badge-indicator" :class="getStatusClass(asset.status)">
                <span class="dot"></span>{{ formatAssetStatusLabel(asset.status) }}
              </span>
            </div>
            <p class="hero-subtitle">
              Project <router-link :to="`/admin/projects?projectId=${asset.project_id}`" class="project-link">«{{ asset.project_name }}»</router-link>
              <span class="sep">·</span>
              Uploaded by <strong>{{ asset.author }}</strong>
              <span class="sep">·</span>
              Created {{ asset.date }}
              <span class="sep">·</span>
              {{ formatFileSize(asset.file_size) }} ({{ asset.file_type || 'file' }})
            </p>
          </div>

          <!-- Studio Action Buttons -->
          <div class="hero-actions">
            <button class="btn-studio-outline" @click="goBack" title="Return to Creative Assets catalog">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M19 12H5M12 19L5 12L12 5" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
              <span>Back</span>
            </button>

            <button class="btn-studio-secondary" @click="openFileInNewTab(asset.file_path)" title="Open full-resolution file in new browser tab">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" stroke-linecap="round"/>
                <polyline points="15 3 21 3 21 9" stroke-linecap="round" stroke-linejoin="round"/>
                <line x1="10" y1="14" x2="21" y2="3" stroke-linecap="round"/>
              </svg>
              <span>Open File</span>
            </button>

            <button class="btn-studio-secondary" @click="openVersionModal" title="Upload a revised or updated version of this asset">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" stroke-linecap="round"/>
                <polyline points="17 8 12 3 7 8" stroke-linecap="round" stroke-linejoin="round"/>
                <line x1="12" y1="3" x2="12" y2="15" stroke-linecap="round"/>
              </svg>
              <span>New Version</span>
            </button>

            <button 
              v-if="computedVersions.length > 1" 
              class="btn-studio-secondary" 
              @click="showCompareModal = true" 
              title="Compare side-by-side versions of this asset"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="2" y="3" width="9" height="18" rx="2" stroke-linecap="round"/>
                <rect x="13" y="3" width="9" height="18" rx="2" stroke-linecap="round"/>
                <line x1="6" y1="8" x2="7" y2="8" stroke-linecap="round"/>
                <line x1="17" y1="8" x2="18" y2="8" stroke-linecap="round"/>
              </svg>
              <span>Compare ({{ computedVersions.length }})</span>
            </button>

            <div class="admin-readonly-badge" title="Approvals and design revisions are handled by Creative Leads">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>
              </svg>
              <span>Executive View Only</span>
            </div>

            <button class="btn-studio-danger" @click="confirmDelete" title="Permanently delete this asset and its versions">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="3 6 5 6 21 6"/>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
              </svg>
              <span>Delete</span>
            </button>
          </div>
        </div>

        <div class="detail-content">
          <!-- Left column: File preview and details -->
          <div class="detail-left">
            <!-- File preview -->
            <div class="file-preview-card">
              <div class="card-preview-header">
                <span class="preview-title">Visual Canvas & Annotation</span>
                <span class="preview-zoom-hint" v-if="isImage(asset.file_type)">Interactive canvas (Pin annotations visible)</span>
              </div>
              <div v-if="isImage(asset.file_type)" class="file-preview-image">
                <AssetAnnotator 
                  :asset="asset" 
                  :comments="assetComments" 
                  :read-only="true"
                />
              </div>
              <div v-else class="file-preview-doc">
                <span class="file-icon-large">{{ getFileIcon(asset.file_type) }}</span>
                <div class="file-info-text">
                  <a :href="getPublicUrl(asset.file_path)" target="_blank" class="file-link">{{ asset.file_name }}</a>
                  <span class="file-meta">{{ formatFileSize(asset.file_size) }} · {{ asset.file_type || 'Unknown Format' }}</span>
                </div>
                <button class="btn-studio-secondary btn-sm" @click="openFileInNewTab(asset.file_path)">
                  Download / View File
                </button>
              </div>
            </div>

            <!-- Details grid card -->
            <div class="details-card">
              <div class="card-header-clean">
                <h3 class="card-title">Asset Specifications & Governance</h3>
                <span class="card-id-tag">ID: #{{ asset.asset_id.substring(0, 8) }}</span>
              </div>

              <div class="spec-grid">
                <div class="spec-tile">
                  <span class="spec-label">Approval State</span>
                  <span class="spec-value">
                    <span class="status-badge-indicator" :class="getStatusClass(asset.status)">
                      <span class="dot"></span>{{ formatAssetStatusLabel(asset.status) }}
                    </span>
                  </span>
                </div>

                <div class="spec-tile">
                  <span class="spec-label">Active Version</span>
                  <span class="spec-value version-pill">v{{ asset.current_version }} (Latest)</span>
                </div>

                <div class="spec-tile">
                  <span class="spec-label">Project Workspace</span>
                  <span class="spec-value highlight-value">
                    <router-link :to="`/admin/projects?projectId=${asset.project_id}`" class="spec-link">
                      {{ asset.project_name || 'N/A' }}
                    </router-link>
                  </span>
                </div>

                <div class="spec-tile">
                  <span class="spec-label">Uploaded By</span>
                  <span class="spec-value user-spec-row">
                    <span class="mini-avatar">{{ getInitials(asset.author) }}</span>
                    {{ asset.author }}
                  </span>
                </div>

                <div class="spec-tile">
                  <span class="spec-label">Registration Date</span>
                  <span class="spec-value">{{ asset.date }}</span>
                </div>

                <div class="spec-tile">
                  <span class="spec-label">File Dimensions & Size</span>
                  <span class="spec-value">{{ formatFileSize(asset.file_size) }}</span>
                </div>

                <div v-if="asset.approved_by_name" class="spec-tile approved-seal-tile">
                  <span class="spec-label">Approved By</span>
                  <span class="spec-value approved-by-value">
                    <span class="seal-icon">✓</span>
                    {{ asset.approved_by_name }}
                  </span>
                </div>

                <div v-if="asset.approved_by" class="spec-tile approved-seal-tile">
                  <span class="spec-label">Approved Timestamp</span>
                  <span class="spec-value">{{ formatDate(asset.raw?.updated_at) }}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Right column: Comments and Version History -->
          <div class="detail-right">
            <!-- Approval Banner if approved -->
            <div v-if="asset.approved_by_name" class="approval-milestone-banner">
              <div class="milestone-icon-wrap">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2.5">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" stroke-linecap="round"/>
                  <polyline points="22 4 12 14.01 9 11.01" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </div>
              <div class="milestone-text">
                <h4 class="milestone-title">Asset Approved & Certified</h4>
                <p class="milestone-sub">
                  Official sign-off granted by <strong>{{ asset.approved_by_name }}</strong> on {{ formatDateTime(asset.raw?.updated_at) }}.
                </p>
              </div>
            </div>

            <!-- Version History Section -->
            <div class="studio-card version-history-section">
              <div class="card-header-between">
                <div>
                  <h3 class="card-title">Version Stack</h3>
                  <p class="card-subtitle">Complete version genealogy and revision logs</p>
                </div>
                <button 
                  v-if="computedVersions.length > 1" 
                  class="btn-studio-secondary btn-sm" 
                  @click="showCompareModal = true"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <rect x="2" y="3" width="9" height="18" rx="2"/>
                    <rect x="13" y="3" width="9" height="18" rx="2"/>
                  </svg>
                  Compare
                </button>
              </div>

              <div v-if="versionsLoading" class="versions-loading">
                <div class="spinner-small"></div>
                <span>Loading version stack...</span>
              </div>
              <div v-else-if="computedVersions.length === 0" class="versions-empty">
                No previous version history available.
              </div>
              <div v-else class="version-timeline-list">
                <div 
                  v-for="ver in computedVersions" 
                  :key="ver.version_id" 
                  class="version-timeline-item"
                  :class="{ active: ver.isActive }"
                >
                  <div class="version-tag" :class="{ 'active-tag': ver.isActive }">
                    v{{ ver.version_number }}
                  </div>
                  <div class="version-info-wrap">
                    <div class="version-primary-row" style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                      <a :href="getPublicUrl(ver.file_path)" target="_blank" class="version-name-link">
                        {{ ver.file_name }}
                      </a>
                      <span class="version-status-pill" :class="'pill-' + getVersionStatusInfo(ver).class">
                        {{ getVersionStatusInfo(ver).icon }} {{ getVersionStatusInfo(ver).label }}
                      </span>
                      <span v-if="ver.isActive" class="active-badge-chip">Live</span>
                    </div>
                    <div class="version-meta-tags">
                      <span class="v-tag">{{ getFileIcon(ver.file_type) }} {{ formatFileSize(ver.file_size) }}</span>
                      <span class="v-dot">·</span>
                      <span class="v-tag">By {{ ver.author }}</span>
                      <span class="v-dot">·</span>
                      <span class="v-tag">{{ formatDate(ver.created_at) }}</span>
                    </div>
                  </div>
                  <a :href="getPublicUrl(ver.file_path)" target="_blank" class="version-action-btn" title="Inspect file">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                      <polyline points="15 3 21 3 21 9"/>
                      <line x1="10" y1="14" x2="21" y2="3"/>
                    </svg>
                  </a>
                </div>
              </div>
            </div>

            <!-- Comments & Feedback Stream -->
            <div class="studio-card comments-section">
              <div class="card-header-between">
                <div>
                  <h3 class="card-title">Review Feedback & Annotations</h3>
                  <p class="card-subtitle">Discussion thread, revision requests, and annotations</p>
                </div>
                <span class="comments-count-pill">{{ assetComments.length }} comments</span>
              </div>

              <!-- Read-only Review Notice -->
              <div class="admin-readonly-feedback-notice">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>
                </svg>
                <span>Read-Only Review Feed — Review annotations & comments are managed by Creative Leads.</span>
              </div>

              <!-- Comments List -->
              <div v-if="commentsLoading" class="comments-loading">
                <div class="spinner-small"></div>
                <span>Loading discussion thread...</span>
              </div>
              <div v-else-if="assetComments.length === 0" class="comments-empty">
                <div class="empty-comment-icon">💬</div>
                <p>No feedback comments posted yet.</p>
                <span class="empty-sub">Be the first to share notes or pin feedback directly on the image above.</span>
              </div>
              <div v-else class="comments-stream">
                <div v-for="c in assetComments" :key="c.comment_id" class="comment-bubble-item">
                  <div class="comment-avatar">
                    {{ getInitials(c.author) }}
                  </div>
                  <div class="comment-bubble-content">
                    <div class="comment-meta-row">
                      <span class="comment-author-name">{{ c.author }}</span>
                      <span class="comment-timestamp">{{ formatDateTime(c.created_at) }}</span>
                      <span v-if="c.annotation" class="pin-badge" title="Has visual pin location">📍 Pin</span>
                      <button 
                        v-if="authStore.user?.id === c.comment_by || authStore.userRole === 'Admin'" 
                        class="comment-del-btn" 
                        @click="deleteComment(c.comment_id)" 
                        title="Delete comment"
                      >
                        ✕
                      </button>
                    </div>
                    <div class="comment-body-text">{{ c.comment }}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </template>

      <!-- ====== VERSION UPLOAD MODAL ====== -->
      <div v-if="showVersionModal && asset" class="modal-overlay" @click.self="showVersionModal = false">
        <div class="modal-card">
          <div class="modal-header">
            <div>
              <h2>Upload New Version</h2>
              <p class="modal-sub">Deploy revised creative asset v{{ (asset.current_version || 1) + 1 }}</p>
            </div>
            <button class="modal-close" @click="showVersionModal = false">✕</button>
          </div>
          <form @submit.prevent="uploadNewVersion" class="modal-body-form">
            <div class="version-info-box">
              <div class="info-row">
                <span class="lbl">Asset Name:</span>
                <span class="val">{{ asset.asset_name }}</span>
              </div>
              <div class="info-row">
                <span class="lbl">Current Version:</span>
                <span class="val version-badge-mini">v{{ asset.current_version }}</span>
              </div>
              <div class="info-row">
                <span class="lbl">New Version:</span>
                <span class="val version-badge-mini active">v{{ (asset.current_version || 1) + 1 }}</span>
              </div>
            </div>

            <div class="form-group">
              <label>Select Revised Asset File <span class="req">*</span></label>
              <div class="file-upload-wrapper">
                <input 
                  type="file" 
                  accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.zip,.psd,.ai,.svg" 
                  @change="handleVersionFileChange" 
                  class="file-input" 
                  id="versionFileUpload" 
                />
                <label for="versionFileUpload" class="file-upload-label">
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8">
                    <path d="M21 15V19C21 20.1 20.1 21 19 21H5C3.9 21 3 20.1 3 19V15"/>
                    <polyline points="17 8 12 3 7 8"/>
                    <line x1="12" y1="3" x2="12" y2="15"/>
                  </svg>
                  <span>{{ versionFile ? versionFile.name : 'Click to browse or drop revised creative file' }}</span>
                </label>
              </div>
              <div v-if="versionFile" class="file-selected-pill">
                <span>{{ getFileIcon(versionFile.type) }} {{ versionFile.name }}</span>
                <span class="file-size-badge">{{ formatFileSize(versionFile.size) }}</span>
              </div>
            </div>

            <div class="modal-actions">
              <button type="button" class="btn-studio-outline" @click="showVersionModal = false">Cancel</button>
              <button type="submit" class="btn-studio-primary" :disabled="versionUploadLoading">
                <span v-if="versionUploadLoading" class="spinner-small"></span>
                <span>{{ versionUploadLoading ? 'Uploading Version...' : 'Deploy Version v' + ((asset.current_version || 1) + 1) }}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      <!-- ====== DELETE CONFIRM MODAL ====== -->
      <div v-if="showDeleteConfirm && asset" class="modal-overlay" @click.self="cancelDelete">
        <div class="modal-card confirm-card">
          <div class="modal-header">
            <div>
              <h2 class="danger-title">Delete Creative Asset</h2>
              <p class="modal-sub">Administrative permanent deletion protocol</p>
            </div>
            <button class="modal-close" @click="cancelDelete">✕</button>
          </div>
          <div class="confirm-body">
            <div class="confirm-icon-wrap">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2">
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
                <line x1="12" y1="9" x2="12" y2="13"/>
                <line x1="12" y1="17" x2="12.01" y2="17"/>
              </svg>
            </div>
            <p class="confirm-text">
              Are you sure you want to permanently delete <strong>«{{ asset.asset_name }}»</strong>?
            </p>
            <p class="confirm-subtext">
              This will purge the asset, all its historical versions, and related annotations from the system. This operation cannot be reversed.
            </p>
            <div class="modal-actions">
              <button class="btn-studio-outline" @click="cancelDelete">Keep Asset</button>
              <button class="btn-studio-danger" :disabled="deleteLoading" @click="deleteAsset">
                <span v-if="deleteLoading" class="spinner-small"></span>
                <span>{{ deleteLoading ? 'Deleting...' : 'Delete Permanently' }}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- ====== VERSION COMPARER MODAL ====== -->
      <VersionComparer 
        v-if="showCompareModal && asset" 
        :asset="asset" 
        :versions="assetVersions" 
        @close="showCompareModal = false" 
      />
    </div>
  </DashboardLayout>
</template>

<style scoped>
@import url('https://fonts.googleapis.com/css2?family=Quicksand:wght@400;500;600;700&display=swap');

.asset-detail-page {
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  padding: 32px 40px;
  background-color: #f8fafc;
  min-height: 100vh;
  color: #0f172a;
}

/* Toast alert banner */
.toast-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 20px;
  border-radius: 12px;
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 20px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
}
.toast-banner.success {
  background: #ecfdf5;
  color: #065f46;
  border: 1px solid #a7f3d0;
}
.toast-banner.warning {
  background: #fffbeb;
  color: #92400e;
  border: 1px solid #fde68a;
}
.toast-banner.error {
  background: #fef2f2;
  color: #991b1b;
  border: 1px solid #fecaca;
}
.toast-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
}

.slide-fade-enter-active,
.slide-fade-leave-active {
  transition: all 0.3s ease;
}
.slide-fade-enter-from,
.slide-fade-leave-to {
  transform: translateY(-8px);
  opacity: 0;
}

/* Loading & Empty states */
.loading-state, .empty-state {
  text-align: center;
  padding: 80px 20px;
  background: white;
  border-radius: 16px;
  border: 1px solid #eef2f6;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.02);
}
.empty-icon {
  font-size: 48px;
  margin-bottom: 12px;
}
.empty-state h3 {
  font-size: 20px;
  font-weight: 700;
  color: #1e293b;
  margin: 0 0 8px;
}
.empty-state p {
  color: #64748b;
  font-size: 14px;
  margin-bottom: 20px;
}

.spinner-large {
  width: 40px;
  height: 40px;
  border: 3px solid #e2e8f0;
  border-top-color: #0152cc;
  border-radius: 50%;
  margin: 0 auto 16px;
  animation: spin 0.8s linear infinite;
}
.spinner-small {
  width: 14px;
  height: 14px;
  border: 2px solid rgba(255, 255, 255, 0.4);
  border-top-color: currentColor;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  display: inline-block;
}
@keyframes spin {
  to { transform: rotate(360deg); }
}

/* 1. Executive Hero Header Card */
.hero-header-card {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 16px;
  padding: 24px 28px;
  margin-bottom: 28px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.03);
  gap: 20px;
  flex-wrap: wrap;
}

.hero-badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 4px 12px;
  background: #eff6ff;
  border-radius: 9999px;
  font-size: 11px;
  font-weight: 700;
  color: #0152cc;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 10px;
}

.pulse-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #0152cc;
  box-shadow: 0 0 0 0 rgba(1, 82, 204, 0.7);
  animation: pulseRing 1.8s infinite;
}

@keyframes pulseRing {
  0% { box-shadow: 0 0 0 0 rgba(1, 82, 204, 0.6); }
  70% { box-shadow: 0 0 0 8px rgba(1, 82, 204, 0); }
  100% { box-shadow: 0 0 0 0 rgba(1, 82, 204, 0); }
}

.hero-title-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.file-type-badge-icon {
  font-size: 26px;
  line-height: 1;
}
.hero-main-title {
  font-size: 24px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.3px;
}

.hero-subtitle {
  font-size: 13px;
  color: #64748b;
  margin: 8px 0 0;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.project-link {
  color: #0152cc;
  font-weight: 600;
  text-decoration: none;
}
.project-link:hover {
  text-decoration: underline;
}
.sep {
  color: #cbd5e1;
}

/* Status badge pills */
.status-badge-indicator {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 12px;
  border-radius: 9999px;
  font-size: 12px;
  font-weight: 700;
}
.status-badge-indicator.approved {
  background: #ecfdf5;
  color: #059669;
  border: 1px solid #a7f3d0;
}
.status-badge-indicator.approved .dot {
  background: #059669;
}
.status-badge-indicator.pending {
  background: #fffbeb;
  color: #d97706;
  border: 1px solid #fde68a;
}
.status-badge-indicator.pending .dot {
  background: #d97706;
}
.status-badge-indicator.revision {
  background: #fff1f2;
  color: #e11d48;
  border: 1px solid #fecdd3;
}
.status-badge-indicator.revision .dot {
  background: #e11d48;
}
.status-badge-indicator .dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

/* Hero Action Bar */
.hero-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.btn-studio-outline {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  background: white;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
  color: #475569;
  cursor: pointer;
  transition: all 0.2s ease;
}
.btn-studio-outline:hover {
  background: #f8fafc;
  border-color: #cbd5e1;
  color: #0f172a;
}

.btn-studio-secondary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  background: #eff6ff;
  border: 1px solid #dbeafe;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
  color: #0152cc;
  cursor: pointer;
  transition: all 0.2s ease;
}
.btn-studio-secondary:hover {
  background: #dbeafe;
  border-color: #bfdbfe;
}

.btn-studio-primary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  background: #0152cc;
  border: 1px solid #0152cc;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
  color: white;
  cursor: pointer;
  transition: all 0.2s ease;
  box-shadow: 0 2px 8px rgba(1, 82, 204, 0.2);
}
.btn-studio-primary:hover:not(:disabled) {
  background: #0143a3;
  transform: translateY(-1px);
}
.btn-studio-primary:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.btn-studio-approve {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  background: #10b981;
  border: 1px solid #10b981;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
  color: white;
  cursor: pointer;
  transition: all 0.2s ease;
  box-shadow: 0 2px 8px rgba(16, 185, 129, 0.25);
}
.btn-studio-approve:hover {
  background: #059669;
  transform: translateY(-1px);
}

.btn-studio-revision {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  background: #fff1f2;
  border: 1px solid #fecdd3;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
  color: #e11d48;
  cursor: pointer;
  transition: all 0.2s ease;
}
.btn-studio-revision:hover {
  background: #ffe4e6;
  border-color: #fda4af;
}

.btn-studio-danger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  background: #fef2f2;
  border: 1px solid #fee2e2;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
  color: #dc2626;
  cursor: pointer;
  transition: all 0.2s ease;
}
.btn-studio-danger:hover {
  background: #fee2e2;
  color: #b91c1c;
}

.btn-sm {
  padding: 5px 10px;
  font-size: 12px;
}

/* Detail Content Layout */
.detail-content {
  display: grid;
  grid-template-columns: 1.15fr 0.85fr;
  gap: 28px;
  align-items: start;
}

@media (max-width: 1024px) {
  .detail-content {
    grid-template-columns: 1fr;
  }
}

/* Left Column */
.detail-left {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.file-preview-card {
  background: white;
  border: 1px solid #eef2f6;
  border-radius: 16px;
  overflow: hidden;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.03);
}

.card-preview-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 20px;
  background: #fafbfc;
  border-bottom: 1px solid #f1f5f9;
}
.preview-title {
  font-size: 13px;
  font-weight: 700;
  color: #334155;
}
.preview-zoom-hint {
  font-size: 11px;
  color: #64748b;
  font-weight: 500;
}

.file-preview-doc {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 32px 24px;
  background: white;
}
.file-icon-large {
  font-size: 42px;
  line-height: 1;
}
.file-info-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.file-link {
  font-size: 15px;
  font-weight: 700;
  color: #0152cc;
  text-decoration: none;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.file-link:hover {
  text-decoration: underline;
}
.file-meta {
  font-size: 12px;
  color: #64748b;
}

/* Specifications Card */
.details-card {
  background: white;
  border: 1px solid #eef2f6;
  border-radius: 16px;
  padding: 24px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.03);
}
.card-header-clean {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
  padding-bottom: 12px;
  border-bottom: 1px solid #f1f5f9;
}
.card-title {
  font-size: 16px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}
.card-id-tag {
  font-family: monospace;
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
  background: #f1f5f9;
  padding: 2px 8px;
  border-radius: 6px;
}

.spec-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 16px;
}
.spec-tile {
  display: flex;
  flex-direction: column;
  gap: 5px;
  background: #fafbfc;
  border: 1px solid #f1f5f9;
  padding: 12px 14px;
  border-radius: 12px;
}
.spec-label {
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.4px;
}
.spec-value {
  font-size: 13px;
  font-weight: 600;
  color: #1e293b;
}
.version-pill {
  color: #0152cc;
  font-weight: 700;
}
.spec-link {
  color: #0152cc;
  text-decoration: none;
}
.spec-link:hover {
  text-decoration: underline;
}
.user-spec-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.mini-avatar {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: #eff6ff;
  color: #0152cc;
  font-size: 10px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
}
.approved-seal-tile {
  background: #ecfdf5;
  border-color: #a7f3d0;
}
.approved-seal-tile .spec-label {
  color: #047857;
}
.approved-by-value {
  display: flex;
  align-items: center;
  gap: 6px;
  color: #065f46;
  font-weight: 700;
}
.seal-icon {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #10b981;
  color: white;
  font-size: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
}

/* Right Column */
.detail-right {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

/* Milestone Celebration Banner */
.approval-milestone-banner {
  display: flex;
  align-items: center;
  gap: 14px;
  background: linear-gradient(135deg, #ecfdf5 0%, #f0fdf4 100%);
  border: 1px solid #86efac;
  border-radius: 16px;
  padding: 16px 20px;
  box-shadow: 0 4px 16px rgba(16, 185, 129, 0.08);
}
.milestone-icon-wrap {
  width: 42px;
  height: 42px;
  border-radius: 12px;
  background: #dcfce7;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.milestone-title {
  font-size: 14px;
  font-weight: 700;
  color: #065f46;
  margin: 0 0 2px;
}
.milestone-sub {
  font-size: 12px;
  color: #047857;
  margin: 0;
}

.studio-card {
  background: white;
  border: 1px solid #eef2f6;
  border-radius: 16px;
  padding: 24px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.03);
}

.card-header-between {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 18px;
}
.card-subtitle {
  font-size: 12px;
  color: #64748b;
  margin: 4px 0 0;
}
.comments-count-pill {
  font-size: 12px;
  font-weight: 700;
  color: #0152cc;
  background: #eff6ff;
  padding: 4px 10px;
  border-radius: 9999px;
}

/* Version timeline stack */
.version-timeline-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.version-timeline-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  background: #fafbfc;
  border: 1px solid #f1f5f9;
  border-radius: 12px;
  transition: all 0.2s ease;
}
.version-timeline-item.active {
  background: #f0fdf4;
  border-color: #bbf7d0;
}
.version-tag {
  font-size: 12px;
  font-weight: 700;
  background: #e2e8f0;
  color: #475569;
  padding: 4px 10px;
  border-radius: 8px;
}
.version-tag.active-tag {
  background: #10b981;
  color: white;
}
.version-info-wrap {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.version-primary-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.version-name-link {
  font-size: 13px;
  font-weight: 600;
  color: #1e293b;
  text-decoration: none;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.version-name-link:hover {
  color: #0152cc;
  text-decoration: underline;
}
.active-badge-chip {
  font-size: 10px;
  font-weight: 700;
  color: #059669;
  background: #dcfce7;
  padding: 1px 6px;
  border-radius: 4px;
}
.version-meta-tags {
  font-size: 11px;
  color: #64748b;
  display: flex;
  align-items: center;
  gap: 4px;
}
.version-action-btn {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: white;
  border: 1px solid #e2e8f0;
  color: #64748b;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
}
.version-action-btn:hover {
  background: #eff6ff;
  color: #0152cc;
  border-color: #bfdbfe;
}

.versions-loading, .comments-loading {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 24px;
  font-size: 13px;
  color: #64748b;
  justify-content: center;
}
.versions-empty, .comments-empty {
  padding: 30px 20px;
  text-align: center;
  color: #64748b;
  font-size: 13px;
}
.empty-comment-icon {
  font-size: 32px;
  margin-bottom: 8px;
}
.empty-sub {
  font-size: 12px;
  color: #94a3b8;
  display: block;
  margin-top: 4px;
}

/* Inline comment form */
.inline-comment-form {
  background: #fafbfc;
  border: 1px solid #eef2f6;
  border-radius: 12px;
  padding: 12px;
  margin-bottom: 18px;
}
.comment-input {
  width: 100%;
  box-sizing: border-box;
  background: white;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 13px;
  font-family: inherit;
  color: #1e293b;
  outline: none;
  resize: vertical;
  transition: all 0.2s ease;
}
.comment-input:focus {
  border-color: #0152cc;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.1);
}
.form-action-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 8px;
}
.comment-hint {
  font-size: 11px;
  color: #94a3b8;
}

/* Comments Stream */
.comments-stream {
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-height: 480px;
  overflow-y: auto;
  padding-right: 4px;
}
.comment-bubble-item {
  display: flex;
  gap: 12px;
  align-items: flex-start;
}
.comment-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: #eff6ff;
  color: #0152cc;
  font-size: 11px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border: 1px solid #dbeafe;
}
.comment-bubble-content {
  flex: 1;
  background: #fafbfc;
  border: 1px solid #eef2f6;
  border-radius: 12px;
  padding: 10px 14px;
}
.comment-meta-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}
.comment-author-name {
  font-size: 12px;
  font-weight: 700;
  color: #0f172a;
}
.comment-timestamp {
  font-size: 11px;
  color: #94a3b8;
  margin-right: auto;
}
.pin-badge {
  font-size: 10px;
  font-weight: 600;
  color: #7c3aed;
  background: #f5f3ff;
  padding: 1px 6px;
  border-radius: 4px;
}
.comment-del-btn {
  background: transparent;
  border: none;
  color: #94a3b8;
  cursor: pointer;
  font-size: 12px;
  padding: 2px 4px;
  border-radius: 4px;
}
.comment-del-btn:hover {
  background: #fee2e2;
  color: #dc2626;
}
.comment-body-text {
  font-size: 13px;
  color: #334155;
  line-height: 1.5;
  word-break: break-word;
}

/* Modals */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.45);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 20px;
}
.modal-card {
  background: white;
  border-radius: 18px;
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.15);
  width: 100%;
  max-width: 520px;
  overflow: hidden;
  border: 1px solid #eef2f6;
}
.confirm-card {
  max-width: 440px;
}
.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 20px 24px;
  border-bottom: 1px solid #f1f5f9;
}
.modal-header h2 {
  font-size: 17px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}
.danger-title {
  color: #dc2626 !important;
}
.modal-sub {
  font-size: 12px;
  color: #64748b;
  margin: 3px 0 0;
}
.modal-close {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  border: none;
  background: #f1f5f9;
  color: #64748b;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}
.modal-close:hover {
  background: #e2e8f0;
  color: #0f172a;
}
.modal-body-form {
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.version-info-box {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 14px;
}
.info-row {
  display: flex;
  justify-content: space-between;
  margin-bottom: 6px;
  font-size: 13px;
}
.info-row:last-child {
  margin-bottom: 0;
}
.info-row .lbl {
  color: #64748b;
}
.info-row .val {
  font-weight: 600;
  color: #0f172a;
}
.version-badge-mini {
  background: #e2e8f0;
  padding: 1px 6px;
  border-radius: 4px;
}
.version-badge-mini.active {
  background: #eff6ff;
  color: #0152cc;
  font-weight: 700;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.form-group label {
  font-size: 12px;
  font-weight: 700;
  color: #334155;
}
.req {
  color: #ef4444;
}
.file-upload-wrapper {
  position: relative;
}
.file-input {
  position: absolute;
  opacity: 0;
  width: 0;
  height: 0;
}
.file-upload-label {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 24px 16px;
  border: 2px dashed #cbd5e1;
  border-radius: 12px;
  background: #f8fafc;
  color: #64748b;
  cursor: pointer;
  transition: all 0.2s;
  text-align: center;
  font-size: 13px;
  font-weight: 500;
}
.file-upload-label:hover {
  border-color: #0152cc;
  background: #eff6ff;
  color: #0152cc;
}
.file-selected-pill {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 12px;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
  color: #0152cc;
  margin-top: 6px;
}
.file-size-badge {
  font-size: 11px;
  color: #64748b;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 8px;
}

.confirm-body {
  padding: 28px 24px;
  text-align: center;
}
.confirm-icon-wrap {
  width: 60px;
  height: 60px;
  border-radius: 50%;
  background: #fee2e2;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto 16px;
}
.confirm-text {
  font-size: 15px;
  font-weight: 600;
  color: #1e293b;
  margin: 0 0 8px;
}
.confirm-subtext {
  font-size: 12px;
  color: #64748b;
  line-height: 1.5;
  margin: 0 0 20px;
}

.version-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 99px;
  letter-spacing: 0.2px;
  white-space: nowrap;
}

.version-status-pill.pill-approved {
  background: #dcfce7;
  color: #15803d;
  border: 1px solid #bbf7d0;
}

.version-status-pill.pill-revision {
  background: #fef2f2;
  color: #b91c1c;
  border: 1px solid #fecaca;
}

.version-status-pill.pill-pending {
  background: #eff6ff;
  color: #1d4ed8;
  border: 1px solid #bfdbfe;
}

.version-status-pill.pill-superseded {
  background: #f1f5f9;
  color: #64748b;
  border: 1px solid #e2e8f0;
}

.admin-readonly-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #f8fafc;
  color: #475569;
  border: 1px solid #e2e8f0;
  padding: 8px 14px;
  border-radius: 10px;
  font-size: 12.5px;
  font-weight: 700;
}

.admin-readonly-feedback-notice {
  display: flex;
  align-items: center;
  gap: 10px;
  background: #f8fafc;
  border: 1px dashed #cbd5e1;
  border-radius: 10px;
  padding: 12px 16px;
  font-size: 12.5px;
  color: #64748b;
  font-weight: 600;
  margin-bottom: 16px;
}
</style>