<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import Breadcrumbs from '../../components/common/Breadcrumbs.vue'
import { supabase } from '../../lib/supabase'
import { createClient } from '@supabase/supabase-js'
import { useAdminStore } from '../../stores/admin'
import { deleteUserStorage, deleteAvatarStorage } from '../../utils/storageCleanup'

const route = useRoute()
const router = useRouter()
const adminStore = useAdminStore()

// Main state
const users = ref([])
const loading = ref(true)
const isRefreshing = ref(false)

// Filters & Controls
const searchQuery = ref('')
const roleFilter = ref('all')
const statusFilter = ref('all')
const sortBy = ref('newest')
const isGridView = ref(false)
const currentPage = ref(1)
const pageSize = ref(25)

// Modals & Forms
const showInviteModal = ref(false)
const showUserDetailsModal = ref(false)
const selectedUserDetail = ref(null)
const isEditing = ref(false)
const editingUser = ref(null)
const isSubmitting = ref(false)
const form = ref({
  name: '',
  email: '',
  password: '',
  role: 'Designer',
  active: true,
  phone_number: '',
})
const avatarFile = ref(null)
const avatarPreview = ref(null)

// Toast feedback
const toast = ref({ show: false, message: '', type: 'success' })
let toastTimer = null

function showToast(message, type = 'success') {
  if (toastTimer) clearTimeout(toastTimer)
  toast.value = { show: true, message, type }
  toastTimer = setTimeout(() => {
    toast.value.show = false
  }, 3500)
}

// Role configurations
const roleConfig = {
  Admin: {
    bg: '#eff6ff',
    text: '#1d4ed8',
    border: '#bfdbfe',
    accent: '#2563eb',
    label: 'Admin',
  },
  'Creative Lead': {
    bg: '#faf5ff',
    text: '#7e22ce',
    border: '#e9d5ff',
    accent: '#9333ea',
    label: 'Creative Lead',
  },
  Designer: {
    bg: '#f0f9ff',
    text: '#0284c7',
    border: '#bae6fd',
    accent: '#0284c7',
    label: 'Designer',
  },
  'Account Service': {
    bg: '#f0fdfa',
    text: '#0f766e',
    border: '#99f6e4',
    accent: '#0d9488',
    label: 'Account Service',
  },
  User: {
    bg: '#f8fafc',
    text: '#475569',
    border: '#e2e8f0',
    accent: '#64748b',
    label: 'User',
  },
}

function getRoleMeta(role) {
  return roleConfig[role] || roleConfig['User']
}

// Dynamic KPI metrics
const totalUsersCount = computed(() => users.value.length)
const activeUsersCount = computed(() => users.value.filter(u => u.active).length)
const creativeTeamCount = computed(() =>
  users.value.filter(u => u.role === 'Creative Lead' || u.role === 'Designer').length
)
const adminCount = computed(() => users.value.filter(u => u.role === 'Admin').length)
const serviceCount = computed(() =>
  users.value.filter(u => u.role === 'Account Service' || u.role === 'Service').length
)

// Role Filter Tabs with live counts & dots (Creative Lead style)
const roleTabs = computed(() => {
  const all = users.value || []
  const leadsCount = all.filter(u => u.role === 'Creative Lead').length
  const designersCount = all.filter(u => u.role === 'Designer').length
  const adminsCount = all.filter(u => u.role === 'Admin').length
  const servicesCount = all.filter(u => u.role === 'Account Service' || u.role === 'Service').length
  const generalUsersCount = all.filter(u => u.role === 'User' || !u.role).length
  const clientsCount = all.filter(u => u.role === 'Client Reviewer' || u.role === 'Client').length

  const tabs = [
    { label: 'All Users', value: 'all', count: all.length },
    {
      label: 'Creative Leads',
      value: 'Creative Lead',
      count: leadsCount,
      dotColor: '#9333ea',
    },
    {
      label: 'Designers',
      value: 'Designer',
      count: designersCount,
      dotColor: '#0284c7',
    },
    {
      label: 'Admins',
      value: 'Admin',
      count: adminsCount,
      dotColor: '#4f46e5',
    },
    {
      label: 'Account Service',
      value: 'Account Service',
      count: servicesCount,
      dotColor: '#0d9488',
    },
  ]

  if (generalUsersCount > 0) {
    tabs.push({
      label: 'Standard Users',
      value: 'User',
      count: generalUsersCount,
      dotColor: '#64748b',
    })
  }

  if (clientsCount > 0) {
    tabs.push({
      label: 'Clients',
      value: 'Client Reviewer',
      count: clientsCount,
      dotColor: '#f59e0b',
    })
  }

  return tabs
})

// Dynamic role breakdown
const roleDistribution = computed(() => {
  if (users.value.length === 0) return []
  const total = users.value.length
  return [
    {
      role: 'Creative Lead',
      count: users.value.filter(u => u.role === 'Creative Lead').length,
      color: '#9333ea',
      percent: Math.round((users.value.filter(u => u.role === 'Creative Lead').length / total) * 100),
    },
    {
      role: 'Designer',
      count: users.value.filter(u => u.role === 'Designer').length,
      color: '#0284c7',
      percent: Math.round((users.value.filter(u => u.role === 'Designer').length / total) * 100),
    },
    {
      role: 'Account Service',
      count: serviceCount.value,
      color: '#0d9488',
      percent: Math.round((serviceCount.value / total) * 100),
    },
    {
      role: 'Admin',
      count: adminCount.value,
      color: '#4f46e5',
      percent: Math.round((adminCount.value / total) * 100),
    },
    {
      role: 'Standard User',
      count: users.value.filter(u => u.role === 'User' || !u.role).length,
      color: '#64748b',
      percent: Math.round((users.value.filter(u => u.role === 'User' || !u.role).length / total) * 100),
    },
  ].filter(r => r.count > 0)
})

// Active Filters Count
const activeFilterCount = computed(() => {
  let count = 0
  if (searchQuery.value.trim()) count++
  if (roleFilter.value !== 'all') count++
  if (statusFilter.value !== 'all') count++
  return count
})

function clearAllFilters() {
  searchQuery.value = ''
  roleFilter.value = 'all'
  statusFilter.value = 'all'
}

// Search & Filtering
const filteredUsers = computed(() => {
  const query = searchQuery.value.trim().toLowerCase()

  return users.value.filter(u => {
    const matchesSearch =
      !query ||
      (u.name && u.name.toLowerCase().includes(query)) ||
      (u.email && u.email.toLowerCase().includes(query)) ||
      (u.phone_number && u.phone_number.toLowerCase().includes(query)) ||
      (u.role && u.role.toLowerCase().includes(query))

    const matchesRole =
      roleFilter.value === 'all' ||
      u.role === roleFilter.value ||
      (roleFilter.value === 'Account Service' && (u.role === 'Account Service' || u.role === 'Service')) ||
      (roleFilter.value === 'User' && (u.role === 'User' || !u.role)) ||
      (roleFilter.value === 'Client Reviewer' && (u.role === 'Client Reviewer' || u.role === 'Client'))

    const matchesStatus =
      statusFilter.value === 'all' ||
      (statusFilter.value === 'active' && u.active) ||
      (statusFilter.value === 'inactive' && !u.active)

    return matchesSearch && matchesRole && matchesStatus
  })
})

// Sorting
const sortedUsers = computed(() => {
  const list = [...filteredUsers.value]

  switch (sortBy.value) {
    case 'name':
      return list.sort((a, b) => (a.name || '').localeCompare(b.name || ''))
    case 'projects':
      return list.sort((a, b) => (b.projects || 0) - (a.projects || 0))
    case 'lastActive':
      return list.sort((a, b) => {
        const da = a.raw?.last_sign_in_at || a.raw?.updated_at || a.raw?.created_at || ''
        const db = b.raw?.last_sign_in_at || b.raw?.updated_at || b.raw?.created_at || ''
        return new Date(db) - new Date(da)
      })
    case 'newest':
    default:
      return list.sort((a, b) => {
        const da = a.raw?.created_at || ''
        const db = b.raw?.created_at || ''
        return new Date(db) - new Date(da)
      })
  }
})

// Pagination
const totalPages = computed(() => {
  if (pageSize.value === 'all') return 1
  const size = Number(pageSize.value) || 25
  return Math.ceil(sortedUsers.value.length / size) || 1
})

const paginatedUsers = computed(() => {
  if (pageSize.value === 'all') {
    return sortedUsers.value
  }
  const size = Number(pageSize.value) || 25
  const start = (currentPage.value - 1) * size
  return sortedUsers.value.slice(start, start + size)
})

const showingRangeText = computed(() => {
  const total = sortedUsers.value.length
  if (total === 0) return '0'
  if (pageSize.value === 'all') {
    return `all ${total}`
  }
  const size = Number(pageSize.value) || 25
  if (total <= size) {
    return `1–${total}`
  }
  const start = (currentPage.value - 1) * size + 1
  const end = Math.min(currentPage.value * size, total)
  return `${start}–${end}`
})

function goToPage(page) {
  if (page < 1 || page > totalPages.value) return
  currentPage.value = page
}

watch([searchQuery, roleFilter, statusFilter, sortBy, pageSize], () => {
  currentPage.value = 1
})

// --- Supabase Operations ---
async function fetchUsers() {
  loading.value = true
  try {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) throw error

    const { data: projects } = await supabase
      .from('projects')
      .select('project_id, project_name, client_name, status, start_date, manager_lead_name, creative_lead_id, designer_name, created_at')
      .order('created_at', { ascending: false })

    const allProjects = projects || []

    let allTasks = []
    try {
      const { data: tasksData } = await supabase
        .from('project_tasks')
        .select('*')
        .order('created_at', { ascending: false })
      allTasks = tasksData || []
    } catch (e) {
      console.warn('project_tasks fetch notice:', e)
    }

    let allAssignments = []
    try {
      const { data: assignmentsData } = await supabase
        .from('task_assignments')
        .select('*')
      allAssignments = assignmentsData || []
    } catch (e) {
      console.warn('task_assignments fetch notice:', e)
    }

    let allAssets = []
    try {
      const { data: assetsData } = await supabase
        .from('assets')
        .select('asset_id, asset_name, status, project_id, uploaded_by, current_version')
      allAssets = assetsData || []
    } catch (e) {
      console.warn('assets fetch notice:', e)
    }

    const tasksToSyncApproved = new Set()

    users.value = (data || []).map(r => {
      const idField =
        Object.keys(r).find(k => /(^id$|users?_id$|user_id$|_id$)/i.test(k)) || 'id'
      const dbId = r[idField]
      const lastSeen = r.last_sign_in_at || r.updated_at || r.created_at || null

      const formatLastActive = ts => {
        if (!ts) return 'Never'
        const d = new Date(ts)
        const diffMs = Date.now() - d.getTime()
        const mins = Math.floor(diffMs / (1000 * 60))
        if (mins < 5) return 'Active now'
        if (mins < 60) return `${mins}m ago`
        const hours = Math.floor(mins / 60)
        if (hours < 24) return `${hours}h ago`
        const days = Math.floor(hours / 24)
        if (days === 1) return 'Yesterday'
        if (days < 7) return `${days}d ago`
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      }

      const isActive = r.active !== false
      const userName = r.name || r.full_name || 'Unnamed'
      const isDesigner = (r.role && r.role.trim().toLowerCase() === 'designer')

      // Find all projects linked to this user as creative lead or designer
      const userProjects = allProjects.filter(p => {
        const idMatch = (p.creative_lead_id && (p.creative_lead_id === r.user_id || p.creative_lead_id === dbId))
        const leadNameMatch = p.manager_lead_name && userName && p.manager_lead_name.trim().toLowerCase() === userName.trim().toLowerCase()
        const designerMatch = p.designer_name && userName && p.designer_name.trim().toLowerCase() === userName.trim().toLowerCase()
        return idMatch || leadNameMatch || designerMatch
      }).map(p => {
        const rawStatus = p.status || 'Pending'
        const creativeLeadStatus = ['Planning', 'Draft'].includes(rawStatus) ? 'Pending' : rawStatus
        const progress = creativeLeadStatus === 'Completed' || creativeLeadStatus === 'Approved' ? 100 : creativeLeadStatus === 'Pending' ? 15 : 60
        return {
          id: p.project_id,
          name: p.project_name || 'Untitled Project',
          client: p.client_name || 'Internal Client',
          status: creativeLeadStatus,
          startDate: p.start_date ? formatDate(p.start_date) : null,
          progress,
          raw: p
        }
      })

      // Separate projects handled right now (active) vs complete
      const activeProjects = userProjects.filter(p => 
        !['Completed', 'Approved', 'Rejected'].includes(p.status)
      )
      const completedProjects = userProjects.filter(p => 
        ['Completed', 'Approved'].includes(p.status)
      )

      // Resolve tasks for designer
      const designerAssignedTaskIds = new Set()
      allAssignments.forEach(a => {
        if (a.designer_id && (a.designer_id === r.user_id || a.designer_id === dbId)) {
          designerAssignedTaskIds.add(a.task_id)
        }
      })

      const designerProjectIds = new Set()
      allProjects.forEach(p => {
        const idMatch = p.designer_id && (p.designer_id === r.user_id || p.designer_id === dbId)
        const nameMatch = p.designer_name && userName && p.designer_name.trim().toLowerCase() === userName.trim().toLowerCase()
        if (idMatch || nameMatch) {
          designerProjectIds.add(p.project_id)
        }
      })

      const designerTasks = allTasks.filter(t => {
        const idDirect = t.designer_id && (t.designer_id === r.user_id || t.designer_id === dbId)
        const nameDirect = t.designer_name && userName && t.designer_name.trim().toLowerCase() === userName.trim().toLowerCase()
        const assignedDirect = t.assigned_to && userName && t.assigned_to.trim().toLowerCase() === userName.trim().toLowerCase()
        return designerAssignedTaskIds.has(t.task_id) ||
               (t.project_id && designerProjectIds.has(t.project_id)) ||
               idDirect || nameDirect || assignedDirect
      }).map(t => {
        const parentProj = allProjects.find(p => p.project_id === t.project_id)
        
        // Find matching deliverable asset from assets table (matching DesignerDashboardView correlation logic)
        const matchingAsset = allAssets.find(a =>
          a.project_id === t.project_id && (
            (a.asset_name && t.task_name && a.asset_name.toLowerCase().trim() === t.task_name.toLowerCase().trim()) ||
            (a.asset_name && t.task_name && a.asset_name.toLowerCase().includes(t.task_name.toLowerCase())) ||
            (a.asset_name && t.task_name && t.task_name.toLowerCase().includes(a.asset_name.toLowerCase()))
          )
        )

        const rawStatus = t.status || 'Pending'
        let designerStatus = ['Planning', 'Draft'].includes(rawStatus)
          ? 'Pending'
          : ['Completed', 'Complete', 'Approved', 'Approval'].includes(rawStatus)
            ? 'Approved'
            : rawStatus

        // Correlate with real deliverable workflow status
        if (matchingAsset) {
          if (matchingAsset.status === 'Approved') {
            designerStatus = 'Approved'
            if (t.status !== 'Approved') {
              tasksToSyncApproved.add(t.task_id)
            }
          } else if (['Revision', 'Revision Requested', 'Needs Revision', 'Feedback', 'Revise'].includes(matchingAsset.status)) {
            designerStatus = 'Revise'
          } else if (matchingAsset.status === 'Pending') {
            if (designerStatus !== 'Revise' && designerStatus !== 'Approved') {
              designerStatus = 'Submitted'
            }
          }
        }

        let progress = 20
        if (['Approved', 'Completed', 'Complete'].includes(designerStatus)) progress = 100
        else if (designerStatus === 'Submitted') progress = 85
        else if (['Revise', 'Revision'].includes(designerStatus)) progress = 60
        else if (designerStatus === 'In Progress') progress = 50

        return {
          id: t.task_id,
          name: t.task_name || 'Untitled Task',
          projectName: parentProj?.project_name || 'General Project',
          projectId: t.project_id,
          status: designerStatus,
          startDate: t.start_date ? formatDate(t.start_date) : null,
          deadline: (t.due_date || t.deadline) ? formatDate(t.due_date || t.deadline) : null,
          dueDate: (t.due_date || t.deadline) ? formatDate(t.due_date || t.deadline) : null,
          progress,
          raw: t,
          matchingAsset
        }
      })

      const activeTasks = designerTasks.filter(t => 
        !['Completed', 'Complete', 'Approved'].includes(t.status)
      )
      const completedTasks = designerTasks.filter(t => 
        ['Completed', 'Complete', 'Approved'].includes(t.status)
      )

      const activeCount = isDesigner ? activeTasks.length : activeProjects.length
      const completedCount = isDesigner ? completedTasks.length : completedProjects.length
      const totalUnits = isDesigner ? designerTasks.length : userProjects.length
      const completionRate = totalUnits > 0 ? Math.round((completedCount / totalUnits) * 100) : 0

      return {
        id: dbId,
        user_id: r.user_id || null,
        dbIdField: idField,
        dbIdValue: dbId,
        name: userName,
        email: r.email || '',
        phone_number: r.phone_number || '',
        role: r.role || 'Designer',
        active: isActive,
        isDesigner,
        projects: userProjects.length,
        allProjects: userProjects,
        activeProjects,
        completedProjects,
        tasks: designerTasks,
        activeTasks,
        completedTasks,
        totalTasks: designerTasks.length,
        activeCount,
        completedCount,
        totalProjects: userProjects.length,
        completionRate,
        lastActive: formatLastActive(lastSeen),
        joinedDate: formatDate(r.created_at),
        avatar_url: r.avatar_url || r.avatar || null,
        raw: r,
      }
    })

    // Batch self-heal project_tasks in database asynchronously
    if (tasksToSyncApproved.size > 0) {
      const taskIds = Array.from(tasksToSyncApproved)
      ;(async () => {
        try {
          await supabase.from('project_tasks').update({ status: 'Approved' }).in('task_id', taskIds)
        } catch (syncErr) {
          console.warn('Background sync project_tasks notice:', syncErr)
        }
      })()
    }
  } catch (err) {
    console.error('fetchUsers error', err)
    showToast('Failed to load users: ' + (err.message || err), 'error')
  } finally {
    loading.value = false
    isRefreshing.value = false
    if (selectedUserDetail.value) {
      const refreshedUser = users.value.find(u => 
        (u.id && u.id === selectedUserDetail.value.id) || 
        (u.user_id && u.user_id === selectedUserDetail.value.user_id)
      )
      if (refreshedUser) {
        selectedUserDetail.value = refreshedUser
      }
    }
    checkRouteUserDetail()
  }
}

async function refreshData() {
  isRefreshing.value = true
  await fetchUsers()
  await adminStore.fetchStats()
  showToast('User directory refreshed')
}

// Quick inline active toggle
async function toggleUserStatus(user, e) {
  if (e) e.stopPropagation()
  const newStatus = !user.active
  const originalStatus = user.active
  user.active = newStatus

  try {
    const field = user.dbIdField || 'id'
    const value = user.dbIdValue || user.id
    const { error } = await supabase
      .from('users')
      .update({ active: newStatus, updated_at: new Date().toISOString() })
      .eq(field, value)

    if (error) throw error
    showToast(`User marked as ${newStatus ? 'Active' : 'Inactive'}`)
  } catch (err) {
    user.active = originalStatus
    showToast('Failed to update user status: ' + err.message, 'error')
  }
}

// Export CSV
function exportUsersCSV() {
  if (users.value.length === 0) {
    showToast('No users to export', 'error')
    return
  }

  const headers = ['Name', 'Email', 'Role', 'Status', 'Projects Handled', 'Phone Number', 'Member Since']
  const rows = users.value.map(u => [
    `"${(u.name || '').replace(/"/g, '""')}"`,
    `"${(u.email || '').replace(/"/g, '""')}"`,
    `"${u.role}"`,
    u.active ? 'Active' : 'Inactive',
    u.projects || 0,
    `"${(u.phone_number || '').replace(/"/g, '""')}"`,
    `"${u.raw?.created_at ? new Date(u.raw.created_at).toLocaleDateString() : 'N/A'}"`,
  ])

  const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n')
  const encodedUri = encodeURI(csvContent)
  const link = document.createElement('a')
  link.setAttribute('href', encodedUri)
  link.setAttribute('download', `assetflow-users-${new Date().toISOString().slice(0, 10)}.csv`)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  showToast(`Exported ${users.value.length} users to CSV`)
}

// Modals
function openAddModal() {
  isEditing.value = false
  editingUser.value = null
  form.value = {
    name: '',
    email: '',
    password: '',
    role: 'Designer',
    active: true,
    phone_number: '',
  }
  avatarFile.value = null
  avatarPreview.value = null
  showInviteModal.value = true
}

function openEditModal(user, e) {
  if (e) e.stopPropagation()
  isEditing.value = true
  editingUser.value = user
  form.value = {
    name: user.name,
    email: user.email,
    password: '',
    role: user.role || 'Designer',
    active: user.active !== false,
    phone_number: user.phone_number || '',
  }
  avatarFile.value = null
  avatarPreview.value = user.avatar_url || user.raw?.avatar_url || null
  showInviteModal.value = true
}

function openUserDetails(user) {
  selectedUserDetail.value = user
  showUserDetailsModal.value = true
}

function closeUserDetailsModal() {
  showUserDetailsModal.value = false
  selectedUserDetail.value = null
  if (route.query.viewUser || route.query.userId || route.query.user) {
    const q = { ...route.query }
    delete q.viewUser
    delete q.userId
    delete q.user
    router.replace({ query: q })
  }
}

function checkRouteUserDetail() {
  const target = route.query.viewUser || route.query.userId || route.query.user
  if (target && users.value.length > 0) {
    const targetStr = String(target).trim().toLowerCase()
    const found = users.value.find(u => {
      const uId = String(u.id || '').toLowerCase()
      const uUserId = String(u.user_id || '').toLowerCase()
      const uName = String(u.name || '').trim().toLowerCase()
      const uEmail = String(u.email || '').trim().toLowerCase()
      return uId === targetStr || uUserId === targetStr || uName === targetStr || uEmail === targetStr
    })
    if (found) {
      openUserDetails(found)
    }
  }
}

watch(
  () => [route.query.viewUser, route.query.userId, route.query.user, users.value.length],
  () => {
    checkRouteUserDetail()
  }
)

function handleAvatarChange(e) {
  const f = e.target.files && e.target.files[0]
  if (!f) return
  avatarFile.value = f
  try {
    avatarPreview.value = URL.createObjectURL(f)
  } catch {
    avatarPreview.value = null
  }
}

async function uploadAvatar(file, folderPath = 'user-avatars') {
  if (!file) return null
  try {
    const timestamp = Date.now()
    const filename = `${folderPath}/${timestamp}-${file.name.replace(/\s+/g, '_')}`
    const { data, error: uploadErr } = await supabase.storage
      .from('avatars')
      .upload(filename, file, {
        contentType: file.type || 'application/octet-stream',
        upsert: true,
      })
    if (uploadErr) throw uploadErr

    const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(data.path)
    return urlData.publicUrl || null
  } catch (err) {
    console.error('uploadAvatar err', err)
    return null
  }
}

function getInitials(name) {
  if (!name) return '?'
  return name
    .split(' ')
    .filter(Boolean)
    .map(n => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

function formatDate(value) {
  if (!value) return 'N/A'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return 'N/A'
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

async function createUser() {
  if (!form.value.name.trim()) {
    showToast('Please enter full name', 'error')
    return
  }
  if (!form.value.email.trim()) {
    showToast('Please enter a valid email', 'error')
    return
  }
  if (!form.value.password || form.value.password.length < 6) {
    showToast('Password must be at least 6 characters', 'error')
    return
  }

  isSubmitting.value = true
  try {
    let avatarUrl = null
    if (avatarFile.value) {
      avatarUrl = await uploadAvatar(avatarFile.value, 'user-avatars')
    }

    // Create user via isolated non-persisting client with isolated storage to prevent duplicate GoTrueClient instances warning
    const tempAuthClient = createClient(
      import.meta.env.VITE_SUPABASE_URL,
      import.meta.env.VITE_SUPABASE_ANON_KEY,
      {
        auth: {
          storageKey: `sb-temp-auth-${Date.now()}-${Math.random().toString(36).substring(2)}`,
          storage: {
            getItem: () => null,
            setItem: () => {},
            removeItem: () => {},
          },
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      }
    )

    const cleanEmail = form.value.email.trim().toLowerCase()

    const { data: signUpData, error: signUpError } = await tempAuthClient.auth.signUp({
      email: cleanEmail,
      password: form.value.password,
      options: {
        data: {
          display_name: form.value.name.trim(),
          phone: form.value.phone_number.trim(),
          role: form.value.role,
        },
      },
    })
    if (signUpError) throw signUpError

    // If identities is empty, Supabase did not register the user because email already exists
    if (signUpData?.user?.identities?.length === 0) {
      throw new Error(
        `User with email "${cleanEmail}" is already registered. If you need to change their password, please use the Edit User option or have them reset their password.`
      )
    }

    const userId = signUpData?.user?.id
    if (!userId) throw new Error('Unable to generate authentication user record.')

    const profilePayload = {
      user_id: userId,
      name: form.value.name.trim(),
      email: cleanEmail,
      role: form.value.role,
      active: form.value.active,
      phone_number: form.value.phone_number.trim(),
      avatar_url: avatarUrl,
    }

    const { error: profileError } = await supabase
      .from('users')
      .upsert(profilePayload, { onConflict: 'user_id' })
    if (profileError) throw profileError

    showInviteModal.value = false
    showToast(`User account for ${form.value.name} created successfully!`)
    await fetchUsers()
  } catch (err) {
    console.error('createUser error', err)
    showToast('Failed to create user: ' + (err.message || err), 'error')
  } finally {
    isSubmitting.value = false
  }
}

async function updateUser() {
  if (!editingUser.value) return
  if (!form.value.name.trim()) {
    showToast('Please enter full name', 'error')
    return
  }

  isSubmitting.value = true
  try {
    const field = editingUser.value.dbIdField || 'id'
    const value = editingUser.value.dbIdValue || editingUser.value.id

    const payload = {
      name: form.value.name.trim(),
      email: form.value.email.trim().toLowerCase(),
      role: form.value.role,
      active: form.value.active,
      phone_number: form.value.phone_number.trim(),
      updated_at: new Date().toISOString(),
    }

    if (avatarFile.value) {
      const prevAvatarUrl = editingUser.value?.avatar_url || editingUser.value?.raw?.avatar_url
      const prefix = value || 'user'
      const publicUrl = await uploadAvatar(avatarFile.value, `user-${prefix}`)
      if (publicUrl) {
        payload.avatar_url = publicUrl
        if (prevAvatarUrl) {
          deleteAvatarStorage(prevAvatarUrl).catch(e => console.warn('Delete old avatar notice:', e))
        }
      }
    }

    const { error } = await supabase
      .from('users')
      .update(payload)
      .eq(field, value)
    if (error) throw error

    // If an administrator provided a new password, attempt to reset it via RPC
    if (form.value.password && form.value.password.length >= 6) {
      const targetUserId = editingUser.value.user_id || editingUser.value.dbIdValue || editingUser.value.id
      try {
        const { error: rpcErr } = await supabase.rpc('admin_set_user_password', {
          target_user_id: targetUserId,
          new_password: form.value.password,
        })
        if (rpcErr) {
          console.warn('admin_set_user_password RPC notice:', rpcErr)
        } else {
          showToast('User profile & password updated successfully')
        }
      } catch (pwErr) {
        console.warn('Password update RPC not available or failed:', pwErr)
      }
    } else {
      showToast('User profile updated successfully')
    }

    showInviteModal.value = false
    editingUser.value = null
    await fetchUsers()
  } catch (err) {
    console.error('updateUser error', err)
    showToast('Failed to update user: ' + (err.message || err), 'error')
  } finally {
    isSubmitting.value = false
  }
}

async function deleteUser(user, e) {
  if (e) e.stopPropagation()
  const confirmed = confirm(
    `Are you sure you want to delete user "${user.name || user.email}"?\n\nThis will remove their profile and unassign active assets. This action cannot be undone.`
  )
  if (!confirmed) return

  try {
    const userId = user.user_id || user.dbIdValue || user.id
    if (!userId) throw new Error('Cannot resolve target user identifier.')

    // 1. Clean up user's avatar and uploaded asset files in storage
    await deleteUserStorage(userId, user.avatar_url || user.raw?.avatar_url)

    // 2. Database records deletion
    await supabase.from('comments').delete().eq('comment_by', userId)

    const { data: userAssets } = await supabase
      .from('assets')
      .select('asset_id')
      .eq('uploaded_by', userId)

    if (userAssets && userAssets.length > 0) {
      const assetIds = userAssets.map(a => a.asset_id)
      await supabase.from('comments').delete().in('asset_id', assetIds)
      await supabase.from('asset_versions').delete().in('asset_id', assetIds)
      await supabase.from('assets').delete().in('asset_id', assetIds)
    }

    await supabase.from('assets').update({ approved_by: null }).eq('approved_by', userId)

    const { error: authError } = await supabase.rpc('delete_auth_user', {
      target_user_id: userId,
    })
    if (authError) throw authError

    showToast(`User ${user.name || user.email} deleted successfully`)
    await fetchUsers()
  } catch (err) {
    console.error('deleteUser error', err)
    showToast('Failed to delete user: ' + (err.message || err), 'error')
  }
}

let usersSubscription = null

onMounted(() => {
  fetchUsers()
  adminStore.fetchStats()

  usersSubscription = supabase
    .channel('admin-users-channel')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'users' }, () => {
      fetchUsers()
      adminStore.fetchStats()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => {
      fetchUsers()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'assets' }, () => {
      fetchUsers()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'project_tasks' }, () => {
      fetchUsers()
    })
    .subscribe()
})

onBeforeUnmount(() => {
  if (usersSubscription) {
    supabase.removeChannel(usersSubscription)
    usersSubscription = null
  }
})
</script>

<template>
  <DashboardLayout>
    <div class="creative-users-container">
      <!-- Breadcrumb Navigation -->
      <Breadcrumbs
        :items="[
          { label: 'Admin', to: '/admin/dashboard' },
          { label: 'User Directory' },
        ]"
      />

      <!-- Toast Notification Alert -->
      <transition name="slide-fade">
        <div v-if="toast.show" class="toast-banner" :class="toast.type">
          <div class="toast-dot"></div>
          <span>{{ toast.message }}</span>
        </div>
      </transition>

      <!-- 1. Creative Hero Header Card -->
      <div class="hero-header-card">
        <div class="hero-text-wrap">
          <div class="hero-badge">
            <span class="pulse-dot"></span>
            Creative Team & Role Directory
          </div>
          <div class="hero-title-row">
            <h1 class="hero-main-title">User Management</h1>
            <span class="assets-count-chip">{{ filteredUsers.length }} users</span>
          </div>
          <p class="hero-subtitle">
            Configure creative leads, designers, account service specialists, and administrative platform permissions.
          </p>
        </div>

        <div class="hero-actions">
          <button
            class="btn-action-refresh"
            title="Download team roster as CSV"
            @click="exportUsersCSV"
          >
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
              <polyline points="7 10 12 15 17 10"/>
              <line x1="12" y1="15" x2="12" y2="3"/>
            </svg>
            <span>Export CSV</span>
          </button>

          <button
            class="btn-action-refresh"
            :class="{ spinning: isRefreshing }"
            title="Refresh Directory"
            @click="refreshData"
          >
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M23 4v6h-6M1 20v-6h6"/>
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
            </svg>
            <span>Sync</span>
          </button>

          <button class="btn-primary-creative" @click="openAddModal">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.5">
              <line x1="12" y1="5" x2="12" y2="19"/>
              <line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
            <span>Add Team Member</span>
          </button>
        </div>
      </div>

      <!-- 2. KPI Metrics Grid (Creative Dashboard Style) -->
      <div class="metrics-grid">
        <!-- 1. Total Team -->
        <div class="metric-card">
          <div class="metric-icon-wrap blue">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
              <circle cx="9" cy="7" r="4"/>
              <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
              <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
            </svg>
          </div>
          <div class="metric-info">
            <span class="metric-label">Total Members</span>
            <div class="metric-value-row">
              <span class="metric-number">{{ totalUsersCount }}</span>
              <span class="metric-sub">registered</span>
            </div>
          </div>
        </div>

        <!-- 2. Active Accounts -->
        <div class="metric-card">
          <div class="metric-icon-wrap emerald">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
              <polyline points="22 4 12 14.01 9 11.01"/>
            </svg>
          </div>
          <div class="metric-info">
            <span class="metric-label">Active Accounts</span>
            <div class="metric-value-row">
              <span class="metric-number">{{ activeUsersCount }}</span>
              <span class="metric-sub">{{ Math.round((activeUsersCount / (totalUsersCount || 1)) * 100) }}% online</span>
            </div>
          </div>
        </div>

        <!-- 3. Creative Production Team -->
        <div class="metric-card">
          <div class="metric-icon-wrap purple">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"/>
              <path d="m4.93 4.93 4.24 4.24"/>
              <path d="m14.83 9.17 4.24-4.24"/>
              <path d="m14.83 14.83 4.24 4.24"/>
              <path d="m9.17 14.83-4.24 4.24"/>
              <circle cx="12" cy="12" r="4"/>
            </svg>
          </div>
          <div class="metric-info">
            <span class="metric-label">Creative Production</span>
            <div class="metric-value-row">
              <span class="metric-number">{{ creativeTeamCount }}</span>
              <span class="metric-sub">leads & designers</span>
            </div>
          </div>
        </div>

        <!-- 4. Administrators -->
        <div class="metric-card">
          <div class="metric-icon-wrap amber">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
            </svg>
          </div>
          <div class="metric-info">
            <span class="metric-label">Administrators</span>
            <div class="metric-value-row">
              <span class="metric-number">{{ adminCount }}</span>
              <span class="metric-sub">system access</span>
            </div>
          </div>
        </div>
      </div>

      <!-- 3. Controls & Filter Bar (Creative Style) -->
      <div class="controls-card">
        <!-- Left: Search & Role Filter Tabs -->
        <div class="controls-left">
          <!-- Search Field -->
          <div class="search-field-wrapper">
            <svg viewBox="0 0 24 24" width="16" height="16" class="search-input-icon">
              <circle cx="11" cy="11" r="8" stroke="currentColor" stroke-width="2" fill="none"/>
              <path d="M21 21L16.65 16.65" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            </svg>
            <input
              v-model="searchQuery"
              type="text"
              placeholder="Search by name, email, phone, role..."
              class="search-input-element"
            />
            <button
              v-if="searchQuery"
              class="search-clear-btn"
              title="Clear search"
              @click="searchQuery = ''"
            >
              ✕
            </button>
          </div>

          <!-- Creative Role Tabs with live count badges -->
          <div class="status-tab-group">
            <button
              v-for="tab in roleTabs"
              :key="tab.value"
              class="status-tab-btn"
              :class="{ active: roleFilter === tab.value }"
              @click="roleFilter = tab.value"
            >
              <span v-if="tab.dotColor" class="status-tab-dot" :style="{ backgroundColor: tab.dotColor }"></span>
              <span>{{ tab.label }}</span>
              <span class="tab-count-badge">{{ tab.count }}</span>
            </button>
          </div>
        </div>

        <!-- Right: Status Filter, Sort, View Switcher -->
        <div class="controls-right">
          <!-- Status Filter Dropdown -->
          <div class="type-filter-group">
            <select v-model="statusFilter" class="type-select">
              <option value="all">All Statuses</option>
              <option value="active">Active Accounts</option>
              <option value="inactive">Inactive Accounts</option>
            </select>
          </div>

          <!-- Sort Dropdown -->
          <div class="sort-selector-wrapper">
            <span class="sort-label">Sort:</span>
            <select v-model="sortBy" class="sort-select">
              <option value="newest">Newest Added</option>
              <option value="name">Name (A → Z)</option>
              <option value="projects">Most Projects</option>
              <option value="lastActive">Recent Activity</option>
            </select>
          </div>

          <!-- Page Size Dropdown -->
          <div class="type-filter-group">
            <select v-model="pageSize" class="type-select">
              <option :value="10">10 / page</option>
              <option :value="25">25 / page</option>
              <option :value="50">50 / page</option>
              <option value="all">Show All ({{ filteredUsers.length }})</option>
            </select>
          </div>

          <!-- View Mode Toggle -->
          <div class="view-mode-toggle">
            <button
              class="view-mode-btn"
              :class="{ active: isGridView }"
              title="Gallery Card View"
              @click="isGridView = true"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="3" width="7" height="7" rx="1.5"/>
                <rect x="14" y="3" width="7" height="7" rx="1.5"/>
                <rect x="14" y="14" width="7" height="7" rx="1.5"/>
                <rect x="3" y="14" width="7" height="7" rx="1.5"/>
              </svg>
            </button>
            <button
              class="view-mode-btn"
              :class="{ active: !isGridView }"
              title="List / Table View"
              @click="isGridView = false"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="8" y1="6" x2="21" y2="6"/>
                <line x1="8" y1="12" x2="21" y2="12"/>
                <line x1="8" y1="18" x2="21" y2="18"/>
                <line x1="3" y1="6" x2="3.01" y2="6"/>
                <line x1="3" y1="12" x2="3.01" y2="12"/>
                <line x1="3" y1="18" x2="3.01" y2="18"/>
              </svg>
            </button>
          </div>
        </div>
      </div>

      <!-- Active Filter Banner (Creative Style) -->
      <div v-if="activeFilterCount > 0" class="active-filter-banner">
        <div class="active-filter-text">
          Showing <strong>{{ filteredUsers.length }}</strong> of {{ users.length }} team members
          <span v-if="roleFilter !== 'all'"> • Role: <strong>{{ roleFilter }}</strong></span>
          <span v-if="statusFilter !== 'all'"> • Status: <strong>{{ statusFilter }}</strong></span>
          <span v-if="searchQuery"> • Search: "<strong>{{ searchQuery }}</strong>"</span>
        </div>
        <button class="btn-clear-all-filters" @click="clearAllFilters">
          Clear Filters ✕
        </button>
      </div>

      <!-- Loading State -->
      <div v-if="loading" class="creative-loading-state">
        <div class="spinner"></div>
        <p>Loading creative team directory...</p>
      </div>

      <!-- Empty State -->
      <div v-else-if="filteredUsers.length === 0" class="empty-state-card">
        <div class="empty-icon-circle">
          <svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="#94a3b8" stroke-width="1.5">
            <circle cx="12" cy="7" r="4"/>
            <path d="M6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2"/>
          </svg>
        </div>
        <h3 class="empty-title">No team members match your criteria</h3>
        <p class="empty-subtext">
          {{ searchQuery ? `No users matching "${searchQuery}". Try a different keyword or reset filters.` : 'No users found under the selected filters.' }}
        </p>
        <button class="btn-reset-filters" @click="clearAllFilters">
          Reset Filters
        </button>
      </div>

      <!-- VIEW 1: Modern Creative Card Grid -->
      <div v-else-if="isGridView" class="creative-cards-grid">
        <div
          v-for="user in paginatedUsers"
          :key="user.id"
          class="user-creative-card"
          @click="openUserDetails(user)"
        >
          <!-- Card Header Banner with gradient & status -->
          <div
            class="card-top-strip"
            :style="{
              background: `linear-gradient(135deg, ${getRoleMeta(user.role).border} 0%, ${getRoleMeta(user.role).bg} 100%)`,
            }"
          >
            <span class="card-role-badge" :style="{ color: getRoleMeta(user.role).accent }">
              {{ user.role }}
            </span>

            <button
              class="card-status-chip"
              :class="user.active ? 'active' : 'inactive'"
              :title="`Click to mark as ${user.active ? 'Inactive' : 'Active'}`"
              @click.stop="toggleUserStatus(user, $event)"
            >
              <span class="chip-dot"></span>
              {{ user.active ? 'Active' : 'Inactive' }}
            </button>
          </div>

          <!-- Card Profile Body -->
          <div class="card-profile-body">
            <div class="profile-avatar-circle">
              <img
                v-if="user.avatar_url"
                :src="user.avatar_url"
                alt="Avatar"
                class="avatar-photo"
              />
              <div v-else class="avatar-letters">
                {{ getInitials(user.name) }}
              </div>
              <span
                class="avatar-online-pip"
                :class="user.active ? 'online' : 'offline'"
              ></span>
            </div>

            <h3 class="profile-name" :title="user.name">{{ user.name }}</h3>
            <p class="profile-email" :title="user.email">{{ user.email }}</p>

            <!-- Workload & Activity Pill Group -->
            <div class="card-meta-chips">
              <template v-if="user.isDesigner">
                <div class="meta-chip workload" :class="{ active: (user.activeCount || 0) > 0 }">
                  <span class="chip-icon">⚡</span>
                  <span>{{ user.activeCount || 0 }} {{ (user.activeCount || 0) === 1 ? 'Task' : 'Tasks' }} Handled Now</span>
                </div>
                <div v-if="(user.completedCount || 0) > 0" class="meta-chip complete active">
                  <span class="chip-icon">✓</span>
                  <span>{{ user.completedCount }} Complete</span>
                </div>
              </template>
              <template v-else>
                <div class="meta-chip workload" :class="{ active: (user.activeCount || 0) > 0 }">
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
                  </svg>
                  <span>{{ user.activeCount || 0 }} {{ (user.activeCount || 0) === 1 ? 'Project' : 'Projects' }} Handled Now</span>
                </div>
                <div v-if="(user.completedCount || 0) > 0" class="meta-chip complete active">
                  <span class="chip-icon">✓</span>
                  <span>{{ user.completedCount }} Complete</span>
                </div>
              </template>
              <div class="meta-chip activity">
                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="10"/>
                  <polyline points="12 6 12 12 16 14"/>
                </svg>
                <span>{{ user.lastActive }}</span>
              </div>
            </div>
          </div>

          <!-- Card Action Review Bar (matching creative review bar) -->
          <div class="card-review-bar" @click.stop>
            <button
              class="btn-card-act inspect"
              title="Inspect User Details"
              @click="openUserDetails(user)"
            >
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                <circle cx="12" cy="12" r="3"/>
              </svg>
              <span>Profile</span>
            </button>

            <button
              class="btn-card-act edit"
              title="Edit Profile"
              @click="openEditModal(user, $event)"
            >
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
              </svg>
              <span>Edit</span>
            </button>

            <button
              class="btn-card-act delete"
              title="Delete User"
              @click="deleteUser(user, $event)"
            >
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="3 6 5 6 21 6"/>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
              </svg>
            </button>
          </div>
        </div>
      </div>

      <!-- VIEW 2: Creative Data Table -->
      <div v-else class="creative-table-card">
        <div class="table-responsive">
          <table class="creative-table">
            <thead>
              <tr>
                <th class="th-user">Team Member</th>
                <th class="th-role">Role</th>
                <th class="th-workload">Current Workload</th>
                <th class="th-status">Account Status</th>
                <th class="th-activity">Last Active</th>
                <th class="th-actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="user in paginatedUsers"
                :key="user.id"
                class="creative-table-row"
                @click="openUserDetails(user)"
              >
                <!-- Member profile -->
                <td class="td-user">
                  <div class="member-profile-cell">
                    <div class="table-avatar-wrap">
                      <img
                        v-if="user.avatar_url"
                        :src="user.avatar_url"
                        alt="Avatar"
                        class="table-avatar-img"
                      />
                      <div v-else class="table-avatar-fallback">
                        {{ getInitials(user.name) }}
                      </div>
                      <span
                        class="table-online-dot"
                        :class="user.active ? 'online' : 'offline'"
                      ></span>
                    </div>

                    <div class="member-names">
                      <span class="member-title">{{ user.name }}</span>
                      <span class="member-sub">{{ user.email }}</span>
                    </div>
                  </div>
                </td>

                <!-- Role -->
                <td class="td-role">
                  <span
                    class="creative-role-pill"
                    :style="{
                      background: getRoleMeta(user.role).bg,
                      color: getRoleMeta(user.role).text,
                      borderColor: getRoleMeta(user.role).border,
                    }"
                  >
                    <span
                      class="role-dot"
                      :style="{ background: getRoleMeta(user.role).accent }"
                    ></span>
                    {{ user.role }}
                  </span>
                </td>

                <!-- Workload -->
                <td class="td-workload">
                  <div class="workload-pill-group-cell">
                    <template v-if="user.isDesigner">
                      <span class="workload-chip-badge" :class="(user.activeCount || 0) > 0 ? 'chip-active-work' : 'chip-idle'">
                        <span class="chip-icon">⚡</span>
                        <strong>{{ user.activeCount || 0 }}</strong> {{ (user.activeCount || 0) === 1 ? 'Active Task' : 'Active Tasks' }}
                      </span>
                      <span v-if="(user.completedCount || 0) > 0" class="workload-chip-badge chip-completed" style="margin-left: 6px;">
                        <span class="chip-icon">✓</span>
                        <strong>{{ user.completedCount }}</strong> Complete
                      </span>
                    </template>
                    <template v-else>
                      <span class="workload-chip-badge" :class="(user.activeCount || 0) > 0 ? 'chip-active-work' : 'chip-idle'">
                        <span class="chip-icon">📁</span>
                        <strong>{{ user.activeCount || 0 }}</strong> {{ (user.activeCount || 0) === 1 ? 'Active Project' : 'Active Projects' }}
                      </span>
                      <span v-if="(user.completedCount || 0) > 0" class="workload-chip-badge chip-completed" style="margin-left: 6px;">
                        <span class="chip-icon">✓</span>
                        <strong>{{ user.completedCount }}</strong> Complete
                      </span>
                    </template>
                  </div>
                </td>

                <!-- Status (interactive toggle) -->
                <td class="td-status" @click.stop>
                  <button
                    class="card-status-chip table-mode"
                    :class="user.active ? 'active' : 'inactive'"
                    @click="toggleUserStatus(user, $event)"
                  >
                    <span class="chip-dot"></span>
                    {{ user.active ? 'Active' : 'Inactive' }}
                  </button>
                </td>

                <!-- Last Active -->
                <td class="td-activity">
                  <span class="last-seen-text">{{ user.lastActive }}</span>
                </td>

                <!-- Actions -->
                <td class="td-actions" @click.stop>
                  <div class="table-actions-row">
                    <button
                      class="tbl-action-btn view"
                      title="View Details"
                      @click="openUserDetails(user)"
                    >
                      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                        <circle cx="12" cy="12" r="3"/>
                      </svg>
                    </button>
                    <button
                      class="tbl-action-btn edit"
                      title="Edit User"
                      @click="openEditModal(user, $event)"
                    >
                      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                      </svg>
                    </button>
                    <button
                      class="tbl-action-btn delete"
                      title="Delete User"
                      @click="deleteUser(user, $event)"
                    >
                      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                        <polyline points="3 6 5 6 21 6"/>
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                      </svg>
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Creative Pagination Bar -->
      <div v-if="filteredUsers.length > 0" class="creative-pagination-bar">
        <div class="pagination-info">
          Showing <strong>{{ showingRangeText }}</strong> of <strong>{{ filteredUsers.length }}</strong> team members
        </div>

        <div class="pagination-right-controls">
          <div class="page-size-selector">
            <span class="page-size-label">Rows per page:</span>
            <select v-model="pageSize" class="page-size-select">
              <option :value="10">10</option>
              <option :value="25">25</option>
              <option :value="50">50</option>
              <option value="all">All ({{ filteredUsers.length }})</option>
            </select>
          </div>

          <div v-if="totalPages > 1 && pageSize !== 'all'" class="pagination-buttons">
            <button
              class="btn-page-nav"
              :disabled="currentPage === 1"
              title="Previous Page"
              @click="goToPage(currentPage - 1)"
            >
              ‹ Prev
            </button>
            <template v-for="page in totalPages" :key="page">
              <button
                v-if="page === 1 || page === totalPages || (page >= currentPage - 1 && page <= currentPage + 1)"
                class="btn-page-num"
                :class="{ active: page === currentPage }"
                @click="goToPage(page)"
              >
                {{ page }}
              </button>
              <span v-else-if="page === currentPage - 2 || page === currentPage + 2" class="page-ellipsis">…</span>
            </template>
            <button
              class="btn-page-nav"
              :disabled="currentPage === totalPages"
              title="Next Page"
              @click="goToPage(currentPage + 1)"
            >
              Next ›
            </button>
          </div>
        </div>
      </div>

        <!-- Workspace Governance removed from this page -->
        <div v-if="false" class="creative-insight-card">
          <div class="card-title-group">
            <h2 class="insight-title">Workspace Governance</h2>
            <span class="count-pill">Security</span>
          </div>
          <p class="insight-sub">Administrative shortcuts and platform access audit</p>

          <div class="governance-actions-list">
            <div class="gov-item" @click="exportUsersCSV">
              <div class="gov-icon green">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                  <polyline points="7 10 12 15 17 10"/>
                  <line x1="12" y1="15" x2="12" y2="3"/>
                </svg>
              </div>
              <div class="gov-meta">
                <span class="gov-title">Export Team Roster (CSV)</span>
                <span class="gov-sub">Download compliance snapshot</span>
              </div>
              <span class="gov-arrow">→</span>
            </div>

            <router-link to="/admin/audit-logs" class="gov-item">
              <div class="gov-icon blue">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                  <polyline points="14 2 14 8 20 8"/>
                </svg>
              </div>
              <div class="gov-meta">
                <span class="gov-title">System Audit Trail</span>
                <span class="gov-sub">Track real-time admin operations</span>
              </div>
              <span class="gov-arrow">→</span>
            </router-link>

            <router-link to="/admin/settings" class="gov-item">
              <div class="gov-icon purple">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="3"/>
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>
                </svg>
              </div>
              <div class="gov-meta">
                <span class="gov-title">Platform Configuration</span>
                <span class="gov-sub">Authentication and roles policy</span>
              </div>
              <span class="gov-arrow">→</span>
            </router-link>
          </div>
        </div>

      <!-- =========================================================
           USER DETAILS MODAL (Creative Modal Style - Full Breakdown)
           ========================================================= -->
      <div
        v-if="showUserDetailsModal && selectedUserDetail"
        class="creative-modal-overlay"
        @click.self="closeUserDetailsModal"
      >
        <div class="creative-modal-card user-detail-expanded-modal">
          <div class="modal-top-bar">
            <div class="modal-badge-group">
              <span class="modal-role-pill" :style="{ background: getRoleMeta(selectedUserDetail.role).bg, color: getRoleMeta(selectedUserDetail.role).text }">
                {{ selectedUserDetail.role }}
              </span>
              <span class="modal-status-badge" :class="selectedUserDetail.active ? 'active' : 'inactive'">
                <span class="chip-dot"></span>
                {{ selectedUserDetail.active ? 'Active' : 'Inactive' }}
              </span>
            </div>
            <button class="btn-close-modal" @click="closeUserDetailsModal">✕</button>
          </div>

          <div class="modal-body-content">
            <!-- Profile Hero -->
            <div class="modal-user-hero">
              <div class="modal-avatar-lg">
                <img
                  v-if="selectedUserDetail.avatar_url"
                  :src="selectedUserDetail.avatar_url"
                  alt="Avatar"
                />
                <span v-else class="modal-avatar-initials">
                  {{ getInitials(selectedUserDetail.name) }}
                </span>
                <span class="online-indicator" :class="{ 'is-active': selectedUserDetail.active }"></span>
              </div>
              <div class="modal-titles">
                <div class="modal-name-row">
                  <h3 class="modal-name">{{ selectedUserDetail.name }}</h3>
                  <span class="lead-capacity-chip" :class="(selectedUserDetail.activeCount || 0) === 0 ? 'cap-available' : (selectedUserDetail.activeCount || 0) <= 3 ? 'cap-optimal' : 'cap-high'">
                    {{ (selectedUserDetail.activeCount || 0) === 0 ? 'Available' : (selectedUserDetail.activeCount || 0) <= 3 ? 'Optimal' : 'High Workload' }}
                  </span>
                </div>
                <div class="modal-contact-row">
                  <span class="modal-email">{{ selectedUserDetail.email }}</span>
                  <span v-if="selectedUserDetail.phone_number" class="modal-contact-sep">·</span>
                  <span v-if="selectedUserDetail.phone_number" class="modal-phone">📞 {{ selectedUserDetail.phone_number }}</span>
                </div>
                <span v-if="selectedUserDetail.user_id" class="modal-id-tag">ID: {{ selectedUserDetail.user_id }}</span>
              </div>
            </div>

            <!-- Meta Chips Row -->
            <!-- Meta Chips Row -->
            <div class="card-meta-chips" style="margin-bottom: 16px;">
              <div class="meta-chip workload" :class="{ active: (selectedUserDetail.activeCount || 0) > 0 }">
                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
                </svg>
                <span>{{ selectedUserDetail.activeCount || 0 }} {{ selectedUserDetail.isDesigner ? 'Tasks' : 'Projects' }} Handled Right Now</span>
              </div>
              <div class="meta-chip complete" :class="{ active: (selectedUserDetail.completedCount || 0) > 0 }">
                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>
                </svg>
                <span>{{ selectedUserDetail.completedCount || 0 }} {{ selectedUserDetail.isDesigner ? 'Tasks' : 'Projects' }} Complete</span>
              </div>
              <div class="meta-chip activity">
                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                </svg>
                <span>Last: {{ selectedUserDetail.lastActive }}</span>
              </div>
              <div class="meta-chip joined">
                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
                </svg>
                <span>Joined {{ selectedUserDetail.joinedDate || formatDate(selectedUserDetail.raw?.created_at) }}</span>
              </div>
            </div>

            <!-- 3 KPI Workload Metrics Row (Dynamic based on role) -->
            <div class="lead-metrics-row" style="margin-bottom: 20px;">
              <!-- Handle Right Now (Active) -->
              <div class="workload-stat-box active-workload-box">
                <div class="stat-top-line">
                  <span class="stat-icon-mini">⚡</span>
                  <span class="stat-title-label">
                    {{ selectedUserDetail.isDesigner ? 'TASKS HANDLING RIGHT NOW' : 'HANDLING RIGHT NOW' }}
                  </span>
                </div>
                <div class="stat-number-line">
                  <span class="stat-big-num active-color">{{ selectedUserDetail.activeCount || 0 }}</span>
                  <span class="stat-unit-label">
                    active {{ selectedUserDetail.isDesigner ? ((selectedUserDetail.activeCount || 0) === 1 ? 'task' : 'tasks') : ((selectedUserDetail.activeCount || 0) === 1 ? 'project' : 'projects') }}
                  </span>
                </div>
                <span class="stat-status-sub">
                  {{ (selectedUserDetail.activeCount || 0) > 0 ? (selectedUserDetail.isDesigner ? 'Assigned tasks in execution' : 'Currently in execution') : (selectedUserDetail.isDesigner ? 'No active tasks' : 'No active projects') }}
                </span>
              </div>

              <!-- Complete (Delivered) -->
              <div class="workload-stat-box completed-workload-box">
                <div class="stat-top-line">
                  <span class="stat-icon-mini">✅</span>
                  <span class="stat-title-label">
                    {{ selectedUserDetail.isDesigner ? 'COMPLETE TASKS' : 'COMPLETE PROJECTS' }}
                  </span>
                </div>
                <div class="stat-number-line">
                  <span class="stat-big-num complete-color">{{ selectedUserDetail.completedCount || 0 }}</span>
                  <span class="stat-unit-label">
                    delivered {{ selectedUserDetail.isDesigner ? ((selectedUserDetail.completedCount || 0) === 1 ? 'task' : 'tasks') : ((selectedUserDetail.completedCount || 0) === 1 ? 'project' : 'projects') }}
                  </span>
                </div>
                <span class="stat-status-sub">
                  {{ (selectedUserDetail.completedCount || 0) > 0 ? (selectedUserDetail.isDesigner ? 'Approved & submitted deliverables' : 'Sign-off complete') : 'None completed yet' }}
                </span>
              </div>

              <!-- Overall Progress / Velocity -->
              <div class="workload-stat-box summary-workload-box">
                <div class="stat-top-line">
                  <span class="stat-icon-mini">📊</span>
                  <span class="stat-title-label">
                    {{ selectedUserDetail.isDesigner ? 'TASK VELOCITY' : 'COMPLETION VELOCITY' }}
                  </span>
                </div>
                <div class="stat-number-line">
                  <span class="stat-big-num rate-color">{{ selectedUserDetail.completionRate || 0 }}%</span>
                  <span class="stat-unit-label">
                    of {{ selectedUserDetail.isDesigner ? (selectedUserDetail.totalTasks || 0) : (selectedUserDetail.totalProjects || 0) }} total
                  </span>
                </div>
                <div class="mini-progress-track">
                  <div
                    class="mini-progress-bar"
                    :style="{ width: `${selectedUserDetail.completionRate || 0}%` }"
                  ></div>
                </div>
              </div>
            </div>

            <!-- Rich Breakdown List -->
            <div class="modal-rich-breakdown-wrapper">
              <!-- === CASE 1: DESIGNER TASKS BREAKDOWN === -->
              <template v-if="selectedUserDetail.isDesigner">
                <!-- Group 1: Tasks Handled Right Now -->
                <div class="drawer-group">
                  <div class="drawer-group-head">
                    <span class="group-title-text">⚡ Tasks ({{ selectedUserDetail.tasks?.length || 0 }})</span>
                    <span class="group-sub-text">Assigned tasks and their current workflow status</span>
                  </div>

                  <div v-if="!selectedUserDetail.tasks || selectedUserDetail.tasks.length === 0" class="drawer-empty-group">
                    <span>No tasks currently assigned to this designer.</span>
                  </div>

                  <div v-else class="drawer-projects-list">
                    <div
                      v-for="task in selectedUserDetail.tasks"
                      :key="task.id"
                      class="drawer-project-item"
                    >
                      <div class="proj-main-info">
                        <span class="proj-item-name">{{ task.name }}</span>
                        <span class="proj-client-tag">📁 {{ task.projectName }}</span>
                      </div>

                      <div class="proj-status-cluster">
                        <span class="proj-status-pill" :class="task.status === 'Approved' ? 'pill-green' : task.status === 'In Progress' || task.status === 'Submitted' ? 'pill-blue' : (task.status === 'Revise' || task.status === 'Revision') ? 'pill-amber' : 'pill-slate'">
                          {{ task.status }}
                        </span>
                        <span v-if="task.deadline" class="proj-date-pill">Due {{ task.deadline }}</span>
                        <span v-else-if="task.startDate" class="proj-date-pill">Started {{ task.startDate }}</span>
                      </div>

                      <div class="proj-progress-col">
                        <div class="proj-progress-track">
                          <div class="proj-progress-fill" :style="{ width: `${task.progress}%` }"></div>
                        </div>
                        <span class="proj-pct-text">{{ task.progress }}%</span>
                      </div>

                    </div>
                  </div>
                </div>

                <!-- Group 2: Complete Tasks -->
                <div v-if="false" class="drawer-group" style="margin-top: 14px;">
                  <div class="drawer-group-head">
                    <span class="group-title-text">✅ Complete Tasks ({{ selectedUserDetail.completedTasks?.length || 0 }})</span>
                    <span class="group-sub-text">Approved deliverables and submitted milestone tasks</span>
                  </div>

                  <div v-if="!selectedUserDetail.completedTasks || selectedUserDetail.completedTasks.length === 0" class="drawer-empty-group">
                    <span>No completed tasks recorded yet.</span>
                  </div>

                  <div v-else class="drawer-projects-list">
                    <div
                      v-for="task in selectedUserDetail.completedTasks"
                      :key="task.id"
                      class="drawer-project-item completed-item"
                    >
                      <div class="proj-main-info">
                        <span class="proj-item-name">{{ task.name }}</span>
                        <span class="proj-client-tag">📁 {{ task.projectName }}</span>
                      </div>

                      <div class="proj-status-cluster">
                        <span class="proj-status-pill pill-green">
                          {{ task.status }}
                        </span>
                        <span v-if="task.deadline" class="proj-date-pill">Finished</span>
                      </div>

                      <div class="proj-progress-col">
                        <div class="proj-progress-track">
                          <div class="proj-progress-fill green" style="width: 100%;"></div>
                        </div>
                        <span class="proj-pct-text green">100%</span>
                      </div>

                    </div>
                  </div>
                </div>
              </template>

              <!-- === CASE 2: CREATIVE LEAD / MANAGER PROJECTS BREAKDOWN === -->
              <template v-else>
                <!-- Group 1: Handled Right Now -->
                <div class="drawer-group">
                  <div class="drawer-group-head">
                    <span class="group-title-text">⚡ Projects ({{ selectedUserDetail.allProjects?.length || 0 }})</span>
                    <span class="group-sub-text">Assigned projects and their current workflow status</span>
                  </div>

                  <div v-if="!selectedUserDetail.allProjects || selectedUserDetail.allProjects.length === 0" class="drawer-empty-group">
                    <span>No projects currently assigned to this lead.</span>
                  </div>

                  <div v-else class="drawer-projects-list">
                    <div
                      v-for="proj in selectedUserDetail.allProjects"
                      :key="proj.id"
                      class="drawer-project-item"
                    >
                      <div class="proj-main-info">
                        <router-link :to="`/admin/projects/${proj.id}`" class="proj-item-name">
                          {{ proj.name }}
                        </router-link>
                        <span class="proj-client-tag">🏢 {{ proj.client }}</span>
                      </div>

                      <div class="proj-status-cluster">
                        <span class="proj-status-pill" :class="['Approved', 'Completed'].includes(proj.status) ? 'pill-green' : proj.status === 'In Progress' || proj.status === 'Submitted' ? 'pill-blue' : proj.status === 'Revise' || proj.status === 'Revision' ? 'pill-amber' : 'pill-slate'">
                          {{ proj.status }}
                        </span>
                        <span v-if="proj.startDate" class="proj-date-pill">Started {{ proj.startDate }}</span>
                      </div>

                      <div class="proj-progress-col">
                        <div class="proj-progress-track">
                          <div class="proj-progress-fill" :style="{ width: `${proj.progress}%` }"></div>
                        </div>
                        <span class="proj-pct-text">{{ proj.progress }}%</span>
                      </div>

                    </div>
                  </div>
                </div>

                <!-- Group 2: Completed Projects -->
                <div v-if="false" class="drawer-group" style="margin-top: 14px;">
                  <div class="drawer-group-head">
                    <span class="group-title-text">✅ Complete Projects ({{ selectedUserDetail.completedProjects?.length || 0 }})</span>
                    <span class="group-sub-text">Delivered and approved campaigns</span>
                  </div>

                  <div v-if="!selectedUserDetail.completedProjects || selectedUserDetail.completedProjects.length === 0" class="drawer-empty-group">
                    <span>No completed projects recorded yet.</span>
                  </div>

                  <div v-else class="drawer-projects-list">
                    <div
                      v-for="proj in selectedUserDetail.completedProjects"
                      :key="proj.id"
                      class="drawer-project-item completed-item"
                    >
                      <div class="proj-main-info">
                        <router-link :to="`/admin/projects/${proj.id}`" class="proj-item-name">
                          {{ proj.name }}
                        </router-link>
                        <span class="proj-client-tag">🏢 {{ proj.client }}</span>
                      </div>

                      <div class="proj-status-cluster">
                        <span class="proj-status-pill pill-green">
                          {{ proj.status }}
                        </span>
                        <span v-if="proj.startDate" class="proj-date-pill">Started {{ proj.startDate }}</span>
                      </div>

                      <div class="proj-progress-col">
                        <div class="proj-progress-track">
                          <div class="proj-progress-fill green" style="width: 100%;"></div>
                        </div>
                        <span class="proj-pct-text green">100%</span>
                      </div>

                    </div>
                  </div>
                </div>
              </template>
            </div>
          </div>

          <div class="modal-footer-bar">
            <button class="btn-modal-secondary" @click="closeUserDetailsModal">
              Close
            </button>
            <button
              class="btn-primary-creative"
              @click="closeUserDetailsModal(); openEditModal(selectedUserDetail, $event)"
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
              </svg>
              <span>Edit Member</span>
            </button>
          </div>
        </div>
      </div>

      <!-- =========================================================
           ADD / EDIT USER MODAL (Creative Modal Style)
           ========================================================= -->
      <div
        v-if="showInviteModal"
        class="creative-modal-overlay"
        @click.self="showInviteModal = false"
      >
        <div class="creative-modal-card">
          <div class="modal-top-bar">
            <div>
              <h3 class="modal-form-title">{{ isEditing ? 'Edit Team Member' : 'Add Team Member' }}</h3>
              <p class="modal-form-sub">{{ isEditing ? 'Update profile and roles' : 'Create an authenticated user account' }}</p>
            </div>
            <button class="btn-close-modal" @click="showInviteModal = false">✕</button>
          </div>

          <div class="modal-body-content">
            <!-- Avatar Upload Area -->
            <div class="modal-avatar-uploader">
              <div class="avatar-uploader-circle" @click="$refs.avatarInput.click()">
                <img v-if="avatarPreview" :src="avatarPreview" alt="Avatar preview" class="avatar-preview-img" />
                <div v-else class="avatar-preview-letters">
                  {{ getInitials(form.name) }}
                </div>
                <div class="avatar-overlay-icon">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="white" stroke-width="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="17 8 12 3 7 8"/>
                    <line x1="12" y1="3" x2="12" y2="15"/>
                  </svg>
                </div>
              </div>
              <input
                ref="avatarInput"
                type="file"
                accept="image/*"
                style="display: none"
                @change="handleAvatarChange"
              />
              <div class="avatar-helper">
                <span class="avatar-title">{{ isEditing ? 'Change photo' : 'Upload photo' }}</span>
                <span class="avatar-desc">JPG, PNG or WebP up to 2MB</span>
              </div>
            </div>

            <!-- Form Grid -->
            <div class="modal-form-grid">
              <div class="form-item">
                <label class="item-label">Full Name *</label>
                <input
                  v-model="form.name"
                  type="text"
                  placeholder="e.g. Maya Lin"
                  class="creative-input"
                  required
                />
              </div>

              <div class="form-item">
                <label class="item-label">Email Address *</label>
                <input
                  v-model="form.email"
                  type="email"
                  placeholder="name@agency.com"
                  class="creative-input"
                  :disabled="isEditing"
                  required
                />
              </div>

              <div class="form-item">
                <label class="item-label">
                  {{ isEditing ? 'Reset Password (optional)' : 'Initial Password *' }}
                </label>
                <input
                  v-model="form.password"
                  type="password"
                  :placeholder="isEditing ? 'Leave blank to keep current password' : 'Min 6 characters'"
                  class="creative-input"
                  :required="!isEditing"
                  autocomplete="new-password"
                />
              </div>

              <div class="form-item">
                <label class="item-label">Phone Number</label>
                <input
                  v-model="form.phone_number"
                  type="tel"
                  placeholder="+1 (555) 000-0000"
                  class="creative-input"
                />
              </div>

              <div class="form-item">
                <label class="item-label">Department Role *</label>
                <select v-model="form.role" class="creative-input">
                  <option value="Admin">Admin (Full System Access)</option>
                  <option value="Creative Lead">Creative Lead (Review & Project Lead)</option>
                  <option value="Designer">Designer (Asset Creator)</option>
                  <option value="Account Service">Account Service (Client Liaison)</option>
                  <option value="User">User / Client (Standard Access)</option>
                  <option value="Client Reviewer">Client Reviewer</option>
                </select>
              </div>

              <div class="form-item">
                <label class="item-label">Account Status</label>
                <div class="status-toggle-pill">
                  <button
                    type="button"
                    class="toggle-choice"
                    :class="{ active: form.active === true }"
                    @click="form.active = true"
                  >
                    <span class="choice-dot green"></span>
                    Active
                  </button>
                  <button
                    type="button"
                    class="toggle-choice"
                    :class="{ active: form.active === false }"
                    @click="form.active = false"
                  >
                    <span class="choice-dot gray"></span>
                    Inactive
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div class="modal-footer-bar">
            <button
              class="btn-modal-secondary"
              :disabled="isSubmitting"
              @click="showInviteModal = false"
            >
              Cancel
            </button>
            <button
              class="btn-primary-creative"
              :disabled="isSubmitting"
              @click="isEditing ? updateUser() : createUser()"
            >
              {{ isSubmitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Member' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </DashboardLayout>
</template>

<style scoped>
/* Main Container matching CreativeLeadView */
.creative-users-container {
  padding: 32px 40px;
  background-color: #f8fafc;
  min-height: 100vh;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  color: #0f172a;
}

/* Toast Banner */
.toast-banner {
  position: fixed;
  top: 24px;
  right: 28px;
  z-index: 2000;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 20px;
  border-radius: 12px;
  font-size: 13px;
  font-weight: 700;
  box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.15);
}
.toast-banner.success {
  background: #0f172a;
  color: #f8fafc;
  border: 1px solid #334155;
}
.toast-banner.error {
  background: #ef4444;
  color: #ffffff;
}
.toast-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #10b981;
}
.toast-banner.error .toast-dot {
  background: #ffffff;
}
.slide-fade-enter-active, .slide-fade-leave-active {
  transition: all 0.25s ease;
}
.slide-fade-enter-from, .slide-fade-leave-to {
  transform: translateY(-12px);
  opacity: 0;
}

/* 1. Hero Header Card matching Creative Lead Workspace */
.hero-header-card {
  background: #ffffff;
  border-radius: 18px;
  padding: 28px 32px;
  border: 1px solid #eef2f6;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02), 0 6px 16px rgba(15, 23, 42, 0.02);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 24px;
  margin-bottom: 24px;
  flex-wrap: wrap;
}

.hero-badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: #eff6ff;
  color: #0152cc;
  padding: 4px 12px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.3px;
  text-transform: uppercase;
  margin-bottom: 8px;
}

.pulse-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background-color: #0152cc;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.25);
  animation: pulseAnimation 2s infinite;
}

@keyframes pulseAnimation {
  0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(1, 82, 204, 0.5); }
  70% { transform: scale(1); box-shadow: 0 0 0 6px rgba(1, 82, 204, 0); }
  100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(1, 82, 204, 0); }
}

.hero-title-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.hero-main-title {
  font-size: 26px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.5px;
}

.assets-count-chip {
  font-size: 12px;
  font-weight: 700;
  padding: 3px 10px;
  border-radius: 999px;
  background: #f1f5f9;
  color: #475569;
}

.hero-subtitle {
  font-size: 13.5px;
  color: #64748b;
  margin: 6px 0 0;
  max-width: 620px;
  line-height: 1.5;
}

.hero-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.btn-action-refresh {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #475569;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.18s ease;
}

.btn-action-refresh:hover {
  background: #f1f5f9;
  color: #0f172a;
  border-color: #cbd5e1;
}

.btn-action-refresh.spinning svg {
  animation: spin 0.6s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.btn-primary-creative {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  border-radius: 10px;
  border: none;
  background: #0152cc;
  color: #ffffff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.18s ease;
  box-shadow: 0 4px 12px rgba(1, 82, 204, 0.25);
}

.btn-primary-creative:hover {
  background: #0143a3;
  transform: translateY(-1px);
  box-shadow: 0 6px 16px rgba(1, 82, 204, 0.35);
}

/* 2. KPI Metrics Grid matching Creative Dashboard */
.metrics-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin-bottom: 24px;
}

.metric-card {
  background: #ffffff;
  border-radius: 16px;
  border: 1px solid #edf0f4;
  padding: 18px 20px;
  display: flex;
  align-items: center;
  gap: 16px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.015);
  transition: all 0.2s ease;
}

.metric-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 20px -6px rgba(15, 23, 42, 0.06);
}

.metric-icon-wrap {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.metric-icon-wrap.blue { background: #eff6ff; color: #0152cc; border: 1px solid #dbeafe; }
.metric-icon-wrap.emerald { background: #ecfdf5; color: #059669; border: 1px solid #a7f3d0; }
.metric-icon-wrap.purple { background: #faf5ff; color: #9333ea; border: 1px solid #e9d5ff; }
.metric-icon-wrap.amber { background: #eef2ff; color: #4f46e5; border: 1px solid #e0e7ff; }

.metric-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.metric-label {
  font-size: 11.5px;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.3px;
}

.metric-value-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.metric-number {
  font-size: 24px;
  font-weight: 800;
  color: #0f172a;
  line-height: 1;
}

.metric-sub {
  font-size: 12px;
  color: #94a3b8;
  font-weight: 600;
}

/* 3. Controls Card matching Creative Controls */
.controls-card {
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 16px;
  padding: 14px 20px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 20px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.015);
}

.controls-left {
  display: flex;
  align-items: center;
  gap: 14px;
  flex: 1;
  flex-wrap: wrap;
}

.search-field-wrapper {
  position: relative;
  width: 100%;
  max-width: 290px;
}

.search-input-icon {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: #94a3b8;
  pointer-events: none;
}

.search-input-element {
  width: 100%;
  padding: 9px 34px 9px 36px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  color: #0f172a;
  font-size: 13px;
  font-family: inherit;
  outline: none;
  box-sizing: border-box;
  transition: all 0.18s ease;
}

.search-input-element:focus {
  background: #ffffff;
  border-color: #0152cc;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.1);
}

.search-clear-btn {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  background: none;
  border: none;
  color: #94a3b8;
  cursor: pointer;
  font-size: 12px;
}

.search-clear-btn:hover {
  color: #ef4444;
}

/* Status Tab Group (Creative Lead style) */
.status-tab-group {
  display: flex;
  align-items: center;
  gap: 4px;
  background: #f1f5f9;
  padding: 4px;
  border-radius: 10px;
}

.status-tab-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: #64748b;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}

.status-tab-btn:hover {
  color: #0f172a;
}

.status-tab-btn.active {
  background: #ffffff;
  color: #0152cc;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

.status-tab-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.tab-count-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(100, 116, 139, 0.12);
  color: inherit;
}

.controls-right {
  display: flex;
  align-items: center;
  gap: 12px;
}

.type-select,
.sort-select {
  padding: 7px 12px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #334155;
  font-size: 12.5px;
  font-weight: 600;
  outline: none;
  cursor: pointer;
}

.type-select:focus,
.sort-select:focus {
  border-color: #0152cc;
}

.sort-selector-wrapper {
  display: flex;
  align-items: center;
  gap: 6px;
}

.sort-label {
  font-size: 12px;
  font-weight: 600;
  color: #64748b;
}

.view-mode-toggle {
  display: flex;
  align-items: center;
  gap: 2px;
  background: #f1f5f9;
  padding: 3px;
  border-radius: 8px;
}

.view-mode-btn {
  width: 32px;
  height: 32px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: #64748b;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s;
}

.view-mode-btn:hover {
  color: #0f172a;
}

.view-mode-btn.active {
  background: #ffffff;
  color: #0152cc;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
}

/* Active Filter Banner */
.active-filter-banner {
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  border-radius: 12px;
  padding: 10px 18px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
  font-size: 13px;
  color: #1e40af;
}

.btn-clear-all-filters {
  background: none;
  border: none;
  color: #0152cc;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  padding: 4px 8px;
  border-radius: 6px;
}

.btn-clear-all-filters:hover {
  background: #dbeafe;
}

/* Empty & Loading */
.creative-loading-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 60px 20px;
  color: #64748b;
}

.spinner {
  width: 32px;
  height: 32px;
  border: 3px solid #e2e8f0;
  border-top-color: #0152cc;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
  margin-bottom: 12px;
}

.empty-state-card {
  background: #ffffff;
  border: 1px dashed #cbd5e1;
  border-radius: 18px;
  padding: 60px 24px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.empty-icon-circle {
  width: 72px;
  height: 72px;
  border-radius: 20px;
  background: #f1f5f9;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 8px;
}

.empty-title {
  font-size: 18px;
  font-weight: 700;
  color: #1e293b;
  margin: 0;
}

.empty-subtext {
  font-size: 13.5px;
  color: #64748b;
  max-width: 420px;
  margin: 0;
}

.btn-reset-filters {
  padding: 9px 18px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #0152cc;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-reset-filters:hover {
  background: #eff6ff;
  border-color: #bfdbfe;
}

/* =========================================================
   VIEW 1: GALLERY CARD GRID (Creative Lead Style)
   ========================================================= */
.creative-cards-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 20px;
}

.user-creative-card {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 16px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.015);
  cursor: pointer;
  transition: all 0.22s cubic-bezier(0.16, 1, 0.3, 1);
  position: relative;
}

.user-creative-card:hover {
  transform: translateY(-4px);
  box-shadow: 0 12px 28px -6px rgba(15, 23, 42, 0.08);
  border-color: #cbd5e1;
}

.card-top-strip {
  height: 48px;
  padding: 10px 14px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.card-role-badge {
  font-size: 11.5px;
  font-weight: 800;
  letter-spacing: 0.3px;
  text-transform: uppercase;
}

.card-status-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  border: none;
  cursor: pointer;
}

.card-status-chip.active {
  background: #ffffff;
  color: #059669;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);
}

.card-status-chip.inactive {
  background: #f1f5f9;
  color: #64748b;
}

.chip-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.card-profile-body {
  padding: 0 16px 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.profile-avatar-circle {
  margin-top: -24px;
  width: 58px;
  height: 58px;
  border-radius: 50%;
  border: 3px solid #ffffff;
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.1);
  position: relative;
  overflow: visible;
  margin-bottom: 8px;
}

.avatar-photo {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  object-fit: cover;
}

.avatar-letters {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  background: linear-gradient(135deg, #0152cc 0%, #1e40af 100%);
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  font-weight: 800;
}

.avatar-online-pip {
  position: absolute;
  bottom: 0;
  right: 0;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 2px solid #ffffff;
}

.avatar-online-pip.online { background: #10b981; }
.avatar-online-pip.offline { background: #94a3b8; }

.profile-name {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
  max-width: 190px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.profile-email {
  font-size: 12px;
  color: #64748b;
  margin: 2px 0 10px;
  max-width: 190px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-meta-chips {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  justify-content: center;
}

.meta-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: 6px;
  font-size: 11.5px;
  font-weight: 600;
}

.meta-chip.workload {
  background: #f1f5f9;
  color: #475569;
}

.meta-chip.workload.active {
  background: #eff6ff;
  color: #0152cc;
}

.meta-chip.complete {
  background: #f8fafc;
  color: #64748b;
}

.meta-chip.complete.active {
  background: #ecfdf5;
  color: #059669;
}

.meta-chip.activity {
  background: #f8fafc;
  color: #64748b;
  border: 1px solid #f1f5f9;
}

.workload-pill-group-cell {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.workload-chip-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
}

.chip-active-work {
  background: #eff6ff;
  color: #0152cc;
  border: 1px solid #dbeafe;
}

.chip-completed {
  background: #ecfdf5;
  color: #059669;
  border: 1px solid #d1fae5;
}

.chip-idle {
  background: #f8fafc;
  color: #94a3b8;
  border: 1px solid #e2e8f0;
}

/* Card Review Bar */
.card-review-bar {
  padding: 10px 14px;
  border-top: 1px solid #f1f5f9;
  background: #fafafa;
  display: flex;
  align-items: center;
  gap: 6px;
}

.btn-card-act {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  font-size: 12px;
  font-weight: 700;
  color: #475569;
  cursor: pointer;
  transition: all 0.15s ease;
  flex: 1;
}

.btn-card-act.inspect:hover {
  background: #eff6ff;
  color: #0152cc;
  border-color: #bfdbfe;
}

.btn-card-act.edit:hover {
  background: #f8fafc;
  color: #0f172a;
}

.btn-card-act.delete {
  flex: 0 0 32px;
  padding: 6px 0;
  color: #ef4444;
}

.btn-card-act.delete:hover {
  background: #fef2f2;
  border-color: #fecaca;
}

/* =========================================================
   VIEW 2: CREATIVE TABLE
   ========================================================= */
.creative-table-card {
  background: #ffffff;
  border-radius: 16px;
  border: 1px solid #eef2f6;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.015);
  overflow: hidden;
}

.table-responsive {
  width: 100%;
  overflow-x: auto;
}

.creative-table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}

.creative-table th {
  padding: 14px 20px;
  background: #f8fafc;
  color: #64748b;
  font-size: 11.5px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  border-bottom: 1px solid #e2e8f0;
}

.creative-table td {
  padding: 14px 20px;
  font-size: 13px;
  vertical-align: middle;
  border-bottom: 1px solid #f1f5f9;
}

.creative-table-row {
  cursor: pointer;
  transition: background 0.15s ease;
}

.creative-table-row:hover {
  background: #f8fafc;
}

.member-profile-cell {
  display: flex;
  align-items: center;
  gap: 12px;
}

.table-avatar-wrap {
  position: relative;
  width: 38px;
  height: 38px;
  flex-shrink: 0;
}

.table-avatar-img {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  object-fit: cover;
}

.table-avatar-fallback {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  background: linear-gradient(135deg, #0152cc 0%, #1e40af 100%);
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  font-weight: 800;
}

.table-online-dot {
  position: absolute;
  bottom: 0;
  right: 0;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  border: 1.5px solid #ffffff;
}

.table-online-dot.online { background: #10b981; }
.table-online-dot.offline { background: #94a3b8; }

.member-names {
  display: flex;
  flex-direction: column;
}

.member-title {
  font-weight: 700;
  color: #0f172a;
}

.member-sub {
  font-size: 12px;
  color: #64748b;
}

.creative-role-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid;
  font-size: 11px;
  font-weight: 700;
}

.role-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.card-status-chip.table-mode {
  padding: 4px 10px;
  font-size: 11px;
}

.card-status-chip.table-mode.active {
  background: #ecfdf5;
  color: #059669;
  border: 1px solid #a7f3d0;
}

.last-seen-text {
  color: #64748b;
  font-size: 12.5px;
}

.table-actions-row {
  display: flex;
  align-items: center;
  gap: 4px;
}

.tbl-action-btn {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s ease;
}

.tbl-action-btn.view:hover {
  background: #eff6ff;
  color: #0152cc;
  border-color: #bfdbfe;
}

.tbl-action-btn.edit:hover {
  background: #f8fafc;
  color: #0f172a;
}

.tbl-action-btn.delete:hover {
  background: #fef2f2;
  color: #ef4444;
  border-color: #fecaca;
}

/* Creative Pagination Bar */
.creative-pagination-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 20px;
  background: #ffffff;
  border-radius: 14px;
  border: 1px solid #eef2f6;
  margin-top: 20px;
  font-size: 13px;
  color: #64748b;
}

.pagination-info strong {
  color: #0f172a;
}

.pagination-buttons {
  display: flex;
  align-items: center;
  gap: 4px;
}

.pagination-right-controls {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}

.page-size-selector {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: #64748b;
}

.page-size-select {
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  font-size: 12.5px;
  font-weight: 600;
  color: #334155;
  cursor: pointer;
  outline: none;
  transition: all 0.15s ease;
}

.page-size-select:focus,
.page-size-select:hover {
  border-color: #0152cc;
}

.page-ellipsis {
  padding: 0 4px;
  color: #94a3b8;
  font-size: 12px;
  font-weight: 700;
}

.btn-page-nav {
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  font-size: 12.5px;
  font-weight: 700;
  color: #334155;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-page-nav:hover:not(:disabled) {
  border-color: #0152cc;
  color: #0152cc;
  background: #eff6ff;
}

.btn-page-nav:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.btn-page-num {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  font-size: 12px;
  font-weight: 700;
  color: #334155;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-page-num:hover:not(.active) {
  border-color: #0152cc;
  color: #0152cc;
  background: #eff6ff;
}

.btn-page-num.active {
  background: #0152cc;
  color: #ffffff;
  border-color: #0152cc;
}

/* =========================================================
   BOTTOM DISTRIBUTION CARDS
   ========================================================= */
.bottom-insights-container {
  display: grid;
  grid-template-columns: 1.4fr 1fr;
  gap: 20px;
  margin-top: 24px;
}

.creative-insight-card {
  background: #ffffff;
  border-radius: 18px;
  border: 1px solid #eef2f6;
  padding: 22px 26px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.015);
}

.card-title-group {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.insight-title {
  font-size: 16px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}

.count-pill {
  font-size: 11.5px;
  font-weight: 700;
  padding: 3px 9px;
  border-radius: 999px;
  background: #f1f5f9;
  color: #475569;
}

.insight-sub {
  font-size: 13px;
  color: #64748b;
  margin: 4px 0 18px;
}

.multi-progress-bar {
  display: flex;
  height: 12px;
  border-radius: 6px;
  overflow: hidden;
  background: #f1f5f9;
  margin-bottom: 18px;
}

.progress-seg {
  height: 100%;
  transition: width 0.3s ease;
}

.legend-tiles-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.legend-tile {
  display: flex;
  align-items: center;
  gap: 10px;
}

.legend-pip {
  width: 10px;
  height: 10px;
  border-radius: 3px;
  flex-shrink: 0;
}

.legend-content {
  display: flex;
  flex-direction: column;
}

.legend-role {
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
}

.legend-detail {
  font-size: 11.5px;
  color: #64748b;
}

/* Governance fast items */
.governance-actions-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.gov-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-radius: 10px;
  border: 1px solid #f1f5f9;
  background: #f8fafc;
  text-decoration: none;
  cursor: pointer;
  transition: all 0.15s ease;
}

.gov-item:hover {
  background: #ffffff;
  border-color: #cbd5e1;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.04);
}

.gov-icon {
  width: 34px;
  height: 34px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.gov-icon.green { background: #ecfdf5; color: #059669; }
.gov-icon.blue { background: #eff6ff; color: #0152cc; }
.gov-icon.purple { background: #faf5ff; color: #9333ea; }

.gov-meta {
  display: flex;
  flex-direction: column;
  flex: 1;
}

.gov-title {
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
}

.gov-sub {
  font-size: 11.5px;
  color: #64748b;
}

.gov-arrow {
  color: #94a3b8;
  font-size: 14px;
  transition: transform 0.15s ease;
}

.gov-item:hover .gov-arrow {
  transform: translateX(3px);
  color: #0f172a;
}

/* =========================================================
   CREATIVE MODAL STYLES
   ========================================================= */
.creative-modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.6);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1050;
  padding: 16px;
}

.creative-modal-card {
  background: #ffffff;
  border-radius: 18px;
  width: 560px;
  max-width: 100%;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 25px 60px -15px rgba(0, 0, 0, 0.25);
  animation: modalPop 0.22s ease;
}

@keyframes modalPop {
  from { opacity: 0; transform: scale(0.96) translateY(8px); }
  to { opacity: 1; transform: scale(1) translateY(0); }
}

.modal-top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 24px 16px;
  border-bottom: 1px solid #f1f5f9;
}

.modal-badge-group {
  display: flex;
  gap: 8px;
}

.modal-role-pill {
  padding: 3px 10px;
  border-radius: 6px;
  font-size: 11.5px;
  font-weight: 800;
}

.modal-status-badge {
  padding: 3px 10px;
  border-radius: 6px;
  font-size: 11.5px;
  font-weight: 700;
}

.modal-status-badge.active { background: #ecfdf5; color: #059669; }
.modal-status-badge.inactive { background: #f1f5f9; color: #64748b; }

.btn-close-modal {
  background: transparent;
  border: none;
  font-size: 16px;
  color: #94a3b8;
  cursor: pointer;
  line-height: 1;
  padding: 4px;
}

.btn-close-modal:hover { color: #0f172a; }

.modal-form-title {
  font-size: 17px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}

.modal-form-sub {
  font-size: 12.5px;
  color: #64748b;
  margin: 2px 0 0;
}

.modal-body-content {
  padding: 22px 24px;
  overflow-y: auto;
}

/* User Hero in Detail Modal */
.modal-user-hero {
  display: flex;
  align-items: center;
  gap: 16px;
  padding-bottom: 18px;
  border-bottom: 1px solid #f1f5f9;
  margin-bottom: 18px;
}

.modal-avatar-lg {
  width: 64px;
  height: 64px;
  border-radius: 50%;
  overflow: hidden;
  border: 2px solid #e2e8f0;
  flex-shrink: 0;
}

.modal-avatar-lg img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.modal-avatar-initials {
  width: 100%;
  height: 100%;
  background: linear-gradient(135deg, #0152cc 0%, #1e40af 100%);
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 20px;
  font-weight: 800;
}

.modal-titles {
  display: flex;
  flex-direction: column;
}

.modal-name {
  font-size: 17px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}

.modal-email {
  font-size: 13px;
  color: #64748b;
}

.modal-grid-stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.stat-box {
  display: flex;
  flex-direction: column;
  gap: 3px;
  background: #f8fafc;
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid #f1f5f9;
}

.stat-label {
  font-size: 11px;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
}

.stat-val {
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
}

.stat-val.highlight {
  color: #0152cc;
}
.stat-val.active-highlight {
  color: #2563eb;
}
.stat-val.complete-highlight {
  color: #059669;
}

.user-detail-expanded-modal {
  width: 780px;
  max-width: 95vw;
}

.modal-name-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.modal-contact-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
}

.modal-contact-sep {
  color: #94a3b8;
}

.modal-phone {
  font-size: 13px;
  color: #475569;
  font-weight: 600;
}

.modal-id-tag {
  font-size: 11px;
  font-family: monospace;
  color: #94a3b8;
  margin-top: 3px;
  display: inline-block;
}

.lead-capacity-chip {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
}

.lead-capacity-chip.cap-available {
  background: #ecfdf5;
  color: #059669;
}

.lead-capacity-chip.cap-optimal {
  background: #eff6ff;
  color: #2563eb;
}

.lead-capacity-chip.cap-high {
  background: #fffbeb;
  color: #d97706;
}

/* 3 KPI Workload Comparison Row */
.lead-metrics-row {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
}

.workload-stat-box {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.workload-stat-box.active-workload-box {
  background: #f0f7ff;
  border-color: #bfdbfe;
}

.workload-stat-box.completed-workload-box {
  background: #f0fdf4;
  border-color: #bbf7d0;
}

.workload-stat-box.summary-workload-box {
  background: #faf5ff;
  border-color: #e9d5ff;
}

.stat-top-line {
  display: flex;
  align-items: center;
  gap: 6px;
}

.stat-icon-mini {
  font-size: 13px;
}

.stat-title-label {
  font-size: 10.5px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: #475569;
}

.stat-number-line {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin: 2px 0;
}

.stat-big-num {
  font-size: 26px;
  font-weight: 900;
  line-height: 1;
}

.stat-big-num.active-color { color: #0152cc; }
.stat-big-num.complete-color { color: #059669; }
.stat-big-num.rate-color { color: #7e22ce; }

.stat-unit-label {
  font-size: 11.5px;
  color: #64748b;
  font-weight: 600;
}

.stat-status-sub {
  font-size: 11px;
  color: #64748b;
}

.mini-progress-track {
  width: 100%;
  height: 6px;
  background: #e9d5ff;
  border-radius: 999px;
  overflow: hidden;
  margin-top: 4px;
}

.mini-progress-bar {
  height: 100%;
  background: linear-gradient(90deg, #9333ea, #7e22ce);
  border-radius: 999px;
  transition: width 0.3s ease;
}

/* Rich Project Breakdown Container */
.modal-rich-breakdown-wrapper {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.drawer-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.drawer-group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 2px;
}

.group-title-text {
  font-size: 13px;
  font-weight: 800;
  color: #0f172a;
}

.group-sub-text {
  font-size: 11px;
  color: #94a3b8;
}

.drawer-empty-group {
  padding: 10px 14px;
  background: #f8fafc;
  border-radius: 8px;
  font-size: 12px;
  color: #94a3b8;
  font-style: italic;
  border: 1px dashed #e2e8f0;
}

.drawer-projects-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.drawer-project-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  background: #f8fafc;
  border: 1px solid #f1f5f9;
  padding: 10px 14px;
  border-radius: 10px;
  transition: all 0.15s ease;
}

.drawer-project-item:hover {
  background: #ffffff;
  border-color: #cbd5e1;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.03);
}

.drawer-project-item.completed-item {
  background: #fcfdfd;
}

.proj-main-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 160px;
}

.proj-item-name {
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
  text-decoration: none;
}

.proj-item-name:hover {
  color: #0152cc;
}

.proj-client-tag {
  font-size: 11px;
  color: #64748b;
}

.proj-status-cluster {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.proj-status-pill {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 6px;
}

.pill-blue { background: #eff6ff; color: #1d4ed8; }
.pill-slate { background: #f1f5f9; color: #475569; }
.pill-green { background: #ecfdf5; color: #047857; }

.proj-date-pill {
  font-size: 11px;
  color: #94a3b8;
}

.proj-progress-col {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 120px;
}

.proj-progress-track {
  flex: 1;
  height: 6px;
  background: #e2e8f0;
  border-radius: 999px;
  overflow: hidden;
}

.proj-progress-fill {
  height: 100%;
  background: #0152cc;
  border-radius: 999px;
}

.proj-progress-fill.green {
  background: #10b981;
}

.proj-pct-text {
  font-size: 11px;
  font-weight: 700;
  color: #0152cc;
  min-width: 32px;
  text-align: right;
}

.proj-pct-text.green {
  color: #10b981;
}

/* Modal Form Elements */
.modal-avatar-uploader {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 20px;
  padding-bottom: 18px;
  border-bottom: 1px solid #f1f5f9;
}

.avatar-uploader-circle {
  width: 64px;
  height: 64px;
  border-radius: 50%;
  position: relative;
  overflow: hidden;
  cursor: pointer;
  border: 2px solid #e2e8f0;
  flex-shrink: 0;
}

.avatar-preview-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.avatar-preview-letters {
  width: 100%;
  height: 100%;
  background: linear-gradient(135deg, #0152cc 0%, #1e40af 100%);
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 20px;
  font-weight: 800;
}

.avatar-overlay-icon {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.15s ease;
}

.avatar-uploader-circle:hover .avatar-overlay-icon {
  opacity: 1;
}

.avatar-helper {
  display: flex;
  flex-direction: column;
}

.avatar-title {
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
}

.avatar-desc {
  font-size: 12px;
  color: #64748b;
}

.modal-form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.form-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.item-label {
  font-size: 12px;
  font-weight: 700;
  color: #334155;
}

.creative-input {
  width: 100%;
  padding: 9px 12px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  font-size: 13px;
  color: #0f172a;
  outline: none;
  font-family: inherit;
  transition: all 0.18s ease;
  box-sizing: border-box;
}

.creative-input:focus {
  border-color: #0152cc;
  background: #ffffff;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.1);
}

.creative-input:disabled {
  background: #f1f5f9;
  color: #94a3b8;
  cursor: not-allowed;
}

.status-toggle-pill {
  display: flex;
  background: #f1f5f9;
  border-radius: 8px;
  padding: 3px;
  gap: 4px;
}

.toggle-choice {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 6px;
  border: none;
  background: transparent;
  font-size: 12px;
  font-weight: 700;
  color: #64748b;
  cursor: pointer;
  transition: all 0.15s ease;
}

.toggle-choice.active {
  background: #ffffff;
  color: #0f172a;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
}

.choice-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.choice-dot.green { background: #10b981; }
.choice-dot.gray { background: #94a3b8; }

.modal-footer-bar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  padding: 16px 24px 20px;
  border-top: 1px solid #f1f5f9;
}

.btn-modal-secondary {
  padding: 9px 16px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  font-size: 13px;
  font-weight: 700;
  color: #64748b;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-modal-secondary:hover {
  background: #f8fafc;
  color: #0f172a;
}

/* Responsive */
@media (max-width: 1200px) {
  .creative-cards-grid {
    grid-template-columns: repeat(3, 1fr);
  }
}

@media (max-width: 992px) {
  .metrics-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  .creative-cards-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  .bottom-insights-container {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .creative-users-container {
    padding: 20px 16px;
  }
  .hero-header-card {
    padding: 20px;
  }
  .metrics-grid {
    grid-template-columns: 1fr;
  }
  .creative-cards-grid {
    grid-template-columns: 1fr;
  }
  .modal-form-grid {
    grid-template-columns: 1fr;
  }
  .controls-card {
    flex-direction: column;
    align-items: stretch;
  }
  .controls-left, .controls-right {
    width: 100%;
    justify-content: space-between;
  }
  .search-field-wrapper {
    max-width: 100%;
  }
}
</style>