import { ref } from 'vue'
import { defineStore } from 'pinia'
import { supabase } from '../lib/supabase'
import { resolveProjectStatus } from '../utils/projectStatus'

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

  // New admin dashboard states
  const pendingAssets = ref([])
  const pendingLoading = ref(false)

  const assetActivity = ref([])
  const assetActivityLoading = ref(false)

  const recentProjects = ref([])
  const projectsLoading = ref(false)

  const projectStatus = ref({
    inProgress: 0,
    completed: 0,
    onHold: 0,
    total: 0,
    inProgressPct: 0,
    completedPct: 0,
    onHoldPct: 0,
  })
  const projectStatusLoading = ref(false)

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

  // ── New Dashboard actions ──────────────────────────────────────────
  async function fetchPendingAssets() {
    pendingLoading.value = true
    try {
      const { data, error } = await supabase
        .from('assets')
        .select('*, users!assets_uploaded_by_fkey(name, role, avatar_url), projects!assets_project_id_fkey(project_name)')
        .in('status', ['Pending', 'Draft', 'Revision'])
        .order('created_at', { ascending: false })
        .limit(10)
      if (error) throw error

      pendingAssets.value = (data || []).map(a => ({
        id: a.asset_id,
        asset_id: a.asset_id,
        fileName: a.asset_name,
        file_name: a.file_name,
        file_path: a.file_path,
        file_type: a.file_type,
        file_size: a.file_size,
        project: a.projects?.project_name || 'Unknown Project',
        project_id: a.project_id,
        uploader: a.users?.name || 'Unknown',
        uploaderInitials: getInitials(a.users?.name || 'U'),
        uploaderAvatar: a.users?.avatar_url || null,
        role: a.users?.role || 'User',
        cover_url: a.cover_url,
        status: a.status || 'Pending',
        submitted: formatRelativeTime(a.created_at),
        created_at: a.created_at,
      }))
    } catch (err) {
      console.error('fetchPendingAssets error', err)
    } finally {
      pendingLoading.value = false
    }
  }

  async function fetchAssetActivity() {
    assetActivityLoading.value = true
    try {
      const now = new Date()
      const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      const dayMap = {}
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now)
        d.setDate(d.getDate() - i)
        const dateKey = d.toISOString().split('T')[0]
        const dayName = dayNames[d.getDay()]
        dayMap[dateKey] = { name: dayName, count: 0, date: dateKey }
      }

      const startDate = new Date(now)
      startDate.setDate(startDate.getDate() - 6)
      startDate.setHours(0, 0, 0, 0)

      const endDate = new Date(now)
      endDate.setHours(23, 59, 59, 999)

      const { data, error } = await supabase
        .from('audit_logs')
        .select('created_at')
        .gte('created_at', startDate.toISOString())
        .lte('created_at', endDate.toISOString())
        .in('table_name', ['assets', 'asset_versions'])

      if (!error && data) {
        data.forEach(log => {
          const dateKey = new Date(log.created_at).toISOString().split('T')[0]
          if (dayMap[dateKey]) {
            dayMap[dateKey].count++
          }
        })
      }

      const counts = Object.values(dayMap).map(d => d.count)
      const maxCount = Math.max(...counts, 1)

      assetActivity.value = Object.values(dayMap).map(d => ({
        ...d,
        heightPercent: Math.max(5, Math.round((d.count / maxCount) * 100)),
        isToday: d.date === now.toISOString().split('T')[0],
      }))
    } catch (err) {
      console.error('fetchAssetActivity error', err)
      assetActivity.value = []
    }
    assetActivityLoading.value = false
  }

  async function fetchRecentProjects() {
    projectsLoading.value = true
    try {
      const { data, error } = await supabase
        .from('projects')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(5)
      if (error) throw error

      const { data: usersData } = await supabase
        .from('users')
        .select('name, role, avatar_url')
      const userMap = {}
      if (usersData) {
        usersData.forEach(u => {
          userMap[u.name] = u
        })
      }

      recentProjects.value = (data || []).map(p => {
        const teamMembers = []
        if (p.manager_lead_name && p.manager_lead_name !== 'Unassigned') {
          const userInfo = userMap[p.manager_lead_name]
          teamMembers.push({
            name: p.manager_lead_name,
            role: userInfo?.role || 'Manager',
            initials: getInitials(p.manager_lead_name),
            avatar_url: userInfo?.avatar_url || null,
          })
        }
        if (p.designer_name && p.designer_name !== 'Not assigned' && p.designer_name !== p.manager_lead_name) {
          const userInfo = userMap[p.designer_name]
          teamMembers.push({
            name: p.designer_name,
            role: userInfo?.role || 'Designer',
            initials: getInitials(p.designer_name),
            avatar_url: userInfo?.avatar_url || null,
          })
        }

        const mapStatus = {
          'Pending': 'planning',
          'Planning': 'planning',
          'In Progress': 'progress',
          'Review Required': 'review',
          'Urgent Attention': 'urgent',
          'Completed': 'completed',
        }
        const resolvedStatus = resolveProjectStatus(p.status, p.start_date)
        const statusClass = mapStatus[resolvedStatus] || 'planning'

        const mapColor = {
          'Pending': '#f59e0b',
          'Planning': '#475569',
          'In Progress': '#0152cc',
          'Completed': '#10b981',
        }
        const barColor = mapColor[resolvedStatus] || '#f59e0b'

        return {
          id: p.project_id || p.id,
          project_id: p.project_id,
          name: p.project_name || '',
          client: p.client_name || '',
          status: resolvedStatus,
          statusClass: statusClass,
          barColor: barColor,
          manager: p.manager_lead_name || 'Unassigned',
          designer: p.designer_name || '',
          teamMembers: teamMembers,
          teamCount: teamMembers.length || 1,
          dueDate: 'No Due Date',
          startDate: p.start_date || null,
          assets: '—',
          progress: resolvedStatus === 'Completed' ? 100 : (resolvedStatus === 'Pending' || resolvedStatus === 'Planning') ? 15 : 50,
        }
      })
    } catch (err) {
      console.error('fetchRecentProjects error', err)
    } finally {
      projectsLoading.value = false
    }
  }

  async function fetchProjectStatus() {
    projectStatusLoading.value = true
    try {
      const { data, error } = await supabase
        .from('projects')
        .select('status, start_date')
      if (error) throw error

      let total = 0
      let inProgress = 0
      let completed = 0
      let onHold = 0

      if (data) {
        data.forEach(p => {
          total++
          const resolvedStatus = resolveProjectStatus(p.status, p.start_date)
          if (resolvedStatus === 'In Progress') {
            inProgress++
          } else if (['Completed', 'Approved'].includes(resolvedStatus)) {
            completed++
          } else {
            onHold++
          }
        })
      }

      projectStatus.value = {
        total,
        inProgress,
        completed,
        onHold,
        inProgressPct: total > 0 ? Math.round((inProgress / total) * 100) : 0,
        completedPct: total > 0 ? Math.round((completed / total) * 100) : 0,
        onHoldPct: total > 0 ? Math.round((onHold / total) * 100) : 0,
      }
    } catch (err) {
      console.error('fetchProjectStatus error', err)
    } finally {
      projectStatusLoading.value = false
    }
  }

  async function updateAssetStatus(assetId, newStatus, userId) {
    const updateData = { status: newStatus }
    if (newStatus === 'Approved' && userId) {
      updateData.approved_by = userId
    }
    const { error } = await supabase
      .from('assets')
      .update(updateData)
      .eq('asset_id', assetId)
    if (error) throw error
  }

  return {
    stats,
    recentActivity,
    loading,
    getIcon,
    fetchStats,
    fetchRecentActivity,
    // New states and actions
    pendingAssets,
    pendingLoading,
    assetActivity,
    assetActivityLoading,
    recentProjects,
    projectsLoading,
    projectStatus,
    projectStatusLoading,
    fetchPendingAssets,
    fetchAssetActivity,
    fetchRecentProjects,
    fetchProjectStatus,
    updateAssetStatus,
  }
})
