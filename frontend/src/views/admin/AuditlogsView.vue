<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import DashboardLayout from '../../components/DashboardLayout.vue'
import Breadcrumbs from '../../components/common/Breadcrumbs.vue'
import { supabase } from '../../lib/supabase'

// ── State ────────────────────────────────────────────────────────────
const allLogs = ref([])
const totalRows = ref(0)
const loading = ref(false)
const isRefreshing = ref(false)
const selectedLog = ref(null)
const relatedVersion = ref(null)
const uploaderName = ref('—')
const oldUploaderName = ref('—')
const userMap = ref({})

async function handleRefresh() {
  isRefreshing.value = true
  await fetchStatsCounts()
  await fetchAuditLogs()
  setTimeout(() => {
    isRefreshing.value = false
  }, 400)
}

const statsCounts = ref({
  total: 0,
  creations: 0,
  updates: 0,
  deletions: 0,
  logins: 0,
  logouts: 0,
})

const assetDetails = computed(() => {
  if (!selectedLog.value) return null
  
  const log = selectedLog.value
  const isUpdate = log.action === 'UPDATE'
  const isDelete = log.action === 'DELETE'
  
  const getVal = (payload, field) => {
    if (!payload) return null
    return payload[field]
  }

  const formatVersion = (ver) => {
    if (ver === undefined || ver === null) return null
    return `v${ver}`
  }

  const formatSizeVal = (size) => {
    return formatFileSize(size)
  }

  const formatTypeVal = (type) => {
    return formatFileType(type)
  }

  if (isUpdate) {
    return {
      assetName: {
        before: getVal(log.old_data, 'asset_name') || log.resource || '—',
        after: getVal(log.new_data, 'asset_name') || log.resource || '—'
      },
      fileName: {
        before: getVal(log.old_data, 'file_name') || '—',
        after: getVal(log.new_data, 'file_name') || '—'
      },
      version: {
        before: formatVersion(getVal(log.old_data, 'current_version') || getVal(log.old_data, 'version_number')) || '—',
        after: formatVersion(getVal(log.new_data, 'current_version') || getVal(log.new_data, 'version_number')) || '—'
      },
      fileType: {
        before: formatTypeVal(getVal(log.old_data, 'file_type')),
        after: formatTypeVal(getVal(log.new_data, 'file_type'))
      },
      fileSize: {
        before: formatSizeVal(getVal(log.old_data, 'file_size')),
        after: formatSizeVal(getVal(log.new_data, 'file_size'))
      }
    }
  } else if (isDelete) {
    const data = log.old_data || {}
    return {
      assetName: getVal(data, 'asset_name') || log.resource || '—',
      fileName: getVal(data, 'file_name') || '—',
      version: formatVersion(getVal(data, 'current_version') || getVal(data, 'version_number')) || '—',
      fileType: formatTypeVal(getVal(data, 'file_type')),
      fileSize: formatSizeVal(getVal(data, 'file_size'))
    }
  } else {
    // CREATE or UPLOAD
    const data = log.new_data || {}
    return {
      assetName: getVal(data, 'asset_name') || log.resource || '—',
      fileName: getVal(data, 'file_name') || '—',
      version: formatVersion(getVal(data, 'current_version') || getVal(data, 'version_number')) || '—',
      fileType: formatTypeVal(getVal(data, 'file_type')),
      fileSize: formatSizeVal(getVal(data, 'file_size'))
    }
  }
})

// ── Filters ────────────────────────────────────────────────────────
const searchQuery = ref('')
const actionFilter = ref('all')
const dateRange = ref('7d')
const currentPage = ref(1)
const rowsPerPage = ref(10)

async function fetchUsers() {
  try {
    const { data } = await supabase
      .from('users')
      .select('user_id, name')
    if (data) {
      const map = {}
      data.forEach(u => {
        map[u.user_id] = u.name
      })
      userMap.value = map
    }
  } catch (err) {
    console.error('Error fetching users map:', err)
  }
}

// ── Fetch Audit Logs from Database (Server-side paginated & filtered) ──
async function fetchAuditLogs() {
  loading.value = true
  try {
    // 1. Base Query for count
    let queryCount = supabase
      .from('audit_logs')
      .select('*', { count: 'exact', head: true })

    // 2. Base Query for select records
    let queryFetch = supabase
      .from('audit_logs')
      .select(`
        *,
        actor:user_id (
          name
        )
      `)

    // Action filter
    if (actionFilter.value !== 'all') {
      if (actionFilter.value === 'CREATE') {
        queryCount = queryCount.in('action', ['CREATE', 'UPLOAD'])
        queryFetch = queryFetch.in('action', ['CREATE', 'UPLOAD'])
      } else if (actionFilter.value === 'UPDATE') {
        queryCount = queryCount.in('action', ['UPDATE', 'APPROVE', 'REJECT'])
        queryFetch = queryFetch.in('action', ['UPDATE', 'APPROVE', 'REJECT'])
      } else {
        queryCount = queryCount.eq('action', actionFilter.value)
        queryFetch = queryFetch.eq('action', actionFilter.value)
      }
    }

    // Date range filter
    if (dateRange.value !== 'all') {
      const now = new Date()
      const ranges = { '24h': 1, '7d': 7, '30d': 30, '90d': 90 }
      const days = ranges[dateRange.value] || 7
      const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
      queryCount = queryCount.gte('created_at', cutoff.toISOString())
      queryFetch = queryFetch.gte('created_at', cutoff.toISOString())
    }

    // Search query filter (or matching user_name, resource_name, or description)
    if (searchQuery.value.trim()) {
      const q = `%${searchQuery.value.trim()}%`
      const orFilter = `user_name.ilike.${q},resource_name.ilike.${q},description.ilike.${q}`
      queryCount = queryCount.or(orFilter)
      queryFetch = queryFetch.or(orFilter)
    }

    // Perform count query
    const { count, error: countError } = await queryCount
    if (countError) throw countError
    totalRows.value = count || 0

    // Perform query range for pagination
    const from = (currentPage.value - 1) * rowsPerPage.value
    const to = from + rowsPerPage.value - 1

    queryFetch = queryFetch
      .order('created_at', { ascending: false })
      .range(from, to)

    const { data, error } = await queryFetch
    if (error) throw error

    allLogs.value = (data || [])
      .map(log => {
        const payload = log.new_data || log.old_data
        const realUserId = payload?.uploaded_by || payload?.comment_by || payload?.user_id || log.user_id
        const actorName = log.user_name || userMap.value[realUserId] || log.actor?.name || 'System'
        const normAction = log.action ? log.action.toUpperCase() : ''
        
        // Map human-friendly action labels
        const actionLabelMap = {
          CREATE: log.table_name === 'asset_versions' ? 'Uploaded Version' : 'Created',
          UPDATE: 'Updated',
          DELETE: 'Deleted',
          LOGIN: 'Logged In',
          LOGOUT: 'Logged Out',
          APPROVE: 'Approved',
          REJECT: 'Rejected',
          UPLOAD: 'Uploaded',
          COMMENT: 'Commented'
        }
        
        return {
          id: log.audit_id,
          timestamp: log.created_at,
          recordId: log.record_id,
          user: {
            name: actorName,
            initials: getInitials(actorName),
            role: log.user_role
          },
          action: normAction,
          actionLabel: actionLabelMap[normAction] || normAction,
          resource: log.resource_name || log.table_name,
          resourceType: log.table_name || 'system',
          detail: log.description || '',
          description: log.description || '',
          tableName: log.table_name,
          ip: '—',
          new_data: log.new_data,
          old_data: log.old_data
        }
      })
  } catch (err) {
    console.error('fetchAuditLogs error', err)
    allLogs.value = []
    totalRows.value = 0
  } finally {
    loading.value = false
  }
}

async function fetchStatsCounts() {
  try {
    const [
      { count: total },
      { count: creations },
      { count: updates },
      { count: deletions },
      { count: logins },
      { count: logouts }
    ] = await Promise.all([
      supabase.from('audit_logs').select('*', { count: 'exact', head: true }),
      supabase.from('audit_logs').select('*', { count: 'exact', head: true }).in('action', ['CREATE', 'UPLOAD']),
      supabase.from('audit_logs').select('*', { count: 'exact', head: true }).in('action', ['UPDATE', 'APPROVE', 'REJECT']),
      supabase.from('audit_logs').select('*', { count: 'exact', head: true }).eq('action', 'DELETE'),
      supabase.from('audit_logs').select('*', { count: 'exact', head: true }).eq('action', 'LOGIN'),
      supabase.from('audit_logs').select('*', { count: 'exact', head: true }).eq('action', 'LOGOUT'),
    ])
    statsCounts.value = {
      total: total || 0,
      creations: creations || 0,
      updates: updates || 0,
      deletions: deletions || 0,
      logins: logins || 0,
      logouts: logouts || 0
    }
  } catch (err) {
    console.error('Error fetching stats counts:', err)
  }
}

// ── Watchers ───────────────────────────────────────────────────────
watch([actionFilter, dateRange, searchQuery], () => {
  currentPage.value = 1
  fetchAuditLogs()
})

watch(currentPage, () => {
  fetchAuditLogs()
})

// ── Computed ───────────────────────────────────────────────────────
const actionOptions = [
  { value: 'all', label: 'All Actions' },
  { value: 'CREATE', label: 'Creations & Uploads' },
  { value: 'UPDATE', label: 'Updates & Reviews' },
  { value: 'DELETE', label: 'Deletions' },
  { value: 'COMMENT', label: 'Comments' },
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

const totalPages = computed(() => Math.max(1, Math.ceil(totalRows.value / rowsPerPage.value)))

const paginatedLogs = computed(() => allLogs.value)

const showingInfo = computed(() => {
  const total = totalRows.value
  if (total === 0) return 'No events found'
  const start = (currentPage.value - 1) * rowsPerPage.value + 1
  const end = Math.min(currentPage.value * rowsPerPage.value, total)
  return `Showing ${start}-${end} of ${total} events`
})

const statsCards = computed(() => [
  { label: 'Total Events', value: statsCounts.value.total.toLocaleString(), icon: 'events', bg: '#eef2ff', color: '#4f46e5' },
  { label: 'Creations', value: statsCounts.value.creations.toLocaleString(), icon: 'create', bg: '#f0fdf4', color: '#16a34a' },
  { label: 'Updates', value: statsCounts.value.updates.toLocaleString(), icon: 'update', bg: '#ecfeff', color: '#0891b2' },
  { label: 'Deletions', value: statsCounts.value.deletions.toLocaleString(), icon: 'delete', bg: '#fef2f2', color: '#ef4444' },
  { label: 'Logins', value: statsCounts.value.logins.toLocaleString(), icon: 'login', bg: '#f0fdf4', color: '#22c55e' },
  { label: 'Logouts', value: statsCounts.value.logouts.toLocaleString(), icon: 'logout', bg: '#f3f4f6', color: '#6b7280' },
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

function formatTableTimestamp(ts) {
  if (!ts) return '—'
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ts
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const date = String(d.getDate()).padStart(2, '0')
  const hours = String(d.getHours()).padStart(2, '0')
  const minutes = String(d.getMinutes()).padStart(2, '0')
  return `${year}-${month}-${date} ${hours}:${minutes}`
}

function formatDialogTimestamp(ts) {
  if (!ts) return '—'
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ts
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const date = String(d.getDate()).padStart(2, '0')
  const hours = String(d.getHours()).padStart(2, '0')
  const minutes = String(d.getMinutes()).padStart(2, '0')
  const seconds = String(d.getSeconds()).padStart(2, '0')
  return `${year}-${month}-${date} ${hours}:${minutes}:${seconds}`
}

async function openDetails(log) {
  selectedLog.value = log
  relatedVersion.value = null
  uploaderName.value = '—'
  oldUploaderName.value = '—'

  const newUploaderId = log.new_data?.uploaded_by || log.new_data?.comment_by || log.new_data?.user_id
  if (newUploaderId) {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('name')
        .eq('user_id', newUploaderId)
        .single()
      if (!error && data) {
        uploaderName.value = data.name
      }
    } catch (err) {
      console.error('Error fetching new uploader:', err)
    }
  } else {
    uploaderName.value = log.user.name || 'System'
  }

  const oldUploaderId = log.old_data?.uploaded_by || log.old_data?.comment_by || log.old_data?.user_id
  if (oldUploaderId) {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('name')
        .eq('user_id', oldUploaderId)
        .single()
      if (!error && data) {
        oldUploaderName.value = data.name
      }
    } catch (err) {
      console.error('Error fetching old uploader:', err)
    }
  } else {
    oldUploaderName.value = log.user.name || 'System'
  }

  if (log.tableName === 'assets' && log.recordId) {
    try {
      const { data, error } = await supabase
        .from('asset_versions')
        .select('*, users!asset_versions_uploaded_by_fkey(name)')
        .eq('asset_id', log.recordId)
        .order('version_number', { ascending: false })
      if (!error && data && data.length > 0) {
        relatedVersion.value = data[0]
      }
    } catch (err) {
      console.error('Error fetching asset version:', err)
    }
  }
}

function closeDetails() {
  selectedLog.value = null
  relatedVersion.value = null
  uploaderName.value = '—'
  oldUploaderName.value = '—'
}

function formatFileSize(bytes) {
  if (bytes === undefined || bytes === null) return '—'
  if (bytes === 0) return '0 Bytes'
  const k = 1024
  const sizes = ['Bytes', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

function formatFileType(type) {
  if (!type) return '—'
  if (type.includes('/')) {
    const parts = type.split('/')
    return parts[1].toUpperCase()
  }
  return type.toUpperCase()
}

function getPreviousValues(log) {
  if (log.action !== 'UPDATE') return null
  return log.old_data || null
}

function getNewValues(log) {
  if (!['CREATE', 'UPDATE', 'UPLOAD'].includes(log.action)) return null
  return log.new_data || null
}

function formatValues(val) {
  if (!val) return '—'
  return JSON.stringify(val, null, 2)
}

function getActionBadge(action, tableName = '') {
  if (action === 'CREATE' && tableName === 'asset_versions') {
    return { bg: '#eff6ff', text: '#2563eb' }
  }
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

// ── 14-Day (2 Weeks) Auto-Retention Cleanup ─────────────────────────
const isCleaning = ref(false)
const cleanNotice = ref(null)

async function runAutoRetentionCleanup() {
  try {
    const twoWeeksAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString()
    
    // 1. Direct table cleanup (avoids 404 if RPC function has not been migrated yet)
    const { error: delError } = await supabase
      .from('audit_logs')
      .delete()
      .lt('created_at', twoWeeksAgo)

    if (delError) {
      // 2. Fallback to RPC if RLS requires security definer function
      await supabase.rpc('cleanup_old_audit_logs', { days_retention: 14 })
    }
  } catch (err) {
    // quiet notice
  }
}

async function handleManualClean() {
  const ok = confirm('All audit logs older than 2 weeks (14 days) will be cleared. Continue?')
  if (!ok) return
  isCleaning.value = true
  cleanNotice.value = null
  try {
    const twoWeeksAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString()
    
    const { error } = await supabase
      .from('audit_logs')
      .delete()
      .lt('created_at', twoWeeksAgo)

    if (error) throw error
    cleanNotice.value = '✓ All audit logs older than 2 weeks have been cleared.'
    await fetchStatsCounts()
    await fetchAuditLogs()
  } catch (err) {
    cleanNotice.value = `Cleanup failed: ${err.message}`
  } finally {
    isCleaning.value = false
    setTimeout(() => {
      cleanNotice.value = null
    }, 4000)
  }
}

// ── Mounted ────────────────────────────────────────────────────────
let realtimeSubscription = null

onMounted(async () => {
  // Execute auto-retention cleanup (2 weeks / 14 days)
  await runAutoRetentionCleanup()
  await fetchUsers()
  await fetchStatsCounts()
  await fetchAuditLogs()

  realtimeSubscription = supabase
    .channel('audit-logs-changes')
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'audit_logs' },
      async () => {
        await fetchStatsCounts()
        await fetchAuditLogs()
      }
    )
    .subscribe()
})

onBeforeUnmount(() => {
  if (realtimeSubscription) {
    supabase.removeChannel(realtimeSubscription)
  }
})
</script>

<template>
  <DashboardLayout>
    <div class="audit-page">
      <!-- Breadcrumb Navigation -->
      <Breadcrumbs
        :items="[
          { label: 'Admin', to: '/admin/dashboard' },
          { label: 'Audit Logs' },
        ]"
      />

      <!-- 1. Executive Hero Header Card -->
      <div class="hero-header-card">
        <div class="hero-text-wrap">
          <div class="hero-badge">
            <span class="pulse-dot"></span>
            System Governance & Compliance Ledger
          </div>
          <div class="hero-title-row">
            <h1 class="hero-main-title">Audit Logs</h1>
            <span class="assets-count-chip">{{ totalRows }} recorded events</span>
          </div>
          <p class="hero-subtitle">
            Track every action, state transition, and security event across your creative ecosystem in real-time. Automated 14-day retention cycle.
          </p>
        </div>

        <div class="hero-actions">
          <div class="retention-pill" title="Audit logs older than 14 days are automatically cleared">
            <span class="retention-dot"></span>
            <span>14-Day Auto Retention</span>
          </div>
          <button class="btn-clean-logs" :disabled="isCleaning" @click="handleManualClean" title="Clean up logs older than 14 days now">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="3 6 5 6 21 6"/>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
            </svg>
            <span>{{ isCleaning ? 'Cleaning...' : 'Prune Old Logs' }}</span>
          </button>
          <button class="btn-refresh-logs" :disabled="isRefreshing" @click="handleRefresh" title="Refresh logs from database">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" :class="{ spin: isRefreshing }">
              <path d="M23 4v6h-6M1 20v-6h6"/>
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
            </svg>
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <!-- Clean Notice Toast -->
      <div v-if="cleanNotice" class="clean-toast-notice">
        {{ cleanNotice }}
      </div>

      <!-- ═══ Stats Row ═══ -->
      <div class="stats-row">
        <div v-for="card in statsCards" :key="card.label" class="stat-card">
          <div class="stat-icon" :style="{ background: card.bg, color: card.color }">
            <svg v-if="card.icon === 'events'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
            </svg>
            <svg v-else-if="card.icon === 'create'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
              <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
            <svg v-else-if="card.icon === 'update'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
            </svg>
            <svg v-else-if="card.icon === 'delete'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
            </svg>
            <svg v-else-if="card.icon === 'login'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/>
            </svg>
            <svg v-else viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>
            </svg>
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
            </tr>
          </thead>
          <tbody>
            <tr v-for="log in paginatedLogs" :key="log.id" class="log-row">
              <!-- Timestamp -->
              <td class="timestamp-cell">
                <div class="timestamp-primary">{{ formatTableTimestamp(log.timestamp) }}</div>
              </td>

              <!-- User -->
              <td>
                <div class="user-cell">
                  <div class="user-avatar" :style="{ background: getActionBadge(log.action, log.tableName).text + '18' }">
                    <span :style="{ color: getActionBadge(log.action, log.tableName).text }">{{ log.user.initials }}</span>
                  </div>
                  <div class="user-info">
                    <span class="user-name">{{ log.user.name }}</span>
                    <span v-if="log.user.name !== 'System' && log.user.role" class="user-role">{{ log.user.role }}</span>
                  </div>
                </div>
              </td>

              <!-- Action -->
              <td>
                <span
                  class="action-badge"
                  :style="{ background: getActionBadge(log.action, log.tableName).bg, color: getActionBadge(log.action, log.tableName).text }"
                >
                  <span class="action-dot" :style="{ background: getActionBadge(log.action, log.tableName).text }"></span>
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
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px;">
                  <span class="detail-text" :title="log.detail">{{ log.detail }}</span>
                  <button class="view-details-btn" style="flex-shrink: 0;" @click="openDetails(log)">
                    View Data
                  </button>
                </div>
              </td>
            </tr>

            <!-- Empty State -->
            <tr v-if="paginatedLogs.length === 0">
              <td colspan="5" class="empty-state">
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
              <div class="breakdown-right">{{ statsCounts.creations }}</div>
            </div>
            <div class="breakdown-item">
              <div class="breakdown-left">
                <span class="breakdown-dot" style="background: #0891b2"></span>
                <span>Updates</span>
              </div>
              <div class="breakdown-right">{{ statsCounts.updates }}</div>
            </div>
            <div class="breakdown-item">
              <div class="breakdown-left">
                <span class="breakdown-dot" style="background: #dc2626"></span>
                <span>Deletions</span>
              </div>
              <div class="breakdown-right">{{ statsCounts.deletions }}</div>
            </div>
            <div class="breakdown-item">
              <div class="breakdown-left">
                <span class="breakdown-dot" style="background: #22c55e"></span>
                <span>Logins</span>
              </div>
              <div class="breakdown-right">{{ statsCounts.logins }}</div>
            </div>
            <div class="breakdown-item">
              <div class="breakdown-left">
                <span class="breakdown-dot" style="background: #6b7280"></span>
                <span>Logouts</span>
              </div>
              <div class="breakdown-right">{{ statsCounts.logouts }}</div>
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
                <div class="timeline-dot"></div>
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

      <!-- ═══ Audit Log Details Dialog ═══ -->
      <div v-if="selectedLog" class="modal-overlay" @click.self="closeDetails">
        <div class="modal-card">
          <div class="modal-header">
            <div class="modal-header-left">
              <div class="modal-icon" :style="{ background: getActionBadge(selectedLog.action).bg, color: getActionBadge(selectedLog.action).text }">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                  <path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>
                </svg>
              </div>
              <div>
                <h2 class="modal-title">Audit Log Details</h2>
                <p class="modal-subtitle">Event ID: {{ selectedLog.id }}</p>
              </div>
            </div>
            <button class="modal-close-btn" @click="closeDetails">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M18 6L6 18M6 6l12 12"/>
              </svg>
            </button>
          </div>

          <div class="modal-body">
            <!-- Asset-Specific Layout (CREATE / DELETE) -->
            <div v-if="(selectedLog.tableName === 'assets' || selectedLog.tableName === 'asset_versions') && selectedLog.action !== 'UPDATE'" class="details-grid">
              <div class="detail-item">
                <span class="detail-label">Asset Name</span>
                <span class="detail-value bold">{{ assetDetails.assetName }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">File Name</span>
                <span class="detail-value bold">{{ assetDetails.fileName }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Version Number</span>
                <span class="detail-value code-font">{{ assetDetails.version }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">File Type</span>
                <span class="detail-value">{{ assetDetails.fileType }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">File Size</span>
                <span class="detail-value">{{ assetDetails.fileSize }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Uploaded By</span>
                <span class="detail-value bold">{{ selectedLog.action === 'DELETE' ? oldUploaderName : uploaderName }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Action</span>
                <span class="detail-value">
                  <span class="action-badge" :style="{ background: getActionBadge(selectedLog.action).bg, color: getActionBadge(selectedLog.action).text }">
                    <span class="action-dot" :style="{ background: getActionBadge(selectedLog.action).text }"></span>
                    {{ selectedLog.actionLabel }}
                  </span>
                </span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Timestamp</span>
                <span class="detail-value">{{ formatDialogTimestamp(selectedLog.timestamp) }}</span>
              </div>
            </div>

            <!-- Asset-Specific Layout (UPDATE) -->
            <div v-else-if="(selectedLog.tableName === 'assets' || selectedLog.tableName === 'asset_versions') && selectedLog.action === 'UPDATE'" class="details-grid">
              <div class="detail-item full-width update-row">
                <div class="detail-col">
                  <span class="detail-label">Asset Name</span>
                  <div class="update-compare">
                    <div class="compare-before"><span class="badge-label">Before:</span> {{ assetDetails.assetName.before }}</div>
                    <div class="compare-after"><span class="badge-label">After:</span> {{ assetDetails.assetName.after }}</div>
                  </div>
                </div>
              </div>
              
              <div class="detail-item full-width update-row">
                <div class="detail-col">
                  <span class="detail-label">File Name</span>
                  <div class="update-compare">
                    <div class="compare-before"><span class="badge-label">Before:</span> {{ assetDetails.fileName.before }}</div>
                    <div class="compare-after"><span class="badge-label">After:</span> {{ assetDetails.fileName.after }}</div>
                  </div>
                </div>
              </div>

              <div class="detail-item full-width update-row">
                <div class="detail-col">
                  <span class="detail-label">Version Number</span>
                  <div class="update-compare">
                    <div class="compare-before"><span class="badge-label">Before:</span> {{ assetDetails.version.before }}</div>
                    <div class="compare-after"><span class="badge-label">After:</span> {{ assetDetails.version.after }}</div>
                  </div>
                </div>
              </div>

              <div class="detail-item full-width update-row">
                <div class="detail-col">
                  <span class="detail-label">File Type</span>
                  <div class="update-compare">
                    <div class="compare-before"><span class="badge-label">Before:</span> {{ assetDetails.fileType.before }}</div>
                    <div class="compare-after"><span class="badge-label">After:</span> {{ assetDetails.fileType.after }}</div>
                  </div>
                </div>
              </div>

              <div class="detail-item full-width update-row">
                <div class="detail-col">
                  <span class="detail-label">File Size</span>
                  <div class="update-compare">
                    <div class="compare-before"><span class="badge-label">Before:</span> {{ assetDetails.fileSize.before }}</div>
                    <div class="compare-after"><span class="badge-label">After:</span> {{ assetDetails.fileSize.after }}</div>
                  </div>
                </div>
              </div>

              <div class="detail-item full-width update-row">
                <div class="detail-col">
                  <span class="detail-label">Uploaded By</span>
                  <div class="update-compare">
                    <div class="compare-before"><span class="badge-label">Before:</span> {{ oldUploaderName }}</div>
                    <div class="compare-after"><span class="badge-label">After:</span> {{ uploaderName }}</div>
                  </div>
                </div>
              </div>

              <div class="detail-item">
                <span class="detail-label">Action</span>
                <span class="detail-value">
                  <span class="action-badge" :style="{ background: getActionBadge(selectedLog.action).bg, color: getActionBadge(selectedLog.action).text }">
                    <span class="action-dot" :style="{ background: getActionBadge(selectedLog.action).text }"></span>
                    {{ selectedLog.actionLabel }}
                  </span>
                </span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Timestamp</span>
                <span class="detail-value">{{ formatDialogTimestamp(selectedLog.timestamp) }}</span>
              </div>
            </div>

            <!-- General/Fallback Layout -->
            <div v-else class="details-grid">
              <div class="detail-item">
                <span class="detail-label">Resource</span>
                <span class="detail-value bold">{{ selectedLog.resource }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Action</span>
                <span class="detail-value">
                  <span class="action-badge" :style="{ background: getActionBadge(selectedLog.action).bg, color: getActionBadge(selectedLog.action).text }">
                    <span class="action-dot" :style="{ background: getActionBadge(selectedLog.action).text }"></span>
                    {{ selectedLog.actionLabel }}
                  </span>
                </span>
              </div>
              <div class="detail-item">
                <span class="detail-label">User</span>
                <span class="detail-value bold">{{ uploaderName }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Role</span>
                <span class="detail-value">{{ uploaderName === 'System' ? '—' : (selectedLog.user.role || '—') }}</span>
              </div>
              <div class="detail-item full-width">
                <span class="detail-label">Timestamp</span>
                <span class="detail-value">{{ formatDialogTimestamp(selectedLog.timestamp) }}</span>
              </div>
              <div class="detail-item full-width">
                <span class="detail-label">Description</span>
                <span class="detail-value desc-text">{{ selectedLog.description || '—' }}</span>
              </div>
              <div v-if="selectedLog.tableName" class="detail-item full-width">
                <span class="detail-label">Table Name</span>
                <span class="detail-value code-font">{{ selectedLog.tableName }}</span>
              </div>

              <!-- Previous Values (for UPDATE actions) -->
              <div v-if="selectedLog.action === 'UPDATE'" class="detail-item full-width values-section">
                <span class="detail-label">Before</span>
                <div class="values-box old-values">
                  <pre>{{ formatValues(getPreviousValues(selectedLog)) }}</pre>
                </div>
              </div>

              <!-- New Values (for CREATE/UPDATE actions) -->
              <div v-if="['CREATE', 'UPDATE', 'UPLOAD'].includes(selectedLog.action)" class="detail-item full-width values-section">
                <span class="detail-label">After</span>
                <div class="values-box new-values">
                  <pre>{{ formatValues(getNewValues(selectedLog)) }}</pre>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </DashboardLayout>
</template>
\n\n<style scoped>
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

/* ── 1. Executive Hero Header Card ─────────────────────────── */
.hero-header-card {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 16px;
  padding: 24px 28px;
  margin-bottom: 24px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.03);
  gap: 20px;
  flex-wrap: wrap;
}

.hero-badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 4px 12px;
  background: #eff6ff;
  border-radius: 9999px;
  font-size: 11px;
  font-weight: 700;
  color: #0152cc;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 8px;
}

.pulse-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #0152cc;
  box-shadow: 0 0 0 0 rgba(1, 82, 204, 0.7);
  animation: pulseRing 1.8s infinite;
}

@keyframes pulseRing {
  0% { box-shadow: 0 0 0 0 rgba(1, 82, 204, 0.6); }
  70% { box-shadow: 0 0 0 8px rgba(1, 82, 204, 0); }
  100% { box-shadow: 0 0 0 0 rgba(1, 82, 204, 0); }
}

.hero-title-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.hero-main-title {
  font-size: 24px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.3px;
}

.assets-count-chip {
  font-size: 12px;
  font-weight: 700;
  color: #0152cc;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  padding: 3px 10px;
  border-radius: 9999px;
}

.hero-subtitle {
  font-size: 13px;
  color: #64748b;
  margin: 6px 0 0;
  max-width: 680px;
  line-height: 1.5;
}

.hero-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.retention-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #f8fafc;
  color: #475569;
  border: 1px solid #e2e8f0;
  font-size: 11.5px;
  font-weight: 700;
  padding: 6px 12px;
  border-radius: 10px;
}

.retention-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #10b981;
}

.btn-clean-logs {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border-radius: 10px;
  border: 1px solid #fee2e2;
  background: #fef2f2;
  color: #dc2626;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.2s ease;
}

.btn-clean-logs:hover:not(:disabled) {
  background: #fee2e2;
  color: #b91c1c;
  transform: translateY(-1px);
}

.btn-clean-logs:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.btn-refresh-logs {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #475569;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.2s ease;
}

.btn-refresh-logs:hover:not(:disabled) {
  background: #f8fafc;
  color: #0152cc;
  border-color: #cbd5e1;
  transform: translateY(-1px);
}

.btn-refresh-logs .spin {
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.clean-toast-notice {
  background: #ecfdf5;
  border: 1px solid #a7f3d0;
  color: #065f46;
  padding: 10px 16px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 700;
  margin-bottom: 20px;
}

/* ── Stats Row ───────────────────────────────── */
.stats-row {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 14px;
  margin-bottom: 24px;
}

@media (max-width: 1200px) {
  .stats-row {
    grid-template-columns: repeat(3, 1fr);
  }
}

@media (max-width: 640px) {
  .stats-row {
    grid-template-columns: repeat(2, 1fr);
  }
}

.stat-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px 18px;
  border-radius: 14px;
  background: #fff;
  border: 1px solid #eef2f6;
  transition: all 0.2s ease;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.02);
}

.stat-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.05);
  border-color: #e2e8f0;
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

/* ── View Details Button ── */
.view-details-btn {
  background: none;
  border: none;
  color: #0152cc;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  padding: 6px 12px;
  border-radius: 6px;
  transition: all 0.2s;
  display: inline-flex;
  align-items: center;
  font-family: inherit;
}

.view-details-btn:hover {
  background-color: #f0f4fc;
  color: #003e9c;
  text-decoration: none;
}

/* ── Modal Dialog Overlay ── */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.45);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  animation: fadeIn 0.2s ease;
}

@keyframes fadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes slideUp {
  from { opacity: 0; transform: translateY(16px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

.modal-card {
  background: white;
  border-radius: 16px;
  width: 540px;
  max-width: 90vw;
  max-height: 85vh;
  overflow-y: auto;
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04), 0 0 0 1px rgba(0, 0, 0, 0.05);
  animation: slideUp 0.25s cubic-bezier(0.16, 1, 0.3, 1);
  display: flex;
  flex-direction: column;
}

/* Modal Header */
.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 24px;
  border-bottom: 1px solid #f1f5f9;
}

.modal-header-left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.modal-icon {
  width: 36px;
  height: 36px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.modal-title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: #0f172a;
}

.modal-subtitle {
  margin: 2px 0 0;
  font-size: 11px;
  color: #64748b;
  font-family: monospace;
}

.modal-close-btn {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: none;
  background: #f1f5f9;
  color: #64748b;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s;
}

.modal-close-btn:hover {
  background: #e2e8f0;
  color: #0f172a;
}

/* Modal Body */
.modal-body {
  padding: 24px;
  overflow-y: auto;
}

/* Details Grid */
.details-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.detail-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.detail-item.full-width {
  grid-column: span 2;
}

.detail-label {
  font-size: 11px;
  font-weight: 700;
  color: #94a3b8;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.detail-value {
  font-size: 13px;
  color: #334155;
  font-weight: 500;
  word-break: break-word;
}

.detail-value.bold {
  font-weight: 600;
  color: #0f172a;
}

.detail-value.desc-text {
  font-size: 13px;
  line-height: 1.5;
  color: #334155;
}

.detail-value.code-font {
  font-family: monospace;
  background: #f1f5f9;
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 11px;
  display: inline-block;
  width: fit-content;
}

/* Values section */
.values-section {
  margin-top: 8px;
}

.values-box {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 12px;
  margin-top: 4px;
  overflow-x: auto;
  max-height: 180px;
}

.values-box pre {
  margin: 0;
  font-family: 'Consolas', 'Monaco', monospace;
  font-size: 11px;
  color: #334155;
  line-height: 1.4;
}

/* Compare styling for update rows */
.update-row {
  border-bottom: 1px solid #f1f5f9;
  padding-bottom: 12px;
  margin-bottom: 8px;
}
.update-row:last-child {
  border-bottom: none;
  padding-bottom: 0;
  margin-bottom: 0;
}
.update-compare {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 6px;
  background: #f8fafc;
  padding: 8px 12px;
  border-radius: 6px;
  border-left: 3px solid #6366f1;
}
.compare-before {
  color: #ef4444;
  font-size: 12px;
  font-family: 'Consolas', 'Monaco', monospace;
}
.compare-after {
  color: #10b981;
  font-size: 12px;
  font-weight: 600;
  font-family: 'Consolas', 'Monaco', monospace;
}
.badge-label {
  font-size: 9px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  opacity: 0.7;
  margin-right: 4px;
  background: #f1f5f9;
  padding: 1px 4px;
  border-radius: 3px;
  color: #475569;
}
</style>
