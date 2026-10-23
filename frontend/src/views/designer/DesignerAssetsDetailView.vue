<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/auth'
import { resolveProjectStatus } from '../../utils/projectStatus'
import { notifyTelegramAssetUploaded, notifyTelegramCommentAdded } from '../../services/telegramService'
import { deleteAssetStorage } from '../../utils/storageCleanup'
import AssetAnnotator from '../../components/AssetAnnotator.vue'
import VersionComparer from '../../components/VersionComparer.vue'
import Breadcrumbs from '../../components/common/Breadcrumbs.vue'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const breadcrumbs = computed(() => {
  if (!asset.value) return []
  return [
    { label: 'Creative Assets', to: '/designer/assets' },
    { label: asset.value.project_name || 'Project', to: `/designer/projects?projectId=${asset.value.project_id}` },
    { label: asset.value.asset_name || 'Asset' }
  ]
})

const showCompareModal = ref(false)
const asset = ref(null)
const loading = ref(true)
const assetVersions = ref([])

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
const versionsLoading = ref(false)
const assetComments = ref([])
const commentsLoading = ref(false)

// Comment modal
const showCommentModal = ref(false)
const newComment = ref('')
const commentLoading = ref(false)

// Version upload modal
const showVersionModal = ref(false)
const versionUploadLoading = ref(false)
const versionFile = ref(null)

// Delete confirmation
const showDeleteConfirm = ref(false)
const deleteLoading = ref(false)

// Check if deliverable belongs to current designer
const isOwnAsset = computed(() => {
  const userId = authStore.user?.id
  if (!userId || !asset.value) return false
  return asset.value.uploaded_by === userId
})

const isOtherDesignerAsset = computed(() => {
  if (!asset.value) return false
  return !isOwnAsset.value
})

const isProjectCompleted = computed(() => {
  return asset.value?.project_status === 'Completed'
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

function handleHorizontalWheel(e) {
  const container = e.currentTarget
  if (container && container.scrollWidth > container.clientWidth) {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      container.scrollLeft += e.deltaY
    }
  }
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
  router.push({ name: 'designer-assets' })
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
function getDerivedProjectStatusFromAssets(assets, existingStatus = null, startDate = null) {
  if (existingStatus === 'Completed') return 'Completed'
  if (!assets || assets.length === 0) {
    return resolveProjectStatus(existingStatus || 'Pending', startDate)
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
      .select('*, users!assets_uploaded_by_fkey(name), projects!assets_project_id_fkey(project_name, status), approvedBy:users!assets_approved_by_fkey(name)')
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
      project_status: data.projects?.status || null,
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
    let { data, error } = await supabase
      .from('asset_versions')
      .select('*, users!asset_versions_uploaded_by_fkey(name)')
      .eq('asset_id', assetId)
      .order('version_number', { ascending: false })
    if (error) throw error

    // Auto-backfill version 1 if asset_versions has no records yet
    if ((!data || data.length === 0) && asset.value) {
      try {
        const { error: insErr } = await supabase.from('asset_versions').insert({
          asset_id: assetId,
          version_number: asset.value.current_version || 1,
          uploaded_by: asset.value.uploaded_by,
          file_name: asset.value.file_name,
          file_path: asset.value.file_path,
          file_type: asset.value.file_type,
          file_size: asset.value.file_size,
        })
        if (!insErr) {
          const { data: refetched } = await supabase
            .from('asset_versions')
            .select('*, users!asset_versions_uploaded_by_fkey(name)')
            .eq('asset_id', assetId)
            .order('version_number', { ascending: false })
          data = refetched || []
        }
      } catch (backfillErr) {
        console.warn('Auto backfill version notice:', backfillErr)
      }
    }

    let list = (data || []).map(v => {
      const vNum = Number(v.version_number) || 1
      const curAssetNum = Number(asset.value?.current_version) || 1
      return {
        ...v,
        version_number: vNum,
        author: v.users?.name || 'Unknown',
        isActive: vNum === curAssetNum,
        isApproved: asset.value?.status === 'Approved' && vNum === curAssetNum,
      }
    })

    const curVerNum = Number(asset.value?.current_version) || 1
    if (asset.value && !list.some(v => Number(v.version_number) === curVerNum)) {
      list.push({
        version_id: `curr-${curVerNum}`,
        asset_id: assetId,
        version_number: curVerNum,
        file_name: asset.value.file_name,
        file_path: asset.value.file_path,
        file_type: asset.value.file_type,
        file_size: asset.value.file_size,
        author: asset.value.author || 'Unknown',
        created_at: asset.value.created_at || new Date().toISOString(),
        isActive: true,
        isApproved: asset.value.status === 'Approved',
      })
    }

    const uniqueMap = new Map()
    for (const v of list) {
      if (!uniqueMap.has(v.version_number)) {
        uniqueMap.set(v.version_number, v)
      }
    }
    const finalVersions = Array.from(uniqueMap.values())
    finalVersions.sort((a, b) => b.version_number - a.version_number)

    assetVersions.value = finalVersions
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
  if (!asset.value || isOtherDesignerAsset.value) return
  try {
    const userId = authStore.user?.id
    const updateData = { status: newStatus }
    if (newStatus === 'Approved' && userId) {
      updateData.approved_by = userId
    }
    const { error } = await supabase
      .from('assets')
      .update(updateData)
      .eq('asset_id', asset.value.asset_id)
    if (error) throw error
    
    // Sync project status based on all assets
    await syncProjectStatus(asset.value.project_id)
    
    await fetchAsset()
  } catch (err) {
    console.error('updateStatus error', err)
    alert('Failed to update status: ' + (err.message || err))
  }
}

// === VERSION UPLOAD ===
function handleVersionFileChange(e) {
  const f = e.target.files && e.target.files[0]
  if (!f) return
  versionFile.value = f
}

function openVersionModal() {
  if (isOtherDesignerAsset.value || isProjectCompleted.value) return
  versionFile.value = null
  showVersionModal.value = true
}

async function uploadNewVersion() {
  if (isProjectCompleted.value || !versionFile.value || !asset.value) {
    if (isProjectCompleted.value) {
      alert('This project has been signed off and completed. No new versions can be uploaded.')
    } else {
      alert('Please select a file to upload.')
    }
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
      // Save current asset data as the old version record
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

    // Update the assets table with new version info and reset status to Pending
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

    // Dispatch Telegram notification directly to Creative Lead & Broadcast
    notifyTelegramAssetUploaded({
      assetId: asset.value.asset_id,
      assetName: asset.value.asset_name,
      projectId: asset.value.project_id,
      projectName: asset.value.project_name,
      uploaderId: userId,
      uploaderName: authStore.userName || authStore.user?.email,
      version: newVersionNumber,
    }).catch(e => console.warn('Telegram notification error:', e))

    await syncProjectStatus(asset.value.project_id)

    showVersionModal.value = false
    await fetchAsset()
  } catch (err) {
    console.error('uploadNewVersion error', err)
    alert('Failed to upload new version: ' + (err.message || err))
  } finally {
    versionUploadLoading.value = false
  }
}

// === COMMENTS ===
function openCommentModal() {
  if (isOtherDesignerAsset.value || isProjectCompleted.value) {
    if (isProjectCompleted.value) {
      alert('This project has been signed off and completed. Comments are locked.')
    } else {
      alert('This deliverable belongs to another designer in this project. You have view-only access.')
    }
    return
  }
  newComment.value = ''
  showCommentModal.value = true
}

async function submitComment(commentText = '', annotation = null) {
  if (isProjectCompleted.value) {
    alert('This project has been signed off and completed. Comments are locked.')
    return
  }
  if (isOtherDesignerAsset.value) {
    alert('You cannot comment or give feedback on another designer\'s deliverable in this project. You have view-only access.')
    return
  }
  const text = typeof commentText === 'string' && commentText ? commentText : newComment.value
  if (!text.trim() || !asset.value) {
    alert('Please enter a comment.')
    return
  }
  commentLoading.value = true
  try {
    const userId = authStore.user?.id
    if (!userId) throw new Error('User not authenticated')

    const { data, error } = await supabase
      .from('comments')
      .insert({
        asset_id: asset.value.asset_id,
        project_id: asset.value.project_id,
        comment_by: userId,
        comment: text.trim(),
        annotation: annotation // stores { x, y } coordinates in JSON
      })
      .select('*, users!comments_comment_by_fkey(name)')
      .single()
    if (error) throw error

    // Dispatch notification to Account Service, Lead, and Reviewers
    notifyTelegramCommentAdded({
      assetId: asset.value.asset_id,
      projectId: asset.value.project_id,
      commentBy: userId,
      commenterName: data?.users?.name || authStore.userName,
      commentText: text.trim(),
    }).catch(e => console.warn('notifyTelegramCommentAdded error:', e))

    showCommentModal.value = false
    newComment.value = ''
    await fetchComments(asset.value.asset_id)
  } catch (err) {
    console.error('submitComment error', err)
    alert('Failed to submit comment: ' + (err.message || err))
  } finally {
    commentLoading.value = false
  }
}

async function deleteComment(commentId) {
  if (isProjectCompleted.value) return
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
function confirmDelete() {
  if (isOtherDesignerAsset.value || isProjectCompleted.value) return
  showDeleteConfirm.value = true
}

async function deleteAsset() {
  if (!asset.value || isProjectCompleted.value) return
  deleteLoading.value = true
  try {
    const targetAssetId = asset.value.asset_id
    const targetFilePath = asset.value.file_path
    const targetCoverUrl = asset.value.cover_url

    // Clean up all storage files (versions and covers) before or alongside DB deletion
    await deleteAssetStorage(targetAssetId, targetFilePath, targetCoverUrl)

    const { error: versionError } = await supabase
      .from('asset_versions')
      .delete()
      .eq('asset_id', targetAssetId)
    if (versionError) throw versionError

    const { error: assetError } = await supabase
      .from('assets')
      .delete()
      .eq('asset_id', targetAssetId)
    if (assetError) throw assetError

    showDeleteConfirm.value = false
    goBack()
  } catch (err) {
    console.error('deleteAsset error', err)
    alert('Failed to delete asset: ' + (err.message || err))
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
    .channel('asset-detail-changes')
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
            <p>Loading asset details...</p>
          </div>

          <!-- Asset not found -->
          <div v-else-if="!asset" class="empty-state">
            <h3>Asset not found</h3>
            <button class="btn-primary" @click="goBack">Back to Assets</button>
          </div>

          <template v-else>
            <!-- Breadcrumbs navigation -->
            <Breadcrumbs :items="breadcrumbs" />

            <!-- Header with back button -->
            <div class="detail-header">
              <button class="btn-back" @click="goBack">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M19 12H5M12 19L5 12L12 5" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
                Back to Assets
              </button>
              <div class="header-actions">
                <button class="btn-secondary" @click="openFileInNewTab(asset.file_path)">Open File</button>
                <template v-if="!isProjectCompleted">
                  <button v-if="!isOtherDesignerAsset" class="btn-secondary" @click="openVersionModal">New Version</button>
                  <button v-if="!isOtherDesignerAsset" class="btn-danger" @click="confirmDelete">Delete</button>
                  <span v-else class="header-view-only-tag" title="Deliverable assigned to another designer">
                    👁️ View Only
                  </span>
                </template>
                <span v-else class="header-locked-tag">
                  🔒 Project Completed · Deliverable Finalized
                </span>
              </div>
            </div>

            <!-- Project Completed / Finalized Lock Banner -->
            <div v-if="isProjectCompleted" class="project-completed-lock-banner">
              <div class="lock-banner-icon">🔒</div>
              <div class="lock-banner-text">
                <div class="lock-banner-title">Project Completed & Deliverables Signed Off</div>
                <div class="lock-banner-desc">This project has been signed off and completed. All creative assets and deliverables are permanently finalized and locked against revisions or modifications.</div>
              </div>
            </div>

            <div class="detail-content">
              <!-- Left column: File preview and details -->
              <div class="detail-left">
                <!-- File preview -->
                <div class="file-preview-card">
                  <div v-if="isImage(asset.file_type)" class="file-preview-image">
                    <AssetAnnotator 
                      :asset="asset" 
                      :comments="assetComments" 
                      :read-only="isOtherDesignerAsset || isProjectCompleted"
                      @comment-added="data => submitComment(data.commentText, data.annotation)" 
                    />
                  </div>
                  <div v-else class="file-preview-doc">
                    <span class="file-icon-large">{{ getFileIcon(asset.file_type) }}</span>
                    <div class="file-info-text">
                      <div class="file-name-scroll-box" @wheel.passive="handleHorizontalWheel" :title="asset.file_name">
                        <a :href="getPublicUrl(asset.file_path)" target="_blank" class="file-link">{{ asset.file_name }}</a>
                      </div>
                      <span class="file-meta">{{ formatFileSize(asset.file_size) }} · {{ asset.file_type }}</span>
                    </div>
                  </div>
                </div>

                <!-- Details grid -->
                <div class="details-card">
                  <h3 class="asset-title">
                    {{ asset.asset_name }}
                    <span v-if="isOtherDesignerAsset" class="title-view-only-chip">
                      👁️ View Only
                    </span>
                  </h3>
                  <div class="detail-grid">
                    <div class="detail-item">
                      <span class="detail-label">Status</span>
                      <span class="detail-value">
                        <span class="status-badge-indicator" :class="getStatusClass(asset.status)">
                          <span class="dot"></span>{{ formatAssetStatusLabel(asset.status) }}
                        </span>
                      </span>
                    </div>
                    <div class="detail-item">
                      <span class="detail-label">Version</span>
                      <span class="detail-value">v{{ asset.current_version }}</span>
                    </div>
                    <div class="detail-item">
                      <span class="detail-label">Project</span>
                      <span class="detail-value">{{ asset.project_name || 'N/A' }}</span>
                    </div>
                    <div class="detail-item">
                      <span class="detail-label">Uploaded By</span>
                      <span class="detail-value">
                        {{ asset.author }}
                        <span v-if="isOtherDesignerAsset" class="uploaded-peer-chip">(Team Member)</span>
                      </span>
                    </div>
                    <div class="detail-item">
                      <span class="detail-label">Created</span>
                      <span class="detail-value">{{ asset.date }}</span>
                    </div>
                    <div class="detail-item">
                      <span class="detail-label">File Size</span>
                      <span class="detail-value">{{ formatFileSize(asset.file_size) }}</span>
                    </div>
                    <div v-if="asset.approved_by_name" class="detail-item">
                      <span class="detail-label">Approved By</span>
                      <span class="detail-value approved-by-value">✅ {{ asset.approved_by_name }}</span>
                    </div>
                    <div v-if="asset.approved_by" class="detail-item">
                      <span class="detail-label">Approved Date</span>
                      <span class="detail-value">{{ formatDate(asset.raw?.updated_at) }}</span>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Right column: Comments only -->
              <div class="detail-right">
                <!-- Comments Section -->
                <div class="comments-section">
                  <div class="section-header">
                    <h3>Comments</h3>
                    <button v-if="!isOtherDesignerAsset && !isProjectCompleted" class="btn-add-comment" @click="openCommentModal">+ Add Comment</button>
                    <span v-else-if="isProjectCompleted" class="view-only-pill">🔒 Archived</span>
                    <span v-else class="view-only-pill" title="You can only view other designers' deliverables in this project">
                      👁️ View Only
                    </span>
                  </div>

                  <!-- Notice for other designer's deliverable -->
                  <div v-if="isOtherDesignerAsset" class="other-designer-notice-box">
                    <span class="notice-icon">👁️</span>
                    <div class="notice-desc">
                      <strong>Read-Only Deliverable:</strong> This asset was created by <b>{{ asset.author || 'another designer' }}</b> in this project. You can inspect the design and feedback history, but cannot post comments or upload revisions.
                    </div>
                  </div>

                  <div v-if="commentsLoading" class="comments-loading">Loading comments...</div>
                  <div v-else-if="assetComments.length === 0" class="comments-empty">No comments yet.</div>
                  <div v-else class="comments-list">
                    <div v-for="c in assetComments" :key="c.comment_id" class="comment-item">
                      <div class="comment-header">
                        <span class="comment-author">{{ c.author }}</span>
                        <span class="comment-date">{{ formatDateTime(c.created_at) }}</span>
                        <button v-if="authStore.user?.id === c.comment_by && !isProjectCompleted" class="comment-delete-btn" @click="deleteComment(c.comment_id)" title="Delete comment">✕</button>
                      </div>
                      <div class="comment-text">{{ c.comment }}</div>
                    </div>
                  </div>
                </div>

                <!-- Version History -->
                <div class="version-history-section">
                  <div class="section-header" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; margin-top: 24px;">
                    <h3>Version History</h3>
                    <button v-if="computedVersions.length > 1" class="btn-secondary btn-sm" @click="showCompareModal = true" style="padding: 4px 8px; font-size: 11px;">Compare Versions</button>
                  </div>
                  <div v-if="versionsLoading" class="versions-loading">Loading versions...</div>
                  <div v-else-if="computedVersions.length === 0" class="versions-empty">No version history available.</div>
                  <div v-else class="version-list">
                    <div 
                      v-for="ver in computedVersions" 
                      :key="ver.version_id" 
                      class="version-item"
                      :class="{ 
                        'is-approved-item': getVersionStatusInfo(ver).code === 'approved',
                        'is-revision-item': getVersionStatusInfo(ver).code === 'revision',
                        'is-superseded-item': getVersionStatusInfo(ver).code === 'superseded'
                      }"
                    >
                      <div 
                        class="version-number-badge" 
                        :class="{ 
                          'badge-approved-number': getVersionStatusInfo(ver).code === 'approved',
                          'badge-revision-number': getVersionStatusInfo(ver).code === 'revision',
                          'badge-superseded-number': getVersionStatusInfo(ver).code === 'superseded'
                        }"
                      >
                        v{{ ver.version_number }}
                      </div>
                      <div class="version-details">
                        <div class="version-title-row" style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                          <div class="version-name-scroll-box" @wheel.passive="handleHorizontalWheel" :title="ver.file_name">
                            <a :href="getPublicUrl(ver.file_path)" target="_blank" class="version-file-name">
                              {{ ver.file_name }}
                            </a>
                          </div>
                          <!-- Clear Version Status Pill -->
                          <span class="version-status-pill" :class="'pill-' + getVersionStatusInfo(ver).class">
                            {{ getVersionStatusInfo(ver).icon }} {{ getVersionStatusInfo(ver).label }}
                          </span>
                          <span v-if="ver.isActive" class="badge-live-tag">
                            Live
                          </span>
                        </div>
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
          </template>

          <!-- ====== VERSION UPLOAD MODAL ====== -->
          <div v-if="showVersionModal && asset" class="modal-overlay" @click.self="showVersionModal = false">
            <div class="modal-card">
              <div class="modal-header">
                <h2>Upload New Version</h2>
                <button class="modal-close" @click="showVersionModal = false">✕</button>
              </div>
              <form @submit.prevent="uploadNewVersion" class="modal-body-form">
                <div class="version-info-box">
                  <p><strong>Asset:</strong> {{ asset.asset_name }}</p>
                  <p><strong>Current Version:</strong> v{{ asset.current_version }}</p>
                  <p><strong>New Version:</strong> v{{ (asset.current_version || 1) + 1 }}</p>
                </div>
                <div class="form-group">
                  <label>New File <span class="req">*</span></label>
                  <div class="file-upload-wrapper">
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
          <div v-if="showCommentModal && asset" class="modal-overlay" @click.self="showCommentModal = false">
            <div class="modal-card comment-card">
              <div class="modal-header">
                <h2>Add Comment</h2>
                <button class="modal-close" @click="showCommentModal = false">✕</button>
              </div>
              <div class="modal-body-form">
                <div class="form-group">
                  <label>Asset</label>
                  <div class="comment-asset-info">{{ asset.asset_name }}</div>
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

          <!-- ====== DELETE CONFIRM MODAL ====== -->
          <div v-if="showDeleteConfirm && asset" class="modal-overlay" @click.self="cancelDelete">
            <div class="modal-card confirm-card">
              <div class="modal-header">
                <h2>Delete Asset</h2>
                <button class="modal-close" @click="cancelDelete">✕</button>
              </div>
              <div class="confirm-body">
                <div class="confirm-icon">⚠️</div>
                <p>Are you sure you want to delete <strong>{{ asset.asset_name }}</strong>?</p>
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
.asset-detail-page {
  padding: 32px 40px 64px;
  background-color: #fafbfc;
  min-height: 100vh;
  box-sizing: border-box;
  width: 100%;
  max-width: 100%;
}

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
.empty-state h3 {
  font-size: 18px;
  color: #334155;
  margin: 0 0 16px;
}

/* Header */
.detail-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
  flex-wrap: wrap;
  gap: 12px;
}

.btn-back {
  display: flex;
  align-items: center;
  gap: 6px;
  background: transparent;
  border: none;
  font-size: 13px;
  font-weight: 600;
  color: #0152cc;
  cursor: pointer;
  padding: 6px 10px;
  border-radius: 6px;
}
.btn-back:hover {
  background: #eff6ff;
}

.header-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

/* Content layout */
.detail-content {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 24px;
  align-items: start;
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
}

@media (max-width: 900px) {
  .detail-content {
    grid-template-columns: 1fr;
  }
}

/* Left column */
.detail-left {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
  max-width: 100%;
}

.file-preview-card {
  background: white;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  overflow: hidden;
  min-width: 0;
  max-width: 100%;
}

.file-preview-image img {
  width: 100%;
  max-height: 400px;
  object-fit: cover;
}

.file-preview-doc {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 24px;
}

.file-icon-large {
  font-size: 36px;
}

.file-info-text {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  min-width: 0;
  max-width: 100%;
}

.file-name-scroll-box {
  width: 100%;
  max-width: 100%;
  overflow-x: auto;
  overflow-y: hidden;
  white-space: nowrap;
  scrollbar-width: thin;
  scrollbar-color: rgba(148, 163, 184, 0.4) transparent;
  padding-bottom: 2px;
  -webkit-overflow-scrolling: touch;
}

.file-name-scroll-box::-webkit-scrollbar {
  height: 4px;
}
.file-name-scroll-box::-webkit-scrollbar-track {
  background: transparent;
}
.file-name-scroll-box::-webkit-scrollbar-thumb {
  background: rgba(148, 163, 184, 0.35);
  border-radius: 4px;
}
.file-name-scroll-box::-webkit-scrollbar-thumb:hover {
  background: rgba(100, 116, 139, 0.6);
}

.file-link {
  font-size: 15px;
  color: #0152cc;
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
  display: inline-block;
}
.file-link:hover { text-decoration: underline; }

.file-meta {
  font-size: 12px;
  color: #94a3b8;
}

.details-card {
  background: white;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  padding: 24px;
}

.asset-title {
  font-size: 20px;
  font-weight: 700;
  color: #0f172a;
  margin: 0 0 20px 0;
}

.detail-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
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

/* Right column */
.detail-right {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
  max-width: 100%;
}

.comments-section,
.version-history-section {
  background: white;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  padding: 24px;
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.section-header h3 {
  font-size: 16px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}

.comments-loading,
.comments-empty,
.versions-loading,
.versions-empty {
  font-size: 13px;
  color: #94a3b8;
  padding: 16px;
  text-align: center;
}

.comments-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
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
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 600;
  color: #0152cc;
  cursor: pointer;
  transition: all 0.15s;
}
.btn-add-comment:hover {
  border-color: #0152cc;
  background: #eff6ff;
}

/* Approval info */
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

/* Version list */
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
  min-width: 0;
  max-width: 100%;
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

.version-name-scroll-box {
  flex: 1;
  min-width: 110px;
  max-width: 260px;
  overflow-x: auto;
  overflow-y: hidden;
  white-space: nowrap;
  scrollbar-width: thin;
  scrollbar-color: rgba(148, 163, 184, 0.4) transparent;
  padding-bottom: 2px;
  -webkit-overflow-scrolling: touch;
}

.version-name-scroll-box::-webkit-scrollbar {
  height: 3px;
}
.version-name-scroll-box::-webkit-scrollbar-track {
  background: transparent;
}
.version-name-scroll-box::-webkit-scrollbar-thumb {
  background: rgba(148, 163, 184, 0.35);
  border-radius: 3px;
}
.version-name-scroll-box::-webkit-scrollbar-thumb:hover {
  background: rgba(100, 116, 139, 0.6);
}

.version-file-name {
  font-size: 13px;
  font-weight: 600;
  color: #0152cc;
  text-decoration: none;
  display: inline-block;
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

/* Status badge */
.status-badge-indicator {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 20px;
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

/* Buttons */
.btn-primary {
  padding: 8px 16px;
  border-radius: 6px;
  border: none;
  background: #0152cc;
  font-size: 12px;
  font-weight: 600;
  color: white;
  cursor: pointer;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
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
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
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
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif; 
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

.file-upload-wrapper { position: relative; }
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

.confirm-body {
  padding: 24px;
  text-align: center;
}
.confirm-icon {
  font-size: 36px;
  margin-bottom: 12px;
}
.confirm-body p {
  font-size: 14px;
  color: #475569;
  margin: 0 0 8px;
}
.confirm-subtext {
  font-size: 12px;
  color: #94a3b8;
}

.version-item.is-approved-item {
  background: #f0fdf4;
  border-color: #bbf7d0;
}

.version-item.is-revision-item {
  background: #fffbeb;
  border-color: #fde68a;
}

.version-item.is-superseded-item {
  background: #f8fafc;
  border-color: #e2e8f0;
}

.version-number-badge.badge-approved-number {
  background: #10b981;
}

.version-number-badge.badge-revision-number {
  background: #d97706;
}

.version-number-badge.badge-superseded-number {
  background: #94a3b8;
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

.badge-live-tag {
  background: #dcfce7;
  color: #15803d;
  font-size: 10px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 4px;
}

/* Other Designer Deliverable View-Only Styles */
.header-view-only-tag {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #f1f5f9;
  color: #475569;
  border: 1px solid #cbd5e1;
  padding: 6px 14px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 700;
}

.title-view-only-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: #f1f5f9;
  color: #475569;
  border: 1px solid #cbd5e1;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  vertical-align: middle;
  margin-left: 8px;
}

.uploaded-peer-chip {
  font-size: 11px;
  color: #64748b;
  font-weight: 600;
  margin-left: 4px;
}

.view-only-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: #f1f5f9;
  color: #475569;
  border: 1px solid #cbd5e1;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.2px;
}

.other-designer-notice-box {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  border-left: 4px solid #3b82f6;
  border-radius: 10px;
  padding: 12px 16px;
  margin-bottom: 16px;
}

.other-designer-notice-box .notice-icon {
  font-size: 18px;
  line-height: 1;
}

.other-designer-notice-box .notice-desc {
  font-size: 12.5px;
  color: #1e3a8a;
  line-height: 1.5;
}

.project-completed-lock-banner {
  display: flex;
  align-items: center;
  gap: 16px;
  background: linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(59, 130, 246, 0.08) 100%);
  border: 1px solid rgba(16, 185, 129, 0.28);
  border-radius: 12px;
  padding: 14px 20px;
  margin-bottom: 20px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.03);
}

.lock-banner-icon {
  font-size: 24px;
  flex-shrink: 0;
  background: white;
  width: 44px;
  height: 44px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.06);
}

.lock-banner-text {
  flex: 1;
}

.lock-banner-title {
  font-size: 14px;
  font-weight: 700;
  color: #065f46;
  margin-bottom: 2px;
}

.lock-banner-desc {
  font-size: 13px;
  color: #334155;
  line-height: 1.4;
}

.header-locked-tag {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: #065f46;
  background: #ecfdf5;
  border: 1px solid #a7f3d0;
  padding: 6px 14px;
  border-radius: 9999px;
}
</style>