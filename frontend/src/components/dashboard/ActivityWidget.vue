<script setup>
import { ref, onMounted } from 'vue'
import { supabase } from '../../lib/supabase'

const activities = ref([])
const loading = ref(false)

async function fetchRecentActivity() {
  loading.value = true
  try {
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(6)

    if (error) throw error

    activities.value = (data || []).map(log => ({
      id: log.audit_id,
      user: log.user_name || 'System',
      detail: log.description || 'No description provided',
      time: formatRelativeTime(log.created_at),
      action: log.action || 'UPDATE',
    }))
  } catch (err) {
    console.error('Error fetching recent activity:', err)
  } finally {
    loading.value = false
  }
}

function formatRelativeTime(dateStr) {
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

function getActionColorClass(action) {
  const map = {
    'LOGIN': 'info',
    'LOGOUT': 'muted',
    'CREATE': 'success',
    'UPDATE': 'info',
    'DELETE': 'danger',
    'COMMENT': 'warning',
    'APPROVE': 'success',
    'REJECT': 'danger',
    'UPLOAD': 'success',
  }
  return map[action] || 'info'
}

onMounted(() => {
  fetchRecentActivity()
})
</script>

<template>
  <div class="content-card activity-widget">
    <div class="card-header-inline">
      <div>
        <h3 class="card-title-text">Recent Activity</h3>
        <p class="card-subtitle-text">Real-time actions in the workspace.</p>
      </div>
      <router-link to="/admin/audit-logs" class="view-all-link">View All</router-link>
    </div>

    <div v-if="loading" class="widget-loading">Loading logs...</div>

    <div v-else-if="activities.length === 0" class="empty-state">
      <svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 20h.01M12 16h.01M12 12h.01M12 8h.01M12 4h.01M8 20h.01M8 16h.01M8 12h.01M8 8h.01M8 4h.01M16 20h.01M16 16h.01M16 12h.01M16 8h.01M16 4h.01"/></svg>
      <p>No recent activity recorded.</p>
    </div>

    <div v-else class="activity-timeline">
      <div v-for="act in activities" :key="act.id" class="activity-item">
        <div class="activity-node">
          <span class="activity-dot" :class="getActionColorClass(act.action)"></span>
          <span class="activity-line"></span>
        </div>
        <div class="activity-content">
          <div class="activity-header">
            <span class="activity-user">{{ act.user }}</span>
            <span class="activity-time">{{ act.time }}</span>
          </div>
          <p class="activity-detail">{{ act.detail }}</p>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.activity-widget {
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

.activity-timeline {
  display: flex;
  flex-direction: column;
}

.activity-item {
  display: flex;
  gap: 16px;
}

.activity-item:last-child .activity-line {
  display: none;
}

.activity-node {
  display: flex;
  flex-direction: column;
  align-items: center;
  flex-shrink: 0;
  width: 12px;
}

.activity-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #cbd5e1;
  border: 2px solid #fff;
  z-index: 2;
  margin-top: 4px;
}

.activity-dot.info {
  background: #3b82f6;
}

.activity-dot.success {
  background: #22c55e;
}

.activity-dot.warning {
  background: #eab308;
}

.activity-dot.danger {
  background: #ef4444;
}

.activity-dot.muted {
  background: #94a3b8;
}

.activity-line {
  flex: 1;
  width: 2px;
  background: #f1f5f9;
  margin-top: 4px;
  margin-bottom: -4px;
}

.activity-content {
  flex: 1;
  padding-bottom: 16px;
}

.activity-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 2px;
}

.activity-user {
  font-size: 13px;
  font-weight: 700;
  color: #1e293b;
}

.activity-time {
  font-size: 11px;
  color: #94a3b8;
}

.activity-detail {
  font-size: 12px;
  color: #64748b;
  line-height: 1.4;
}

:deep(.dark) .activity-widget {
  background: #1e293b;
  border-color: #334155;
}

:deep(.dark) .card-title-text {
  color: #f1f5f9;
}

:deep(.dark) .activity-user {
  color: #cbd5e1;
}

:deep(.dark) .activity-line {
  background: #334155;
}

:deep(.dark) .activity-dot {
  border-color: #1e293b;
}
</style>
