<script setup>
import { onMounted, ref, computed, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { useAdminStore } from '../../stores/admin'
import { useAuthStore } from '../../stores/auth'
import { supabase } from '../../lib/supabase'
import { resolveProjectStatus } from '../../utils/projectStatus'
import AdminUploadAssetModal from './components/AdminUploadAssetModal.vue'
import AdminCreateProjectModal from './components/AdminCreateProjectModal.vue'

const router = useRouter()
const adminStore = useAdminStore()
const authStore = useAuthStore()

// Modal State
const showUploadAssetModal = ref(false)
const showCreateModal = ref(false)
const isRefreshing = ref(false)
const toastMessage = ref('')
const showToast = ref(false)

// Team & Workload State (Creative Leads + Designers)
const activeRoleTab = ref('leads') // 'leads' | 'designers'
const creativeLeads = ref([])
const designers = ref([])
const teamLoading = ref(false)
const creativeLeadsLoading = computed(() => teamLoading.value)
const leadSearch = ref('')
const leadFilter = ref('all') // 'all' | 'active' | 'completed' | 'available'

// Formatting Helpers
function formatLastActive(ts) {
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

function getInitials(name) {
  if (!name) return 'CL'
  return name
    .split(' ')
    .filter(Boolean)
    .map(n => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

// Greeting & Date
const adminName = computed(() => {
  return (
    authStore.user?.user_metadata?.display_name ||
    authStore.user?.user_metadata?.name ||
    authStore.user?.email?.split('@')[0] ||
    'Administrator'
  )
})

const greeting = computed(() => {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
})

const currentDateStr = computed(() => {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  })
})

// Avatar Colors for stack
const teamAvatarColors = ['#0152cc', '#7c3aed', '#059669', '#d97706', '#dc2626']

// Fetch Creative Leads & Designers with their active & completed workload
async function fetchCreativeLeads() {
  teamLoading.value = true
  try {
    const { data: usersData, error: userError } = await supabase
      .from('users')
      .select('*')
      .order('name', { ascending: true })

    if (userError) throw userError

    const creativeLeadUsers = (usersData || []).filter(u => 
      u.role && u.role.trim().toLowerCase() === 'creative lead'
    )
    const designerUsers = (usersData || []).filter(u => 
      u.role && u.role.trim().toLowerCase() === 'designer'
    )

    const { data: projectsData, error: projError } = await supabase
      .from('projects')
      .select('project_id, project_name, client_name, description, status, start_date, manager_lead_name, creative_lead_id, designer_name, created_at')
      .order('created_at', { ascending: false })

    if (projError) throw projError

    const allProjects = projectsData || []

    let allTasks = []
    try {
      const { data: tasksData } = await supabase
        .from('project_tasks')
        .select('*')
        .order('created_at', { ascending: false })
      allTasks = tasksData || []
    } catch (e) {
      console.warn('project_tasks fetch notice in DashboardView:', e)
    }

    let allAssignments = []
    try {
      const { data: assignmentsData } = await supabase
        .from('task_assignments')
        .select('*')
      allAssignments = assignmentsData || []
    } catch (e) {
      console.warn('task_assignments fetch notice in DashboardView:', e)
    }

    let allAssets = []
    try {
      const { data: assetsData } = await supabase
        .from('assets')
        .select('asset_id, asset_name, status, project_id, uploaded_by, current_version')
      allAssets = assetsData || []
    } catch (e) {
      console.warn('assets fetch notice in DashboardView:', e)
    }

    // 1. Map Creative Leads (Projects)
    const leads = creativeLeadUsers.map(lead => {
      const idField = Object.keys(lead).find(k => /(^id$|users?_id$|user_id$|_id$)/i.test(k)) || 'id'
      const dbId = lead[idField]
      const lastSeen = lead.last_sign_in_at || lead.updated_at || lead.created_at || null

      const leadProjects = allProjects.filter(p => {
        const idMatch = (p.creative_lead_id && (p.creative_lead_id === lead.user_id || p.creative_lead_id === lead.id))
        const nameMatch = p.manager_lead_name && lead.name && p.manager_lead_name.trim().toLowerCase() === lead.name.trim().toLowerCase()
        return idMatch || nameMatch
      }).map(p => {
        const resolvedStatus = resolveProjectStatus(p.status, p.start_date)
        const progress = resolvedStatus === 'Completed' || resolvedStatus === 'Approved' ? 100 : resolvedStatus === 'Planning' ? 15 : 60
        return {
          id: p.project_id,
          name: p.project_name || 'Untitled Project',
          client: p.client_name || 'Internal Client',
          status: resolvedStatus,
          startDate: p.start_date ? formatDate(p.start_date) : null,
          progress,
          raw: p
        }
      })

      const activeProjects = leadProjects.filter(p => 
        !['Completed', 'Approved', 'Rejected'].includes(p.status)
      )
      const completedProjects = leadProjects.filter(p => 
        ['Completed', 'Approved'].includes(p.status)
      )

      const totalCount = leadProjects.length
      const completionRate = totalCount > 0 
        ? Math.round((completedProjects.length / totalCount) * 100) 
        : 0

      return {
        id: dbId,
        user_id: lead.user_id || dbId,
        dbId,
        name: lead.name || 'Unnamed Lead',
        email: lead.email || '',
        phone_number: lead.phone_number || '',
        role: lead.role || 'Creative Lead',
        isDesigner: false,
        avatar_url: lead.avatar_url || lead.avatar || null,
        initials: getInitials(lead.name || 'CL'),
        active: lead.active !== false,
        lastActive: formatLastActive(lastSeen),
        joinedDate: formatDate(lead.created_at),
        allProjects: leadProjects,
        activeProjects,
        completedProjects,
        activeCount: activeProjects.length,
        completedCount: completedProjects.length,
        totalCount,
        completionRate,
        raw: lead,
      }
    })

    // Also include any manager_lead_name from projects who aren't registered with role 'Creative Lead' yet
    const registeredLeadNames = new Set(creativeLeadUsers.map(u => (u.name || '').trim().toLowerCase()))
    const unlinkedMap = {}

    allProjects.forEach(p => {
      if (p.manager_lead_name && p.manager_lead_name !== 'Unassigned') {
        const leadKey = p.manager_lead_name.trim().toLowerCase()
        if (!registeredLeadNames.has(leadKey)) {
          if (!unlinkedMap[leadKey]) {
            unlinkedMap[leadKey] = {
              name: p.manager_lead_name,
              projects: []
            }
          }
          unlinkedMap[leadKey].projects.push(p)
        }
      }
    })

    Object.values(unlinkedMap).forEach(ul => {
      const leadProjects = ul.projects.map(p => {
        const resolvedStatus = resolveProjectStatus(p.status, p.start_date)
        return {
          id: p.project_id,
          name: p.project_name || 'Untitled Project',
          client: p.client_name || 'Internal Client',
          status: resolvedStatus,
          startDate: p.start_date ? formatDate(p.start_date) : null,
          progress: resolvedStatus === 'Completed' || resolvedStatus === 'Approved' ? 100 : resolvedStatus === 'Planning' ? 15 : 60,
          raw: p
        }
      })
      const activeProjects = leadProjects.filter(p => !['Completed', 'Approved', 'Rejected'].includes(p.status))
      const completedProjects = leadProjects.filter(p => ['Completed', 'Approved'].includes(p.status))
      const totalCount = leadProjects.length

      leads.push({
        id: 'external-' + ul.name,
        user_id: null,
        dbId: 'external-' + ul.name,
        name: ul.name,
        email: 'Assigned in Project Records',
        phone_number: '',
        role: 'Creative Lead',
        isDesigner: false,
        avatar_url: null,
        initials: getInitials(ul.name),
        active: true,
        lastActive: 'Active on projects',
        joinedDate: 'Project Assigned',
        allProjects: leadProjects,
        activeProjects,
        completedProjects,
        activeCount: activeProjects.length,
        completedCount: completedProjects.length,
        totalCount,
        completionRate: totalCount > 0 ? Math.round((completedProjects.length / totalCount) * 100) : 0,
        isExternal: true,
        raw: null,
      })
    })

    creativeLeads.value = leads

    // 2. Map Designers (Tasks)
    const mappedDesigners = designerUsers.map(des => {
      const idField = Object.keys(des).find(k => /(^id$|users?_id$|user_id$|_id$)/i.test(k)) || 'id'
      const dbId = des[idField]
      const lastSeen = des.last_sign_in_at || des.updated_at || des.created_at || null
      const userName = des.name || 'Unnamed Designer'

      const designerAssignedTaskIds = new Set()
      allAssignments.forEach(a => {
        if (a.designer_id && (a.designer_id === des.user_id || a.designer_id === dbId)) {
          designerAssignedTaskIds.add(a.task_id)
        }
      })

      const designerProjectIds = new Set()
      allProjects.forEach(p => {
        const idMatch = p.designer_id && (p.designer_id === des.user_id || p.designer_id === dbId)
        const nameMatch = p.designer_name && userName && p.designer_name.trim().toLowerCase() === userName.trim().toLowerCase()
        if (idMatch || nameMatch) {
          designerProjectIds.add(p.project_id)
        }
      })

      const desTasks = allTasks.filter(t => {
        const idDirect = t.designer_id && (t.designer_id === des.user_id || t.designer_id === dbId)
        const nameDirect = t.designer_name && userName && t.designer_name.trim().toLowerCase() === userName.trim().toLowerCase()
        const assignedDirect = t.assigned_to && userName && t.assigned_to.trim().toLowerCase() === userName.trim().toLowerCase()
        return designerAssignedTaskIds.has(t.task_id) ||
               (t.project_id && designerProjectIds.has(t.project_id)) ||
               idDirect || nameDirect || assignedDirect
      }).map(t => {
        const parentProj = allProjects.find(p => p.project_id === t.project_id)
        
        // Find matching deliverable asset from assets table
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

        if (matchingAsset) {
          if (matchingAsset.status === 'Approved') {
            designerStatus = 'Approved'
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

      const activeTasks = desTasks.filter(t => 
        !['Completed', 'Complete', 'Approved'].includes(t.status)
      )
      const completedTasks = desTasks.filter(t => 
        ['Completed', 'Complete', 'Approved'].includes(t.status)
      )

      const totalCount = desTasks.length
      const completionRate = totalCount > 0 ? Math.round((completedTasks.length / totalCount) * 100) : 0

      return {
        id: dbId,
        user_id: des.user_id || dbId,
        dbId,
        name: userName,
        email: des.email || '',
        phone_number: des.phone_number || '',
        role: 'Designer',
        isDesigner: true,
        avatar_url: des.avatar_url || des.avatar || null,
        initials: getInitials(userName),
        active: des.active !== false,
        lastActive: formatLastActive(lastSeen),
        joinedDate: formatDate(des.created_at),
        tasks: desTasks,
        activeTasks,
        completedTasks,
        activeCount: activeTasks.length,
        completedCount: completedTasks.length,
        totalCount,
        completionRate,
        raw: des,
      }
    })

    // Also include any designer_name from projects who aren't registered with role 'Designer' yet
    const registeredDesignerNames = new Set(designerUsers.map(u => (u.name || '').trim().toLowerCase()))
    const unlinkedDesignerMap = {}

    allProjects.forEach(p => {
      if (p.designer_name && p.designer_name !== 'Not assigned' && p.designer_name !== 'Unassigned') {
        const desKey = p.designer_name.trim().toLowerCase()
        if (!registeredDesignerNames.has(desKey)) {
          if (!unlinkedDesignerMap[desKey]) {
            unlinkedDesignerMap[desKey] = {
              name: p.designer_name,
              projects: []
            }
          }
          unlinkedDesignerMap[desKey].projects.push(p)
        }
      }
    })

    Object.values(unlinkedDesignerMap).forEach(ud => {
      const pIds = new Set(ud.projects.map(p => p.project_id))
      const desTasks = allTasks.filter(t => pIds.has(t.project_id)).map(t => {
        const parentProj = ud.projects.find(p => p.project_id === t.project_id)
        const rawStatus = t.status || 'Pending'
        return {
          id: t.task_id,
          name: t.task_name || 'Untitled Task',
          projectName: parentProj?.project_name || 'General Project',
          projectId: t.project_id,
          status: rawStatus,
          startDate: t.start_date ? formatDate(t.start_date) : null,
          deadline: (t.due_date || t.deadline) ? formatDate(t.due_date || t.deadline) : null,
          dueDate: (t.due_date || t.deadline) ? formatDate(t.due_date || t.deadline) : null,
          progress: ['Approved', 'Completed'].includes(rawStatus) ? 100 : 50,
          raw: t
        }
      })
      const activeTasks = desTasks.filter(t => !['Completed', 'Complete', 'Approved'].includes(t.status))
      const completedTasks = desTasks.filter(t => ['Completed', 'Complete', 'Approved'].includes(t.status))
      const totalCount = desTasks.length

      mappedDesigners.push({
        id: 'external-des-' + ud.name,
        user_id: null,
        dbId: 'external-des-' + ud.name,
        name: ud.name,
        email: 'Assigned in Project Records',
        phone_number: '',
        role: 'Designer',
        isDesigner: true,
        avatar_url: null,
        initials: getInitials(ud.name),
        active: true,
        lastActive: 'Active on tasks',
        joinedDate: 'Task Assigned',
        tasks: desTasks,
        activeTasks,
        completedTasks,
        activeCount: activeTasks.length,
        completedCount: completedTasks.length,
        totalCount,
        completionRate: totalCount > 0 ? Math.round((completedTasks.length / totalCount) * 100) : 0,
        isExternal: true,
        raw: null,
      })
    })

    designers.value = mappedDesigners
  } catch (err) {
    console.error('fetchCreativeLeads error:', err)
  } finally {
    teamLoading.value = false
  }
}

// Summary Metrics
const totalCreativeLeads = computed(() => creativeLeads.value.length)
const totalDesigners = computed(() => designers.value.length)

const totalProjectsHandledNow = computed(() => 
  creativeLeads.value.reduce((acc, l) => acc + l.activeCount, 0)
)
const totalCompletedProjects = computed(() => 
  creativeLeads.value.reduce((acc, l) => acc + l.completedCount, 0)
)
const overallCompletionRate = computed(() => {
  const sum = totalProjectsHandledNow.value + totalCompletedProjects.value
  return sum > 0 ? Math.round((totalCompletedProjects.value / sum) * 100) : 0
})

const totalTasksHandledNow = computed(() => 
  designers.value.reduce((acc, d) => acc + d.activeCount, 0)
)
const totalCompletedTasks = computed(() => 
  designers.value.reduce((acc, d) => acc + d.completedCount, 0)
)

const currentTeamList = computed(() => {
  return activeRoleTab.value === 'leads' ? creativeLeads.value : designers.value
})

const activeTotalCount = computed(() => currentTeamList.value.length)
const activeHandlingCount = computed(() => currentTeamList.value.filter(m => m.activeCount > 0).length)
const activeCompletedCount = computed(() => currentTeamList.value.filter(m => m.completedCount > 0).length)
const activeAvailableCount = computed(() => currentTeamList.value.filter(m => m.activeCount === 0).length)

// Compatibility aliases
const leadsHandlingCount = computed(() => activeHandlingCount.value)
const leadsCompletedCount = computed(() => activeCompletedCount.value)
const leadsAvailableCount = computed(() => activeAvailableCount.value)

// Filtered leads/designers with search
const filteredTeamMembers = computed(() => {
  let list = currentTeamList.value || []

  if (leadFilter.value === 'active') {
    list = list.filter(m => m.activeCount > 0)
  } else if (leadFilter.value === 'completed') {
    list = list.filter(m => m.completedCount > 0)
  } else if (leadFilter.value === 'available') {
    list = list.filter(m => m.activeCount === 0)
  }

  if (leadSearch.value.trim()) {
    const q = leadSearch.value.toLowerCase().trim()
    list = list.filter(m => 
      (m.name && m.name.toLowerCase().includes(q)) ||
      (m.email && m.email.toLowerCase().includes(q)) ||
      (m.phone_number && m.phone_number.toLowerCase().includes(q))
    )
  }

  return list
})

const filteredCreativeLeads = computed(() => filteredTeamMembers.value)

// Top 4 Hero KPI Cards
const metricCards = computed(() => [
  {
    id: 'users',
    title: 'Total Team Members',
    value: adminStore.stats.activeUsers.toLocaleString(),
    sub: `${adminStore.stats.adminUsers || 0} Admins · ${adminStore.stats.activeNow || 0} online`,
    badge: 'Directory',
    badgeClass: 'badge-purple',
    icon: 'users',
    iconColor: '#6366f1',
    iconBg: '#eef2ff',
    route: '/admin/users'
  },
  {
    id: 'active_workload',
    title: 'Handled Right Now',
    value: totalProjectsHandledNow.value.toLocaleString(),
    sub: totalProjectsHandledNow.value === 0 ? 'All campaigns up to date' : 'Active campaigns in flight',
    badge: 'Live Workload',
    badgeClass: 'badge-blue',
    icon: 'activeWorkload',
    iconColor: '#0152cc',
    iconBg: '#eff6ff',
    route: '/admin/projects'
  },
  {
    id: 'creativeLeads',
    title: 'Creative Leads',
    value: totalCreativeLeads.value.toLocaleString(),
    sub: `${leadsAvailableCount.value} available for assignment`,
    badge: 'Supervision',
    badgeClass: 'badge-purple',
    icon: 'creativeLeads',
    iconColor: '#7c3aed',
    iconBg: '#f5f3ff',
    route: '/admin/users'
  },
  {
    id: 'completed_deliverables',
    title: 'Completed Projects',
    value: (totalCompletedProjects.value || adminStore.projectStatus.completed || 0).toLocaleString(),
    sub: `${overallCompletionRate.value}% delivery velocity`,
    badge: 'Delivered',
    badgeClass: 'badge-emerald',
    icon: 'completed',
    iconColor: '#10b981',
    iconBg: '#ecfdf5',
    route: '/admin/projects'
  }
])

function triggerToast(msg) {
  toastMessage.value = msg
  showToast.value = true
  setTimeout(() => {
    showToast.value = false
  }, 3500)
}

async function refreshDashboard() {
  isRefreshing.value = true
  try {
    await Promise.all([
      adminStore.fetchStats(),
      adminStore.fetchRecentProjects(),
      adminStore.fetchProjectStatus(),
      adminStore.fetchRecentActivity(),
      fetchCreativeLeads()
    ])
    triggerToast('Dashboard data refreshed')
  } catch (err) {
    console.error('Refresh failed:', err)
  } finally {
    isRefreshing.value = false
  }
}

function onCreateProjectSuccess() {
  showCreateModal.value = false
  triggerToast('Project initialized successfully')
  refreshDashboard()
}

function onUploadAssetSuccess() {
  showUploadAssetModal.value = false
  triggerToast('Asset uploaded successfully')
  refreshDashboard()
}

function goToUserDetail(lead) {
  const identifier = lead.user_id || lead.id || lead.name
  router.push({
    path: '/admin/users',
    query: { viewUser: identifier }
  })
}

let pollTimer = null

onMounted(async () => {
  await Promise.all([
    adminStore.fetchStats(),
    adminStore.fetchRecentProjects(),
    adminStore.fetchProjectStatus(),
    adminStore.fetchRecentActivity(),
    fetchCreativeLeads()
  ])

  // Periodic background refresh every 45s
  pollTimer = setInterval(() => {
    adminStore.fetchStats()
    adminStore.fetchProjectStatus()
    adminStore.fetchRecentActivity()
    fetchCreativeLeads()
  }, 45000)
})

onBeforeUnmount(() => {
  if (pollTimer) clearInterval(pollTimer)
})
</script>

<template>
  <DashboardLayout>
    <div class="admin-dashboard-root">
      
      <!-- Toast Alert -->
      <transition name="toast-slide">
        <div v-if="showToast" class="admin-toast-banner">
          <span class="toast-indicator">●</span>
          <span>{{ toastMessage }}</span>
          <button class="toast-dismiss" @click="showToast = false">✕</button>
        </div>
      </transition>

      <!-- 1. Executive Command Header -->
      <header class="executive-header-card">
        <div class="header-left">
          <div class="status-badge-row">
            <span class="pulse-dot"></span>
            <span class="role-title">Enterprise Operations</span>
            <span class="date-chip">📅 {{ currentDateStr }}</span>
          </div>
          <h1 class="greeting-heading">
            {{ greeting }}, <span class="admin-highlight">{{ adminName }}</span>
          </h1>
          <p class="greeting-sub">
            High-level oversight: Creative lead workloads, active campaigns in progress, and delivered deliverables.
          </p>
        </div>

        <div class="header-actions-wrap">
          <button class="btn-refresh" :disabled="isRefreshing" @click="refreshDashboard" title="Refresh Live Data">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" :class="{ 'spin-icon': isRefreshing }">
              <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/>
            </svg>
            <span>{{ isRefreshing ? 'Syncing...' : 'Sync' }}</span>
          </button>
          
          <button class="btn-hero-secondary" @click="showCreateModal = true">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 5v14M5 12h14"/>
            </svg>
            <span>New Project</span>
          </button>

          <button class="btn-hero-primary" @click="showUploadAssetModal = true">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>
            </svg>
            <span>Upload Asset</span>
          </button>
        </div>
      </header>

      <!-- 2. 4 Modern KPI Metric Cards -->
      <section class="kpi-grid">
        <div
          v-for="card in metricCards"
          :key="card.id"
          class="kpi-card"
          @click="router.push(card.route)"
        >
          <div class="kpi-top-row">
            <div class="kpi-icon-badge" :style="{ color: card.iconColor, backgroundColor: card.iconBg }">
              <svg v-if="card.icon === 'users'" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
              </svg>
              <svg v-else-if="card.icon === 'activeWorkload'" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
              </svg>
              <svg v-else-if="card.icon === 'creativeLeads'" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
              </svg>
              <svg v-else viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>
              </svg>
            </div>
            <span class="kpi-pill" :class="card.badgeClass">{{ card.badge }}</span>
          </div>

          <div class="kpi-bottom-content">
            <span class="kpi-label">{{ card.title }}</span>
            <div class="kpi-value-row">
              <span class="kpi-value">{{ card.value }}</span>
            </div>
            <span class="kpi-subtext">{{ card.sub }}</span>
          </div>
        </div>
      </section>

      <!-- 3. CENTERPIECE: CREATIVE LEADS & DESIGNERS WORKLOAD TABLE (FULL-WIDTH) -->
      <section class="panel-card leads-table-section">
        <div class="panel-header-row">
          <div class="panel-title-wrap">
            <div class="title-with-badge">
              <h2 class="panel-heading">
                {{ activeRoleTab === 'leads' ? 'Creative Leads & Workload Overview' : 'Designers & Active Tasks Overview' }}
              </h2>
              <span class="counter-badge counter-badge-indigo">
                {{ activeRoleTab === 'leads' ? `${creativeLeads.length} Leads Registered` : `${designers.length} Designers Registered` }}
              </span>
              <span class="view-only-pill" title="Executive view only">
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>
                </svg>
                <span>View Only</span>
              </span>
            </div>
            <p class="panel-sub">
              {{ activeRoleTab === 'leads' 
                ? 'Live executive tracking of projects handled right now and completed deliverables per creative lead. Click any lead to view complete details.' 
                : 'Live executive tracking of all tasks handled right now and completed deliverables per designer. Click any designer to view complete details.' }}
            </p>
          </div>

          <div class="panel-header-controls">
            <!-- Quick Role Switcher -->
            <div class="role-segmented-control">
              <button 
                class="role-segment-btn" 
                :class="{ active: activeRoleTab === 'leads' }"
                @click="activeRoleTab = 'leads'; leadFilter = 'all'"
              >
                <span class="role-icon">👑</span>
                <span>Creative Leads ({{ creativeLeads.length }})</span>
              </button>
              <button 
                class="role-segment-btn" 
                :class="{ active: activeRoleTab === 'designers' }"
                @click="activeRoleTab = 'designers'; leadFilter = 'all'"
              >
                <span class="role-icon">🎨</span>
                <span>Designers ({{ designers.length }})</span>
              </button>
            </div>

            <div class="panel-search-box">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#94a3b8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
              <input
                v-model="leadSearch"
                type="text"
                :placeholder="activeRoleTab === 'leads' ? 'Search lead name, phone, email...' : 'Search designer name, phone, email...'"
                class="panel-search-input"
              />
              <button v-if="leadSearch" class="search-clear-btn-mini" title="Clear search" @click="leadSearch = ''">✕</button>
            </div>

            <router-link to="/admin/users" class="btn-users-directory-link" title="Open full User Management directory">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
              </svg>
              <span>User Directory</span>
            </router-link>
          </div>
        </div>

        <!-- Filter Chips -->
        <div class="filter-chips-row">
          <button
            v-for="tab in [
              { id: 'all', label: activeRoleTab === 'leads' ? `All Leads (${activeTotalCount})` : `All Designers (${activeTotalCount})` },
              { id: 'active', label: activeRoleTab === 'leads' ? `Handling Projects (${activeHandlingCount})` : `Handling Tasks (${activeHandlingCount})` },
              { id: 'completed', label: `With Completed (${activeCompletedCount})` },
              { id: 'available', label: `Available (${activeAvailableCount})` }
            ]"
            :key="tab.id"
            class="chip-btn"
            :class="{ active: leadFilter === tab.id }"
            @click="leadFilter = tab.id"
          >
            {{ tab.label }}
          </button>
        </div>

        <!-- Loading State -->
        <div v-if="creativeLeadsLoading" class="table-state-box">
          <div class="spinner-small"></div>
          <span>Updating {{ activeRoleTab === 'leads' ? 'creative lead' : 'designer' }} workload metrics...</span>
        </div>

        <!-- Empty State -->
        <div v-else-if="filteredTeamMembers.length === 0" class="table-empty-box">
          <div class="empty-icon-wrap">📋</div>
          <h3 class="empty-title">No {{ activeRoleTab === 'leads' ? 'Creative Leads' : 'Designers' }} Found</h3>
          <p class="empty-desc">
            {{ leadSearch ? 'No members matched your filter criteria.' : `No users registered with the "${activeRoleTab === 'leads' ? 'Creative Lead' : 'Designer'}" role.` }}
          </p>
        </div>

        <!-- Modern Executive Table (Roomy, No Scrollbars) -->
        <div v-else class="table-clean-wrapper">
          <table class="modern-executive-table">
            <thead>
              <tr>
                <th style="min-width: 250px;">{{ activeRoleTab === 'leads' ? 'Creative Lead' : 'Designer' }}</th>
                <th style="min-width: 140px;">Phone</th>
                <th style="min-width: 190px;">Handled Right Now</th>
                <th style="min-width: 190px;">{{ activeRoleTab === 'leads' ? 'Complete Projects' : 'Complete Tasks' }}</th>
                <th style="min-width: 140px;">Capacity</th>
                <th style="min-width: 120px;">Status</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="member in filteredTeamMembers"
                :key="member.id"
                class="exec-table-row clickable-row"
                title="Click to view full details in User Management"
                @click="goToUserDetail(member)"
              >
                <!-- Member Profile -->
                <td>
                  <div class="lead-cell-profile">
                    <div class="lead-avatar-wrap">
                      <img v-if="member.avatar_url" :src="member.avatar_url" class="lead-avatar-img" alt="avatar" />
                      <div v-else class="lead-avatar-fallback">
                        <span>{{ member.initials }}</span>
                      </div>
                      <span class="online-indicator" :class="{ 'is-active': member.active }"></span>
                    </div>
                    <div class="lead-name-info">
                      <div class="name-with-tag">
                        <span class="lead-name-bold link-hover">{{ member.name }}</span>
                        <span class="lead-role-pill">{{ member.role }}</span>
                      </div>
                      <span class="lead-email-sub">{{ member.email }}</span>
                    </div>
                  </div>
                </td>

                <!-- Phone Number -->
                <td>
                  <span class="lead-phone-text">{{ member.phone_number || 'Not specified' }}</span>
                </td>

                <!-- Handled Right Now (Active) -->
                <td>
                  <div class="workload-pill-wrap">
                    <span class="workload-chip-badge" :class="member.activeCount > 0 ? 'chip-active-work' : 'chip-idle'">
                      <span class="chip-icon">⚡</span>
                      <strong>{{ member.activeCount }}</strong> {{ member.isDesigner ? (member.activeCount === 1 ? 'Active Task' : 'Active Tasks') : (member.activeCount === 1 ? 'Active Project' : 'Active Projects') }}
                    </span>
                  </div>
                </td>

                <!-- Complete Deliverables (Projects or Tasks) -->
                <td>
                  <div class="workload-pill-wrap">
                    <span class="workload-chip-badge chip-completed">
                      <span class="chip-icon">✓</span>
                      <strong>{{ member.completedCount }}</strong> {{ member.isDesigner ? (member.completedCount === 1 ? 'Complete Task' : 'Complete Tasks') : (member.completedCount === 1 ? 'Complete Project' : 'Complete Projects') }}
                    </span>
                  </div>
                </td>

                <!-- Capacity -->
                <td>
                  <span
                    class="capacity-indicator-pill"
                    :class="member.activeCount === 0 ? 'cap-available' : member.activeCount <= 3 ? 'cap-optimal' : 'cap-high'"
                  >
                    <span class="cap-dot"></span>
                    {{ member.activeCount === 0 ? 'Available' : member.activeCount <= 3 ? 'Optimal' : 'High Load' }}
                  </span>
                </td>

                <!-- Status -->
                <td>
                  <span class="status-chip-clean" :class="member.active ? 'status-active' : 'status-inactive'">
                    <span class="chip-dot"></span>
                    {{ member.active ? 'Active' : 'Inactive' }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- 4. SECONDARY SECTION: Projects Roadmap (62%) + Insights (38%) -->
      <div class="secondary-split-grid">
        
        <!-- LEFT: Active Projects & Milestones Roadmap -->
        <section class="panel-card roadmap-section">
          <div class="panel-header-row">
            <div>
              <div class="title-with-badge">
                <h2 class="panel-heading">Active Projects & Milestones</h2>
                <span class="counter-badge counter-badge-blue">
                  {{ adminStore.recentProjects.length }} Projects
                </span>
              </div>
              <p class="panel-sub">Ongoing project milestones, assigned personnel, and timeline progress.</p>
            </div>
            <router-link to="/admin/projects" class="btn-inline-link">
              View All Projects →
            </router-link>
          </div>

          <div v-if="adminStore.projectsLoading" class="table-state-box">
            <div class="spinner-small"></div>
            <span>Loading projects roadmap...</span>
          </div>

          <div v-else-if="adminStore.recentProjects.length === 0" class="table-empty-box">
            <p class="empty-desc">No active projects found. Click "New Project" above to create one.</p>
          </div>

          <div v-else class="table-clean-wrapper">
            <table class="modern-executive-table roadmap-table">
              <thead>
                <tr>
                  <th>Project</th>
                  <th>Status</th>
                  <th>Team</th>
                  <th>Timeline</th>
                  <th>Progress</th>
                  <th style="text-align: right;">Action</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="proj in adminStore.recentProjects" :key="proj.id || proj.name" class="exec-table-row">
                  <td>
                    <router-link :to="`/admin/projects/${proj.id || ''}`" class="project-name-bold">
                      {{ proj.name }}
                    </router-link>
                    <span v-if="proj.client" class="project-client-sub">{{ proj.client }}</span>
                  </td>

                  <td>
                    <span class="project-status-tag" :class="proj.statusClass">
                      <span class="tag-dot"></span>
                      {{ proj.status }}
                    </span>
                  </td>

                  <td>
                    <div class="team-avatar-stack">
                      <div
                        v-for="(member, mIdx) in (proj.teamMembers || []).slice(0, 3)"
                        :key="mIdx"
                        class="avatar-stack-circle"
                        :style="{ background: teamAvatarColors[mIdx % teamAvatarColors.length] }"
                        :title="`${member.name} (${member.role || 'Member'})`"
                      >
                        <img v-if="member.avatar_url" :src="member.avatar_url" alt="avatar" />
                        <span v-else>{{ member.initials || 'U' }}</span>
                      </div>
                      <span v-if="proj.teamCount > 3" class="stack-overflow-badge">
                        +{{ proj.teamCount - 3 }}
                      </span>
                      <span v-if="!proj.teamMembers || proj.teamMembers.length === 0" class="unassigned-pill">
                        Unassigned
                      </span>
                    </div>
                  </td>

                  <td>
                    <span class="date-text-sm">{{ proj.startDate || 'N/A' }}</span>
                  </td>

                  <td style="min-width: 130px;">
                    <div class="progress-bar-wrap">
                      <div class="progress-bar-bg">
                        <div
                          class="progress-bar-fill-dynamic"
                          :style="{ width: `${proj.progress || 0}%`, backgroundColor: proj.barColor || '#0152cc' }"
                        ></div>
                      </div>
                      <span class="progress-pct-num">{{ proj.progress || 0 }}%</span>
                    </div>
                  </td>

                  <td style="text-align: right;">
                    <router-link :to="`/admin/projects/${proj.id || ''}`" class="btn-row-action">
                      <span>View →</span>
                    </router-link>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- RIGHT: Executive Insights & Utilities -->
        <div class="insights-column">
          
          <!-- 1. PROJECT STATUS DONUT BREAKDOWN -->
          <div class="panel-card sidebar-card">
            <div class="sidebar-header-row">
              <h3 class="panel-heading-sm">Project Distribution</h3>
              <span class="badge-subtle">{{ adminStore.projectStatus.total || 4 }} Total</span>
            </div>
            <p class="panel-sub-sm">Status breakdown of all ongoing campaigns.</p>

            <div class="radial-chart-box">
              <div
                class="conic-donut-circle"
                :style="{
                  background: `conic-gradient(#0152cc 0% ${adminStore.projectStatus.inProgressPct}%, #10b981 ${adminStore.projectStatus.inProgressPct}% ${adminStore.projectStatus.inProgressPct + adminStore.projectStatus.completedPct}%, #f59e0b ${adminStore.projectStatus.inProgressPct + adminStore.projectStatus.completedPct}% 100%)`
                }"
              >
                <div class="donut-inner-hole">
                  <span class="donut-center-total">{{ adminStore.projectStatus.total }}</span>
                  <span class="donut-center-label">Projects</span>
                </div>
              </div>

              <!-- Legend breakdown -->
              <div class="donut-legend-stack">
                <div class="legend-row">
                  <div class="legend-dot-label">
                    <span class="dot-indicator blue"></span>
                    <span>In Progress</span>
                  </div>
                  <span class="legend-val"><strong>{{ adminStore.projectStatus.inProgress }}</strong> ({{ adminStore.projectStatus.inProgressPct }}%)</span>
                </div>

                <div class="legend-row">
                  <div class="legend-dot-label">
                    <span class="dot-indicator green"></span>
                    <span>Completed / Approved</span>
                  </div>
                  <span class="legend-val"><strong>{{ adminStore.projectStatus.completed }}</strong> ({{ adminStore.projectStatus.completedPct }}%)</span>
                </div>

                <div class="legend-row">
                  <div class="legend-dot-label">
                    <span class="dot-indicator amber"></span>
                    <span>Planning / Hold</span>
                  </div>
                  <span class="legend-val"><strong>{{ adminStore.projectStatus.onHold }}</strong> ({{ adminStore.projectStatus.onHoldPct }}%)</span>
                </div>
              </div>
            </div>
          </div>

          <!-- 2. RECENT ACTIVITY STREAM -->
          <div class="panel-card sidebar-card">
            <div class="sidebar-header-row">
              <h3 class="panel-heading-sm">Live Operations Stream</h3>
              <router-link to="/admin/audit-logs" class="btn-inline-link">
                Audit Trail →
              </router-link>
            </div>
            <p class="panel-sub-sm">Real-time system events and team updates.</p>

            <div v-if="adminStore.recentActivity.length === 0" class="empty-stream-text">
              No recent activity recorded yet.
            </div>

            <div v-else class="activity-stream-list">
              <div
                v-for="(act, idx) in adminStore.recentActivity.slice(0, 3)"
                :key="idx"
                class="stream-node"
              >
                <div class="node-icon-circle" :class="act.type">
                  <span v-if="act.type === 'approved'">✓</span>
                  <span v-else-if="act.type === 'uploaded'">⭳</span>
                  <span v-else-if="act.type === 'comment'">💬</span>
                  <span v-else>•</span>
                </div>
                <div class="node-content">
                  <p class="node-text">
                    <strong>{{ act.user }}</strong> {{ act.detail }}
                  </p>
                  <span class="node-timestamp">{{ act.time }}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- 3. ADMIN WORKSPACE SHORTCUTS -->
          <div class="panel-card sidebar-card">
            <div class="sidebar-header-row">
              <h3 class="panel-heading-sm">Workspace Shortcuts</h3>
            </div>
            <p class="panel-sub-sm">Frequently accessed management utilities.</p>

            <div class="shortcuts-grid-clean">
              <router-link to="/admin/users" class="shortcut-box">
                <span class="shortcut-icon-sym" style="color: #4f46e5; background: #eef2ff;">👥</span>
                <div class="shortcut-info">
                  <span class="shortcut-name">User Accounts</span>
                  <span class="shortcut-sub">Roles & Access</span>
                </div>
              </router-link>

              <router-link to="/admin/audit-logs" class="shortcut-box">
                <span class="shortcut-icon-sym" style="color: #0284c7; background: #f0f9ff;">📜</span>
                <div class="shortcut-info">
                  <span class="shortcut-name">Audit Trail</span>
                  <span class="shortcut-sub">Security Logs</span>
                </div>
              </router-link>

              <router-link to="/admin/settings" class="shortcut-box">
                <span class="shortcut-icon-sym" style="color: #059669; background: #ecfdf5;">⚙️</span>
                <div class="shortcut-info">
                  <span class="shortcut-name">Settings</span>
                  <span class="shortcut-sub">Bot & System</span>
                </div>
              </router-link>

              <router-link to="/notes" class="shortcut-box">
                <span class="shortcut-icon-sym" style="color: #d97706; background: #fffbeb;">📌</span>
                <div class="shortcut-info">
                  <span class="shortcut-name">Scratchpad</span>
                  <span class="shortcut-sub">Personal Notes</span>
                </div>
              </router-link>
            </div>
          </div>

        </div>

      </div>

      <!-- ====== UPLOAD ASSET MODAL ====== -->
      <AdminUploadAssetModal
        :show="showUploadAssetModal"
        @close="showUploadAssetModal = false"
        @success="onUploadAssetSuccess"
      />

      <!-- ====== CREATE PROJECT MODAL ====== -->
      <AdminCreateProjectModal
        :show="showCreateModal"
        @close="showCreateModal = false"
        @success="onCreateProjectSuccess"
      />

    </div>
  </DashboardLayout>
</template>

<style scoped>
.admin-dashboard-root {
  padding: 24px 32px 48px;
  background-color: #f8fafc;
  min-height: 100vh;
  font-family: 'Quicksand', system-ui, -apple-system, sans-serif;
  color: #0f172a;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

/* Toast Alert */
.admin-toast-banner {
  position: fixed;
  bottom: 28px;
  right: 28px;
  z-index: 9999;
  background: #0f172a;
  color: #ffffff;
  padding: 12px 20px;
  border-radius: 12px;
  font-size: 13.5px;
  font-weight: 700;
  display: flex;
  align-items: center;
  gap: 12px;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.2);
}
.toast-indicator {
  color: #10b981;
}
.toast-dismiss {
  background: transparent;
  border: none;
  color: #94a3b8;
  cursor: pointer;
  font-size: 14px;
}
.toast-slide-enter-active, .toast-slide-leave-active {
  transition: all 0.25s ease;
}
.toast-slide-enter-from, .toast-slide-leave-to {
  opacity: 0;
  transform: translateY(12px);
}

/* 1. Executive Hero Header */
.executive-header-card {
  background: #ffffff;
  border-radius: 16px;
  padding: 22px 28px;
  border: 1px solid #eef2f6;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.02);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  flex-wrap: wrap;
}

.status-badge-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.pulse-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background-color: #0152cc;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.2);
  animation: pulseAnim 2s infinite;
}
@keyframes pulseAnim {
  0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(1, 82, 204, 0.5); }
  70% { transform: scale(1); box-shadow: 0 0 0 6px rgba(1, 82, 204, 0); }
  100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(1, 82, 204, 0); }
}

.role-title {
  font-size: 11px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: #0152cc;
}

.date-chip {
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
  background: #f1f5f9;
  padding: 2px 8px;
  border-radius: 6px;
}

.greeting-heading {
  font-size: 24px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.3px;
}

.admin-highlight {
  color: #0152cc;
}

.greeting-sub {
  font-size: 13px;
  color: #64748b;
  margin: 4px 0 0;
  font-weight: 500;
}

.header-actions-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}

.btn-refresh {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 9px 14px;
  border-radius: 9px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #475569;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
}
.btn-refresh:hover:not(:disabled) {
  background: #f8fafc;
  color: #0f172a;
  border-color: #cbd5e1;
}
.btn-refresh:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.btn-hero-secondary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 9px 16px;
  border-radius: 9px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #0f172a;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
}
.btn-hero-secondary:hover {
  background: #f8fafc;
  border-color: #94a3b8;
}

.btn-hero-primary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 9px 18px;
  border-radius: 9px;
  border: 1px solid #0152cc;
  background: #0152cc;
  color: #ffffff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
  box-shadow: 0 2px 6px rgba(1, 82, 204, 0.25);
}
.btn-hero-primary:hover {
  background: #0143a3;
  border-color: #0143a3;
}

.spin-icon {
  animation: spin 0.8s linear infinite;
}
@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

/* 2. Top 4 Metric KPI Cards */
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
}
@media (max-width: 1100px) {
  .kpi-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}
@media (max-width: 600px) {
  .kpi-grid {
    grid-template-columns: 1fr;
  }
}

.kpi-card {
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 14px;
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  cursor: pointer;
  transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.02);
}
.kpi-card:hover {
  transform: translateY(-2px);
  border-color: #cbd5e1;
  box-shadow: 0 8px 20px -4px rgba(15, 23, 42, 0.06);
}

.kpi-top-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.kpi-icon-badge {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.kpi-pill {
  font-size: 10.5px;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 6px;
  text-transform: uppercase;
  letter-spacing: 0.3px;
}
.badge-purple { background: #f5f3ff; color: #7c3aed; }
.badge-blue { background: #eff6ff; color: #0152cc; }
.badge-emerald { background: #ecfdf5; color: #059669; }

.kpi-bottom-content {
  display: flex;
  flex-direction: column;
}

.kpi-label {
  font-size: 11px;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.3px;
}

.kpi-value-row {
  margin: 2px 0;
}

.kpi-value {
  font-size: 26px;
  font-weight: 900;
  color: #0f172a;
  letter-spacing: -0.4px;
}

.kpi-subtext {
  font-size: 11.5px;
  color: #64748b;
  font-weight: 500;
}

/* Panel Card Container */
.panel-card {
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 16px;
  padding: 22px 24px;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.02);
}

.panel-header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
  gap: 16px;
  flex-wrap: wrap;
}

.title-with-badge {
  display: flex;
  align-items: center;
  gap: 10px;
}

.panel-heading {
  font-size: 16px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.2px;
}

.counter-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 6px;
}
.counter-badge-indigo {
  background: #eef2ff;
  color: #4338ca;
}
.counter-badge-blue {
  background: #eff6ff;
  color: #0152cc;
}

.view-only-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 700;
  background: #f1f5f9;
  color: #64748b;
  padding: 2px 8px;
  border-radius: 6px;
}

.panel-sub {
  font-size: 12.5px;
  color: #64748b;
  margin: 3px 0 0;
}

.panel-header-controls {
  display: flex;
  align-items: center;
  gap: 10px;
}

.panel-search-box {
  position: relative;
  display: flex;
  align-items: center;
}
.panel-search-box svg {
  position: absolute;
  left: 10px;
  pointer-events: none;
}
.panel-search-input {
  padding: 7px 28px 7px 32px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  font-size: 12px;
  color: #0f172a;
  outline: none;
  font-family: inherit;
  transition: all 0.15s ease;
  width: 220px;
}
.panel-search-input:focus {
  border-color: #0152cc;
  background: #ffffff;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.1);
  width: 250px;
}
.search-clear-btn-mini {
  position: absolute;
  right: 8px;
  background: transparent;
  border: none;
  font-size: 11px;
  color: #94a3b8;
  cursor: pointer;
}

.btn-users-directory-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 12px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #0152cc;
  font-size: 12px;
  font-weight: 700;
  text-decoration: none;
  transition: all 0.15s ease;
}
.btn-users-directory-link:hover {
  background: #f0f7ff;
  border-color: #bfdbfe;
}

.btn-inline-link {
  font-size: 12px;
  font-weight: 700;
  color: #0152cc;
  text-decoration: none;
  transition: color 0.15s ease;
}
.btn-inline-link:hover {
  text-decoration: underline;
}

/* Role Segmented Switcher for Centerpiece Table */
.role-segmented-control {
  display: inline-flex;
  align-items: center;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 3px;
  gap: 3px;
}

.role-segment-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: #64748b;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
}

.role-segment-btn:hover:not(.active) {
  color: #0f172a;
}

.role-segment-btn.active {
  background: #ffffff;
  color: #0152cc;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
}

/* Filter Chips */
.filter-chips-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 14px;
  flex-wrap: wrap;
}

.chip-btn {
  padding: 5px 12px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  color: #64748b;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
}
.chip-btn:hover {
  background: #f1f5f9;
  color: #0f172a;
}
.chip-btn.active {
  background: #0152cc;
  color: #ffffff;
  border-color: #0152cc;
}

/* State & Empty Boxes */
.table-state-box, .table-empty-box {
  padding: 32px 20px;
  text-align: center;
  background: #f8fafc;
  border-radius: 12px;
  border: 1px dashed #e2e8f0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
.spinner-small {
  width: 22px;
  height: 22px;
  border: 2px solid #e2e8f0;
  border-top-color: #0152cc;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}
.empty-icon-wrap {
  font-size: 26px;
}
.empty-title {
  font-size: 14px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}
.empty-desc {
  font-size: 12px;
  color: #64748b;
  margin: 0;
}

/* Modern Executive Table */
.table-clean-wrapper {
  overflow-x: auto;
  border-radius: 12px;
  border: 1px solid #f1f5f9;
}

.modern-executive-table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}

.modern-executive-table thead th {
  background: #f8fafc;
  padding: 12px 18px;
  font-size: 11px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: #64748b;
  border-bottom: 1px solid #eef2f6;
  white-space: nowrap;
}

.exec-table-row {
  border-bottom: 1px solid #f8fafc;
  transition: background 0.15s ease;
}
.exec-table-row:last-child {
  border-bottom: none;
}
.exec-table-row:hover {
  background: #f8faff;
}

.exec-table-row td {
  padding: 14px 18px;
  vertical-align: middle;
  font-size: 12.5px;
}

/* Table Cells */
.lead-cell-profile {
  display: flex;
  align-items: center;
  gap: 12px;
}

.lead-avatar-wrap {
  position: relative;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  flex-shrink: 0;
}
.lead-avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: 50%;
  border: 1.5px solid #e2e8f0;
}
.lead-avatar-fallback {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  background: linear-gradient(135deg, #0152cc 0%, #1e40af 100%);
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 800;
}
.online-indicator {
  position: absolute;
  bottom: 0;
  right: 0;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #94a3b8;
  border: 2px solid #ffffff;
}
.online-indicator.is-active {
  background: #10b981;
}

.lead-name-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.name-with-tag {
  display: flex;
  align-items: center;
  gap: 6px;
}
.lead-name-bold {
  font-weight: 800;
  color: #0f172a;
  font-size: 13.5px;
}
.lead-role-pill {
  font-size: 9.5px;
  font-weight: 700;
  background: #f1f5f9;
  color: #475569;
  padding: 1px 6px;
  border-radius: 4px;
}
.lead-email-sub {
  font-size: 11.5px;
  color: #64748b;
}

.lead-phone-text {
  font-size: 12px;
  color: #334155;
  font-weight: 600;
}

.workload-pill-wrap {
  display: flex;
  align-items: center;
}

.workload-chip-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 700;
}
.workload-chip-badge.chip-active-work {
  background: #eff6ff;
  color: #0152cc;
  border: 1px solid #dbeafe;
}
.workload-chip-badge.chip-idle {
  background: #f8fafc;
  color: #64748b;
  border: 1px solid #e2e8f0;
}
.workload-chip-badge.chip-completed {
  background: #ecfdf5;
  color: #047857;
  border: 1px solid #d1fae5;
}

.capacity-indicator-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
}
.cap-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}
.cap-available {
  background: #ecfdf5;
  color: #047857;
}
.cap-available .cap-dot { background: #10b981; }

.cap-optimal {
  background: #eff6ff;
  color: #1d4ed8;
}
.cap-optimal .cap-dot { background: #0152cc; }

.cap-high {
  background: #fffbeb;
  color: #b45309;
}
.cap-high .cap-dot { background: #f59e0b; }

.status-chip-clean {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  font-weight: 700;
}
.status-chip-clean .chip-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}
.status-active { color: #059669; }
.status-active .chip-dot { background: #10b981; }
.status-inactive { color: #64748b; }
.status-inactive .chip-dot { background: #94a3b8; }

.clickable-row {
  cursor: pointer;
  transition: all 0.15s ease;
}
.clickable-row:hover {
  background: #f0f6ff !important;
}
.clickable-row:hover .lead-name-bold {
  color: #0152cc;
}
.link-hover {
  transition: color 0.15s ease;
}

.btn-row-action {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  font-weight: 700;
  color: #0152cc;
  text-decoration: none;
  padding: 5px 12px;
  border-radius: 7px;
  background: #eff6ff;
  border: 1px solid #dbeafe;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.15s ease;
}
.btn-row-action:hover {
  background: #0152cc;
  color: #ffffff;
  border-color: #0152cc;
}

/* 4. Secondary Split Section (Roadmap + Insights) */
.secondary-split-grid {
  display: grid;
  grid-template-columns: 63% calc(37% - 20px);
  gap: 20px;
  align-items: start;
}
@media (max-width: 1200px) {
  .secondary-split-grid {
    grid-template-columns: 1fr;
  }
}

.roadmap-table thead th {
  padding: 11px 12px;
}
.roadmap-table .exec-table-row td {
  padding: 12px 12px;
}
.roadmap-table .progress-bar-wrap {
  min-width: 80px;
}
.roadmap-table .btn-row-action {
  padding: 4px 8px;
  font-size: 11.5px;
}

.roadmap-section {
  display: flex;
  flex-direction: column;
}

.project-name-bold {
  font-weight: 800;
  color: #0f172a;
  text-decoration: none;
  display: block;
}
.project-name-bold:hover {
  color: #0152cc;
}
.project-client-sub {
  font-size: 11px;
  color: #64748b;
  display: block;
}

.project-status-tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
}
.project-status-tag .tag-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
}
.project-status-tag.planning { background: #f1f5f9; color: #475569; }
.project-status-tag.planning .tag-dot { background: #64748b; }
.project-status-tag.progress { background: #eff6ff; color: #0152cc; }
.project-status-tag.progress .tag-dot { background: #0152cc; }
.project-status-tag.review { background: #fef3c7; color: #b45309; }
.project-status-tag.review .tag-dot { background: #f59e0b; }
.project-status-tag.completed { background: #ecfdf5; color: #047857; }
.project-status-tag.completed .tag-dot { background: #10b981; }

.team-avatar-stack {
  display: flex;
  align-items: center;
}
.avatar-stack-circle {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 1.5px solid #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 9px;
  font-weight: 700;
  color: #ffffff;
  margin-left: -6px;
}
.avatar-stack-circle:first-child {
  margin-left: 0;
}
.avatar-stack-circle img {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  object-fit: cover;
}
.stack-overflow-badge {
  font-size: 10px;
  font-weight: 700;
  color: #64748b;
  margin-left: 4px;
}
.unassigned-pill {
  font-size: 11px;
  color: #94a3b8;
}

.date-text-sm {
  font-size: 11.5px;
  color: #64748b;
}

.progress-bar-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}
.progress-bar-bg {
  flex: 1;
  height: 6px;
  background: #e2e8f0;
  border-radius: 999px;
  overflow: hidden;
}
.progress-bar-fill-dynamic {
  height: 100%;
  border-radius: 999px;
  transition: width 0.3s ease;
}
.progress-pct-num {
  font-size: 11px;
  font-weight: 700;
  color: #475569;
  min-width: 32px;
}

/* Insights Column */
.insights-column {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.sidebar-card {
  padding: 20px 22px;
}

.sidebar-header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 2px;
}

.panel-heading-sm {
  font-size: 14.5px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}

.panel-sub-sm {
  font-size: 11.5px;
  color: #64748b;
  margin: 0 0 16px;
}

.badge-subtle {
  font-size: 10.5px;
  font-weight: 700;
  padding: 2px 7px;
  background: #f1f5f9;
  color: #475569;
  border-radius: 6px;
}

/* Radial Donut Chart */
.radial-chart-box {
  display: flex;
  align-items: center;
  gap: 20px;
  justify-content: space-between;
}

.conic-donut-circle {
  width: 106px;
  height: 106px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
}

.donut-inner-hole {
  width: 72px;
  height: 72px;
  background: #ffffff;
  border-radius: 50%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.donut-center-total {
  font-size: 20px;
  font-weight: 900;
  color: #0f172a;
  line-height: 1;
}

.donut-center-label {
  font-size: 9.5px;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
  margin-top: 1px;
}

.donut-legend-stack {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.legend-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: #334155;
}

.legend-dot-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
}

.dot-indicator {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}
.dot-indicator.blue { background: #0152cc; }
.dot-indicator.green { background: #10b981; }
.dot-indicator.amber { background: #f59e0b; }

.legend-val {
  font-size: 11.5px;
  color: #64748b;
}

/* Activity Stream */
.empty-stream-text {
  font-size: 12px;
  color: #94a3b8;
  text-align: center;
  padding: 16px 0;
}

.activity-stream-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.stream-node {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.node-icon-circle {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  font-weight: 700;
  flex-shrink: 0;
  margin-top: 2px;
}
.node-icon-circle.approved { background: #ecfdf5; color: #059669; }
.node-icon-circle.uploaded { background: #eff6ff; color: #0152cc; }
.node-icon-circle.comment { background: #fef3c7; color: #b45309; }

.node-content {
  flex: 1;
}

.node-text {
  font-size: 12px;
  color: #1e293b;
  margin: 0;
  line-height: 1.4;
}
.node-text strong {
  color: #0f172a;
}

.node-timestamp {
  font-size: 10.5px;
  color: #94a3b8;
  display: block;
  margin-top: 2px;
}

/* Workspace Shortcuts Grid */
.shortcuts-grid-clean {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
}

.shortcut-box {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid #f1f5f9;
  background: #f8fafc;
  text-decoration: none;
  transition: all 0.15s ease;
}
.shortcut-box:hover {
  background: #f0f7ff;
  border-color: #bfdbfe;
  transform: translateY(-1px);
}

.shortcut-icon-sym {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  flex-shrink: 0;
}

.shortcut-info {
  display: flex;
  flex-direction: column;
}

.shortcut-name {
  font-size: 12px;
  font-weight: 700;
  color: #0f172a;
}

.shortcut-sub {
  font-size: 10.5px;
  color: #64748b;
}
</style>