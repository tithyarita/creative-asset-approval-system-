<script setup>
import { onMounted, computed } from 'vue'
import { useAdminStore } from '../../stores/admin'

const adminStore = useAdminStore()

const statsList = computed(() => [
  { title: 'Total Users', value: adminStore.stats.activeUsers.toLocaleString(), change: '+12%', isPositive: true, icon: 'users' },
  { title: 'Total Projects', value: adminStore.stats.totalProjects.toLocaleString(), change: '+8%', isPositive: true, icon: 'projects' },
  { title: 'Pending Approvals', value: adminStore.stats.pendingApprovals.toLocaleString(), change: '-2%', isPositive: false, icon: 'pending' },
  { title: 'Assets Approved', value: adminStore.stats.assetsApproved.toLocaleString(), change: '+24%', isPositive: true, icon: 'approved' }
])

onMounted(() => {
  adminStore.fetchStats()
})
</script>

<template>
  <div class="metrics-grid">
    <div v-for="card in statsList" :key="card.title" class="metric-card">
      <div class="metric-top">
        <span class="metric-title">{{ card.title }}</span>
        <span class="metric-badge" :class="{ negative: !card.isPositive }">
          {{ card.change }}
        </span>
      </div>
      <div class="metric-value">{{ adminStore.loading ? '...' : card.value }}</div>
    </div>
  </div>
</template>

<style scoped>
.metrics-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 20px;
  margin-bottom: 28px;
  width: 100%;
}

.metric-card {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  padding: 20px 24px;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.metric-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.03);
}

.metric-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.metric-title {
  font-size: 13px;
  font-weight: 600;
  color: #64748b;
}

.metric-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 4px;
  background: #f0fdf4;
  color: #16a34a;
}

.metric-badge.negative {
  background: #fef2f2;
  color: #dc2626;
}

.metric-value {
  font-size: 26px;
  font-weight: 700;
  color: #111827;
}

:deep(.dark) .metric-card {
  background: #1e293b;
  border-color: #334155;
}

:deep(.dark) .metric-value {
  color: #f1f5f9;
}
</style>
