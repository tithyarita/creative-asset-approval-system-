<script setup>
import { onMounted, onBeforeUnmount } from 'vue'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { useAuthStore } from '../../stores/auth'
import { useCreativeStore } from '../../stores/creative'
import { supabase } from '../../lib/supabase'

const authStore = useAuthStore()
const creativeStore = useCreativeStore()

let realtimeSubscription = null

onMounted(async () => {
  const userId = authStore.user?.id
  if (userId) {
    await creativeStore.fetchDashboardData(userId)

    realtimeSubscription = supabase
      .channel('creative-dashboard-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => {
        creativeStore.fetchDashboardData(userId)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'assets' }, () => {
        creativeStore.fetchDashboardData(userId)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_assignments' }, () => {
        creativeStore.fetchDashboardData(userId)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'audit_logs' }, () => {
        creativeStore.fetchDashboardData(userId)
      })
      .subscribe()
  }
})

onBeforeUnmount(() => {
  if (realtimeSubscription) {
    supabase.removeChannel(realtimeSubscription)
  }
})
</script>

<template>
  <DashboardLayout>
    <div class="dashboard-container">
      <div class="dashboard-header">
        <div>
          <h1 class="main-title">Dashboard Overview</h1>
          <p class="sub-title">Welcome back. Here’s what your team is handling today.</p>
        </div>
      </div>

      <div class="metrics-grid">
        <div v-for="card in creativeStore.dashboardMetrics" :key="card.title" class="metric-card">
          <div class="metric-top">
            <span class="metric-title">{{ card.title }}</span>
            <span class="metric-badge" :class="{ negative: !card.isPositive }">
              {{ card.change }}
            </span>
          </div>
          <div class="metric-value">{{ creativeStore.dashboardLoading ? '...' : card.value }}</div>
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
                  <tr v-if="creativeStore.pendingAssets.length === 0">
                    <td colspan="4" class="empty-state">No pending approvals</td>
                  </tr>
                  <tr v-for="item in creativeStore.pendingAssets" :key="item.name" class="pending-row">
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
              <div v-if="creativeStore.recentActivity.length === 0" class="activity-item">
                <p class="empty-state">No recent activity</p>
              </div>
              <div v-for="item in creativeStore.recentActivity" :key="item.title" class="activity-item">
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
              <div class="focus-pill"><strong>{{ creativeStore.dashboardMetrics[0]?.value || '0' }}</strong><span>approvals due</span></div>
              <div class="focus-pill"><strong>{{ creativeStore.pendingAssets.length }}</strong><span>reviews pending</span></div>
              <div class="focus-pill"><strong>{{ creativeStore.dashboardMetrics[1]?.value || '0' }}</strong><span>active projects</span></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </DashboardLayout>
</template>
\n\n<style scoped>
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