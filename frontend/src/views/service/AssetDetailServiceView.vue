<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/auth'
import { notifyTelegramCommentAdded } from '../../services/telegramService'
import AssetAnnotator from '../../components/AssetAnnotator.vue'
import VersionComparer from '../../components/VersionComparer.vue'
import Breadcrumbs from '../../components/common/Breadcrumbs.vue'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const breadcrumbs = computed(() => {
  if (!asset.value) return []
  return [
    { label: 'Approval Projects', to: '/service/approval-projects' },
    { label: asset.value.project_name || 'Project', to: `/service/approval-projects?projectId=${asset.value.project_id}` },
    { label: asset.value.asset_name || 'Asset' }
  ]
})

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
const showCompareModal = ref(false)
const assetComments = ref([])
const commentsLoading = ref(false)

// Comment modal
const showCommentModal = ref(false)
const newComment = ref('')
const commentLoading = ref(false)

function formatAssetStatusLabel(status) {
  const map = {
    'Pending': 'Waiting for Feedback',
    'Draft': 'Waiting for Feedback',
    'Revision': 'Needs Revision',
    'Approved': 'Approved',
  }
  return map[status] || status || 'Waiting for Feedback'
}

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
  router.push({ name: 'service-approval-projects' })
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

    await fetchComments(assetId)
    await fetchVersions(assetId)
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

// === COMMENTS ===
function openCommentModal() {
  newComment.value = ''
  showCommentModal.value = true
}

async function submitComment(commentText = '', annotation = null) {
  const text = typeof commentText === 'string' && commentText ? commentText : newComment.value
  if (!text.trim() || !asset.value) return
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

    // Dispatch notification to Account Service team, Designer, and Lead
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

onMounted(() => {
  fetchAsset()

  const assetSubscription = supabase
    .channel('service-asset-detail-changes')
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'assets', filter: `asset_id=eq.${route.params.assetId}` },
      () => { if (asset.value) fetchAsset() }
    )
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'comments', filter: `asset_id=eq.${route.params.assetId}` },
      () => { if (asset.value) fetchComments(asset.value.asset_id) }
    )
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'asset_versions', filter: `asset_id=eq.${route.params.assetId}` },
      () => { if (asset.value) fetchVersions(asset.value.asset_id) }
    )
    .subscribe()

  onBeforeUnmount(() => {
    supabase.removeChannel(assetSubscription)
  })
})
</script>

<template>
  <DashboardLayout>
    <div class="asset-detail-page">
      <!-- Loading -->
      <div v-if="loading" class="loading-state">Loading asset details...</div>

      <!-- Not found -->
      <div v-else-if="!asset" class="empty-state">
        <h3>Asset not found</h3>
        <button class="btn-secondary" @click="goBack">Back to Projects</button>
      </div>

      <template v-else>
        <!-- Breadcrumbs navigation -->
        <Breadcrumbs :items="breadcrumbs" />

        <!-- Header -->
        <div class="detail-header">
          <button class="btn-back" @click="goBack">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M19 12H5M12 19L5 12L12 5" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
            Back to Projects
          </button>
          <div class="header-actions">
            <button class="btn-primary btn-sm" @click="openFileInNewTab(asset.file_path)">Open File</button>
            <button class="btn-secondary btn-sm" @click="openCommentModal">Add Comment</button>
          </div>
        </div>

        <div class="detail-content">
          <!-- Left column: Asset info -->
          <div class="detail-left">
            <div class="file-preview-card">
              <div v-if="isImage(asset.file_type)" class="file-preview-image">
                <AssetAnnotator 
                  :asset="asset" 
                  :comments="assetComments" 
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

            <div class="details-card">
              <h3 class="asset-title">{{ asset.asset_name }}</h3>
              <div class="detail-grid">
                <div class="detail-item">
                  <span class="detail-label">Status</span>
                  <span class="detail-value">
                    <span class="status-badge" :class="getStatusClass(asset.status)">{{ formatAssetStatusLabel(asset.status) }}</span>
                  </span>
                </div>
                <div class="detail-item">
                  <span class="detail-label">Version</span>
                  <span class="detail-value">v{{ asset.current_version }}</span>
                </div>
                <div class="detail-item">
                  <span class="detail-label">Project</span>
                  <span class="detail-value">{{ asset.project_name }}</span>
                </div>
                <div class="detail-item">
                  <span class="detail-label">Uploaded By</span>
                  <span class="detail-value">{{ asset.author }}</span>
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
                  <span class="detail-value">✅ {{ asset.approved_by_name }}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Right column: Comments only -->
          <div class="detail-right">
            <div class="comments-section">
              <div class="section-header">
                <h3>Comments & Requests ({{ assetComments.length }})</h3>
                <button class="btn-primary btn-sm" @click="openCommentModal">+ Add Comment</button>
              </div>

              <div v-if="commentsLoading" class="loading-text">Loading comments...</div>
              <div v-else-if="assetComments.length === 0" class="empty-text">No comments or requests yet.</div>
              <div v-else class="comments-list">
                <div v-for="comment in assetComments" :key="comment.comment_id" class="comment-item">
                  <div class="comment-header">
                    <span class="comment-author">{{ comment.author }}</span>
                    <span class="comment-date">{{ formatDateTime(comment.created_at) }}</span>
                  </div>
                  <p class="comment-text">{{ comment.comment }}</p>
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
                <div v-for="ver in computedVersions" :key="ver.version_id" class="version-item">
                  <div class="version-number-badge" :style="ver.isActive ? 'background: #10b981;' : ''">v{{ ver.version_number }}</div>
                  <div class="version-details">
                    <div class="version-name-scroll-box" @wheel.passive="handleHorizontalWheel" :title="ver.file_name">
                      <a :href="getPublicUrl(ver.file_path)" target="_blank" class="version-file-name">
                        {{ ver.file_name }}
                        <span v-if="ver.isActive" style="font-size: 10px; color: #10b981; margin-left: 4px; font-weight: 800;">(Active)</span>
                      </a>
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

        <!-- Comment Modal -->
        <div v-if="showCommentModal && asset" class="modal-overlay" @click.self="showCommentModal = false">
          <div class="modal-card">
            <div class="modal-header">
              <h2>Add Comment / Request</h2>
              <button class="modal-close" @click="showCommentModal = false">✕</button>
            </div>
            <div class="modal-body">
              <div class="form-group">
                <label>Asset</label>
                <div class="comment-asset-name">{{ asset.asset_name }}</div>
              </div>
              <div class="form-group">
                <label>Your Comment <span class="required">*</span></label>
                <textarea v-model="newComment" rows="4" placeholder="Enter your comment, feedback, or request..." class="comment-textarea"></textarea>
              </div>
              <div class="modal-actions">
                <button class="btn-secondary" @click="showCommentModal = false">Cancel</button>
                <button class="btn-primary" :disabled="commentLoading || !newComment.trim()" @click="submitComment">
                  {{ commentLoading ? 'Submitting...' : 'Submit' }}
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
      </template>
    </div>
  </DashboardLayout>
</template>

<style scoped>
.asset-detail-page {
  padding: 32px 40px;
  min-height: 100vh;
  box-sizing: border-box;
  width: 100%;
  max-width: 100%;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

.loading-state, .empty-state {
  text-align: center;
  padding: 60px;
  color: #64748b;
  font-size: 14px;
}

.empty-state h3 { font-size: 18px; color: #334155; margin: 0 0 16px; }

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
  font-family: inherit;
}

.btn-back:hover { background: #eff6ff; }

.header-actions { display: flex; gap: 8px; flex-wrap: wrap; }

.detail-content {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 24px;
  align-items: start;
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
}

@media (max-width: 900px) { .detail-content { grid-template-columns: 1fr; } }

.detail-left {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
  max-width: 100%;
}

/* File preview card */
.file-preview-card {
  background: white;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  overflow: hidden;
  min-width: 0;
  max-width: 100%;
}

.file-preview-image img { width: 100%; max-height: 400px; object-fit: cover; }

.file-preview-doc {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 24px;
}

.file-icon-large { font-size: 36px; }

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

.file-meta { font-size: 12px; color: #94a3b8; }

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
  margin: 0 0 20px;
}

.detail-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.detail-item { display: flex; flex-direction: column; gap: 4px; }

.detail-label {
  font-size: 11px;
  font-weight: 600;
  color: #94a3b8;
  text-transform: uppercase;
  letter-spacing: 0.3px;
}

.detail-value {
  font-size: 14px;
  color: #334155;
  margin: 0;
}

.status-badge {
  display: inline-flex;
  padding: 4px 10px;
  border-radius: 12px;
  font-size: 11px;
  font-weight: 600;
}

.status-badge.approved { background: #f0fdf4; color: #10b981; }
.status-badge.pending { background: #eff6ff; color: #3b82f6; }
.status-badge.revision { background: #fef2f2; color: #ef4444; }

.detail-right {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
  max-width: 100%;
}

/* Comments */
.comments-section {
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

.loading-text, .empty-text {
  font-size: 13px;
  color: #94a3b8;
  text-align: center;
  padding: 20px;
}

.comments-list { display: flex; flex-direction: column; gap: 12px; }

.comment-item {
  padding: 12px;
  background: #f8fafc;
  border: 1px solid #f1f5f9;
  border-radius: 8px;
}

.comment-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}

.comment-author {
  font-size: 13px;
  font-weight: 600;
  color: #334155;
}

.comment-date {
  font-size: 11px;
  color: #94a3b8;
}

.comment-text {
  margin: 0;
  font-size: 13px;
  color: #475569;
  line-height: 1.5;
}

/* Buttons */
.btn-primary, .btn-secondary, .btn-sm {
  cursor: pointer;
  border: none;
  border-radius: 8px;
  font-weight: 600;
  font-family: inherit;
}

.btn-primary {
  background: #0152cc;
  color: white;
  padding: 10px 18px;
  font-size: 13px;
}

.btn-primary:hover { background: #0043aa; }
.btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }

.btn-secondary {
  background: white;
  border: 1px solid #e2e8f0;
  color: #475569;
  padding: 10px 18px;
  font-size: 13px;
}

.btn-secondary:hover { background: #f8fafc; }

.btn-sm { padding: 8px 14px; font-size: 12px; }

/* MODAL */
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
  width: 480px;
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

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 20px 24px;
  border-bottom: 1px solid #f1f5f9;
}

.modal-header h2 {
  font-size: 16px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}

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

.modal-body { padding: 24px; display: flex; flex-direction: column; gap: 16px; }

.form-group { display: flex; flex-direction: column; gap: 6px; }

.form-group label { font-size: 12px; font-weight: 600; color: #475569; }

.required { color: #ef4444; }

.comment-asset-name {
  font-size: 13px;
  color: #334155;
  font-weight: 600;
  padding: 8px 12px;
  background: #f8fafc;
  border-radius: 6px;
}

.comment-textarea {
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 10px 12px;
  font-size: 13px;
  outline: none;
  font-family: inherit;
  resize: vertical;
  min-height: 80px;
}

.comment-textarea:focus { border-color: #0152cc; }

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

/* Version History Section */
.version-history-section {
  background: white;
  border-radius: 12px;
  padding: 20px;
  border: 1px solid #e2e8f0;
  margin-top: 24px;
}

.versions-loading, .versions-empty {
  text-align: center;
  padding: 24px;
  color: #64748b;
  font-size: 13px;
}

.version-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.version-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border-radius: 8px;
  border: 1px solid #f1f5f9;
  background: #f8fafc;
  transition: all 0.2s;
}

.version-number-badge {
  background: #0152cc;
  color: white;
  font-size: 11px;
  font-weight: 800;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.version-details {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.version-name-scroll-box {
  max-width: 100%;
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
  font-weight: 700;
  color: #1e293b;
  text-decoration: none;
  white-space: nowrap;
  display: inline-block;
}

.version-file-name:hover {
  color: #0152cc;
}

.version-meta-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: #64748b;
}

.version-separator {
  color: #cbd5e1;
}
</style>