<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { supabase } from '../lib/supabase'

const router = useRouter()
const auth = useAuthStore()

const notifications = ref([])
const loading = ref(true)
const activeFilter = ref('all')

const filters = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'project_assigned', label: 'Assignments' },
  { key: 'comment_added', label: 'Comments' },
  { key: 'revision_requested', label: 'Revisions' },
]

const filteredNotifications = computed(() => {
  if (activeFilter.value === 'all') return notifications.value
  if (activeFilter.value === 'unread') return notifications.value.filter(n => !n.is_read)
  return notifications.value.filter(n => n.type === activeFilter.value)
})

const unreadCount = computed(() => {
  return notifications.value.filter(n => !n.is_read).length
})

function getNotificationIcon(type) {
  const icons = {
    'asset_uploaded': '📤',
    'asset_updated': '🔄',
    'asset_approved': '✅',
    'asset_rejected': '❌',
    'comment_added': '💬',
    'revision_requested': '📝',
    'project_assigned': '📋',
    'deadline_reminder': '⏰',
  }
  return icons[type] || '🔔'
}

function getTimeAgo(dateStr) {
  if (!dateStr) return ''
  const now = new Date()
  const date = new Date(dateStr)
  const diffMs = now - date
  const mins = Math.floor(diffMs / 60000)
  const hours = Math.floor(diffMs / 3600000)
  const days = Math.floor(diffMs / 86400000)

  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  if (hours < 24) return `${hours}h ago`
  if (days < 7) return `${days}d ago`
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

async function fetchNotifications() {
  loading.value = true
  try {
    const userId = auth.user?.id
    if (!userId) return

    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50)

    if (error) throw error
    notifications.value = data || []
  } catch (err) {
    console.error('fetchNotifications error', err)
  } finally {
    loading.value = false
  }
}

async function markAsRead(notificationId) {
  try {
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('notification_id', notificationId)

    if (error) throw error

    const notif = notifications.value.find(n => n.notification_id === notificationId)
    if (notif) notif.is_read = true
  } catch (err) {
    console.error('markAsRead error', err)
  }
}

async function markAllAsRead() {
  try {
    const userId = auth.user?.id
    const unreadIds = notifications.value.filter(n => !n.is_read).map(n => n.notification_id)
    if (unreadIds.length === 0) return

    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .in('notification_id', unreadIds)

    if (error) throw error

    notifications.value.forEach(n => { n.is_read = true })
  } catch (err) {
    console.error('markAllAsRead error', err)
  }
}

function goToRelated(notif) {
  // Mark as read when clicked
  if (!notif.is_read) markAsRead(notif.notification_id)

  const role = auth.userRole

  // Navigate based on notification type - check asset_id first for comment / asset notifications
  if (notif.asset_id) {
    if (role === 'Designer') {
      router.push({ name: 'designer-asset-detail', params: { assetId: notif.asset_id } })
    } else if (role === 'Creative Lead') {
      router.push({ name: 'creativelead-asset-detail', params: { assetId: notif.asset_id } })
    } else if (role === 'Admin') {
      router.push({ name: 'admin-asset-detail', params: { assetId: notif.asset_id } })
    } else if (role === 'Account Service' || role === 'Service') {
      router.push({ name: 'service-asset-detail', params: { assetId: notif.asset_id } })
    }
  } else if (notif.project_id) {
    // Navigate to the appropriate project view based on user role and pass query parameter
    if (role === 'Designer') {
      router.push({ name: 'designer-projects', query: { projectId: notif.project_id } })
    } else if (role === 'Creative Lead') {
      router.push({ name: 'creativelead-project-detail', params: { projectId: notif.project_id } })
    } else if (role === 'Admin') {
      router.push({ name: 'admin-projects', query: { projectId: notif.project_id } })
    } else if (role === 'Account Service' || role === 'Service') {
      router.push({ name: 'service-approval-projects', query: { projectId: notif.project_id } })
    }
  }
}

// ── 14-Day (2 Weeks) Auto-Retention Cleanup ─────────────────────────
const isCleaning = ref(false)
const cleanNotice = ref(null)

async function runAutoRetentionCleanup() {
  try {
    const twoWeeksAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString()
    
    // 1. Try Supabase RPC cleanup_old_notifications if defined
    const { error: rpcError } = await supabase.rpc('cleanup_old_notifications', { days_retention: 14 })
    if (rpcError) {
      // 2. Direct fallback delete
      await supabase
        .from('notifications')
        .delete()
        .lt('created_at', twoWeeksAgo)
    }
  } catch (err) {
    console.warn('Auto-cleanup notifications notice:', err)
  }
}

async function handleManualClean() {
  const ok = confirm('All notifications older than 2 weeks (14 days) will be cleared. Continue?')
  if (!ok) return
  isCleaning.value = true
  cleanNotice.value = null
  try {
    const twoWeeksAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString()
    
    const { error } = await supabase
      .from('notifications')
      .delete()
      .lt('created_at', twoWeeksAgo)

    if (error) throw error
    cleanNotice.value = '✓ All notifications older than 2 weeks have been cleared.'
    await fetchNotifications()
  } catch (err) {
    cleanNotice.value = `Cleanup failed: ${err.message}`
  } finally {
    isCleaning.value = false
    setTimeout(() => {
      cleanNotice.value = null
    }, 4000)
  }
}

function goBack() {
  router.back()
}

// Real-time subscription for new notifications
let subscription = null

onMounted(async () => {
  // Execute auto-retention cleanup (2 weeks / 14 days)
  await runAutoRetentionCleanup()
  await fetchNotifications()

  // Subscribe to real-time notifications
  const userId = auth.user?.id
  if (userId) {
    subscription = supabase
      .channel('notifications-channel')
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        (payload) => {
          // Add new notification to the top of the list
          notifications.value.unshift(payload.new)
        }
      )
      .subscribe()
  }
})

onBeforeUnmount(() => {
  if (subscription) {
    supabase.removeChannel(subscription)
  }
})
</script>

<template>
  <div class="notifications-page">
    <div class="notifications-container">
      <!-- Header -->
      <div class="page-header">
        <button class="back-btn" @click="goBack">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M19 12H5M12 19l-7-7 7-7"/>
          </svg>
          Back
        </button>
        <div class="header-info">
          <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
            <h1 class="page-title">Notifications</h1>
            <span class="retention-pill" title="Notifications older than 14 days are automatically cleared">
              <span class="retention-dot"></span>
              Auto-clear every 2 weeks (14 days)
            </span>
          </div>
          <span v-if="unreadCount > 0" class="unread-badge">{{ unreadCount }} unread</span>
        </div>
        <div class="header-actions">
          <button
            class="btn-clean-old"
            :disabled="isCleaning"
            @click="handleManualClean"
            title="Clean up notifications older than 14 days"
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="3 6 5 6 21 6"/>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
            </svg>
            <span>{{ isCleaning ? 'Cleaning...' : 'Prune Old' }}</span>
          </button>
          <button v-if="unreadCount > 0" class="mark-all-btn" @click="markAllAsRead">
            Mark all as read
          </button>
        </div>
      </div>

      <!-- Clean Notice Toast -->
      <div v-if="cleanNotice" class="clean-toast-banner">
        {{ cleanNotice }}
      </div>

      <!-- Filter Tabs -->
      <div class="filter-tabs">
        <button
          v-for="f in filters"
          :key="f.key"
          class="filter-tab"
          :class="{ active: activeFilter === f.key }"
          @click="activeFilter = f.key"
        >
          {{ f.label }}
          <span v-if="f.key === 'unread' && unreadCount > 0" class="filter-count">{{ unreadCount }}</span>
        </button>
      </div>

      <!-- Loading -->
      <div v-if="loading" class="loading-state">
        <div class="spinner"></div>
        <p>Loading notifications...</p>
      </div>

      <!-- Empty State -->
      <div v-else-if="filteredNotifications.length === 0" class="empty-state">
        <div class="empty-icon">🔔</div>
        <h3>No notifications</h3>
        <p v-if="activeFilter === 'unread'">You've read all your notifications.</p>
        <p v-else>You don't have any notifications yet.</p>
      </div>

      <!-- Notifications List -->
      <div v-else class="notifications-list">
        <div
          v-for="notif in filteredNotifications"
          :key="notif.notification_id"
          class="notification-item"
          :class="{ unread: !notif.is_read }"
          @click="goToRelated(notif)"
        >
          <div class="notif-icon-wrapper">
            <span class="notif-icon">{{ getNotificationIcon(notif.type) }}</span>
          </div>
          <div class="notif-content">
            <div class="notif-header">
              <span class="notif-title">{{ notif.title }}</span>
              <span class="notif-time">{{ getTimeAgo(notif.created_at) }}</span>
            </div>
            <p class="notif-message">{{ notif.message }}</p>
            <span class="notif-type-badge">{{ notif.type.replace(/_/g, ' ') }}</span>
          </div>
          <div v-if="!notif.is_read" class="notif-unread-dot"></div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.notifications-page {
  min-height: 100vh;
  background: #f5f7fa;
  display: flex;
  justify-content: center;
  padding: 40px 20px;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

.notifications-container {
  width: 100%;
  max-width: 720px;
}

.page-header {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 20px;
}

.back-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: white;
  border: 1px solid #e2e8f0;
  padding: 8px 14px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  color: #475569;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.15s;
}

.back-btn:hover {
  background: #f8fafc;
  border-color: #cbd5e1;
}

.header-info {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 1;
}

.page-title {
  font-size: 22px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}

.unread-badge {
  display: inline-block;
  padding: 3px 10px;
  border-radius: 12px;
  background: #0152cc;
  color: white;
  font-size: 11px;
  font-weight: 600;
}

.retention-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #eff6ff;
  color: #0152cc;
  border: 1px solid #bfdbfe;
  font-size: 11px;
  font-weight: 700;
  padding: 3px 9px;
  border-radius: 999px;
}

.retention-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #0152cc;
}

.btn-clean-old {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: white;
  border: 1px solid #e2e8f0;
  padding: 6px 12px;
  border-radius: 8px;
  color: #64748b;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-clean-old:hover:not(:disabled) {
  background: #fef2f2;
  border-color: #fecaca;
  color: #dc2626;
}

.btn-clean-old:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.clean-toast-banner {
  background: #ecfdf5;
  border: 1px solid #a7f3d0;
  color: #065f46;
  padding: 10px 14px;
  border-radius: 10px;
  font-size: 12.5px;
  font-weight: 700;
  margin-bottom: 16px;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.telegram-sync-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #e6f4fa;
  color: #0088cc;
  border: 1px solid #c7e6fa;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
  text-decoration: none;
  transition: all 0.15s ease;
}

.telegram-sync-pill:hover {
  background: #d4eefa;
  border-color: #0088cc;
}

.tg-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #0088cc;
  box-shadow: 0 0 0 2px rgba(0, 136, 204, 0.25);
}

.mark-all-btn {
  background: none;
  border: none;
  color: #0152cc;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  font-family: inherit;
  padding: 8px 12px;
  border-radius: 8px;
  transition: background 0.15s;
}

.mark-all-btn:hover {
  background: #eff6ff;
}

/* Filter Tabs */
.filter-tabs {
  display: flex;
  gap: 8px;
  margin-bottom: 20px;
  overflow-x: auto;
  padding-bottom: 4px;
}

.filter-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: white;
  font-size: 13px;
  font-weight: 500;
  color: #64748b;
  cursor: pointer;
  font-family: inherit;
  white-space: nowrap;
  transition: all 0.15s;
}

.filter-tab:hover {
  background: #f8fafc;
  border-color: #cbd5e1;
}

.filter-tab.active {
  background: #eff6ff;
  border-color: #0152cc;
  color: #0152cc;
  font-weight: 600;
}

.filter-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 10px;
  background: #0152cc;
  color: white;
  font-size: 11px;
  font-weight: 700;
}

/* Loading */
.loading-state {
  text-align: center;
  padding: 60px;
  color: #64748b;
}

.spinner {
  width: 32px;
  height: 32px;
  border: 3px solid #e2e8f0;
  border-top-color: #0152cc;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
  margin: 0 auto 12px;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

/* Empty State */
.empty-state {
  text-align: center;
  padding: 60px 20px;
  background: white;
  border-radius: 16px;
  border: 1px solid #edf0f4;
}

.empty-icon {
  font-size: 48px;
  margin-bottom: 16px;
}

.empty-state h3 {
  font-size: 18px;
  font-weight: 700;
  color: #0f172a;
  margin: 0 0 8px;
}

.empty-state p {
  font-size: 14px;
  color: #64748b;
  margin: 0;
}

/* Notifications List */
.notifications-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.notification-item {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 16px 20px;
  background: white;
  border-radius: 12px;
  border: 1px solid #edf0f4;
  cursor: pointer;
  transition: all 0.15s;
  position: relative;
}

.notification-item:hover {
  background: #f8fafc;
  border-color: #cbd5e1;
}

.notification-item.unread {
  background: #f0f7ff;
  border-color: #bfdbfe;
}

.notification-item.unread:hover {
  background: #e0efff;
}

.notif-icon-wrapper {
  flex-shrink: 0;
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background: #f1f5f9;
  display: flex;
  align-items: center;
  justify-content: center;
}

.notification-item.unread .notif-icon-wrapper {
  background: #dbeafe;
}

.notif-icon {
  font-size: 18px;
}

.notif-content {
  flex: 1;
  min-width: 0;
}

.notif-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 4px;
}

.notif-title {
  font-size: 14px;
  font-weight: 600;
  color: #0f172a;
}

.notification-item.unread .notif-title {
  font-weight: 700;
}

.notif-time {
  font-size: 11px;
  color: #94a3b8;
  white-space: nowrap;
  flex-shrink: 0;
}

.notif-message {
  font-size: 13px;
  color: #64748b;
  margin: 0 0 8px;
  line-height: 1.4;
}

.notif-type-badge {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 4px;
  background: #f1f5f9;
  color: #64748b;
  font-size: 10px;
  font-weight: 500;
  text-transform: capitalize;
}

.notification-item.unread .notif-type-badge {
  background: #dbeafe;
  color: #0152cc;
}

.notif-unread-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #0152cc;
  flex-shrink: 0;
  margin-top: 6px;
}

@media (max-width: 640px) {
  .notifications-page {
    padding: 20px 16px;
  }
  .page-header {
    flex-wrap: wrap;
  }
  .mark-all-btn {
    margin-left: auto;
  }
}
</style>