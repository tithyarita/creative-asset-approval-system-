<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import BaseButton from '../../components/common/BaseButton.vue'
import { useProjectStore } from '../../stores/projects'
import { useAssetStore } from '../../stores/assets'
import { supabase } from '../../lib/supabase'

const router = useRouter()
const loading = ref(true)
const totalAssetsCount = ref(0)

const projectStore = useProjectStore()
const assetStore = useAssetStore()

const stats = ref([
  { label: 'Signed-Off Assets', value: '0', info: 'Live', tone: 'positive' },
  { label: 'In Client Review', value: '0', info: 'Pending', tone: 'info' },
  { label: 'Client Signed-Off', value: '0', info: 'Approved', tone: 'positive' },
  { label: 'Action Required', value: '0', info: 'In progress', tone: 'warning' },
  { label: 'Closed Cases', value: '0', info: 'Stable', tone: 'neutral' },
])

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
    'Pending': 'review',
    'Revision': 'revision',
    'Draft': 'ready',
  }
  return map[status] || 'review'
}

async function fetchDashboardData() {
  loading.value = true
  try {
    // 1. Fetch count stats using stores
    const [approvedCount, pendingCount, revisionCount, completedProjCount, totalCount] = await Promise.all([
      assetStore.fetchAssetsCountByStatus('Approved'),
      assetStore.fetchAssetsCountByStatus('Pending'),
      assetStore.fetchAssetsCountByStatus('Revision'),
      projectStore.fetchCompletedProjectsCount(),
      assetStore.fetchTotalAssetsCount(),
    ])

    // Fetch unique client-approved projects count from comments
    let clientApprovedCount = 0
    try {
      const { data: clientApprovals } = await supabase
        .from('comments')
        .select('project_id')
        .is('asset_id', null)
        .like('comment', '[Client Approval%')
      clientApprovedCount = new Set((clientApprovals || []).map(c => c.project_id)).size
    } catch (err) {
      console.error('Error fetching client approved projects count:', err)
    }

    totalAssetsCount.value = totalCount

    stats.value[0].value = approvedCount
    stats.value[1].value = pendingCount
    stats.value[2].value = clientApprovedCount
    stats.value[3].value = revisionCount
    stats.value[4].value = completedProjCount

    // 2. Fetch recently approved assets using store
    assets.value = await assetStore.fetchRecentApprovedAssets()
    
    // Add badge key to mapped items
    assets.value.forEach(item => {
      item.badge = getStatusClass(item.status)
    })
  } catch (err) {
    console.error('Error loading dashboard data:', err)
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  fetchDashboardData()
})
</script>

<template>
  <DashboardLayout>
    <div class="dashboard-wrapper">
      <div v-if="loading" class="dashboard-loading-overlay">
        <div class="spinner"></div>
        <p>Organizing your desk...</p>
      </div>

      <section v-else class="service-dashboard">
        <header class="dashboard-hero">
          <div class="hero-copy">
            <p class="eyebrow">Account Service Desk</p>
            <h1>Welcome back to your desk. Here is the latest paperwork and client feedback.</h1>
          </div>
          <BaseButton variant="primary" @click="router.push({ name: 'service-approval-projects' })">
            Open Filing Cabinets
          </BaseButton>
        </header>

        <!-- Summary Statistics Grid -->
        <div class="service-summary-grid">
          <article v-for="item in stats" :key="item.label" class="summary-card" :class="item.tone">
            <div class="summary-top">
              <span class="summary-label">{{ item.label }}</span>
              <span class="summary-pill" :class="item.tone">{{ item.info }}</span>
            </div>
            <p class="summary-value">{{ item.value }}</p>
          </article>
        </div>

        <!-- 2-column main sections: Table on left, Delivery speed chart on right -->
        <div class="dashboard-main-content">
          <!-- Left side: Recently Signed-Off Files Table -->
          <div class="section-card table-card">
            <div class="table-card-header">
              <div>
                <p class="eyebrow">Client Sign-offs</p>
                <h2>Recently Signed-Off Files</h2>
              </div>
            </div>

            <div v-if="assets.length === 0" class="empty-state">
              No recently signed-off files found.
            </div>
            <div v-else class="responsive-table">
              <table>
                <thead>
                  <tr>
                    <th class="col-preview">File</th>
                    <th class="col-name">Asset Details</th>
                    <th class="col-project">Project</th>
                    <th class="col-client">Client</th>
                    <th class="col-date">Approval Date</th>
                    <th class="col-status">Status</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="asset in assets" :key="asset.asset_id" @click="router.push({ name: 'service-asset-detail', params: { assetId: asset.asset_id } })" class="table-clickable-row">
                    <td>
                      <span class="asset-preview-icon">📂</span>
                    </td>
                    <td>
                      <div class="asset-name-cell">
                        <strong>{{ asset.name }}</strong>
                        <span class="asset-meta">ID: #{{ asset.asset_id.slice(0, 8).toUpperCase() }}</span>
                      </div>
                    </td>
                    <td><span class="text-semibold">{{ asset.project }}</span></td>
                    <td><span class="text-secondary">{{ asset.client }}</span></td>
                    <td><span class="date-chip">📅 {{ asset.date }}</span></td>
                    <td>
                      <span class="status-chip" :class="asset.badge">{{ formatAssetStatusLabel(asset.status) }}</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div class="table-footer">
              <span>Showing {{ assets.length }} of {{ totalAssetsCount }} assets</span>
            </div>
          </div>

          <!-- Right side: Team Delivery Speed Chart -->
          <div class="section-card velocity-card">
            <div class="velocity-top">
              <div>
                <p class="eyebrow">Performance Metrics</p>
                <h2>Team Delivery Speed</h2>
                <p class="chart-subtitle">Finished assets sorted by month.</p>
              </div>
              <span class="badge neutral">Productivity Rate</span>
            </div>

            <div class="velocity-chart">
              <div class="chart-bars-container">
                <div 
                  v-for="(n, index) in [15, 28, 42, 35, 50, 64, 58, 70, 85, 92, 78, 95]" 
                  :key="index" 
                  class="chart-column"
                >
                  <div class="bar-wrapper">
                    <div class="bar-tooltip">{{ n }}</div>
                    <div class="bar" :style="{ height: `${n}%` }"></div>
                  </div>
                  <span class="month-label">{{ ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][index] }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  </DashboardLayout>
</template>

<style scoped>
.dashboard-wrapper {
  color: #1e293b;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

.dashboard-loading-overlay {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 60vh;
  gap: 16px;
  color: #64748b;
  font-size: 14px;
  font-weight: 600;
}

.spinner {
  width: 40px;
  height: 40px;
  border: 3px solid rgba(1, 82, 204, 0.1);
  border-radius: 50%;
  border-top-color: #0152cc;
  animation: spin 1s ease-in-out infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.service-dashboard {
  max-width: 1440px;
  margin: 0 auto;
  display: grid;
  gap: 24px;
}

.dashboard-hero {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 24px;
  padding: 32px 40px;
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 16px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.02);
}

.eyebrow {
  margin: 0 0 6px;
  color: #64748b;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.dashboard-hero h1 {
  margin: 0;
  font-size: 24px;
  line-height: 1.35;
  color: #0f172a;
  font-weight: 700;
  max-width: 720px;
}

.service-summary-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 16px;
}

.summary-card {
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 16px;
  padding: 22px 20px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.01);
  transition: transform 0.2s, box-shadow 0.2s;
  border-top: 4px solid #e2e8f0;
}

.summary-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.02);
}

.summary-card.positive { border-top-color: #10b981; }
.summary-card.info { border-top-color: #0152cc; }
.summary-card.warning { border-top-color: #f59e0b; }
.summary-card.neutral { border-top-color: #64748b; }

.summary-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.summary-label {
  font-size: 10.5px;
  font-weight: 700;
  color: #64748b;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.summary-pill {
  padding: 3px 8px;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
}

.summary-pill.positive { background: #ecfdf5; color: #027a48; }
.summary-pill.info { background: #eff6ff; color: #0152cc; }
.summary-pill.warning { background: #fffbeb; color: #b45309; }
.summary-pill.neutral { background: #f1f5f9; color: #475569; }

.summary-value {
  margin: 12px 0 0;
  font-size: 32px;
  font-weight: 800;
  color: #0f172a;
  line-height: 1;
}

.dashboard-main-content {
  display: grid;
  grid-template-columns: 1fr 420px;
  gap: 24px;
  align-items: start;
}

.section-card {
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 16px;
  padding: 28px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.01);
}

.table-card-header {
  margin-bottom: 24px;
}

.table-card-header h2 {
  margin: 4px 0 0;
  font-size: 20px;
  color: #0f172a;
  font-weight: 700;
}

.empty-state {
  text-align: center;
  padding: 40px;
  color: #94a3b8;
  font-size: 13px;
}

.responsive-table {
  overflow-x: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
}

thead th {
  text-align: left;
  font-size: 11px;
  color: #64748b;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  padding: 12px 16px;
  border-bottom: 1px solid #f1f5f9;
}

.table-clickable-row {
  cursor: pointer;
  transition: all 0.2s ease;
}

.table-clickable-row:hover {
  background: #f8fafc;
}

.table-clickable-row:hover .asset-preview-icon {
  background: #eff6ff;
  transform: scale(1.05);
}

td {
  padding: 14px 16px;
  font-size: 13.5px;
  color: #334155;
  border-bottom: 1px solid #f8fafc;
}

.asset-preview-icon {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: #f1f5f9;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  transition: all 0.2s ease;
}

.asset-name-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.asset-name-cell strong {
  font-weight: 700;
  color: #1e293b;
}

.asset-meta {
  color: #94a3b8;
  font-size: 11px;
  font-weight: 500;
}

.text-semibold {
  font-weight: 600;
  color: #334155;
}

.text-secondary {
  color: #64748b;
}

.date-chip {
  font-size: 12px;
  color: #475569;
  background: #f1f5f9;
  padding: 4px 8px;
  border-radius: 6px;
  white-space: nowrap;
}

.status-chip {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
}

.status-chip.ready { background: #eef7ff; color: #0152cc; }
.status-chip.review { background: #fff9e6; color: #b45309; }
.status-chip.approved { background: #ecfdf5; color: #027a48; }
.status-chip.revision { background: #fff5f5; color: #b91c1c; }

.table-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 24px;
  color: #94a3b8;
  font-size: 12px;
  font-weight: 500;
}

.velocity-card {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.velocity-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
}

.velocity-top h2 {
  margin: 4px 0 2px;
  font-size: 18px;
  color: #0f172a;
  font-weight: 700;
}

.chart-subtitle {
  margin: 0;
  color: #64748b;
  font-size: 12px;
}

.badge {
  padding: 6px 12px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
}

.badge.neutral { background: #f1f5f9; color: #475569; }

.velocity-chart {
  background: #f8fafc;
  border: 1px solid #f1f5f9;
  border-radius: 12px;
  padding: 24px 16px 12px;
}

.chart-bars-container {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 8px;
  align-items: end;
  height: 180px;
}

.chart-column {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  height: 100%;
  justify-content: flex-end;
}

.bar-wrapper {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: flex-end;
  position: relative;
}

.bar-wrapper:hover .bar-tooltip {
  opacity: 1;
  transform: translate(-50%, -6px);
}

.bar-wrapper:hover .bar {
  background: #0043aa;
}

.bar {
  width: 100%;
  background: #0152cc;
  border-radius: 4px 4px 0 0;
  transition: all 0.2s ease;
  min-height: 4px;
}

.bar-tooltip {
  position: absolute;
  left: 50%;
  bottom: 100%;
  transform: translate(-50%, 0);
  background: #0f172a;
  color: white;
  font-size: 9.5px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 4px;
  opacity: 0;
  pointer-events: none;
  transition: all 0.2s ease;
  white-space: nowrap;
  z-index: 10;
}

.month-label {
  font-size: 10px;
  color: #64748b;
  font-weight: 600;
}

@media (max-width: 1280px) {
  .dashboard-main-content {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 1024px) {
  .service-summary-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 768px) {
  .dashboard-hero {
    flex-direction: column;
    padding: 24px;
    align-items: flex-start;
  }
  .service-summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .section-card {
    padding: 20px;
  }
}

@media (max-width: 480px) {
  .service-summary-grid {
    grid-template-columns: 1fr;
  }
}
</style>
