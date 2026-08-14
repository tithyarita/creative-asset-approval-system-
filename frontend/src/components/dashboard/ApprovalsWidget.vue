<script setup>
import { ref, onMounted, computed } from 'vue'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/auth'

const authStore = useAuthStore()
const assets = ref([])
const loading = ref(false)

const userRole = computed(() => authStore.userRole || 'User')
const canApprove = computed(() => ['Admin', 'Creative Lead'].includes(userRole.value))

async function fetchPendingAssets() {
  loading.value = true
  try {
    const { data, error } = await supabase
      .from('assets')
      .select('*, users!assets_uploaded_by_fkey(name, role, avatar_url), projects!assets_project_id_fkey(project_name)')
      .in('status', ['Pending', 'Revision'])
      .order('created_at', { ascending: false })
      .limit(6)

    if (error) throw error
    assets.value = data || []
  } catch (err) {
    console.error('Error fetching pending approvals:', err)
  } finally {
    loading.value = false
  }
}

async function updateStatus(asset, newStatus) {
  try {
    const updateData = { status: newStatus }
    if (newStatus === 'Approved') {
      updateData.approved_by = authStore.user?.id
    }
    
    const { error } = await supabase
      .from('assets')
      .update(updateData)
      .eq('asset_id', asset.asset_id)

    if (error) throw error
    
    // Add audit log entry
    await supabase.from('audit_logs').insert({
      user_id: authStore.user?.id,
      user_name: authStore.userName,
      user_role: userRole.value,
      action: newStatus === 'Approved' ? 'APPROVE' : 'REJECT',
      table_name: 'assets',
      record_id: asset.asset_id,
      resource_name: asset.asset_name,
      description: `${newStatus === 'Approved' ? 'Approved' : 'Requested revision for'} asset "${asset.asset_name}"`,
    })

    fetchPendingAssets()
  } catch (err) {
    console.error('Error updating status:', err)
    alert('Failed to update asset status')
  }
}

function timeAgo(dateStr) {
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
  return `${days}d ago`
}

function formatFileSize(bytes) {
  if (!bytes) return 'N/A'
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

onMounted(() => {
  fetchPendingAssets()
})
</script>

<template>
  <div class="content-card approvals-widget">
    <div class="card-header-inline">
      <div>
        <h3 class="card-title-text">Pending Approvals</h3>
        <p class="card-subtitle-text">Assets awaiting creative lead or client review.</p>
      </div>
      <router-link :to="canApprove ? '/creativelead/assets' : '/admin/assets'" class="view-all-link">View All</router-link>
    </div>

    <div v-if="loading" class="widget-loading">Loading pending assets...</div>

    <div v-else-if="assets.length === 0" class="empty-state">
      <svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><path d="M12 8v4l3 3"/></svg>
      <p>All assets are up to date! No pending approvals.</p>
    </div>

    <div v-else class="responsive-table-wrapper">
      <table class="approvals-table">
        <thead>
          <tr>
            <th>Asset</th>
            <th>Project</th>
            <th>Uploader</th>
            <th>Size</th>
            <th>Status</th>
            <th v-if="canApprove" class="actions-header">Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="asset in assets" :key="asset.asset_id" class="pending-row">
            <td>
              <div class="approval-asset-cell">
                <div class="item-thumb-sm file-thumb-placeholder">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#94a3b8" stroke-width="1.5">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>
                  </svg>
                </div>
                <div class="approval-asset-meta">
                  <router-link :to="userRole === 'Designer' ? `/designer/assets/${asset.asset_id}` : (userRole === 'Creative Lead' ? `/creativelead/assets/${asset.asset_id}` : `/admin/assets/${asset.asset_id}`)" class="filename-text-sm">
                    {{ asset.asset_name }}
                  </router-link>
                  <span class="project-text">{{ timeAgo(asset.created_at) }}</span>
                </div>
              </div>
            </td>
            <td class="project-cell">{{ asset.projects?.project_name }}</td>
            <td>
              <div class="uploader-cell">
                <div class="uploader-name">{{ asset.users?.name || 'Unknown' }}</div>
                <div class="uploader-role">{{ asset.users?.role }}</div>
              </div>
            </td>
            <td class="size-cell">{{ formatFileSize(asset.file_size) }}</td>
            <td>
              <span class="status-badge" :class="asset.status.toLowerCase()">{{ asset.status }}</span>
            </td>
            <td v-if="canApprove" class="actions-cell">
              <button class="action-btn approve" title="Approve" @click="updateStatus(asset, 'Approved')">
                ✓
              </button>
              <button class="action-btn reject" title="Request Revision" @click="updateStatus(asset, 'Revision')">
                ✕
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.approvals-widget {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  padding: 24px;
}

.card-header-inline {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 20px;
}

.card-title-text {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}

.card-subtitle-text {
  font-size: 11px;
  color: #64748b;
  margin: 2px 0 0;
}

.view-all-link {
  font-size: 12px;
  font-weight: 700;
  color: #0152cc;
  text-decoration: none;
}

.view-all-link:hover {
  text-decoration: underline;
}

.widget-loading {
  font-size: 13px;
  color: #64748b;
  padding: 20px 0;
  text-align: center;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px 20px;
  color: #94a3b8;
  gap: 12px;
  font-size: 13px;
}

.responsive-table-wrapper {
  overflow-x: auto;
}

.approvals-table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}

.approvals-table th {
  font-size: 11px;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
  padding: 8px 12px;
  border-bottom: 1.5px solid #edf0f4;
}

.approvals-table td {
  padding: 12px;
  border-bottom: 1px solid #f1f5f9;
  font-size: 13px;
}

.pending-row:hover {
  background: #f8fafc;
}

.approval-asset-cell {
  display: flex;
  align-items: center;
  gap: 10px;
}

.file-thumb-placeholder {
  width: 32px;
  height: 32px;
  border-radius: 6px;
  background: #f1f5f9;
  display: flex;
  align-items: center;
  justify-content: center;
}

.approval-asset-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.filename-text-sm {
  font-weight: 600;
  color: #1e293b;
  text-decoration: none;
}

.filename-text-sm:hover {
  color: #0152cc;
  text-decoration: underline;
}

.project-text {
  font-size: 10px;
  color: #94a3b8;
}

.project-cell {
  color: #475569;
  font-weight: 500;
}

.uploader-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.uploader-name {
  font-weight: 600;
  color: #334155;
}

.uploader-role {
  font-size: 10px;
  color: #64748b;
}

.size-cell {
  color: #64748b;
}

.status-badge {
  font-size: 10px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 4px;
  text-transform: uppercase;
}

.status-badge.pending {
  background: #fef3c7;
  color: #d97706;
}

.status-badge.revision {
  background: #fef2f2;
  color: #dc2626;
}

.actions-header {
  text-align: right;
}

.actions-cell {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}

.action-btn {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: none;
  font-size: 11px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s ease;
}

.action-btn.approve {
  background: #f0fdf4;
  color: #16a34a;
}

.action-btn.approve:hover {
  background: #22c55e;
  color: #fff;
}

.action-btn.reject {
  background: #fef2f2;
  color: #dc2626;
}

.action-btn.reject:hover {
  background: #ef4444;
  color: #fff;
}

:deep(.dark) .approvals-widget {
  background: #1e293b;
  border-color: #334155;
}

:deep(.dark) .card-title-text {
  color: #f1f5f9;
}

:deep(.dark) .approvals-table th {
  border-bottom-color: #334155;
}

:deep(.dark) .approvals-table td {
  border-bottom-color: #334155;
}

:deep(.dark) .pending-row:hover {
  background: #1e293b;
}

:deep(.dark) .file-thumb-placeholder {
  background: #334155;
}

:deep(.dark) .filename-text-sm {
  color: #cbd5e1;
}

:deep(.dark) .uploader-name {
  color: #e2e8f0;
}
</style>
