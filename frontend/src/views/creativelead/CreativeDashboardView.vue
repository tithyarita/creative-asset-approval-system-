<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/auth'

const authStore = useAuthStore()

// Reactive state
const metrics = ref([
  { title: 'Pending approvals', value: '—', change: 'Loading...', isPositive: true },
  { title: 'Active projects', value: '—', change: 'Loading...', isPositive: true },
  { title: 'Assets approved', value: '—', change: '—', isPositive: true },
  { title: 'Team availability', value: '—', change: 'Loading...', isPositive: true },
])

const pendingAssets = ref([])
const recentActivity = ref([])
const loading = ref(true)

async function fetchDashboardData() {
  loading.value = true
  try {
    const user = authStore.user
    if (!user) return

    // 1. Fetch projects where this user is creative_lead
    const { data: projects, error: projectsError } = await supabase
      .from('projects')
      .select('project_id, project_name, status, created_at')
      .eq('creative_lead_id', user.id)

    if (projectsError) throw projectsError

    const activeProjects = (projects || []).filter(p => p.status !== 'Completed')
    const totalProjects = projects?.length || 0

    // 2. Fetch assets for these projects
    let projectIds = (projects || []).map(p => p.project_id)
    
    let assetsData = []
    let approvedCount = 0
    let totalAssets = 0

    if (projectIds.length > 0) {
const { data: assets, error: assetsError } = await supabase
  .from('assets')
  .select(`
    asset_id,
    asset_name,
    project_id,
    status,
    created_at,
    file_size,
    projects!inner(project_name)
  `)
  .in('project_id', projectIds)
  .order('created_at', { ascending: false })

if (!assetsError && assets) {
  pendingAssets.value = assets
    .filter(a => a.status === 'Pending' || a.status === 'Revision')
    .slice(0, 5)
    .map(a => ({
      name: a.asset_name,
      project: a.projects?.project_name || 'Unknown',
      owner: '—',
      size: a.file_size ? formatFileSize(a.file_size) : '—',
      submitted: timeAgo(a.created_at),
      status: a.status || 'Pending'
    }))
}
    }

    // 4. Fetch team availability (designers assigned to tasks)
    const { data: designerAssignments, error: designerError } = await supabase
      .from('users')
      .select('user_id, name')
      .eq('role', 'Designer')
      .eq('active', true)

    let availableText = '—'
    if (!designerError && designerAssignments) {
      const totalDesigners = designerAssignments.length
      const { data: busyDesigners } = await supabase
        .from('task_assignments')
        .select('designer_id')
        .in('designer_id', designerAssignments.map(d => d.user_id))

      const busyCount = new Set((busyDesigners || []).map(b => b.designer_id)).size
      const freeCount = totalDesigners - busyCount
      availableText = `${freeCount}/${totalDesigners} free now`
    }

    // 5. Fetch recent activity from audit_logs
    const { data: activityLogs, error: activityError } = await supabase
      .from('audit_logs')
      .select('description, created_at, user_role')
      .order('created_at', { ascending: false })
      .limit(5)

    if (!activityError && activityLogs) {
      recentActivity.value = activityLogs.map(log => ({
        title: log.description || 'Activity entry',
        detail: timeAgo(log.created_at),
      }))
    }

    // 6. Calculate approval percentage
    const approvalPct = totalAssets > 0 ? Math.round((approvedCount / totalAssets) * 100) : 0
    
    // Update metrics
    metrics.value = [
      { 
        title: 'Pending approvals', 
        value: String(pendingAssets.value.length), 
        change: `of ${totalAssets} assets`, 
        isPositive: true 
      },
      { 
        title: 'Active projects', 
        value: String(activeProjects.length), 
        change: `${totalProjects} total`, 
        isPositive: true 
      },
      { 
        title: 'Assets approved', 
        value: `${approvalPct}%`, 
        change: `${approvedCount}/${totalAssets}`, 
        isPositive: approvalPct >= 50 
      },
      { 
        title: 'Team availability', 
        value: availableText.split(' ')[0] || '—', 
        change: availableText, 
        isPositive: true 
      },
    ]

  } catch (err) {
    console.error('Dashboard fetch error:', err)
  } finally {
    loading.value = false
  }
}

function formatFileSize(bytes) {
  if (!bytes) return '—'
  const units = ['B', 'KB', 'MB', 'GB']
  let size = bytes
  let unitIndex = 0
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024
    unitIndex++
  }
  return `${size.toFixed(1)} ${units[unitIndex]}`
}

function timeAgo(dateStr) {
  if (!dateStr) return '—'
  const now = Date.now()
  const date = new Date(dateStr).getTime()
  const diffMs = now - date
  const diffSec = Math.floor(diffMs / 1000)
  
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return `${diffHour}h ago`
  const diffDay = Math.floor(diffHour / 24)
  if (diffDay < 30) return `${diffDay}d ago`
  return new Date(dateStr).toLocaleDateString()
}

let realtimeSubscription = null

onMounted(() => {
  fetchDashboardData()

  // Realtime updates for Creative Lead Dashboard
  realtimeSubscription = supabase
    .channel('creative-dashboard-changes')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => {
      fetchDashboardData()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'assets' }, () => {
      fetchDashboardData()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'task_assignments' }, () => {
      fetchDashboardData()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'audit_logs' }, () => {
      fetchDashboardData()
    })
    .subscribe()
})

onBeforeUnmount(() => {
  if (realtimeSubscription) {
    supabase.removeChannel(realtimeSubscription)
  }
})

function getMetricIcon(icon) {
  const icons = {
    pending: '<path d="M7 4h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="M9 9h6"/><path d="M9 13h4"/>',
    projects: '<path d="M5 19V9"/><path d="M12 19V5"/><path d="M19 19v-7"/>',
    approved: '<path d="M20 6L9 17l-5-5"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"/><circle cx="9.5" cy="7" r="3"/><path d="M17 8a3 3 0 1 1 0 6"/>',
  }
  return icons[icon] || icons.pending
}
</script>

<template>
  <DashboardLayout>
    <div class="dashboard-container">
      <div class="dashboard-header">
        <div>
          <h1 class="main-title">Dashboard Overview</h1>
          <p class="sub-title">Welcome back. Here’s what your team is handling today.</p>
        </div>
        <div class="action-buttons">
          <button class="btn btn-secondary">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
            New Project
          </button>
          <button class="btn btn-primary">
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
              {{ card.change }}
            </span>
          </div>
          <div class="metric-value">{{ loading ? '...' : card.value }}</div>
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
            <div class="chart-container-mock">
              <div class="bar-col"><div class="bar-fill" style="height: 42%"></div><span>Mon</span></div>
              <div class="bar-col"><div class="bar-fill" style="height: 68%"></div><span>Tue</span></div>
              <div class="bar-col"><div class="bar-fill" style="height: 35%"></div><span>Wed</span></div>
              <div class="bar-col"><div class="bar-fill" style="height: 75%"></div><span>Thu</span></div>
              <div class="bar-col"><div class="bar-fill" style="height: 60%"></div><span>Fri</span></div>
              <div class="bar-col"><div class="bar-fill" style="height: 52%"></div><span>Sat</span></div>
              <div class="bar-col"><div class="bar-fill highlighted" style="height: 88%"></div><span>Sun</span></div>
            </div>
          </div>

          <div class="content-card pending-table-card">
            <div class="card-header-inline">
              <h3 class="card-title-text">Pending Approvals</h3>
              <a href="#" class="view-all-link">View All</a>
            </div>
            <div class="responsive-table-wrapper">
              <table class="approvals-table">
                <thead>
                  <tr>
                    <th>Asset</th>
                    <th>Project</th>
                    <th>Size</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-if="pendingAssets.length === 0">
                    <td colspan="4" class="empty-state">No pending approvals</td>
                  </tr>
                  <tr v-for="item in pendingAssets" :key="item.name" class="pending-row">
                    <td>
                      <div class="approval-asset-cell">
                        <div class="item-thumb-sm file-thumb-placeholder">
                          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#94a3b8" stroke-width="1.5">
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>
                          </svg>
                        </div>
                        <div class="approval-asset-meta">
                          <span class="filename-text-sm">{{ item.name }}</span>
                          <span class="project-text">{{ item.submitted }}</span>
                        </div>
                      </div>
                    </td>
                    <td class="size-cell">{{ item.project }}</td>
                    <td class="size-cell">{{ item.size }}</td>
                    <td>
                      <span class="status-badge-sm" :class="item.status.toLowerCase()">{{ item.status }}</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="side-column">
          <div class="content-card">
            <div class="card-header-inline">
              <h3 class="card-title-text">Recent Activity</h3>
              <a href="#" class="view-all-link">See all</a>
            </div>
            <div class="activity-list">
              <div v-if="recentActivity.length === 0" class="activity-item">
                <p class="empty-state">No recent activity</p>
              </div>
              <div v-for="item in recentActivity" :key="item.title" class="activity-item">
                <div class="activity-dot"></div>
                <div>
                  <h3>{{ item.title }}</h3>
                  <p>{{ item.detail }}</p>
                </div>
              </div>
            </div>
          </div>

          <div class="content-card">
            <div class="card-header-inline">
              <h3 class="card-title-text">This Week</h3>
            </div>
            <div class="focus-list">
              <div class="focus-pill"><strong>{{ metrics[0].value }}</strong><span>approvals due</span></div>
              <div class="focus-pill"><strong>{{ pendingAssets.length }}</strong><span>reviews pending</span></div>
              <div class="focus-pill"><strong>{{ metrics[1].value }}</strong><span>active projects</span></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </DashboardLayout>
</template>

<style scoped>
.dashboard-container {
  padding: 32px 40px;
  background-color: #fafbfc;
  min-height: 100vh;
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

.workspace-layout {
  display: grid;
  grid-template-columns: 1.6fr 1fr;
  gap: 24px;
}

.main-column,
.side-column {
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
  color: #94a3b8;
  font-size: 11px;
}

.bar-fill {
  width: 100%;
  background-color: #cbd5e1;
  border-radius: 4px;
  transition: height 0.3s ease;
}

.bar-fill.highlighted {
  background-color: #0152cc;
}

.pending-table-card {
  overflow: hidden;
}

.responsive-table-wrapper {
  overflow-x: auto;
}

.approvals-table {
  width: 100%;
  border-collapse: collapse;
}

.approvals-table th,
.approvals-table td {
  padding: 12px 8px;
  text-align: left;
  border-bottom: 1px solid #f3f4f6;
  font-size: 13px;
}

.approvals-table th {
  color: #9ca3af;
  font-weight: 600;
}

.pending-row:hover {
  background: #f9fafb;
}

.approval-asset-cell {
  display: flex;
  align-items: center;
  gap: 10px;
}

.item-thumb-sm {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f3f4f6;
}

.approval-asset-meta {
  display: flex;
  flex-direction: column;
}

.filename-text-sm {
  color: #111827;
  font-weight: 600;
}

.project-text {
  font-size: 12px;
  color: #9ca3af;
}

.size-cell {
  color: #374151;
}

.status-badge-sm {
  display: inline-block;
  padding: 6px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
}

.status-badge-sm.pending {
  background: #fef3c7;
  color: #b45309;
}

.status-badge-sm.revision {
  background: #fee2e2;
  color: #b91c1c;
}

.status-badge-sm.approved {
  background: #ecfdf5;
  color: #027a48;
}

.activity-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.flist {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.activity-item {
  display: flex;
  gap: 10px;
  align-items: flex-start;
}

.activity-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: linear-gradient(135deg, #4f46e5, #22c55e);
  margin-top: 6px;
  flex-shrink: 0;
}

.activity-item h3 {
  margin: 0 0 4px;
  font-size: 14px;
  color: #111827;
}

.activity-item p {
  margin: 0;
  font-size: 13px;
  color: #6b7280;
}

.focus-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.focus-pill {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  border-radius: 12px;
  background: #f8fafc;
  color: #111827;
}

.focus-pill strong {
  font-size: 18px;
}

.focus-pill span {
  color: #6b7280;
  font-size: 13px;
}

.empty-state {
  color: #94a3b8;
  font-size: 13px;
  text-align: center;
  padding: 24px 0;
}

@media (max-width: 1100px) {
  .metrics-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .workspace-layout {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 700px) {
  .dashboard-header {
    flex-direction: column;
    align-items: flex-start;
  }

  .action-buttons {
    width: 100%;
    flex-wrap: wrap;
  }

  .metrics-grid {
    grid-template-columns: 1fr;
  }

  .chart-container-mock {
    gap: 8px;
  }
}
</style>