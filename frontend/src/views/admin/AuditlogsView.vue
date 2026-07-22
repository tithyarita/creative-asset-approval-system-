<script setup>
import { ref, computed, onMounted } from 'vue'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { supabase } from '../../lib/supabase'

// ── State ────────────────────────────────────────────────────────────
const allLogs = ref([])
const loading = ref(false)

// ── Filters ────────────────────────────────────────────────────────
const searchQuery = ref('')
const actionFilter = ref('all')
const dateRange = ref('7d')
const currentPage = ref(1)
const rowsPerPage = ref(10)

// ── Fetch Audit Logs from Database ──────────────────────────────────
async function fetchAuditLogs() {
  loading.value = true
  try {
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) throw error
    allLogs.value = (data || []).map(log => ({
      id: log.audit_id,
      timestamp: log.created_at,
      user: {
        name: log.resource_name || 'System',
        initials: getInitials(log.resource_name || 'System'),
        role: log.user_role || 'User'
      },
      action: log.action,
      actionLabel: log.action === 'LOGIN' ? 'Logged In' : log.action === 'LOGOUT' ? 'Logged Out' : log.action,
      resource: log.resource_name || log.table_name,
      resourceType: log.table_name || 'system',
      detail: log.description || '',
      ip: '—',
      status: 'success',
    }))
  } catch (err) {
    console.error('fetchAuditLogs error', err)
    allLogs.value = []
  } finally {
    loading.value = false
  }
}

// ── Computed ───────────────────────────────────────────────────────
const actionOptions = [
  { value: 'all', label: 'All Actions' },
  { value: 'CREATE', label: 'Creations' },
  { value: 'UPDATE', label: 'Updates' },
  { value: 'DELETE', label: 'Deletions' },
  { value: 'LOGIN', label: 'Logins' },
  { value: 'LOGOUT', label: 'Logouts' },
]

const dateOptions = [
  { value: '24h', label: 'Last 24 Hours' },
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: '90d', label: 'Last 90 Days' },
  { value: 'all', label: 'All Time' },
]

const filteredLogs = computed(() => {
  let logs = allLogs.value

  // Action filter
  if (actionFilter.value !== 'all') {
    logs = logs.filter(l => l.action === actionFilter.value)
  }

  // Search
  if (searchQuery.value.trim()) {
    const q = searchQuery.value.toLowerCase()
    logs = logs.filter(l =>
      l.user.name.toLowerCase().includes(q) ||
      l.resource.toLowerCase().includes(q) ||
      l.detail.toLowerCase().includes(q) ||
      l.ip.includes(q)
    )
  }

  // Date range filter
  if (dateRange.value !== 'all') {
    const now = Date.now()
    const ranges = { '24h': 86400000, '7d': 604800000, '30d': 2592000000, '90d': 7776000000 }
    const cutoff = now - (ranges[dateRange.value] || 0)
    logs = logs.filter(l => new Date(l.timestamp).getTime() >= cutoff)
  }

  return logs
})

const totalPages = computed(() => Math.max(1, Math.ceil(filteredLogs.value.length / rowsPerPage.value)))

const paginatedLogs = computed(() => {
  const start = (currentPage.value - 1) * rowsPerPage.value
  return filteredLogs.value.slice(start, start + rowsPerPage.value)
})

const showingInfo = computed(() => {
  const total = filteredLogs.value.length
  if (total === 0) return 'No events found'
  const start = (currentPage.value - 1) * rowsPerPage.value + 1
  const end = Math.min(currentPage.value * rowsPerPage.value, total)
  return `Showing ${start}-${end} of ${total} events`
})

// ── Stats ──────────────────────────────────────────────────────────
const statsCards = computed(() => [
  { label: 'Total Events', value: allLogs.value.length.toLocaleString(), icon: 'events', bg: '#eef2ff', color: '#4f46e5' },
  { label: 'Creations', value: allLogs.value.filter(l => l.action === 'CREATE').length.toString(), icon: 'create', bg: '#f0fdf4', color: '#16a34a' },
  { label: 'Updates', value: allLogs.value.filter(l => ['UPDATE', 'APPROVE', 'REJECT'].includes(l.action)).length.toString(), icon: 'update', bg: '#ecfeff', color: '#0891b2' },
  { label: 'Deletions', value: allLogs.value.filter(l => l.action === 'DELETE').length.toString(), icon: 'delete', bg: '#fef2f2', color: '#ef4444' },
  { label: 'Logins', value: allLogs.value.filter(l => l.action === 'LOGIN').length.toString(), icon: 'login', bg: '#f0fdf4', color: '#22c55e' },
  { label: 'Logouts', value: allLogs.value.filter(l => l.action === 'LOGOUT').length.toString(), icon: 'logout', bg: '#f3f4f6', color: '#6b7280' },
])

// ── Helpers ────────────────────────────────────────────────────────
function formatTime(ts) {
  const d = new Date(ts)
  const now = new Date()
  const diffMs = now - d
  const mins = Math.floor(diffMs / 60000)
  const hours = Math.floor(diffMs / 3600000)
  const days = Math.floor(diffMs / 86400000)

  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  if (hours < 24) return `${hours}h ago`
  if (days < 7) return `${days}d ago`
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function formatFullDate(ts) {
  return new Date(ts).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit'
  })
}

function getActionBadge(action) {
  const map = {
    CREATE: { bg: '#f0fdf4', text: '#16a34a' },
    UPDATE: { bg: '#ecfeff', text: '#0891b2' },
    DELETE: { bg: '#fef2f2', text: '#dc2626' },
    LOGIN: { bg: '#f0fdf4', text: '#16a34a' },
    LOGOUT: { bg: '#f3f4f6', text: '#6b7280' },
    APPROVE: { bg: '#f0fdf4', text: '#16a34a' },
    REJECT: { bg: '#fef2f2', text: '#dc2626' },
    UPLOAD: { bg: '#eff6ff', text: '#2563eb' },
    COMMENT: { bg: '#f5f3ff', text: '#7c3aed' },
  }
  return map[action] || { bg: '#f3f4f6', text: '#6b7280' }
}

function getStatusDot(status) {
  const map = {
    success: '#22c55e',
    warning: '#f59e0b',
    danger: '#ef4444',
  }
  return map[status] || '#9ca3af'
}

function getInitials(name) {
  if (!name) return '??'
  return name.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase()
}

// ── Pagination ─────────────────────────────────────────────────────
function goToPage(page) {
  if (page >= 1 && page <= totalPages.value) {
    currentPage.value = page
  }
}

function resetPage() {
  currentPage.value = 1
}

// ── Mounted ────────────────────────────────────────────────────────
onMounted(() => {
  fetchAuditLogs()
})
</script>

<template>
  <DashboardLayout>
    <div class="audit-page">
      <!-- ═══ Header ═══ -->
      <div class="page-header">
        <div>
          <h1 class="page-title">Audit Logs</h1>
          <p class="page-subtitle">Track every action, change, and event across your creative ecosystem.</p>
        </div>
      </div>

      <!-- ═══ Stats Row ═══ -->
      <div class="stats-row">
        <div v-for="card in statsCards" :key="card.label" class="stat-card">
          <div class="stat-icon" :style="{ background: card.bg, color: card.color }">
            <div class="dot-placeholder" :style="{ background: card.color }"></div>
          </div>
          <div class="stat-info">
            <span class="stat-label">{{ card.label }}</span>
            <span class="stat-value">{{ card.value }}</span>
          </div>
        </div>
      </div>

      <!-- ═══ Filters Bar ═══ -->
      <div class="filters-bar">
        <div class="search-wrapper">
          <svg viewBox="0 0 24 24" width="16" height="16" class="search-icon" fill="none" stroke="#9ca3af" stroke-width="1.5">
            <circle cx="11" cy="11" r="8"/><path d="M21 21L16.65 16.65" stroke-linecap="round"/>
          </svg>
          <input
            v-model="searchQuery"
            type="text"
            placeholder="Search users, resources, IP addresses..."
            class="search-input"
            @input="resetPage"
          />
        </div>
        <div class="filter-group">
          <div class="filter-item">
            <svg viewBox="0 0 24 24" width="14" height="14" class="filter-icon" fill="none" stroke="#9ca3af" stroke-width="1.5">
              <path d="M22 3H2L10 13.46V19L14 21V13.46L22 3Z"/>
            </svg>
            <select v-model="actionFilter" class="filter-select" @change="resetPage">
              <option v-for="opt in actionOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
            </select>
          </div>
          <div class="filter-item">
            <svg viewBox="0 0 24 24" width="14" height="14" class="filter-icon" fill="none" stroke="#9ca3af" stroke-width="1.5">
              <rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>
            </svg>
            <select v-model="dateRange" class="filter-select" @change="resetPage">
              <option v-for="opt in dateOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
            </select>
          </div>
        </div>
      </div>

      <!-- ═══ Loading State ═══ -->
      <div v-if="loading" class="loading-state">
        <p>Loading audit logs...</p>
      </div>

      <!-- ═══ Audit Log Table ═══ -->
      <div v-else class="table-container">
        <table class="audit-table">
          <thead>
            <tr>
              <th class="col-timestamp">Timestamp</th>
              <th class="col-user">User</th>
              <th class="col-action">Action</th>
              <th class="col-resource">Resource</th>
              <th class="col-detail">Details</th>
              <th class="col-status">Status</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="log in paginatedLogs" :key="log.id" class="log-row">
              <!-- Timestamp (displayed like Supabase created_at) -->
              <td class="timestamp-cell">
                <div class="timestamp-primary">{{ log.timestamp }}</div>
              </td>

              <!-- User -->
              <td>
                <div class="user-cell">
                  <div class="user-avatar" :style="{ background: getActionBadge(log.action).text + '18' }">
                    <span :style="{ color: getActionBadge(log.action).text }">{{ log.user.initials }}</span>
                  </div>
                  <div class="user-info">
                    <span class="user-name">{{ log.user.name }}</span>
                    <span class="user-role">{{ log.user.role }}</span>
                  </div>
                </div>
              </td>

              <!-- Action -->
              <td>
                <span
                  class="action-badge"
                  :style="{ background: getActionBadge(log.action).bg, color: getActionBadge(log.action).text }"
                >
                  <span class="action-dot" :style="{ background: getActionBadge(log.action).text }"></span>
                  {{ log.actionLabel }}
                </span>
              </td>

              <!-- Resource -->
              <td class="resource-cell">
                <div class="resource-type">
                  <span class="resource-icon" :class="log.resourceType">
                    <svg v-if="log.resourceType === 'assets'" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2">
                      <rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15L16 10L5 21"/>
                    </svg>
                    <svg v-else-if="log.resourceType === 'projects'" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
                    </svg>
                    <svg v-else viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2">
                      <circle cx="12" cy="12" r="10"/><path d="M12 8v4l3 3"/>
                    </svg>
                  </span>
                  {{ log.resource }}
                </div>
              </td>

              <!-- Details -->
              <td class="detail-cell">
                <div class="detail-text">{{ log.detail }}</div>
              </td>

              <!-- Status -->
              <td>
                <span class="status-dot" :style="{ background: getStatusDot(log.status) }" :title="log.status"></span>
              </td>
            </tr>

            <!-- Empty State -->
            <tr v-if="paginatedLogs.length === 0">
              <td colspan="6" class="empty-state">
                <div class="empty-content">
                  <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="#d1d5db" stroke-width="1">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                    <path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>
                  </svg>
                  <h3>No audit events found</h3>
                  <p>Try adjusting your filters or search query to find what you're looking for.</p>
                </div>
              </td>
            </tr>
          </tbody>
        </table>

        <!-- ═══ Pagination Footer ═══ -->
        <div class="table-footer">
          <div class="showing-info">{{ showingInfo }}</div>
          <div class="pagination-controls">
            <button class="page-btn" :disabled="currentPage === 1" @click="goToPage(currentPage - 1)">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
            </button>
            <template v-for="page in totalPages" :key="page">
              <button
                v-if="page === 1 || page === totalPages || (page >= currentPage - 1 && page <= currentPage + 1)"
                class="page-btn page-num"
                :class="{ active: page === currentPage }"
                @click="goToPage(page)"
              >
                {{ page }}
              </button>
              <span v-else-if="page === currentPage - 2 || page === currentPage + 2" class="page-ellipsis">...</span>
            </template>
            <button class="page-btn" :disabled="currentPage === totalPages" @click="goToPage(currentPage + 1)">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18l6-6-6-6"/></svg>
            </button>
          </div>
        </div>
      </div>

      <!-- ═══ Bottom Row: Summary & Insights ═══ -->
      <div class="bottom-row">
        <div class="insight-card">
          <div class="card-header-inline">
            <h3 class="card-title">Activity Breakdown</h3>
          </div>
          <div class="breakdown-list">
            <div class="breakdown-item">
              <div class="breakdown-left">
                <span class="breakdown-dot" style="background: #16a34a"></span>
                <span>Creations</span>
              </div>
              <div class="breakdown-right">{{ allLogs.filter(l => l.action === 'CREATE').length }}</div>
            </div>
            <div class="breakdown-item">
              <div class="breakdown-left">
                <span class="breakdown-dot" style="background: #0891b2"></span>
                <span>Updates</span>
              </div>
              <div class="breakdown-right">{{ allLogs.filter(l => ['UPDATE', 'APPROVE', 'REJECT'].includes(l.action)).length }}</div>
            </div>
            <div class="breakdown-item">
              <div class="breakdown-left">
                <span class="breakdown-dot" style="background: #dc2626"></span>
                <span>Deletions</span>
              </div>
              <div class="breakdown-right">{{ allLogs.filter(l => l.action === 'DELETE').length }}</div>
            </div>
            <div class="breakdown-item">
              <div class="breakdown-left">
                <span class="breakdown-dot" style="background: #22c55e"></span>
                <span>Logins</span>
              </div>
              <div class="breakdown-right">{{ allLogs.filter(l => l.action === 'LOGIN').length }}</div>
            </div>
            <div class="breakdown-item">
              <div class="breakdown-left">
                <span class="breakdown-dot" style="background: #6b7280"></span>
                <span>Logouts</span>
              </div>
              <div class="breakdown-right">{{ allLogs.filter(l => l.action === 'LOGOUT').length }}</div>
            </div>
          </div>
        </div>

        <div class="insight-card">
          <div class="card-header-inline">
            <h3 class="card-title">Recent Activity Timeline</h3>
          </div>
          <div class="timeline-list">
            <div v-for="log in allLogs.slice(0, 4)" :key="log.id" class="timeline-item">
              <div class="timeline-marker">
                <div class="timeline-dot" :style="{ background: getStatusDot(log.status) }"></div>
                <div class="timeline-line"></div>
              </div>
              <div class="timeline-content">
                <div class="timeline-header">
                  <span class="timeline-user">{{ log.user.name }}</span>
                  <span class="timeline-action" :style="{ color: getActionBadge(log.action).text }">{{ log.actionLabel }}</span>
                </div>
                <p class="timeline-desc">{{ log.detail }}</p>
                <span class="timeline-time">{{ formatTime(log.timestamp) }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </DashboardLayout>
</template>

<style scoped>
/* ═══════════════════════════════════════════════
   AUDIT LOGS PAGE — Modern, Clean Design
   ═══════════════════════════════════════════════ */

.audit-page {
  max-width: 1440px;
  background-color: #fafbfc;
  padding: 32px 40px;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

/* ── Loading State ─────────────────────────── */
.loading-state {
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 80px 20px;
  color: #6b7280;
  font-size: 14px;
}

/* ── Header ──────────────────────────────────── */
.page-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 24px;
}

.page-title {
  font-size: 24px;
  font-weight: 700;
  color: #111827;
  margin: 0;
}

.page-subtitle {
  font-size: 13px;
  color: #6b7280;
  margin: 4px 0 0;
}

/* ── Stats Row ───────────────────────────────── */
.stats-row {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 12px;
  margin-bottom: 24px;
}

.stat-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px 20px;
  border-radius: 12px;
  background: #fff;
  border: 1px solid #edf0f4;
  transition: box-shadow 0.2s;
}

.stat-card:hover {
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
}

.stat-icon {
  width: 42px;
  height: 42px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.dot-placeholder {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.stat-info {
  display: flex;
  flex-direction: column;
}

.stat-label {
  color: #6b7280;
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.3px;
}

.stat-value {
  font-size: 20px;
  font-weight: 700;
  color: #111827;
  margin-top: 2px;
}

/* ── Filters Bar ─────────────────────────────── */
.filters-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  margin-bottom: 20px;
  flex-wrap: wrap;
}

.search-wrapper {
  position: relative;
  flex: 1;
  min-width: 240px;
  max-width: 420px;
}

.search-icon {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  pointer-events: none;
}

.search-input {
  width: 100%;
  padding: 10px 12px 10px 38px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  font-size: 13px;
  color: #1e293b;
  background: #fff;
  outline: none;
  transition: all 0.2s;
  font-family: inherit;
  box-sizing: border-box;
}

.search-input:focus {
  border-color: #0152cc;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.08);
}

.search-input::placeholder {
  color: #9ca3af;
}

.filter-group {
  display: flex;
  gap: 10px;
}

.filter-item {
  position: relative;
  display: flex;
  align-items: center;
}

.filter-icon {
  position: absolute;
  left: 12px;
  pointer-events: none;
  flex-shrink: 0;
}

.filter-select {
  padding: 10px 12px 10px 34px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #fff;
  font-size: 12px;
  color: #374151;
  outline: none;
  cursor: pointer;
  appearance: none;
  min-width: 140px;
  font-family: inherit;
  font-weight: 500;
}

.filter-select:focus {
  border-color: #0152cc;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.08);
}

/* ── Table ───────────────────────────────────── */
.table-container {
  background: #fff;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  overflow: hidden;
  margin-bottom: 24px;
}

.audit-table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}

.audit-table thead th {
  padding: 14px 16px;
  font-size: 10px;
  font-weight: 700;
  color: #94a3b8;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  background: #fafbfc;
  border-bottom: 1px solid #edf0f4;
  white-space: nowrap;
}

.audit-table tbody td {
  padding: 16px;
  border-bottom: 1px solid #f1f5f9;
  font-size: 13px;
  vertical-align: middle;
}

.audit-table tbody tr:last-child td {
  border-bottom: none;
}

.log-row {
  transition: background-color 0.1s;
}

.log-row:hover {
  background-color: #f8fafc;
}

/* Timestamp */
.timestamp-cell {
  white-space: nowrap;
}

.timestamp-primary {
  font-weight: 600;
  color: #1e293b;
  font-size: 12px;
}

.timestamp-secondary {
  font-size: 11px;
  color: #94a3b8;
  margin-top: 2px;
}

/* User Cell */
.user-cell {
  display: flex;
  align-items: center;
  gap: 10px;
}

.user-avatar {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 700;
  flex-shrink: 0;
}

.user-info {
  display: flex;
  flex-direction: column;
}

.user-name {
  font-size: 13px;
  font-weight: 600;
  color: #1e293b;
}

.user-role {
  font-size: 11px;
  color: #94a3b8;
}

/* Action Badge */
.action-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}

.action-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}

/* Resource */
.resource-cell {
  min-width: 140px;
}

.resource-type {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 500;
  color: #1e293b;
  font-size: 12px;
}

.resource-icon {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.resource-icon.assets {
  background: #eff6ff;
  color: #3b82f6;
}

.resource-icon.projects {
  background: #fef3c7;
  color: #d97706;
}

.resource-icon.system {
  background: #f3f4f6;
  color: #6b7280;
}

/* Detail */
.detail-cell {
  max-width: 320px;
}

.detail-text {
  font-size: 12px;
  color: #475569;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* Status Dot */
.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  display: inline-block;
  box-shadow: 0 0 0 2px rgba(0,0,0,0.04);
}

/* ── Empty State ─────────────────────────────── */
.empty-state {
  text-align: center;
  padding: 60px 20px !important;
}

.empty-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.empty-content h3 {
  font-size: 16px;
  font-weight: 600;
  color: #6b7280;
  margin: 0;
}

.empty-content p {
  font-size: 13px;
  color: #9ca3af;
  margin: 0;
  max-width: 360px;
}

/* ── Table Footer / Pagination ───────────────── */
.table-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 20px;
  border-top: 1px solid #edf0f4;
  background: #fafbfc;
}

.showing-info {
  font-size: 12px;
  color: #64748b;
}

.pagination-controls {
  display: flex;
  align-items: center;
  gap: 4px;
}

.page-btn {
  width: 32px;
  height: 32px;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  background: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  color: #64748b;
  font-size: 12px;
  font-weight: 600;
  transition: all 0.15s;
}

.page-btn:hover:not(:disabled) {
  border-color: #0152cc;
  color: #0152cc;
  background: #f0f4fc;
}

.page-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.page-btn.page-num.active {
  background: #0152cc;
  color: #fff;
  border-color: #0152cc;
}

.page-ellipsis {
  padding: 0 2px;
  color: #94a3b8;
  font-size: 12px;
}

/* ── Bottom Row: Insights ────────────────────── */
.bottom-row {
  display: grid;
  grid-template-columns: 1fr 1.2fr;
  gap: 24px;
}

.insight-card {
  background: #fff;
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

.card-title {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}

/* Breakdown List */
.breakdown-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.breakdown-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 0;
  border-bottom: 1px solid #f1f5f9;
}

.breakdown-item:last-child {
  border-bottom: none;
}

.breakdown-left {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
  color: #475569;
  font-weight: 500;
}

.breakdown-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}

.breakdown-right {
  font-size: 13px;
  font-weight: 700;
  color: #1e293b;
}

/* Timeline */
.timeline-list {
  display: flex;
  flex-direction: column;
}

.timeline-item {
  display: flex;
  gap: 14px;
  padding-bottom: 20px;
  position: relative;
}

.timeline-item:last-child {
  padding-bottom: 0;
}

.timeline-item:last-child .timeline-line {
  display: none;
}

.timeline-marker {
  display: flex;
  flex-direction: column;
  align-items: center;
  flex-shrink: 0;
  width: 12px;
}

.timeline-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  z-index: 1;
  border: 2px solid #fff;
  box-shadow: 0 0 0 2px rgba(0,0,0,0.04);
}

.timeline-line {
  width: 2px;
  flex: 1;
  background: #e2e8f0;
  margin-top: 4px;
}

.timeline-content {
  flex: 1;
  min-width: 0;
}

.timeline-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}

.timeline-user {
  font-size: 13px;
  font-weight: 600;
  color: #1e293b;
}

.timeline-action {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 4px;
  background: #f1f5f9;
}

.timeline-desc {
  font-size: 12px;
  color: #64748b;
  margin: 0 0 4px;
  line-height: 1.4;
}

.timeline-time {
  font-size: 11px;
  color: #94a3b8;
}

/* ── Responsive Column Widths ────────────────── */
.col-timestamp { width: 130px; }
.col-user { width: 180px; }
.col-action { width: 110px; }
.col-resource { width: 160px; }
.col-detail { width: auto; }
.col-status { width: 50px; }
</style>