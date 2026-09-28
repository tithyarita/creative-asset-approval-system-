<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import Breadcrumbs from '../../components/common/Breadcrumbs.vue'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/auth'
import { resolveProjectStatus } from '../../utils/projectStatus'
import {
  notifyTelegramAssetApproved,
  notifyTelegramRevisionRequested,
  notifyTelegramCommentAdded,
} from '../../services/telegramService'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

// State
const assets = ref([])
const projects = ref([])
const loading = ref(false)
const isRefreshing = ref(false)

// Filters & Controls
const selectedProjectId = ref('')
const searchQuery = ref('')
const selectedStatusFilter = ref('All') // 'All' | 'Pending' | 'Revision' | 'Approved'
const selectedTypeFilter = ref('all') // 'all' | 'image' | 'video' | 'document' | 'archive'
const sortOption = ref('newest')
const isGridView = ref(true)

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

// Filter Tabs with Counts (Creative Lead style)
const statusTabs = computed(() => {
  const all = assets.value || []
  return [
    { label: 'All Assets', value: 'All', count: all.length },
    {
      label: 'Pending Review',
      value: 'Pending',
      count: all.filter((a) => ['Pending', 'Draft'].includes(a.status)).length,
      dotColor: '#f59e0b',
    },
    {
      label: 'Needs Revision',
      value: 'Revision',
      count: all.filter((a) => a.status === 'Revision').length,
      dotColor: '#ef4444',
    },
    {
      label: 'Approved',
      value: 'Approved',
      count: all.filter((a) => a.status === 'Approved').length,
      dotColor: '#10b981',
    },
  ]
})

// KPI Metrics Cards (Creative Dashboard style)
const statsCards = computed(() => {
  const all = assets.value || []
  return [
    {
      label: 'Total Assets',
      value: all.length,
      sub: 'workspace files',
      type: 'blue',
      icon: 'assets',
    },
    {
      label: 'Approved Deliverables',
      value: all.filter((a) => a.status === 'Approved').length,
      sub: 'client ready',
      type: 'emerald',
      icon: 'approved',
    },
    {
      label: 'Needs Revision',
      value: all.filter((a) => a.status === 'Revision').length,
      sub: 'changes requested',
      type: 'purple',
      icon: 'revision',
    },
    {
      label: 'Pending Review',
      value: all.filter((a) => ['Pending', 'Draft'].includes(a.status)).length,
      sub: 'awaiting review',
      type: 'amber',
      icon: 'pending',
    },
  ]
})

// Filtered & Sorted Assets
const filteredAssets = computed(() => {
  let result = [...assets.value]

  // 1. Project filter
  if (selectedProjectId.value) {
    result = result.filter((a) => a.project_id === selectedProjectId.value)
  }

  // 2. Status Tab filter
  if (selectedStatusFilter.value !== 'All') {
    if (selectedStatusFilter.value === 'Pending') {
      result = result.filter((a) => ['Pending', 'Draft'].includes(a.status))
    } else {
      result = result.filter((a) => a.status === selectedStatusFilter.value)
    }
  }

  // 3. File Type filter
  if (selectedTypeFilter.value !== 'all') {
    if (selectedTypeFilter.value === 'image') {
      result = result.filter((a) => isImage(a.file_type))
    } else if (selectedTypeFilter.value === 'video') {
      result = result.filter((a) => a.file_type && a.file_type.startsWith('video/'))
    } else if (selectedTypeFilter.value === 'document') {
      result = result.filter(
        (a) =>
          a.file_type &&
          (a.file_type.includes('pdf') ||
            a.file_type.includes('word') ||
            a.file_type.includes('document') ||
            a.file_type.includes('text'))
      )
    } else if (selectedTypeFilter.value === 'archive') {
      result = result.filter(
        (a) =>
          a.file_type &&
          (a.file_type.includes('zip') ||
            a.file_type.includes('rar') ||
            a.file_type.includes('tar') ||
            a.file_type.includes('7z'))
      )
    }
  }

  // 4. Search query
  if (searchQuery.value.trim()) {
    const q = searchQuery.value.toLowerCase().trim()
    result = result.filter(
      (a) =>
        (a.asset_name && a.asset_name.toLowerCase().includes(q)) ||
        (a.file_name && a.file_name.toLowerCase().includes(q)) ||
        (a.status && a.status.toLowerCase().includes(q)) ||
        (a.project_name && a.project_name.toLowerCase().includes(q)) ||
        (a.author && a.author.toLowerCase().includes(q))
    )
  }

  // 5. Sort
  result.sort((a, b) => {
    if (sortOption.value === 'newest') {
      return new Date(b.created_at || 0) - new Date(a.created_at || 0)
    }
    if (sortOption.value === 'oldest') {
      return new Date(a.created_at || 0) - new Date(b.created_at || 0)
    }
    if (sortOption.value === 'name-asc') {
      return (a.asset_name || '').localeCompare(b.asset_name || '')
    }
    if (sortOption.value === 'name-desc') {
      return (b.asset_name || '').localeCompare(a.asset_name || '')
    }
    if (sortOption.value === 'size-desc') {
      return (b.file_size || 0) - (a.file_size || 0)
    }
    if (sortOption.value === 'size-asc') {
      return (a.file_size || 0) - (b.file_size || 0)
    }
    return 0
  })

  return result
})

// Active Filters Count
const activeFilterCount = computed(() => {
  let count = 0
  if (searchQuery.value.trim()) count++
  if (selectedProjectId.value) count++
  if (selectedStatusFilter.value !== 'All') count++
  if (selectedTypeFilter.value !== 'all') count++
  return count
})

function clearAllFilters() {
  searchQuery.value = ''
  selectedProjectId.value = ''
  selectedStatusFilter.value = 'All'
  selectedTypeFilter.value = 'all'
}

// Helpers
function getStatusClass(status) {
  const map = {
    Approved: 'status-approved',
    Pending: 'status-pending',
    Revision: 'status-revision',
    Draft: 'status-draft',
  }
  return map[status] || 'status-pending'
}

function getStatusDotColor(status) {
  const map = {
    Approved: '#10b981',
    Pending: '#f59e0b',
    Revision: '#ef4444',
    Draft: '#94a3b8',
  }
  return map[status] || '#f59e0b'
}

function formatAssetStatusLabel(status) {
  const map = {
    Pending: 'Waiting for Feedback',
    Draft: 'Waiting for Feedback',
    Revision: 'Needs Revision',
    Approved: 'Approved',
  }
  return map[status] || status || 'Waiting for Feedback'
}

function formatDate(dateStr) {
  if (!dateStr) return 'N/A'
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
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

function getInitials(name) {
  if (!name || name === 'Unknown') return '?'
  return name
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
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

function goToAssetDetail(asset) {
  router.push({ name: 'admin-asset-detail', params: { assetId: asset.asset_id } })
}

// --- Data Operations ---
async function fetchProjects() {
  try {
    const { data, error } = await supabase
      .from('projects')
      .select('project_id, project_name, client_name')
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
    let query = supabase
      .from('assets')
      .select(
        '*, users!assets_uploaded_by_fkey(name), projects!assets_project_id_fkey(project_name), approvedBy:users!assets_approved_by_fkey(name)'
      )
      .order('created_at', { ascending: false })

    if (selectedProjectId.value) {
      query = query.eq('project_id', selectedProjectId.value)
    }

    const { data, error } = await query
    if (error) throw error

    assets.value = (data || []).map((a) => ({
      asset_id: a.asset_id,
      asset_name: a.asset_name || a.file_name || 'Untitled Asset',
      project_id: a.project_id,
      project_name: a.projects?.project_name || 'General Project',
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
    showToast('Failed to load assets: ' + (err.message || err), 'error')
  } finally {
    loading.value = false
    isRefreshing.value = false
  }
}

async function refreshAll() {
  isRefreshing.value = true
  await Promise.all([fetchProjects(), fetchAssets()])
  showToast('Creative assets refreshed')
}

// Project status sync
function getDerivedProjectStatusFromAssets(assetsList, existingStatus = null, startDate = null) {
  if (existingStatus === 'Completed') return 'Completed'
  if (!assetsList || assetsList.length === 0) {
    return resolveProjectStatus(existingStatus || 'Planning', startDate)
  }
  const statuses = assetsList.map((a) => a.status)
  const allApproved = statuses.every((s) => s === 'Approved')
  const anyRevision = statuses.some((s) => s === 'Revision')
  const anyPending = statuses.some((s) => s === 'Pending' || s === 'Draft')

  if (allApproved) return 'Approved'
  if (anyRevision || anyPending) return 'In Progress'
  return 'In Progress'
}

async function syncProjectStatus(projectId) {
  if (!projectId) return
  try {
    const { data: projectAssetsData, error } = await supabase
      .from('assets')
      .select('status')
      .eq('project_id', projectId)
    if (error) throw error

    const { data: curProj } = await supabase
      .from('projects')
      .select('status, completed_date, start_date')
      .eq('project_id', projectId)
      .single()

    const derivedStatus = getDerivedProjectStatusFromAssets(projectAssetsData || [], curProj?.status, curProj?.start_date)
    const updatePayload = { status: derivedStatus }
    if (derivedStatus === 'Completed' && !curProj?.completed_date) {
      updatePayload.completed_date = new Date().toISOString()
    }

    await supabase.from('projects').update(updatePayload).eq('project_id', projectId)
  } catch (err) {
    console.error('syncProjectStatus error', err)
  }
}

// 1-Click Status Update with Telegram notifications
async function updateStatus(asset, newStatus, event) {
  if (event) event.stopPropagation()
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

    asset.status = newStatus

    // Telegram notifications
    if (newStatus === 'Approved') {
      notifyTelegramAssetApproved({
        assetId: asset.asset_id,
        assetName: asset.asset_name,
        projectId: asset.project_id,
        approverId: userId,
        approverName: authStore.userName || authStore.user?.email,
      }).catch((e) => console.warn('Telegram approval notification error:', e))
    } else if (newStatus === 'Revision') {
      notifyTelegramRevisionRequested({
        assetId: asset.asset_id,
        assetName: asset.asset_name,
        projectId: asset.project_id,
        requesterId: userId,
        requesterName: authStore.userName || authStore.user?.email,
      }).catch((e) => console.warn('Telegram revision notification error:', e))
    }

    await syncProjectStatus(asset.project_id)
    showToast(`Asset marked as "${formatAssetStatusLabel(newStatus)}"`)
    await fetchAssets()
  } catch (err) {
    console.error('updateStatus error', err)
    showToast('Failed to update status: ' + (err.message || err), 'error')
  }
}

// Modals
function openUploadModal() {
  uploadForm.value = {
    asset_name: '',
    project_id: selectedProjectId.value || (projects.value[0]?.project_id || ''),
  }
  uploadFile.value = null
  uploadCoverFile.value = null
  showUploadModal.value = true
}

function handleFileChange(e) {
  const file = e.target.files && e.target.files[0]
  if (!file) return
  uploadFile.value = file
  if (!uploadForm.value.asset_name.trim()) {
    uploadForm.value.asset_name = file.name.replace(/\.[^/.]+$/, '')
  }
}

function handleCoverFileChange(e) {
  const file = e.target.files && e.target.files[0]
  if (file) uploadCoverFile.value = file
}

async function uploadAsset() {
  if (!uploadFile.value) {
    showToast('Please select a file to upload.', 'error')
    return
  }
  if (!uploadForm.value.project_id) {
    showToast('Please select a project.', 'error')
    return
  }

  uploadLoading.value = true
  try {
    const file = uploadFile.value
    const fileExt = file.name.split('.').pop()
    const timestamp = Date.now()
    const filePath = `project-${uploadForm.value.project_id}/${timestamp}-${file.name.replace(/\s+/g, '_')}`

    const { error: uploadError } = await supabase.storage
      .from('assets')
      .upload(filePath, file, {
        contentType: file.type || 'application/octet-stream',
        upsert: true,
      })
    if (uploadError) throw uploadError

    let coverPath = null
    if (uploadCoverFile.value) {
      const cover = uploadCoverFile.value
      coverPath = `covers/${timestamp}-${cover.name.replace(/\s+/g, '_')}`
      await supabase.storage.from('assets').upload(coverPath, cover, {
        contentType: cover.type || 'image/jpeg',
        upsert: true,
      })
    }

    const { data: newAsset, error: insertError } = await supabase
      .from('assets')
      .insert({
        project_id: uploadForm.value.project_id,
        asset_name: uploadForm.value.asset_name.trim() || file.name,
        file_path: filePath,
        cover_url: coverPath,
        file_name: file.name,
        file_type: file.type || 'application/octet-stream',
        file_size: file.size,
        current_version: 1,
        status: 'Pending',
        uploaded_by: authStore.user?.id,
      })
      .select()
      .single()
    if (insertError) throw insertError

    await supabase.from('asset_versions').insert({
      asset_id: newAsset.asset_id,
      version_number: 1,
      file_path: filePath,
      file_name: file.name,
      file_size: file.size,
      uploaded_by: authStore.user?.id,
    })

    await syncProjectStatus(uploadForm.value.project_id)
    showUploadModal.value = false
    showToast('Asset uploaded successfully!')
    await fetchAssets()
  } catch (err) {
    console.error('uploadAsset error', err)
    showToast('Failed to upload asset: ' + (err.message || err), 'error')
  } finally {
    uploadLoading.value = false
  }
}

// Comments
function openCommentModal(asset, event) {
  if (event) event.stopPropagation()
  commentingAsset.value = asset
  newComment.value = ''
  showCommentModal.value = true
  fetchComments(asset.asset_id)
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
    assetComments.value = (data || []).map((c) => ({
      ...c,
      author: c.users?.name || 'User',
    }))
  } catch (err) {
    console.error('fetchComments error', err)
  } finally {
    commentsLoading.value = false
  }
}

async function submitComment() {
  if (!newComment.value.trim() || !commentingAsset.value) return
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

    notifyTelegramCommentAdded({
      assetId: currentAssetId,
      projectId: commentingAsset.value.project_id,
      commentBy: userId,
      commenterName: data?.users?.name || authStore.userName,
      commentText: newComment.value.trim(),
    }).catch((e) => console.warn('notifyTelegramCommentAdded error:', e))

    showCommentModal.value = false
    commentingAsset.value = null
    newComment.value = ''
    showToast('Comment posted successfully')
  } catch (err) {
    console.error('submitComment error', err)
    showToast('Failed to post comment: ' + (err.message || err), 'error')
  } finally {
    commentLoading.value = false
  }
}

// Delete
function confirmDelete(asset, event) {
  if (event) event.stopPropagation()
  deletingAsset.value = asset
  showDeleteConfirm.value = true
}

async function deleteAsset() {
  if (!deletingAsset.value) return
  deleteLoading.value = true
  try {
    const assetId = deletingAsset.value.asset_id
    await supabase.from('comments').delete().eq('asset_id', assetId)
    await supabase.from('asset_versions').delete().eq('asset_id', assetId)
    const { error } = await supabase.from('assets').delete().eq('asset_id', assetId)
    if (error) throw error

    showDeleteConfirm.value = false
    deletingAsset.value = null
    showToast('Asset deleted successfully')
    await fetchAssets()
  } catch (err) {
    console.error('deleteAsset error', err)
    showToast('Failed to delete asset: ' + (err.message || err), 'error')
  } finally {
    deleteLoading.value = false
  }
}

onMounted(() => {
  fetchProjects()
  fetchAssets()

  const assetsSubscription = supabase
    .channel('admin-creative-assets-channel')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'assets' }, () => {
      fetchAssets()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => {
      fetchProjects()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'comments' }, () => {
      fetchAssets()
    })
    .subscribe()

  onBeforeUnmount(() => {
    supabase.removeChannel(assetsSubscription)
  })
})
</script>

<template>
  <DashboardLayout>
    <div class="creative-assets-container">
      <!-- Breadcrumb Navigation -->
      <Breadcrumbs
        :items="[
          { label: 'Admin', to: '/admin/dashboard' },
          { label: 'Creative Assets' },
        ]"
      />

      <!-- Toast Notification Alert -->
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
            Creative Studio Assets & Approvals
          </div>
          <div class="hero-title-row">
            <h1 class="hero-main-title">Creative Assets</h1>
            <span class="assets-count-chip">{{ filteredAssets.length }} assets</span>
          </div>
          <p class="hero-subtitle">
            Review, inspect, annotate, and approve design deliverables across all assigned workspace projects.
          </p>
        </div>

        <div class="hero-actions">
          <!-- Project Filter Dropdown in Hero -->
          <div class="hero-project-select-wrap">
            <svg viewBox="0 0 24 24" width="15" height="15" class="select-icon" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M22 19C22 20.1 21.1 21 20 21H4C2.9 21 2 20.1 2 19V5C2 3.9 2.9 3 4 3H9L11 5H20C21.1 5 22 5.9 22 7V19Z" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
            <select v-model="selectedProjectId" @change="fetchAssets" class="hero-project-select">
              <option value="">All Projects</option>
              <option v-for="p in projects" :key="p.project_id" :value="p.project_id">
                {{ p.project_name }}
              </option>
            </select>
          </div>

          <button
            class="btn-action-refresh"
            :class="{ spinning: isRefreshing }"
            title="Refresh Assets"
            @click="refreshAll"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M23 4v6h-6M1 20v-6h6"/>
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
            </svg>
            <span>Sync</span>
          </button>

          <button class="btn-primary-creative" @click="openUploadModal">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.5">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>
            </svg>
            <span>Upload Asset</span>
          </button>
        </div>
      </div>

      <!-- 2. KPI Metrics Grid (Creative Studio Style) -->
      <div class="metrics-grid">
        <div
          v-for="card in statsCards"
          :key="card.label"
          class="metric-card"
        >
          <div class="metric-icon-wrap" :class="card.type">
            <svg v-if="card.icon === 'assets'" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M4 7.5L12 3L20 7.5V16.5L12 21L4 16.5V7.5Z"/>
              <path d="M12 21V12"/>
              <path d="M20 7.5L12 12L4 7.5"/>
            </svg>
            <svg v-else-if="card.icon === 'approved'" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2">
              <polyline points="20 6 9 17 4 12"/>
            </svg>
            <svg v-else-if="card.icon === 'revision'" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M1 4v6h6M23 20v-6h-6"/>
              <path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 0 1 3.51 15"/>
            </svg>
            <svg v-else viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"/>
              <polyline points="12 6 12 12 16 14"/>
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

      <!-- 3. Smart Controls & Filter Bar -->
      <div class="controls-card">
        <!-- Left: Search & Status Tabs -->
        <div class="controls-left">
          <!-- Live Search Bar -->
          <div class="search-field-wrapper">
            <svg viewBox="0 0 24 24" width="16" height="16" class="search-input-icon">
              <circle cx="11" cy="11" r="8" stroke="currentColor" stroke-width="2" fill="none"/>
              <path d="M21 21L16.65 16.65" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            </svg>
            <input
              v-model="searchQuery"
              type="text"
              placeholder="Search assets, files, designers, or projects..."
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

        <!-- Right: File Type Filter, Sort, View Toggle -->
        <div class="controls-right">
          <div class="type-filter-group">
            <select v-model="selectedTypeFilter" class="type-select">
              <option value="all">All File Types</option>
              <option value="image">🖼️ Images</option>
              <option value="video">🎬 Videos</option>
              <option value="document">📄 Documents</option>
              <option value="archive">📦 Archives</option>
            </select>
          </div>

          <div class="sort-selector-wrapper">
            <span class="sort-label">Sort:</span>
            <select v-model="sortOption" class="sort-select">
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="name-asc">Name (A → Z)</option>
              <option value="name-desc">Name (Z → A)</option>
              <option value="size-desc">File Size (Largest)</option>
              <option value="size-asc">File Size (Smallest)</option>
            </select>
          </div>

          <div class="view-mode-toggle">
            <button
              class="view-mode-btn"
              :class="{ active: isGridView }"
              title="Gallery Grid View"
              @click="isGridView = true"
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
              :class="{ active: !isGridView }"
              title="List / Table View"
              @click="isGridView = false"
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
          </div>
        </div>
      </div>

      <!-- Active Filter Banner (Creative Style) -->
      <div v-if="activeFilterCount > 0" class="active-filter-banner">
        <div class="active-filter-text">
          Showing <strong>{{ filteredAssets.length }}</strong> of {{ assets.length }} creative assets
          <span v-if="selectedProjectId">
            • Project: <strong>{{ projects.find((p) => p.project_id === selectedProjectId)?.project_name || 'Selected' }}</strong>
          </span>
          <span v-if="selectedStatusFilter !== 'All'">
            • Status: <strong>{{ selectedStatusFilter }}</strong>
          </span>
          <span v-if="selectedTypeFilter !== 'all'">
            • Type: <strong>{{ selectedTypeFilter }}</strong>
          </span>
          <span v-if="searchQuery">
            • Query: "<strong>{{ searchQuery }}</strong>"
          </span>
        </div>
        <button class="btn-clear-all-filters" @click="clearAllFilters">
          Clear Filters ✕
        </button>
      </div>

      <!-- Loading State -->
      <div v-if="loading && assets.length === 0" class="creative-loading-state">
        <div class="spinner"></div>
        <p>Loading creative deliverables...</p>
      </div>

      <!-- Empty State -->
      <div v-else-if="filteredAssets.length === 0" class="empty-state-card">
        <div class="empty-icon-circle">
          <svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="#94a3b8" stroke-width="1.5">
            <path d="M4 7.5L12 3L20 7.5V16.5L12 21L4 16.5V7.5Z"/>
            <path d="M12 21V12"/>
            <path d="M20 7.5L12 12L4 7.5"/>
          </svg>
        </div>
        <h3 class="empty-title">No creative assets found</h3>
        <p class="empty-subtext">
          {{ searchQuery ? `No assets match "${searchQuery}". Try another keyword or clear filters.` : 'No creative assets uploaded under the selected project.' }}
        </p>
        <button class="btn-reset-filters" @click="clearAllFilters">
          Reset Filters
        </button>
      </div>

      <!-- =========================================================
           VIEW 1: GALLERY GRID CARDS (Creative Lead Style)
           ========================================================= -->
      <div v-else-if="isGridView" class="assets-gallery-grid">
        <div
          v-for="asset in filteredAssets"
          :key="asset.asset_id"
          class="asset-gallery-card"
          @click="goToAssetDetail(asset)"
        >
          <!-- Media Preview Container -->
          <div class="card-media-wrap">
            <img
              v-if="asset.cover_url"
              :src="getPublicUrl(asset.cover_url)"
              :alt="asset.asset_name"
              class="card-preview-media"
              loading="lazy"
            />
            <img
              v-else-if="isImage(asset.file_type)"
              :src="getPublicUrl(asset.file_path)"
              :alt="asset.asset_name"
              class="card-preview-media"
              loading="lazy"
            />
            <div v-else class="card-media-fallback">
              <span class="fallback-icon">{{ getFileIcon(asset.file_type) }}</span>
              <span class="fallback-ext">{{ asset.file_type?.split('/').pop()?.toUpperCase() || 'FILE' }}</span>
            </div>

            <!-- Floating Top Badges -->
            <div class="card-top-badges">
              <span class="status-pill" :class="getStatusClass(asset.status)">
                <span class="status-dot" :style="{ backgroundColor: getStatusDotColor(asset.status) }"></span>
                {{ formatAssetStatusLabel(asset.status) }}
              </span>
              <span class="version-chip">v{{ asset.current_version }}</span>
            </div>

            <!-- Hover Overlay -->
            <div class="card-media-hover-overlay">
              <button class="btn-inspect-overlay" @click.stop="goToAssetDetail(asset)">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                  <circle cx="12" cy="12" r="3"/>
                </svg>
                <span>Inspect Deliverable</span>
              </button>
            </div>
          </div>

          <!-- Card Content Body -->
          <div class="card-info-body">
            <div class="card-project-tag" :title="asset.project_name">
              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M22 19C22 20.1 21.1 21 20 21H4C2.9 21 2 20.1 2 19V5C2 3.9 2.9 3 4 3H9L11 5H20C21.1 5 22 5.9 22 7V19Z" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
              <span>{{ asset.project_name }}</span>
            </div>

            <h3 class="card-asset-title" :title="asset.asset_name">
              {{ asset.asset_name }}
            </h3>

            <div class="card-attribution-row">
              <div class="author-chip" :title="'Uploaded by ' + asset.author">
                <div class="author-avatar">{{ getInitials(asset.author) }}</div>
                <span class="author-name">{{ asset.author }}</span>
              </div>
              <span class="file-size-badge">{{ formatFileSize(asset.file_size) }}</span>
            </div>
          </div>

          <!-- Card Review Action Bar -->
          <div class="card-action-bar" @click.stop>
            <div class="quick-review-actions">
              <button
                class="btn-review-act approve-act"
                :class="{ active: asset.status === 'Approved' }"
                title="Approve Deliverable"
                @click="updateStatus(asset, 'Approved', $event)"
              >
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5">
                  <polyline points="20 6 9 17 4 12"/>
                </svg>
                <span>{{ asset.status === 'Approved' ? 'Approved' : 'Approve' }}</span>
              </button>

              <button
                class="btn-review-act revise-act"
                :class="{ active: asset.status === 'Revision' }"
                title="Request Revision"
                @click="updateStatus(asset, 'Revision', $event)"
              >
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M1 4v6h6M23 20v-6h-6"/>
                  <path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 0 1 3.51 15"/>
                </svg>
                <span>Revise</span>
              </button>
            </div>

            <div class="secondary-actions">
              <button
                class="icon-action-btn"
                title="Feedback Comment"
                @click="openCommentModal(asset, $event)"
              >
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                </svg>
              </button>

              <button
                class="icon-action-btn"
                title="Open original file in new tab"
                @click="openFileInNewTab(asset.file_path)"
              >
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                  <polyline points="15 3 21 3 21 9"/>
                  <line x1="10" y1="14" x2="21" y2="3"/>
                </svg>
              </button>

              <button
                class="icon-action-btn delete"
                title="Delete Asset"
                @click="confirmDelete(asset, $event)"
              >
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="3 6 5 6 21 6"/>
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- =========================================================
           VIEW 2: CREATIVE DATA TABLE
           ========================================================= -->
      <div v-else class="creative-table-card">
        <div class="table-responsive">
          <table class="creative-table">
            <thead>
              <tr>
                <th>Deliverable</th>
                <th>Project</th>
                <th>Status</th>
                <th>Version</th>
                <th>Uploader</th>
                <th>Size</th>
                <th>Review Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="asset in filteredAssets"
                :key="asset.asset_id"
                class="creative-table-row"
                @click="goToAssetDetail(asset)"
              >
                <td>
                  <div class="table-asset-info">
                    <div class="table-thumb-wrap">
                      <img
                        v-if="asset.cover_url || isImage(asset.file_type)"
                        :src="getPublicUrl(asset.cover_url || asset.file_path)"
                        alt="thumb"
                        class="table-thumb-img"
                      />
                      <span v-else class="table-file-ico">{{ getFileIcon(asset.file_type) }}</span>
                    </div>
                    <span class="table-asset-name">{{ asset.asset_name }}</span>
                  </div>
                </td>

                <td>
                  <span class="table-proj-tag">{{ asset.project_name }}</span>
                </td>

                <td>
                  <span class="status-pill" :class="getStatusClass(asset.status)">
                    <span class="status-dot" :style="{ backgroundColor: getStatusDotColor(asset.status) }"></span>
                    {{ formatAssetStatusLabel(asset.status) }}
                  </span>
                </td>

                <td>v{{ asset.current_version }}</td>

                <td>
                  <div class="author-chip small">
                    <div class="author-avatar">{{ getInitials(asset.author) }}</div>
                    <span>{{ asset.author }}</span>
                  </div>
                </td>

                <td>{{ formatFileSize(asset.file_size) }}</td>

                <td @click.stop>
                  <div class="table-review-actions">
                    <button
                      class="btn-table-act approve"
                      :class="{ active: asset.status === 'Approved' }"
                      title="Approve"
                      @click="updateStatus(asset, 'Approved', $event)"
                    >
                      ✓
                    </button>
                    <button
                      class="btn-table-act revise"
                      :class="{ active: asset.status === 'Revision' }"
                      title="Revise"
                      @click="updateStatus(asset, 'Revision', $event)"
                    >
                      ↺
                    </button>
                    <button
                      class="btn-table-act"
                      title="Feedback Comment"
                      @click="openCommentModal(asset, $event)"
                    >
                      💬
                    </button>
                    <button
                      class="btn-table-act delete"
                      title="Delete"
                      @click="confirmDelete(asset, $event)"
                    >
                      ✕
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- =========================================================
           MODAL 1: UPLOAD ASSET
           ========================================================= -->
      <div v-if="showUploadModal" class="creative-modal-overlay" @click.self="showUploadModal = false">
        <div class="creative-modal-card">
          <div class="modal-top-bar">
            <div>
              <h3 class="modal-form-title">Upload Creative Deliverable</h3>
              <p class="modal-form-sub">Add design files, illustrations, animations, or campaign documents</p>
            </div>
            <button class="btn-close-modal" @click="showUploadModal = false">✕</button>
          </div>

          <form @submit.prevent="uploadAsset" class="modal-body-content">
            <div class="modal-form-grid">
              <div class="form-item full-span">
                <label class="item-label">Associated Project *</label>
                <select v-model="uploadForm.project_id" class="creative-input" required>
                  <option value="" disabled>Select a project...</option>
                  <option v-for="p in projects" :key="p.project_id" :value="p.project_id">
                    {{ p.project_name }} ({{ p.client_name }})
                  </option>
                </select>
              </div>

              <div class="form-item full-span">
                <label class="item-label">Asset Title *</label>
                <input
                  v-model="uploadForm.asset_name"
                  type="text"
                  placeholder="e.g. Hero Banner 4K Key Visual"
                  class="creative-input"
                  required
                />
              </div>

              <!-- Main File Dropzone -->
              <div class="form-item full-span">
                <label class="item-label">Main Creative Deliverable *</label>
                <div
                  class="upload-dropzone-box"
                  :class="{ dragging: isDraggingMain }"
                  @click="$refs.mainFileInput.click()"
                  @dragover="handleDragOverMain"
                  @dragleave="handleDragLeaveMain"
                  @drop="handleDropMain"
                >
                  <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#0152cc" stroke-width="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="17 8 12 3 7 8"/>
                    <line x1="12" y1="3" x2="12" y2="15"/>
                  </svg>
                  <span class="upload-drop-text">
                    {{ uploadFile ? uploadFile.name : 'Click to select or drag & drop creative file here' }}
                  </span>
                  <span class="upload-drop-hint">Images, MP4, MOV, Audio, PDF, or ZIP (up to 100MB)</span>
                </div>
                <input
                  ref="mainFileInput"
                  type="file"
                  style="display: none"
                  @change="handleFileChange"
                />
              </div>

              <!-- Optional Cover Image -->
              <div class="form-item full-span">
                <label class="item-label">Cover / Thumbnail Image (Optional)</label>
                <input
                  type="file"
                  accept="image/*"
                  class="creative-input"
                  @change="handleCoverFileChange"
                />
              </div>
            </div>

            <div class="modal-footer-bar">
              <button
                type="button"
                class="btn-modal-secondary"
                :disabled="uploadLoading"
                @click="showUploadModal = false"
              >
                Cancel
              </button>
              <button
                type="submit"
                class="btn-primary-creative"
                :disabled="uploadLoading || !uploadFile"
              >
                {{ uploadLoading ? 'Uploading...' : 'Publish Deliverable' }}
              </button>
            </div>
          </form>
        </div>
      </div>

      <!-- =========================================================
           MODAL 2: COMMENTS
           ========================================================= -->
      <div v-if="showCommentModal && commentingAsset" class="creative-modal-overlay" @click.self="showCommentModal = false">
        <div class="creative-modal-card">
          <div class="modal-top-bar">
            <div>
              <h3 class="modal-form-title">Feedback & Comments</h3>
              <p class="modal-form-sub">{{ commentingAsset.asset_name }}</p>
            </div>
            <button class="btn-close-modal" @click="showCommentModal = false">✕</button>
          </div>

          <div class="modal-body-content">
            <!-- Feed -->
            <div v-if="commentsLoading" class="mini-loading">Loading comments...</div>
            <div v-else-if="assetComments.length === 0" class="no-assets-hint">
              No comments posted yet. Leave the first design feedback below.
            </div>
            <div v-else class="comments-scroll-feed">
              <div v-for="c in assetComments" :key="c.comment_id" class="comment-item-card">
                <div class="comment-head">
                  <span class="comment-author">{{ c.author }}</span>
                  <span class="comment-date">{{ formatDate(c.created_at) }}</span>
                </div>
                <p class="comment-text">{{ c.comment }}</p>
              </div>
            </div>

            <div class="read-only-comment-note" style="padding: 12px; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px; font-size: 12px; color: #64748b; text-align: center; margin-top: 12px;">
              👁️ Discussion thread is view-only for Admin. Review feedback is posted by Creative Leads and Account Service.
            </div>
          </div>

          <div class="modal-footer-bar">
            <button class="btn-modal-secondary" @click="showCommentModal = false">Close</button>
          </div>
        </div>
      </div>

      <!-- =========================================================
           MODAL 3: DELETE CONFIRMATION
           ========================================================= -->
      <div v-if="showDeleteConfirm && deletingAsset" class="creative-modal-overlay" @click.self="showDeleteConfirm = false">
        <div class="creative-modal-card" style="width: 440px;">
          <div class="modal-top-bar">
            <h3 class="modal-form-title">Delete Creative Deliverable?</h3>
            <button class="btn-close-modal" @click="showDeleteConfirm = false">✕</button>
          </div>

          <div class="modal-body-content" style="padding: 20px 24px;">
            <p style="font-size: 13.5px; color: #64748b; line-height: 1.5; margin: 0;">
              Are you sure you want to permanently delete
              <strong>"{{ deletingAsset.asset_name }}"</strong>? This will remove all associated iterations and review feedback.
            </p>
          </div>

          <div class="modal-footer-bar">
            <button class="btn-modal-secondary" :disabled="deleteLoading" @click="showDeleteConfirm = false">
              Cancel
            </button>
            <button
              class="btn-primary-creative"
              style="background: #ef4444;"
              :disabled="deleteLoading"
              @click="deleteAsset"
            >
              {{ deleteLoading ? 'Deleting...' : 'Delete Deliverable' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </DashboardLayout>
</template>

<style scoped>
/* Main Container matching CreativeLead */
.creative-assets-container {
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

/* 1. Hero Header Card */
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
  gap: 12px;
  flex-shrink: 0;
}

.hero-project-select-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.select-icon {
  position: absolute;
  left: 12px;
  color: #0152cc;
  pointer-events: none;
}

.hero-project-select {
  padding: 10px 16px 10px 36px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  color: #1e293b;
  font-size: 13px;
  font-weight: 600;
  outline: none;
  cursor: pointer;
  min-width: 200px;
  transition: all 0.18s;
}

.hero-project-select:focus {
  border-color: #0152cc;
  background: #ffffff;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.1);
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

/* 2. KPI Metrics Grid */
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
.metric-icon-wrap.emerald { background: #ecfdf5; color: #059669; border: 1px solid #a7f3d0; }
.metric-icon-wrap.purple { background: #faf5ff; color: #ef4444; border: 1px solid #fecaca; }
.metric-icon-wrap.amber { background: #fffbeb; color: #d97706; border: 1px solid #fde68a; }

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

.type-select,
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

.type-select:focus,
.sort-select:focus { border-color: #0152cc; }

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
   VIEW 1: ASSETS GALLERY GRID (Creative Lead Style)
   ========================================================= */
.assets-gallery-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 20px;
}

.asset-gallery-card {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 16px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.015);
  cursor: pointer;
  transition: all 0.22s cubic-bezier(0.16, 1, 0.3, 1);
  position: relative;
}

.asset-gallery-card:hover {
  transform: translateY(-4px);
  box-shadow: 0 12px 28px -6px rgba(15, 23, 42, 0.08);
  border-color: #cbd5e1;
}

.card-media-wrap {
  position: relative;
  width: 100%;
  height: 170px;
  background: #f1f5f9;
  overflow: hidden;
}

.card-preview-media {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.3s ease;
}

.asset-gallery-card:hover .card-preview-media {
  transform: scale(1.03);
}

.card-media-fallback {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
}

.fallback-icon { font-size: 32px; }
.fallback-ext {
  font-size: 11px;
  font-weight: 800;
  color: #64748b;
  letter-spacing: 0.5px;
}

.card-top-badges {
  position: absolute;
  top: 10px;
  left: 10px;
  right: 10px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  pointer-events: none;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  backdrop-filter: blur(8px);
}

.status-pill.status-approved { background: rgba(236, 253, 245, 0.95); color: #047857; }
.status-pill.status-pending { background: rgba(254, 243, 199, 0.95); color: #b45309; }
.status-pill.status-revision { background: rgba(254, 242, 242, 0.95); color: #b91c1c; }
.status-pill.status-draft { background: rgba(241, 245, 249, 0.95); color: #475569; }

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.version-chip {
  padding: 2px 7px;
  border-radius: 6px;
  background: rgba(15, 23, 42, 0.7);
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
}

.card-media-hover-overlay {
  position: absolute;
  inset: 0;
  background: rgba(15, 23, 42, 0.35);
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.2s ease;
}

.asset-gallery-card:hover .card-media-hover-overlay {
  opacity: 1;
}

.btn-inspect-overlay {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: 8px;
  border: none;
  background: #ffffff;
  color: #0f172a;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
}

/* Card Body */
.card-info-body {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.card-project-tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-weight: 700;
  color: #0152cc;
  text-transform: uppercase;
  letter-spacing: 0.3px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.card-asset-title {
  font-size: 15px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.card-attribution-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 4px;
}

.author-chip {
  display: flex;
  align-items: center;
  gap: 6px;
}

.author-chip.small {
  font-size: 12px;
}

.author-avatar {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: #0152cc;
  color: #ffffff;
  font-size: 9.5px;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
}

.author-name {
  font-size: 12px;
  color: #64748b;
  font-weight: 600;
}

.file-size-badge {
  font-size: 11px;
  color: #94a3b8;
  font-weight: 600;
}

/* Card Review Action Bar */
.card-action-bar {
  padding: 10px 14px;
  border-top: 1px solid #f1f5f9;
  background: #fafafa;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.quick-review-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 1;
}

.btn-review-act {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 9px;
  border-radius: 7px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  font-size: 11.5px;
  font-weight: 700;
  color: #475569;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-review-act.approve-act:hover,
.btn-review-act.approve-act.active {
  background: #ecfdf5;
  color: #059669;
  border-color: #a7f3d0;
}

.btn-review-act.revise-act:hover,
.btn-review-act.revise-act.active {
  background: #fef2f2;
  color: #ef4444;
  border-color: #fecaca;
}

.secondary-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.icon-action-btn {
  width: 28px;
  height: 28px;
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

.icon-action-btn:hover {
  background: #eff6ff;
  color: #0152cc;
  border-color: #bfdbfe;
}

.icon-action-btn.delete:hover {
  background: #fef2f2;
  color: #ef4444;
  border-color: #fecaca;
}

/* =========================================================
   VIEW 2: CREATIVE TABLE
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

.table-asset-info {
  display: flex;
  align-items: center;
  gap: 12px;
}

.table-thumb-wrap {
  width: 42px;
  height: 42px;
  border-radius: 8px;
  background: #f1f5f9;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.table-thumb-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.table-file-ico { font-size: 18px; }

.table-asset-name {
  font-weight: 700;
  color: #0f172a;
}

.table-proj-tag {
  font-weight: 600;
  color: #0152cc;
  font-size: 12.5px;
}

.table-review-actions {
  display: flex;
  align-items: center;
  gap: 5px;
}

.btn-table-act {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #475569;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  font-size: 12px;
  font-weight: 700;
  transition: all 0.15s ease;
}

.btn-table-act.approve:hover,
.btn-table-act.approve.active {
  background: #ecfdf5;
  color: #059669;
  border-color: #a7f3d0;
}

.btn-table-act.revise:hover,
.btn-table-act.revise.active {
  background: #fef2f2;
  color: #ef4444;
  border-color: #fecaca;
}

.btn-table-act.delete:hover {
  background: #fef2f2;
  color: #ef4444;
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
  padding: 24px 20px;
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

.upload-dropzone-box:hover,
.upload-dropzone-box.dragging {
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

/* Comments Feed in Modal */
.comments-scroll-feed {
  max-height: 220px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-bottom: 16px;
}

.comment-item-card {
  background: #f8fafc;
  border: 1px solid #f1f5f9;
  border-radius: 10px;
  padding: 10px 12px;
}

.comment-head {
  display: flex;
  justify-content: space-between;
  margin-bottom: 4px;
}

.comment-author {
  font-size: 12px;
  font-weight: 700;
  color: #0f172a;
}

.comment-date {
  font-size: 11px;
  color: #94a3b8;
}

.comment-text {
  font-size: 12.5px;
  color: #334155;
  margin: 0;
  line-height: 1.45;
}

.add-comment-box {
  margin-top: 12px;
}

.mini-loading,
.no-assets-hint {
  padding: 16px;
  text-align: center;
  color: #64748b;
  font-size: 12.5px;
  background: #f8fafc;
  border-radius: 10px;
}

/* Responsive */
@media (max-width: 1200px) {
  .assets-gallery-grid {
    grid-template-columns: repeat(3, 1fr);
  }
}

@media (max-width: 992px) {
  .metrics-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  .assets-gallery-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 640px) {
  .creative-assets-container {
    padding: 20px 16px;
  }
  .hero-header-card {
    padding: 20px;
  }
  .metrics-grid {
    grid-template-columns: 1fr;
  }
  .assets-gallery-grid {
    grid-template-columns: 1fr;
  }
  .modal-form-grid {
    grid-template-columns: 1fr;
  }
  .controls-card {
    flex-direction: column;
    align-items: stretch;
  }
  .controls-left,
  .controls-right {
    width: 100%;
    justify-content: space-between;
  }
  .search-field-wrapper {
    max-width: 100%;
  }
}
</style>