<script setup>
import { onMounted, ref, computed, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { useAdminStore } from '../../stores/admin'
import { useAuthStore } from '../../stores/auth'
import { supabase } from '../../lib/supabase'
import AdminUploadAssetModal from './components/AdminUploadAssetModal.vue'
import AdminCreateProjectModal from './components/AdminCreateProjectModal.vue'

const router = useRouter()

const adminStore = useAdminStore()
const authStore = useAuthStore()

const metrics = computed(() => [
  { title: 'Total Users', value: adminStore.stats.activeUsers.toLocaleString(), change: '+12%', isPositive: true, icon: 'users' },
  { title: 'Total Projects', value: adminStore.stats.totalProjects.toLocaleString(), change: '+8%', isPositive: true, icon: 'projects' },
  { title: 'Pending Approvals', value: adminStore.stats.pendingApprovals.toLocaleString(), change: '-2%', isPositive: false, icon: 'pending' },
  { title: 'Assets Approved', value: adminStore.stats.assetsApproved.toLocaleString(), change: '+24%', isPositive: true, icon: 'approved' }
])

const showUploadAssetModal = ref(false)
const showCreateModal = ref(false)

function formatFileSize(bytes) {
  if (!bytes) return 'N/A'
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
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
  return map[type] || map.File || '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>'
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

async function handleUpdateAssetStatus(asset, newStatus) {
  try {
    const userId = authStore.user?.id
    await adminStore.updateAssetStatus(asset.asset_id, newStatus, userId)
    await Promise.all([
      adminStore.fetchPendingAssets(),
      adminStore.fetchStats(),
      adminStore.fetchRecentActivity(),
    ])
  } catch (err) {
    console.error('updateAssetStatus error', err)
    alert('Failed to update status: ' + (err.message || err))
  }
}

async function onUploadAssetSuccess() {
  showUploadAssetModal.value = false
  await Promise.all([
    adminStore.fetchPendingAssets(),
    adminStore.fetchStats(),
    adminStore.fetchRecentActivity(),
    adminStore.fetchAssetActivity(),
  ])
}

async function onCreateProjectSuccess() {
  showCreateModal.value = false
  await Promise.all([
    adminStore.fetchStats(),
    adminStore.fetchRecentProjects(),
    adminStore.fetchProjectStatus(),
    adminStore.fetchRecentActivity(),
  ])
}

const teamAvatarColors = ['#4f46e5', '#0891b2', '#7c3aed', '#dc2626', '#16a34a']

let channel = null
onMounted(() => {
  adminStore.fetchStats()
  adminStore.fetchRecentActivity()
  adminStore.fetchPendingAssets()
  adminStore.fetchAssetActivity()
  adminStore.fetchRecentProjects()
  adminStore.fetchProjectStatus()

  channel = supabase
    .channel('admin-dashboard-changes')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'assets' }, () => {
      adminStore.fetchPendingAssets()
      adminStore.fetchStats()
      adminStore.fetchRecentActivity()
    })
    .subscribe()
})

onBeforeUnmount(() => {
  if (channel) {
    supabase.removeChannel(channel)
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
          <button class="btn btn-secondary" @click="showCreateModal = true">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
            New Project
          </button>
          <button class="btn btn-primary" @click="showUploadAssetModal = true">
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
            <div v-if="adminStore.assetActivityLoading" class="chart-loading">
              <p>Loading activity data...</p>
            </div>
            <div v-else class="chart-container-mock">
              <div v-for="day in adminStore.assetActivity" :key="day.date" class="bar-col">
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
            <div v-if="adminStore.pendingLoading" class="pending-loading">
              <p>Loading pending assets...</p>
            </div>
            <div v-else-if="adminStore.pendingAssets.length === 0" class="pending-empty">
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
                  <tr v-for="item in adminStore.pendingAssets" :key="item.id" class="pending-row">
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
                        <button class="action-btn-sm reject-btn" title="Reject" @click="handleUpdateAssetStatus(item, 'Revision')">
                          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18"/><path d="M6 6l12 12"/></svg>
                        </button>
                        <button class="action-btn-sm approve-btn" title="Approve" @click="handleUpdateAssetStatus(item, 'Approved')">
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
            <div v-if="adminStore.projectStatusLoading" class="chart-loading">
              <p>Loading...</p>
            </div>
            <div v-else class="radial-chart-wrapper">
              <div class="circle-chart" :style="{ background: 'conic-gradient(#0152cc 0% ' + adminStore.projectStatus.inProgressPct + '%, #10b981 ' + adminStore.projectStatus.inProgressPct + '% ' + (adminStore.projectStatus.inProgressPct + adminStore.projectStatus.completedPct) + '%, #f59e0b ' + (adminStore.projectStatus.inProgressPct + adminStore.projectStatus.completedPct) + '% 100%)' }">
                <div class="circle-inner">
                  <span class="inner-num">{{ adminStore.projectStatus.total }}</span>
                  <span class="inner-lbl">Total</span>
                </div>
              </div>
              <div class="chart-legend-list">
                <div class="legend-item"><span class="dot blue"></span> In Progress <span class="val">{{ adminStore.projectStatus.inProgressPct }}%</span></div>
                <div class="legend-item"><span class="dot green"></span> Completed <span class="val">{{ adminStore.projectStatus.completedPct }}%</span></div>
                <div class="legend-item"><span class="dot orange"></span> On Hold <span class="val">{{ adminStore.projectStatus.onHoldPct }}%</span></div>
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
              <tr v-for="(project, idx) in adminStore.recentProjects" :key="idx">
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
    <AdminUploadAssetModal
      :show="showUploadAssetModal"
      @close="showUploadAssetModal = false"
      @success="onUploadAssetSuccess"
    />

    <!-- ====== CREATE PROJECT MODAL ====== -->
    <AdminCreateProjectModal
      :show="showCreateModal"
      @close="showCreateModal = false"
      @success="onCreateProjectSuccess"
    />
  </DashboardLayout>
</template>

<style scoped>
.dashboard-container {
  padding: 32px 40px;
  background-color: #fafbfc;
  min-height: 100vh;
  color: #1e293b;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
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
  color: #0f172a;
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
  padding: 10px 18px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.2s ease;
  font-family: inherit;
}

.btn-primary {
  background-color: #0152cc;
  color: #ffffff;
  border: none;
}

.btn-primary:hover {
  background-color: #0043aa;
  box-shadow: 0 4px 12px rgba(1, 82, 204, 0.15);
}

.btn-secondary {
  background-color: #ffffff;
  color: #0152cc;
  border: 1px solid #e2e8f0;
}

.btn-secondary:hover {
  background-color: #f8fafc;
  border-color: #0152cc;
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
  border-radius: 16px;
  padding: 22px 24px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.01);
  transition: transform 0.2s, box-shadow 0.2s;
  border-top: 4px solid #e2e8f0;
}

.metric-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.02);
}

.metric-card:nth-child(1) { border-top-color: #0152cc; }
.metric-card:nth-child(2) { border-top-color: #6366f1; }
.metric-card:nth-child(3) { border-top-color: #f59e0b; }
.metric-card:nth-child(4) { border-top-color: #10b981; }

.metric-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.metric-title {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  color: #64748b;
  letter-spacing: 0.05em;
}

.metric-badge {
  font-size: 11px;
  font-weight: 700;
  color: #027a48;
  background-color: #ecfdf5;
  padding: 3px 8px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.metric-badge.negative {
  color: #b91c1c;
  background-color: #fff5f5;
}

.metric-value {
  margin-top: 12px;
  font-size: 32px;
  font-weight: 800;
  color: #0f172a;
  line-height: 1;
}

/* Workspace Layout */
.workspace-layout {
  display: grid;
  grid-template-columns: 1fr 340px;
  gap: 24px;
  margin-bottom: 24px;
}

.main-column {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.side-column {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.content-card {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 16px;
  padding: 24px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.01);
}

.card-header-inline {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}

.card-title-text {
  font-size: 16px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}

.selector-dropdown {
  padding: 8px 12px;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  font-size: 13px;
  font-family: inherit;
  color: #334155;
  background: white;
  outline: none;
  cursor: pointer;
}

.chart-loading, .pending-loading, .projectStatusLoading {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 160px;
  color: #94a3b8;
  font-size: 13px;
}

/* Chart Styles */
.chart-container-mock {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 16px;
  align-items: end;
  height: 180px;
  background: #f8fafc;
  border: 1px solid #f1f5f9;
  border-radius: 12px;
  padding: 20px 16px 12px;
}

.bar-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  height: 100%;
  justify-content: flex-end;
}

.bar-col span {
  font-size: 11px;
  color: #64748b;
  font-weight: 600;
}

.bar-count-label {
  font-size: 10px;
  color: #475569;
  font-weight: 700;
}

.bar-fill {
  width: 100%;
  background: #cbd5e1;
  border-radius: 4px;
  transition: all 0.2s ease;
  min-height: 4px;
  cursor: pointer;
}

.bar-fill:hover {
  background: #94a3b8;
}

.bar-fill.highlighted {
  background: #0152cc;
}

.bar-fill.highlighted:hover {
  background: #0043aa;
}

/* Table approvals style */
.pending-table-card {
  padding-bottom: 12px;
}

.view-all-link {
  font-size: 12px;
  font-weight: 700;
  color: #0152cc;
  text-decoration: none;
  transition: color 0.15s ease;
}

.view-all-link:hover {
  color: #0043aa;
}

.pending-empty {
  text-align: center;
  padding: 40px;
  color: #94a3b8;
  font-size: 13px;
}

.responsive-table-wrapper {
  overflow-x: auto;
}

.approvals-table, .data-sheet {
  width: 100%;
  border-collapse: collapse;
}

.approvals-table th, .data-sheet th {
  text-align: left;
  font-size: 11px;
  color: #64748b;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  padding: 12px 16px;
  border-bottom: 1px solid #f1f5f9;
}

.pending-row, .data-sheet tbody tr {
  transition: all 0.2s ease;
}

.pending-row:hover, .data-sheet tbody tr:hover {
  background: #f8fafc;
}

.approvals-table td, .data-sheet td {
  padding: 12px 16px;
  font-size: 13.5px;
  color: #334155;
  border-bottom: 1px solid #f8fafc;
  vertical-align: middle;
}

.approval-asset-cell {
  display: flex;
  align-items: center;
  gap: 12px;
}

.item-thumb-sm {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  object-fit: cover;
  flex-shrink: 0;
  border: 1px solid #e2e8f0;
}

.file-thumb-placeholder {
  background: #f1f5f9;
  display: flex;
  align-items: center;
  justify-content: center;
}

.approval-asset-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.filename-text-sm {
  font-weight: 700;
  color: #1e293b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.project-text {
  font-size: 11px;
  color: #64748b;
  font-weight: 500;
}

.size-cell {
  color: #64748b;
  font-weight: 500;
  font-size: 12.5px;
}

.uploader-cell {
  display: flex;
  align-items: center;
  gap: 10px;
}

.uploader-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: #e2e8f0;
  color: #475569;
  font-size: 11px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.uploader-avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.uploader-info {
  display: flex;
  flex-direction: column;
}

.uploader-name {
  font-weight: 600;
  color: #334155;
  font-size: 13px;
}

.uploader-role {
  font-size: 11px;
  color: #94a3b8;
}

.time-cell {
  color: #64748b;
  font-size: 12.5px;
  font-weight: 500;
}

.status-badge-sm {
  display: inline-flex;
  align-items: center;
  padding: 4px 8px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
}

.status-badge-sm.pending, .status-badge-sm.draft { background: #eef7ff; color: #0152cc; }
.status-badge-sm.revision { background: #fff5f5; color: #b91c1c; }
.status-badge-sm.approved { background: #ecfdf5; color: #027a48; }

.action-cell {
  display: flex;
  gap: 8px;
}

.action-btn-sm {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: none;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s ease;
}

.reject-btn {
  background: #fff5f5;
  color: #b91c1c;
}

.reject-btn:hover {
  background: #fee2e2;
}

.approve-btn {
  background: #ecfdf5;
  color: #027a48;
}

.approve-btn:hover {
  background: #d1fae5;
}

/* Radial status chart */
.radial-chart-wrapper {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20px;
  padding: 10px 0;
}

.circle-chart {
  width: 140px;
  height: 140px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.05);
}

.circle-inner {
  width: 108px;
  height: 108px;
  border-radius: 50%;
  background: white;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.inner-num {
  font-size: 28px;
  font-weight: 800;
  color: #0f172a;
}

.inner-lbl {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  color: #94a3b8;
}

.chart-legend-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
}

.legend-item {
  display: flex;
  align-items: center;
  font-size: 12.5px;
  color: #475569;
  font-weight: 600;
}

.legend-item .dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 10px;
}

.legend-item .dot.blue { background: #0152cc; }
.legend-item .dot.green { background: #10b981; }
.legend-item .dot.orange { background: #f59e0b; }

.legend-item .val {
  margin-left: auto;
  font-weight: 700;
  color: #0f172a;
}

/* Activity Timeline */
.activity-timeline {
  display: flex;
  flex-direction: column;
  gap: 20px;
  position: relative;
}

.timeline-row {
  display: flex;
  gap: 16px;
  align-items: flex-start;
}

.icon-avatar-wrap {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: 14px;
  flex-shrink: 0;
}

.icon-avatar-wrap.approved { background: #ecfdf5; color: #027a48; }
.icon-avatar-wrap.uploaded { background: #eff6ff; color: #0152cc; }
.icon-avatar-wrap.comment { background: #fff9e6; color: #b45309; }

.timeline-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.timeline-text {
  margin: 0;
  font-size: 13.5px;
  color: #475569;
  line-height: 1.45;
}

.dark-strong {
  color: #0f172a;
  font-weight: 700;
}

.timeline-time {
  font-size: 11px;
  color: #94a3b8;
  font-weight: 500;
}

/* Recent Projects Section */
.table-card-margin {
  margin-top: 24px;
}

.table-header-box {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}

.table-utility-actions {
  display: flex;
  gap: 8px;
}

.icon-util-btn {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: white;
  cursor: pointer;
  color: #64748b;
  display: flex;
  align-items: center;
  justify-content: center;
}

.proj-name-cell {
  font-weight: 700;
  color: #0f172a;
}

.pill-badge-status {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
}

.pill-badge-status.planning { background: #f1f5f9; color: #475569; }
.pill-badge-status.progress { background: #eff6ff; color: #0152cc; }
.pill-badge-status.review { background: #fff9e6; color: #b45309; }
.pill-badge-status.urgent { background: #fff5f5; color: #b91c1c; }
.pill-badge-status.completed { background: #ecfdf5; color: #027a48; }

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
  color: white;
  font-size: 9.5px;
  font-weight: 700;
  border: 2px solid white;
  overflow: hidden;
  box-sizing: border-box;
}

.team-avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.team-count-badge {
  font-size: 10px;
  font-weight: 700;
  color: #64748b;
  background: #f1f5f9;
  padding: 2px 6px;
  border-radius: 6px;
  margin-left: 6px;
}

.unassigned-text {
  color: #94a3b8;
  font-size: 12px;
}

.deadline-cell-text {
  font-weight: 500;
  color: #64748b;
}

/* Progress bar inside table */
.progress-bar-container-inline {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 140px;
}

.progress-bar-track {
  flex: 1;
  height: 6px;
  background: #f1f5f9;
  border-radius: 99px;
  overflow: hidden;
}

.progress-bar-fill {
  height: 100%;
  border-radius: 99px;
}

.progress-pct-lbl {
  font-size: 12px;
  font-weight: 700;
  color: #334155;
  width: 32px;
  text-align: right;
}

</style>