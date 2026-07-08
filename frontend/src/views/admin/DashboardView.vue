<script setup>
import { onMounted, ref, computed } from 'vue'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { useAdminStore } from '../../stores/admin'
import { useAuthStore } from '../../stores/auth'

const adminStore = useAdminStore()
const authStore = useAuthStore()

const metrics = computed(() => [
  { title: 'Total Users', value: adminStore.stats.activeUsers.toLocaleString(), change: '+12%', isPositive: true, icon: 'users' },
  { title: 'Active Projects', value: '142', change: '+8%', isPositive: true, icon: 'projects' },
  { title: 'Pending Approvals', value: '54', change: '-2%', isPositive: false, icon: 'pending' },
  { title: 'Assets Approved', value: '12,402', change: '+24%', isPositive: true, icon: 'approved' }
])

const pendingApprovals = [
  {
    id: 1,
    fileName: 'Architectural_V3_Final_Render.png',
    project: 'SkyLine HQ Rebrand',
    uploader: 'Sarah M.',
    img: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=120&auto=format&fit=crop&q=60'
  },
  {
    id: 2,
    fileName: 'Social_Campaign_Hero_Banner.jpg',
    project: 'Spark Energy',
    uploader: 'James D.',
    img: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=120&auto=format&fit=crop&q=60'
  },
  {
    id: 3,
    fileName: 'Brand_Guidelines_Rev_2.pdf',
    project: 'Lumos AI',
    uploader: 'Elena R.',
    img: 'https://images.unsplash.com/photo-1626785774573-4b799315345d?w=120&auto=format&fit=crop&q=60'
  }
]

const recentActivities = [
  { type: 'approved', user: 'Michael K.', detail: 'approved "Logo_Update_v2"', time: '2 mins ago' },
  { type: 'uploaded', user: 'Sarah M.', detail: 'uploaded 4 new files to "SkyLine HQ"', time: '1 hour ago' },
  { type: 'comment', user: 'Elena R.', detail: 'left feedback on "Banner_Ad_Design"', time: '3 hours ago' }
]

const recentProjects = [
  { name: 'SkyLine HQ Rebrand', status: 'In Progress', statusClass: 'progress', teamCount: 4, assets: '24 Files', date: 'Oct 24, 2023', progress: 75, barColor: '#0152cc' },
  { name: 'Lumos AI Platform', status: 'Completed', statusClass: 'completed', teamCount: 2, assets: '12 Files', date: 'Oct 12, 2023', progress: 100, barColor: '#10b981' },
  { name: 'Spark Energy Campaign', status: 'On Hold', statusClass: 'hold', teamCount: 1, assets: '8 Files', date: 'Nov 05, 2023', progress: 40, barColor: '#f59e0b' }
]

onMounted(() => {
  adminStore.fetchStats()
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

          <div class="content-card">
            <div class="card-header-inline">
              <h3 class="card-title-text">Pending Approvals</h3>
              <a href="#" class="view-all-link">View All</a>
            </div>
            <div class="approvals-list">
              <div v-for="item in pendingApprovals" :key="item.id" class="approval-row">
                <div class="approval-left">
                  <img :src="item.img" class="item-thumb" alt="preview" />
                  <div class="item-meta">
                    <span class="filename-text">{{ item.fileName }}</span>
                    <span class="project-desc">Project: <strong class="dark-strong">{{ item.project }}</strong> · Uploaded by {{ item.uploader }}</span>
                  </div>
                </div>
                <div class="approval-actions">
                  <button class="btn-action-reject">Reject</button>
                  <button class="btn-action-approve">Approve</button>
                </div>
              </div>
            </div>
          </div>

        </div>

        <div class="side-column">
          
          <div class="content-card">
            <h3 class="card-title-text">Project Status</h3>
            <div class="radial-chart-wrapper">
              <div class="circle-chart">
                <div class="circle-inner">
                  <span class="inner-num">142</span>
                  <span class="inner-lbl">Total</span>
                </div>
              </div>
              <div class="chart-legend-list">
                <div class="legend-item"><span class="dot blue"></span> In Progress <span class="val">65%</span></div>
                <div class="legend-item"><span class="dot green"></span> Completed <span class="val">25%</span></div>
                <div class="legend-item"><span class="dot orange"></span> On Hold <span class="val">10%</span></div>
              </div>
            </div>
          </div>

          <div class="content-card">
            <h3 class="card-title-text">Recent Activities</h3>
            <div class="activity-timeline">
              <div v-for="(act, idx) in recentActivities" :key="idx" class="timeline-row">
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
                <th>ASSETS</th>
                <th>DEADLINE</th>
                <th>PROGRESS</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(project, idx) in recentProjects" :key="idx">
                <td class="proj-name-cell">{{ project.name }}</td>
                <td>
                  <span class="pill-badge-status" :class="project.statusClass">{{ project.status }}</span>
                </td>
                <td>
                  <div class="avatar-stack-mock">
                    <span class="stack-dot"></span>
                    <span class="stack-dot shadow-move"></span>
                    <span v-if="project.teamCount > 2" class="stack-count">+{{ project.teamCount - 2 }}</span>
                  </div>
                </td>
                <td class="asset-cell-text">{{ project.assets }}</td>
                <td class="deadline-cell-text">{{ project.date }}</td>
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
  </DashboardLayout>
</template>

<style scoped>
.dashboard-container {
  padding: 32px 40px;
  background-color: #fafbfc;
  min-height: 100vh;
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

/* Base Two-Column Layout Structures */
.workspace-layout {
  display: grid;
  grid-template-columns: 1.6fr 1fr;
  gap: 24px;
}

.main-column, .side-column {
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

/* Mock Bar Charts Style */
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

.bar-col span {
  font-size: 11px;
  color: #94a3b8;
  margin-top: 12px;
}

/* Approvals rows item entries styling */
.approvals-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.approval-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-bottom: 16px;
  border-bottom: 1px solid #f1f5f9;
}

.approval-row:last-child {
  border-bottom: none;
  padding-bottom: 0;
}

.approval-left {
  display: flex;
  align-items: center;
  gap: 14px;
}

.item-thumb {
  width: 44px;
  height: 44px;
  border-radius: 8px;
  object-fit: cover;
  background-color: #f1f5f9;
}

.item-meta {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.filename-text {
  font-size: 13px;
  font-weight: 600;
  color: #1e293b;
}

.project-desc {
  font-size: 12px;
  color: #64748b;
}

.dark-strong {
  color: #334155;
  font-weight: 600;
}

.approval-actions {
  display: flex;
  gap: 8px;
}

.approval-actions button {
  padding: 6px 14px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.btn-action-reject {
  background: transparent;
  color: #ef4444;
  border: 1px solid #fecaca;
}

.btn-action-reject:hover {
  background: #fef2f2;
}

.btn-action-approve {
  background: #0152cc;
  color: #ffffff;
  border: none;
}

.btn-action-approve:hover {
  background: #0043aa;
}

/* Radial Donut Progress Styling definitions */
.radial-chart-wrapper {
  display: flex;
  align-items: center;
  justify-content: space-around;
  padding: 16px 0 8px;
}

.circle-chart {
  width: 110px;
  height: 110px;
  border-radius: 50%;
  background: conic-gradient(#0152cc 0% 65%, #10b981 65% 90%, #f59e0b 90% 100%);
  display: flex;
  align-items: center;
  justify-content: center;
}

.circle-inner {
  width: 86px;
  height: 86px;
  background: #ffffff;
  border-radius: 50%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.inner-num {
  font-size: 20px;
  font-weight: 700;
  color: #0f172a;
}

.inner-lbl {
  font-size: 11px;
  color: #94a3b8;
}

.chart-legend-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.legend-item {
  font-size: 12px;
  color: #64748b;
  display: flex;
  align-items: center;
  width: 130px;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  display: inline-block;
  margin-right: 8px;
}

.dot.blue { background-color: #0152cc; }
.dot.green { background-color: #10b981; }
.dot.orange { background-color: #f59e0b; }

.legend-item .val {
  margin-left: auto;
  font-weight: 700;
  color: #1e293b;
}

/* Activity flow timeline lists */
.activity-timeline {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-top: 16px;
}

.timeline-row {
  display: flex;
  gap: 12px;
  align-items: flex-start;
}

.icon-avatar-wrap {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  flex-shrink: 0;
}

.icon-avatar-wrap.approved { background-color: #f0fdf4; color: #10b981; }
.icon-avatar-wrap.uploaded { background-color: #eff6ff; color: #3b82f6; }
.icon-avatar-wrap.comment { background-color: #fff7ed; color: #f97316; }

.timeline-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.timeline-text {
  font-size: 12px;
  color: #475569;
  margin: 0;
  line-height: 1.4;
}

.timeline-time {
  font-size: 11px;
  color: #94a3b8;
}

/* Table Card structure styles */
.table-card-margin {
  margin-top: 24px;
}

.table-header-box {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 18px;
}

.table-utility-actions {
  display: flex;
  gap: 6px;
}

.icon-util-btn {
  background: transparent;
  border: 1px solid #e2e8f0;
  border-radius: 4px;
  width: 28px;
  height: 28px;
  cursor: pointer;
  color: #64748b;
}

.responsive-table-wrapper {
  overflow-x: auto;
}

.data-sheet {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}

.data-sheet th {
  font-size: 11px;
  font-weight: 700;
  color: #94a3b8;
  padding: 12px 8px;
  border-bottom: 1px solid #edf0f4;
  letter-spacing: 0.5px;
}

.data-sheet td {
  padding: 16px 8px;
  border-bottom: 1px solid #f1f5f9;
  font-size: 13px;
}

.proj-name-cell {
  font-weight: 600;
  color: #0f172a;
}

.pill-badge-status {
  font-size: 11px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 12px;
}

.pill-badge-status.progress { background-color: #eff6ff; color: #0152cc; }
.pill-badge-status.completed { background-color: #f0fdf4; color: #10b981; }
.pill-badge-status.hold { background-color: #fff7ed; color: #d97706; }

.avatar-stack-mock {
  display: flex;
  align-items: center;
}

.stack-dot {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background-color: #cbd5e1;
  border: 2px solid #ffffff;
  display: inline-block;
}

.shadow-move {
  margin-left: -8px;
  background-color: #94a3b8;
}

.stack-count {
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
  margin-left: 6px;
}

.asset-cell-text, .deadline-cell-text {
  color: #64748b;
}

/* Horizontal Table Inner Tracking Bar line indicators */
.progress-bar-container-inline {
  display: flex;
  align-items: center;
  gap: 10px;
}

.progress-bar-track {
  width: 80px;
  height: 6px;
  background-color: #f1f5f9;
  border-radius: 3px;
  overflow: hidden;
}

.progress-bar-fill {
  height: 100%;
  border-radius: 3px;
}

.progress-pct-lbl {
  font-size: 12px;
  font-weight: 600;
  color: #1e293b;
  min-width: 30px;
}
</style>