<script setup>
import DashboardLayout from '../../components/DashboardLayout.vue'

const stats = [
  { label: 'Total Approved', value: '1,284', info: '+12%', tone: 'positive' },
  { label: 'Waiting Review', value: '42', info: 'Pending', tone: 'neutral' },
  { label: 'Client Approved', value: '156', info: '+8%', tone: 'positive' },
  { label: 'Revision Requested', value: '08', info: 'In progress', tone: 'warning' },
  { label: 'Completed Projects', value: '94', info: 'Stable', tone: 'neutral' },
]

const assets = [
  {
    preview: '',
    name: 'Hologram Interface V2',
    project: 'Global Rebranding 2024',
    client: 'NexTech Solutions',
    date: 'Oct 12, 2023',
    status: 'Ready to Send',
    badge: 'ready',
  },
  {
    preview: '',
    name: 'Architecture Schema UI',
    project: 'DevPortal Overhaul',
    client: 'CloudScale Inc',
    date: 'Oct 11, 2023',
    status: 'Waiting for Review',
    badge: 'review',
  },
  {
    preview: '',
    name: 'Hero Photography - Lobby',
    project: 'Annual Report 2023',
    client: 'Lumino Ventures',
    date: 'Oct 10, 2023',
    status: 'Client Approved',
    badge: 'approved',
  },
  {
    preview: '',
    name: 'Brand Color Palette PDF',
    project: 'Aura Brand Guidelines',
    client: 'Aura Group',
    date: 'Oct 09, 2023',
    status: 'Revision Requested',
    badge: 'revision',
  },
]

const activity = [
  { title: 'Sarah approved 3 assets', subtitle: 'Global Rebranding • 3h ago', tone: 'approved' },
  { title: 'Client posted 12 comments', subtitle: 'Aura Brand Guidelines • 5h ago', tone: 'review' },
  { title: 'Revision requested by NexTech', subtitle: 'System Icons Kit • 1d ago', tone: 'warning' },
  { title: 'New assets uploaded', subtitle: 'DevPortal Overhaul • 2d ago', tone: 'positive' },
]
</script>

<template>
  <DashboardLayout>
    <section class="service-dashboard">
      <header class="dashboard-hero">
        <div class="hero-copy">
          <p class="eyebrow">Account Service Dashboard</p>
          <h1>Review your latest creative approvals and client status updates.</h1>
        </div>
        <button class="primary-btn">
          <span>+ Create New Report</span>
        </button>
      </header>

      <div class="service-summary-grid">
        <article v-for="item in stats" :key="item.label" class="summary-card">
          <div class="summary-top">
            <span class="summary-label">{{ item.label }}</span>
            <span class="summary-pill" :class="item.tone">{{ item.info }}</span>
          </div>
          <p class="summary-value">{{ item.value }}</p>
        </article>
      </div>

      <div class="section-card table-card">
        <div class="table-card-header">
          <div>
            <p class="eyebrow">Recently Approved Assets</p>
            <h2>Latest creative approvals</h2>
          </div>
          <button class="icon-button" aria-label="More actions">
            <svg viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="19" r="1.5"/></svg>
          </button>
        </div>

        <div class="responsive-table">
          <table>
            <thead>
              <tr>
                <th>Preview</th>
                <th>Asset Name</th>
                <th>Project</th>
                <th>Client</th>
                <th>Approval Date</th>
                <th>Client Status</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="asset in assets" :key="asset.name">
                <td>
                  <span class="asset-preview"></span>
                </td>
                <td>
                  <div class="asset-name-cell">
                    <strong>{{ asset.name }}</strong>
                    <span class="asset-meta">Asset ID #{{ asset.name.split(' ').slice(-1)[0] || '4821' }}</span>
                  </div>
                </td>
                <td>{{ asset.project }}</td>
                <td>{{ asset.client }}</td>
                <td>{{ asset.date }}</td>
                <td>
                  <span class="status-chip" :class="asset.badge">{{ asset.status }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="table-footer">
          <span>Showing 4 of 128 assets</span>
          <div class="pager">
            <button class="pager-btn">Previous</button>
            <button class="pager-btn">Next</button>
          </div>
        </div>
      </div>

      <div class="section-card activity-grid">
        <div class="activity-card">
          <h3>Recent Team Activity</h3>
          <ul>
            <li v-for="item in activity" :key="item.title">
              <span class="activity-dot" :class="item.tone"></span>
              <div>
                <strong>{{ item.title }}</strong>
                <p>{{ item.subtitle }}</p>
              </div>
            </li>
          </ul>
        </div>

        <div class="activity-card velocity-card">
          <div class="velocity-top">
            <div>
              <h3>Approval Cycle Velocity</h3>
              <p>Assets completed across the year.</p>
            </div>
            <span class="badge neutral">Assets vs Completed</span>
          </div>

          <div class="velocity-chart">
            <div class="bar" v-for="n in 12" :key="n" :style="{ height: `${20 + n * 4}%`, background: n > 8 ? '#0f62fe' : '#7f9cf5' }"></div>
          </div>
        </div>
      </div>
    </section>
  </DashboardLayout>
</template>

<style scoped>
.service-dashboard {
  max-width: 1200px;
  margin: 0 auto;
  display: grid;
  gap: 24px;
}

.dashboard-hero {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 24px;
  padding: 28px 32px;
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 20px;
}

.eyebrow {
  margin: 0 0 8px;
  color: #4b5563;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.dashboard-hero h1 {
  margin: 0;
  font-size: 28px;
  line-height: 1.25;
  color: #111827;
  max-width: 680px;
}

.primary-btn {
  background: #0f62fe;
  color: #ffffff;
  border: none;
  border-radius: 12px;
  padding: 14px 22px;
  font-weight: 700;
  letter-spacing: 0.01em;
  cursor: pointer;
  transition: background 0.18s ease;
}

.primary-btn:hover {
  background: #0b54d1;
}

.service-summary-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 16px;
}

.summary-card {
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 20px;
  padding: 22px 20px;
}

.summary-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.summary-label {
  font-size: 12px;
  font-weight: 700;
  color: #64748b;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.summary-pill {
  padding: 6px 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
}

.summary-pill.positive { background: #ecfdf5; color: #027a48; }
.summary-pill.neutral { background: #f5f5ff; color: #334155; }
.summary-pill.warning { background: #fef3c7; color: #b45309; }

.summary-value {
  margin: 14px 0 0;
  font-size: 28px;
  font-weight: 800;
  color: #111827;
}

.section-card {
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 20px;
  padding: 24px;
}

.table-card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  margin-bottom: 20px;
}

.table-card-header h2 {
  margin: 0;
  font-size: 20px;
  color: #0f172a;
}

.icon-button {
  width: 42px;
  height: 42px;
  border-radius: 12px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.responsive-table {
  overflow-x: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
  min-width: 760px;
}

thead th {
  text-align: left;
  font-size: 12px;
  color: #64748b;
  font-weight: 700;
  letter-spacing: 0.06em;
  padding: 16px 12px;
  border-bottom: 1px solid #eef2f6;
}

tbody tr {
  transition: background 0.18s ease;
}

tbody tr:hover {
  background: #f8fafc;
}

td {
  padding: 16px 12px;
  font-size: 14px;
  color: #334155;
  vertical-align: middle;
}

.asset-preview {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: linear-gradient(135deg, #dbeafe 0%, #c7d2fe 100%);
  display: inline-block;
}

.asset-name-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.asset-meta {
  color: #64748b;
  font-size: 12px;
}

.status-chip {
  display: inline-flex;
  align-items: center;
  padding: 8px 12px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
}

.status-chip.ready { background: #eef7ff; color: #0f62fe; }
.status-chip.review { background: #fef3c7; color: #b45309; }
.status-chip.approved { background: #eff6ff; color: #0f766e; }
.status-chip.revision { background: #fce7f3; color: #be123c; }

.table-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 20px;
  color: #64748b;
  font-size: 13px;
}

.pager {
  display: flex;
  gap: 10px;
}

.pager-btn {
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #334155;
  border-radius: 10px;
  padding: 10px 16px;
  cursor: pointer;
}

.activity-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
  gap: 24px;
}

.activity-card {
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 20px;
  padding: 24px;
}

.activity-card h3 {
  margin: 0 0 8px;
  font-size: 18px;
  color: #0f172a;
}

.activity-card p {
  margin: 0 0 18px;
  color: #64748b;
  font-size: 13px;
}

.activity-card ul {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  gap: 16px;
}

.activity-card li {
  display: flex;
  align-items: flex-start;
  gap: 14px;
}

.activity-dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  margin-top: 6px;
}

.activity-dot.approved { background: #0f766e; }
.activity-dot.review { background: #f59e0b; }
.activity-dot.warning { background: #ef4444; }
.activity-dot.positive { background: #0f62fe; }

.activity-card strong {
  display: block;
  font-size: 14px;
  color: #111827;
}

.activity-card span {
  display: block;
  color: #64748b;
  font-size: 13px;
}

.velocity-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.velocity-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  margin-bottom: 24px;
}

.badge {
  padding: 8px 12px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
}

.badge.neutral { background: #eef2f6; color: #334155; }

.velocity-chart {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 10px;
  align-items: end;
  min-height: 210px;
}

.velocity-chart .bar {
  border-radius: 999px;
}

@media (max-width: 1024px) {
  .service-summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .activity-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 768px) {
  .dashboard-hero {
    flex-direction: column;
    padding: 22px;
  }
  .service-summary-grid {
    grid-template-columns: 1fr;
  }
  .section-card {
    padding: 20px;
  }
  .table-card-header,
  .velocity-top {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
