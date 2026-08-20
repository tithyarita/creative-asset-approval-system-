<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { supabase } from '../../lib/supabase.js'
import { useAuthStore } from '../../stores/auth.js'

const route = useRoute()
const router = useRouter()

const authStore = useAuthStore()

const assets = ref([])
const projects = ref([])
const loading = ref(false)
const selectedProjectId = ref('')
const searchQuery = ref('')
const isGridView = ref(true)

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

const filteredAssets = computed(() => {
  let result = assets.value
  if (selectedProjectId.value) {
    result = result.filter(a => a.project_id === selectedProjectId.value)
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
    let query = supabase
      .from('projects')
      .select('project_id, project_name, client_name')
      .order('project_name', { ascending: true })

    if (userId) {
      query = query.eq('creative_lead_id', userId)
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

    // First, get the project IDs assigned to this creative lead
    let projectIds = []
    if (userId) {
      const { data: assignedProjects, error: projError } = await supabase
        .from('projects')
        .select('project_id')
        .eq('creative_lead_id', userId)
      if (projError) throw projError
      projectIds = (assignedProjects || []).map(p => p.project_id)
    }

    if (projectIds.length === 0) {
      assets.value = []
      loading.value = false
      return
    }

    let query = supabase
      .from('assets')
      .select('*, users!assets_uploaded_by_fkey(name), projects!assets_project_id_fkey(project_name), approvedBy:users!assets_approved_by_fkey(name)')
      .in('project_id', projectIds)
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

// Derive project status from assets table statuses
function getDerivedProjectStatusFromAssets(assets) {
  if (!assets || assets.length === 0) return 'Planning'
  
  const statuses = assets.map(a => a.status)
  const allApproved = statuses.every(s => s === 'Approved')
  const anyRevision = statuses.some(s => s === 'Revision')
  const anyPending = statuses.some(s => s === 'Pending' || s === 'Draft')
  
  if (allApproved) return 'Completed'
  if (anyRevision) return 'In Progress'
  if (anyPending) return 'In Progress'
  return 'Planning'
}

async function syncProjectStatus(projectId) {
  if (!projectId) return
  try {
    const { data: assets, error } = await supabase
      .from('assets')
      .select('status')
      .eq('project_id', projectId)
    if (error) throw error
    
    const derivedStatus = getDerivedProjectStatusFromAssets(assets || [])
    
    await supabase
      .from('projects')
      .update({ status: derivedStatus })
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
    if (newStatus === 'Approved' && userId) {
      updateData.approved_by = userId
    }
    const { error } = await supabase
      .from('assets')
      .update(updateData)
      .eq('asset_id', asset.asset_id)
    if (error) throw error
    
    // Update local objects to keep UI reactive
    asset.status = newStatus
    if (viewingAsset.value && viewingAsset.value.asset_id === asset.asset_id) {
      viewingAsset.value.status = newStatus
      if (newStatus === 'Approved' && userId) {
        const { data: userProfile } = await supabase
          .from('users')
          .select('name')
          .eq('user_id', userId)
          .single()
        viewingAsset.value.approved_by = userId
        viewingAsset.value.approved_by_name = userProfile?.name || authStore.user.email
      } else {
        viewingAsset.value.approved_by = null
        viewingAsset.value.approved_by_name = null
      }
    }
    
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
  
  onBeforeUnmount(() => {
    supabase.removeChannel(assetsSubscription)
  })
})
</script>

<template>
  <DashboardLayout>
    <div class="creative-assets-workspace">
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
          </div>
        </div>
      </div>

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

      <div v-if="loading" class="loading-state">
        <p>Loading assets...</p>
      </div>

      <div v-else-if="filteredAssets.length === 0" class="empty-state">
        <div class="empty-icon">📂</div>
        <h3>No assets found</h3>
        <p v-if="selectedProjectId">Try selecting a different project.</p>
        <p v-else>No creative assets available yet.</p>
      </div>

      <div v-else :class="['assets-display-structure', isGridView ? 'grid-format' : 'list-format']">
        <div v-for="asset in filteredAssets" :key="asset.asset_id" class="asset-item-card">
          
          <div class="preview-thumbnail-wrapper" @click="router.push({ name: 'creativelead-asset-detail', params: { assetId: asset.asset_id } })">
            <img v-if="asset.cover_url" :src="getPublicUrl(asset.cover_url)" :alt="asset.asset_name + ' cover'" class="thumbnail-img" />
            <img v-else-if="isImage(asset.file_type)" :src="getPublicUrl(asset.file_path)" :alt="asset.asset_name" class="thumbnail-img" />
            <div v-else class="file-type-preview">
              <span class="file-type-icon-large">{{ getFileIcon(asset.file_type) }}</span>
              <span class="file-type-label">{{ asset.file_type?.split('/').pop()?.toUpperCase() || 'FILE' }}</span>
            </div>
            <span class="status-badge-indicator" :class="getStatusClass(asset.status)">
              <span class="dot"></span>{{ asset.status }}
            </span>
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
                <button class="btn-history-link" @click="router.push({ name: 'creativelead-asset-detail', params: { assetId: asset.asset_id } })">View Details</button>
              </div>
              <span class="file-size-indicator">{{ formatFileSize(asset.file_size) }}</span>
            </div>

            <div class="quick-actions-row">
              <button class="icon-btn-sm view-file-btn" title="Open file" @click="openFileInNewTab(asset.file_path)">
                <svg viewBox="0 0 24 24" width="14" height="14"><path d="M1 12S4 4 12 4S23 12 23 12S20 20 12 20S1 12 1 12Z" stroke="currentColor" stroke-width="1.5" fill="none"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.5" fill="none"/></svg>
              </button>
              <button class="icon-btn-sm approve-btn" title="Approve" @click="updateStatus(asset, 'Approved')">
                <svg viewBox="0 0 24 24" width="14" height="14"><path d="M20 6L9 17L4 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>
              </button>
              <button class="icon-btn-sm revise-btn" title="Mark Revision" @click="updateStatus(asset, 'Revision')">
                <svg viewBox="0 0 24 24" width="14" height="14"><path d="M1 12S4 4 12 4S23 12 23 12S20 20 12 20S1 12 1 12Z" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M12 8V12L15 15" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
              </button>
              <button class="icon-btn-sm comment-btn-sm" title="Add Comment" @click="openCommentModal(asset)">
                <svg viewBox="0 0 24 24" width="14" height="14"><path d="M21 15C21 15.5 20.5 16 20 16H6L2 20V4C2 3.5 2.5 3 3 3H20C20.5 3 21 3.5 21 4V15Z" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linejoin="round"/></svg>
              </button>
            </div>
          </div>

        </div>
      </div>

      <!-- ====== COMMENT MODAL ====== -->
      <div v-if="showCommentModal && commentingAsset" class="modal-overlay" @click.self="showCommentModal = false">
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

            <div class="detail-quick-actions">
              <button class="btn-secondary" @click="openFileInNewTab(viewingAsset.file_path)">Open File</button>
              <button class="btn-secondary" @click="openCommentModal(viewingAsset)">Add Comment</button>
              <button v-if="viewingAsset.status !== 'Approved'" class="btn-primary-sm" @click="updateStatus(viewingAsset, 'Approved')">Approve</button>
              <button v-if="viewingAsset.status !== 'Revision'" class="btn-secondary revise-btn-detail" @click="updateStatus(viewingAsset, 'Revision')" style="color: #b91c1c; border-color: #fee2e2; background-color: #fff5f5; font-weight: 600;">Request Revision</button>
            </div>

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

            <div class="version-history-section">
              <span class="detail-label">Version History</span>
              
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

    </div>
  </DashboardLayout>
</template>

<style scoped>
.creative-assets-workspace {
  padding: 28px 36px;
  background-color: #f8fafc;
  min-height: 100vh;
  position: relative;
}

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
.detail-card { width: 620px; }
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
</style>