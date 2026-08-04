import { ref } from 'vue'
import { defineStore } from 'pinia'
import { supabase } from '../lib/supabase'

export const useAdminStore = defineStore('admin', () => {
  const stats = ref({
    totalAssets: 0,
    pendingReview: 0,
    approvedThisMonth: 0,
    activeUsers: 0,
    adminUsers: 0,
    activeNow: 0,
    totalProjects: 0,
    pendingApprovals: 0,
    assetsApproved: 0,
  })
  const recentActivity = ref([])
  const loading = ref(false)

  // SVG icons for stats cards
  const icons = {
    assets: '<path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none"/><path d="M14 2V8H20" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none"/><path d="M9 15L11 17L15 13" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    pending: '<circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M12 6V12L16 14" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
    approved: '<path d="M22 11.08V12C21.9988 14.1564 21.3005 16.2547 20.0093 17.9818C18.7182 19.709 16.9033 20.9725 14.8354 21.5839C12.7674 22.1953 10.5573 22.1219 8.53447 21.3746C6.51168 20.6273 4.78465 19.2461 3.61096 17.4371C2.43727 15.628 1.87979 13.4881 2.02168 11.3363C2.16356 9.18455 2.99721 7.13631 4.39828 5.49706C5.79935 3.85781 7.69279 2.71537 9.79619 2.24013C11.8996 1.7649 14.1003 1.98232 16.07 2.85999" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M22 4L12 14.01L9 11.01" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    users: '<path d="M17 21V19C17 17.9 16.1 17 15 17H5C3.9 17 3 17.9 3 19V21" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none"/><circle cx="9" cy="7" r="4" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M23 21V19C23 17.9 22.1 17 21 17" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none"/><circle cx="19" cy="5" r="3" stroke="currentColor" stroke-width="1.5" fill="none"/>',
  }

  function getIcon(name) {
    return icons[name] || ''
  }

  async function fetchStats() {
    loading.value = true
    try {
      // Total users
      const { count, error } = await supabase
        .from('users')
        .select('*', { count: 'exact', head: true })
      if (error) {
        console.error('Error fetching stats:', error)
      } else {
        stats.value.activeUsers = count || 0
      }

      // Admin users
      const { count: adminCount, error: adminError } = await supabase
        .from('users')
        .select('*', { count: 'exact', head: true })
        .eq('role', 'Admin')
      if (adminError) {
        console.error('Error fetching admin count:', adminError)
      } else {
        stats.value.adminUsers = adminCount || 0
      }

      // Active users
      const { count: activeCount, error: activeError } = await supabase
        .from('users')
        .select('*', { count: 'exact', head: true })
        .eq('active', true)

      if (activeError) {
        console.error('Error fetching active count:', activeError)
      } else {
        stats.value.activeNow = activeCount || 0
      }

      // Total projects
      const { count: projectCount, error: projectError } = await supabase
        .from('projects')
        .select('*', { count: 'exact', head: true })
      if (projectError) {
        console.error('Error fetching project count:', projectError)
      } else {
        stats.value.totalProjects = projectCount || 0
      }

      // Pending approvals (assets with status = 'Pending')
      const { count: pendingCount, error: pendingError } = await supabase
        .from('assets')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'Pending')
      if (pendingError) {
        console.error('Error fetching pending approvals:', pendingError)
      } else {
        stats.value.pendingApprovals = pendingCount || 0
      }

      // Assets approved (assets with status = 'Approved')
      const { count: approvedCount, error: approvedError } = await supabase
        .from('assets')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'Approved')
      if (approvedError) {
        console.error('Error fetching approved assets:', approvedError)
      } else {
        stats.value.assetsApproved = approvedCount || 0
      }

      // Total assets count
      const { count: totalAssetsCount, error: totalAssetsError } = await supabase
        .from('assets')
        .select('*', { count: 'exact', head: true })
      if (totalAssetsError) {
        console.error('Error fetching total assets:', totalAssetsError)
      } else {
        stats.value.totalAssets = totalAssetsCount || 0
      }
    } catch (err) {
      console.error('Error fetching stats:', err)
    }
    loading.value = false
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
    if (days < 7) return `${days}d ago`
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  }

  function getInitials(name) {
    if (!name) return 'U'
    return name.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase()
  }

  async function fetchRecentActivity() {
    loading.value = true
    try {
      // Fetch latest audit logs (only top 5)
      const { data, error } = await supabase
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(5)

      if (error) throw error

      if (!data || data.length === 0) {
        recentActivity.value = []
        return
      }

      // Build a user_id lookup map from public.users to get names
      const userIds = [...new Set(data.map(log => log.user_id).filter(Boolean))]
      const userMap = {}

      if (userIds.length > 0) {
        const { data: usersData } = await supabase
          .from('users')
          .select('user_id, name')
          .in('user_id', userIds)

        if (usersData) {
          usersData.forEach(u => {
            userMap[u.user_id] = u.name
          })
        }
      }

      // Map audit action to display type
      function mapActionType(action) {
        const actionStr = (action || '').toLowerCase()
        if (actionStr === 'approve') return 'approved'
        if (actionStr === 'upload') return 'uploaded'
        if (actionStr === 'comment') return 'comment'
        if (actionStr === 'reject') return 'comment'
        if (actionStr === 'create') return 'uploaded'
        if (actionStr === 'update') return 'uploaded'
        if (actionStr === 'delete') return 'uploaded'
        if (actionStr === 'login') return 'uploaded'
        if (actionStr === 'logout') return 'uploaded'
        return 'uploaded'
      }

      recentActivity.value = data.map(log => ({
        type: mapActionType(log.action),
        user: log.user_name || userMap[log.user_id] || 'System',
        detail: log.description || 'No details',
        time: formatRelativeTime(log.created_at),
      }))
    } catch (err) {
      console.error('fetchRecentActivity error', err)
      recentActivity.value = []
    }
    loading.value = false
  }

  return {
    stats,
    recentActivity,
    loading,
    getIcon,
    fetchStats,
    fetchRecentActivity,
  }
})