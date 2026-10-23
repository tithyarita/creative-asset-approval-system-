<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { useAuthStore } from '../../stores/auth'
import { supabase } from '../../lib/supabase'

const router = useRouter()
const authStore = useAuthStore()

// State
const loading = ref(true)
const projects = ref([])
const tasks = ref([])
const taskAssignments = ref({})
const pendingAssets = ref([])
const designersList = ref([])

// Filters & Controls
const timelineScale = ref('month') // 'week' | 'month'
const statusFilter = ref('All')
const searchQuery = ref('')

// Time Helpers
function formatDate(dateStr) {
  if (!dateStr) return 'No date'
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric'
  })
}

function formatDateShort(dateStr) {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric'
  })
}

function timeAgo(dateStr) {
  if (!dateStr) return ''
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

function getDaysRemaining(targetDateStr) {
  if (!targetDateStr) return null
  const target = new Date(targetDateStr)
  const now = new Date()
  target.setHours(0, 0, 0, 0)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const diffTime = target - today
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24))
}

function getDeadlineBadge(days) {
  if (days === null) return { text: 'No deadline', class: 'neutral' }
  if (days < 0) return { text: `${Math.abs(days)}d overdue`, class: 'overdue' }
  if (days === 0) return { text: 'Due today', class: 'due-today' }
  if (days === 1) return { text: 'Due tomorrow', class: 'urgent' }
  if (days <= 3) return { text: `Due in ${days} days`, class: 'urgent' }
  if (days <= 7) return { text: `Due in ${days} days`, class: 'warning' }
  return { text: `Due in ${days} days`, class: 'normal' }
}

function getStatusClass(status) {
  const map = {
    'Pending': 'planning',
    'Planning': 'planning',
    'In Progress': 'progress',
    'Review Required': 'review',
    'Urgent Attention': 'urgent',
    'Approved': 'approved',
    'Completed': 'completed',
  }
  return map[status] || 'planning'
}

function getStatusColor(status) {
  const map = {
    'Pending': '#f59e0b',
    'Planning': '#f59e0b',
    'In Progress': '#3b82f6',
    'Review Required': '#d97706',
    'Urgent Attention': '#dc2626',
    'Approved': '#8b5cf6',
    'Completed': '#10b981',
  }
  return map[status] || '#f59e0b'
}

function getFileIconForType(fileType) {
  if (!fileType) return '📄'
  if (fileType.startsWith('image/')) return '🖼️'
  if (fileType.startsWith('video/')) return '🎬'
  if (fileType.startsWith('audio/')) return '🎵'
  if (fileType.includes('pdf')) return '📕'
  if (fileType.includes('zip') || fileType.includes('rar')) return '📦'
  return '📄'
}

// Navigation
function goToProject(projectId) {
  router.push({ name: 'creativelead-project-detail', params: { projectId } })
}

function goToAsset(assetId) {
  router.push({ name: 'creativelead-asset-detail', params: { assetId } })
}

function goToAllProjects() {
  router.push({ name: 'creativelead-projects' })
}

// Main Data Fetch
async function loadDashboard() {
  const userId = authStore.user?.id
  if (!userId) return

  loading.value = true
  try {
    // 1. Fetch Creative Lead Projects
    const { data: projsData, error: projsError } = await supabase
      .from('projects')
      .select('*')
      .eq('creative_lead_id', userId)
      .order('created_at', { ascending: false })

    if (projsError) throw projsError

    const rawProjects = projsData || []
    const projectIds = rawProjects.map(p => p.project_id)

    // 2. Fetch Tasks for these projects
    let rawTasks = []
    let assignmentsMap = {}
    if (projectIds.length > 0) {
      const { data: tasksData, error: tasksError } = await supabase
        .from('project_tasks')
        .select('*')
        .in('project_id', projectIds)
        .order('due_date', { ascending: true })

      if (!tasksError && tasksData) {
        rawTasks = tasksData
        const taskIds = rawTasks.map(t => t.task_id)

        // 3. Fetch Task Assignments
        if (taskIds.length > 0) {
          const { data: assignData } = await supabase
            .from('task_assignments')
            .select('task_id, designer_id, users!task_assignments_designer_id_fkey(name, avatar_url)')
            .in('task_id', taskIds)

          if (assignData) {
            assignData.forEach(a => {
              if (!assignmentsMap[a.task_id]) assignmentsMap[a.task_id] = []
              assignmentsMap[a.task_id].push(a.users?.name || 'Designer')
            })
          }
        }
      }
    }
    taskAssignments.value = assignmentsMap
    tasks.value = rawTasks

    // 4. Calculate project metrics and deadlines
    projects.value = rawProjects.map(p => {
      const projTasks = rawTasks.filter(t => t.project_id === p.project_id)
      const totalTasks = projTasks.length
      const completedTasks = projTasks.filter(t => t.status === 'Completed').length
      const progress = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : (p.status === 'Completed' ? 100 : (p.status === 'In Progress' ? 50 : 0))

      const taskDates = projTasks.filter(t => t.due_date).map(t => new Date(t.due_date).getTime())
      const latestTaskDue = taskDates.length > 0 ? new Date(Math.max(...taskDates)).toISOString() : null

      const effectiveDeadline = p.raw?.completed_date || latestTaskDue || (p.start_date ? new Date(new Date(p.start_date).getTime() + 14 * 86400000).toISOString() : null)
      const daysRemaining = effectiveDeadline ? getDaysRemaining(effectiveDeadline) : null

      return {
        ...p,
        totalTasks,
        completedTasks,
        progress,
        statusClass: getStatusClass(p.status),
        barColor: getStatusColor(p.status),
        effectiveDeadline,
        daysRemaining,
        deadlineBadge: getDeadlineBadge(daysRemaining),
        tasks: projTasks
      }
    })

    // 5. Fetch ALL Assets for review (Pending, In Progress, Submitted, Revision)
    if (projectIds.length > 0) {
      const { data: assetsData } = await supabase
        .from('assets')
        .select(`
          asset_id,
          asset_name,
          project_id,
          status,
          created_at,
          file_type,
          file_size,
          file_name,
          users!assets_uploaded_by_fkey(name, avatar_url),
          projects!assets_project_id_fkey(project_name)
        `)
        .in('project_id', projectIds)
        .neq('status', 'Approved')
        .order('created_at', { ascending: false })

      pendingAssets.value = (assetsData || []).map(a => {
        const matchedTask = (rawTasks || []).find(t =>
          t.project_id === a.project_id && (
            (t.task_name && a.asset_name && t.task_name.toLowerCase().trim() === a.asset_name.toLowerCase().trim()) ||
            (t.task_name && a.asset_name && t.task_name.toLowerCase().includes(a.asset_name.toLowerCase())) ||
            (t.task_name && a.asset_name && a.asset_name.toLowerCase().includes(t.task_name.toLowerCase()))
          )
        )

        const taskStatus = matchedTask?.status
        const assetStatus = a.status

        let displayStatus = 'Waiting for Feedback'
        let statusClass = 'waiting-feedback'

        // Priority 1: Designer task status if present
        if (taskStatus === 'Submitted') {
          displayStatus = 'Waiting for Feedback'
          statusClass = 'waiting-feedback'
        } else if (taskStatus === 'In Progress') {
          displayStatus = 'In Progress'
          statusClass = 'in-progress'
        } else if (taskStatus === 'Pending') {
          displayStatus = 'Pending'
          statusClass = 'pending'
        } else if (taskStatus === 'Revise' || taskStatus === 'Revision' || assetStatus === 'Revision') {
          displayStatus = 'Revision'
          statusClass = 'revision'
        } else if (taskStatus === 'Approved' || assetStatus === 'Approved') {
          displayStatus = 'Approved'
          statusClass = 'approved'
        } else if (assetStatus === 'In Progress') {
          displayStatus = 'In Progress'
          statusClass = 'in-progress'
        } else if (assetStatus === 'Pending' || assetStatus === 'Draft' || assetStatus === 'Submitted') {
          displayStatus = 'Waiting for Feedback'
          statusClass = 'waiting-feedback'
        } else if (assetStatus) {
          displayStatus = assetStatus
          statusClass = assetStatus.toLowerCase().replace(/\s+/g, '-')
        }

        return {
          asset_id: a.asset_id,
          name: a.asset_name,
          fileName: a.file_name,
          project: a.projects?.project_name || 'Project',
          projectId: a.project_id,
          author: a.users?.name || 'Designer',
          authorAvatar: a.users?.avatar_url || null,
          fileType: a.file_type,
          submitted: timeAgo(a.created_at),
          status: a.status,
          displayStatus,
          statusClass
        }
      }).filter(a => a.displayStatus !== 'Approved')
    } else {
      pendingAssets.value = []
    }

    // 6. Fetch Active Designers with Profile Avatars & Workload
    const { data: designersData } = await supabase
      .from('users')
      .select('user_id, name, email, avatar_url')
      .eq('role', 'Designer')
      .eq('active', true)

    if (designersData) {
      const { data: activeAssigns } = await supabase
        .from('task_assignments')
        .select('designer_id, task_id')

      const designerTaskCounts = {}
      if (activeAssigns) {
        activeAssigns.forEach(a => {
          designerTaskCounts[a.designer_id] = (designerTaskCounts[a.designer_id] || 0) + 1
        })
      }

      designersList.value = designersData.map(d => ({
        ...d,
        avatar_url: d.avatar_url || null,
        activeTasksCount: designerTaskCounts[d.user_id] || 0,
        status: (designerTaskCounts[d.user_id] || 0) === 0 ? 'Available' : ((designerTaskCounts[d.user_id] || 0) <= 2 ? 'Active' : 'Busy')
      }))
    }

  } catch (err) {
    console.error('Error loading Creative Lead Dashboard:', err)
  } finally {
    loading.value = false
  }
}

// Filtered Projects for Timeline
const filteredProjects = computed(() => {
  let list = projects.value
  if (statusFilter.value !== 'All') {
    list = list.filter(p => p.status === statusFilter.value)
  }
  if (searchQuery.value.trim()) {
    const q = searchQuery.value.toLowerCase()
    list = list.filter(p =>
      p.project_name.toLowerCase().includes(q) ||
      (p.client_name && p.client_name.toLowerCase().includes(q))
    )
  }
  return list
})

// Timeline Range Calculations
const timelineHeaders = computed(() => {
  const now = new Date()
  const headers = []

  if (timelineScale.value === 'week') {
    // 14 days around now (4 days past, 10 days future)
    for (let i = -4; i <= 10; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)
      headers.push({
        date: d,
        label: d.toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric' }),
        dayName: d.toLocaleDateString('en-US', { weekday: 'short' }),
        dayNum: d.getDate(),
        isToday: i === 0,
        timestamp: d.getTime()
      })
    }
  } else {
    // 6 weeks range
    const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay() - 7)
    for (let i = 0; i < 6; i++) {
      const wStart = new Date(startOfWeek.getTime() + i * 7 * 86400000)
      const wEnd = new Date(wStart.getTime() + 6 * 86400000)
      headers.push({
        date: wStart,
        label: `Week ${i + 1} (${formatDateShort(wStart)} - ${formatDateShort(wEnd)})`,
        isCurrentWeek: now >= wStart && now <= wEnd,
        timestamp: wStart.getTime()
      })
    }
  }
  return headers
})

const timelineRange = computed(() => {
  const headers = timelineHeaders.value
  if (headers.length === 0) return { start: Date.now(), end: Date.now() + 86400000, duration: 86400000 }
  const start = headers[0].date.getTime()
  const lastItem = headers[headers.length - 1].date
  const end = timelineScale.value === 'week' ? lastItem.getTime() + 86400000 : lastItem.getTime() + 7 * 86400000
  return { start, end, duration: Math.max(end - start, 86400000) }
})

// Calculate Position for Project Timeline Bar
function getProjectBarStyle(proj) {
  const { start, duration } = timelineRange.value
  const now = Date.now()

  let pStart = proj.start_date ? new Date(proj.start_date).getTime() : (proj.created_at ? new Date(proj.created_at).getTime() : now - 3 * 86400000)
  let pEnd = proj.effectiveDeadline ? new Date(proj.effectiveDeadline).getTime() : pStart + 14 * 86400000

  if (pEnd < pStart) pEnd = pStart + 7 * 86400000

  const leftPct = Math.max(0, Math.min(100, ((pStart - start) / duration) * 100))
  const rightPct = Math.max(0, Math.min(100, ((pEnd - start) / duration) * 100))
  const widthPct = Math.max(4, rightPct - leftPct)

  return {
    left: `${leftPct}%`,
    width: `${widthPct}%`,
    backgroundColor: proj.status === 'Completed' ? '#10b981' : (proj.daysRemaining !== null && proj.daysRemaining < 0 ? '#dc2626' : '#0152cc')
  }
}

// Calculate "Today" marker line position
const todayMarkerPosition = computed(() => {
  const { start, duration } = timelineRange.value
  const now = Date.now()
  if (now < start || now > timelineRange.value.end) return null
  return ((now - start) / duration) * 100
})

// KPI Metrics Computed
const activeProjectsCount = computed(() => projects.value.filter(p => p.status !== 'Completed').length)
const completedProjectsCount = computed(() => projects.value.filter(p => p.status === 'Completed').length)
const availableDesignersCount = computed(() => designersList.value.filter(d => d.status === 'Available').length)

// Realtime Sync
let realtimeSubscription = null

onMounted(() => {
  loadDashboard()

  realtimeSubscription = supabase
    .channel('creative-lead-dashboard-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => loadDashboard())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'project_tasks' }, () => loadDashboard())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'assets' }, () => loadDashboard())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'task_assignments' }, () => loadDashboard())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'users' }, () => loadDashboard())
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
    <div class="lead-dashboard-container">

      <!-- Loading State -->
      <div v-if="loading" class="dashboard-loading">
        <div class="spinner"></div>
        <p>Loading project timelines & creative dashboard...</p>
      </div>

      <template v-else>
        <!-- Top Workspace Header -->
        <header class="dashboard-top-header">
          <div class="header-titles">
            <div class="role-chip">
              <span class="role-dot"></span>
              <span>Creative Director & Lead Workspace</span>
            </div>
            <h1 class="main-title">Project Timeline & Operations Board</h1>
            <p class="subtitle">
              Monitor active project schedules, track milestone timelines, and review creative deliverables.
            </p>
          </div>

          <div class="header-actions">
            <router-link to="/creativelead/notes" class="btn-secondary-notes">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="7" y1="8" x2="17" y2="8"/><line x1="7" y1="12" x2="17" y2="12"/><line x1="7" y1="16" x2="13" y2="16"/></svg>
              <span>Personal Notes Board</span>
            </router-link>
            <button class="btn-primary" @click="goToAllProjects">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19C22 20.1 21.1 21 20 21H4C2.9 21 2 20.1 2 19V5C2 3.9 2.9 3 4 3H9L11 5H20C21.1 5 22 5.9 22 7V19Z"/></svg>
              <span>Manage Projects</span>
            </button>
          </div>
        </header>

        <!-- KPI Metrics Grid (4 Clean Cards) -->
        <div class="metrics-grid">
          <!-- 1. Active Projects -->
          <div class="metric-card" @click="goToAllProjects" style="cursor: pointer;" title="View all projects">
            <div class="metric-icon-wrap blue">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19C22 20.1 21.1 21 20 21H4C2.9 21 2 20.1 2 19V5C2 3.9 2.9 3 4 3H9L11 5H20C21.1 5 22 5.9 22 7V19Z"/></svg>
            </div>
            <div class="metric-info">
              <span class="metric-label">Active Projects</span>
              <div class="metric-value-row">
                <span class="metric-number">{{ activeProjectsCount }}</span>
                <span class="metric-sub">{{ projects.length }} total</span>
              </div>
            </div>
          </div>

          <!-- 2. Completed Projects -->
          <div class="metric-card">
            <div class="metric-icon-wrap emerald">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
            </div>
            <div class="metric-info">
              <span class="metric-label">Completed Projects</span>
              <div class="metric-value-row">
                <span class="metric-number">{{ completedProjectsCount }}</span>
                <span class="metric-sub">delivered</span>
              </div>
            </div>
          </div>

          <!-- 3. Pending Approvals -->
          <div class="metric-card">
            <div class="metric-icon-wrap purple">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>
            </div>
            <div class="metric-info">
              <span class="metric-label">Pending Reviews</span>
              <div class="metric-value-row">
                <span class="metric-number">{{ pendingAssets.length }}</span>
                <span class="metric-sub">creatives waiting</span>
              </div>
            </div>
          </div>

          <!-- 4. Team Availability -->
          <div class="metric-card">
            <div class="metric-icon-wrap amber">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
            </div>
            <div class="metric-info">
              <span class="metric-label">Designer Capacity</span>
              <div class="metric-value-row">
                <span class="metric-number">{{ availableDesignersCount }}/{{ designersList.length }}</span>
                <span class="metric-sub">available now</span>
              </div>
            </div>
          </div>
        </div>

        <!-- ================= MASTER PROJECT TIMELINE BOARD ================= -->
        <div class="timeline-master-card">
          <div class="timeline-header-bar">
            <div class="timeline-title-group">
              <div class="title-with-badge">
                <h2 class="section-title">Project Schedule & Timeline</h2>
                <span class="count-pill">{{ filteredProjects.length }} Active</span>
              </div>
              <p class="section-subtitle">Visual project duration, start dates, and delivery deadlines</p>
            </div>

            <!-- Controls: Search, Filter, Scale Switcher -->
            <div class="timeline-controls">
              <!-- Search -->
              <div class="timeline-search-box">
                <svg viewBox="0 0 24 24" width="13" height="13" class="search-ico"><circle cx="11" cy="11" r="8" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M21 21L16.65 16.65" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
                <input 
                  id="dashboardTimelineSearch"
                  name="dashboardTimelineSearch"
                  v-model="searchQuery" 
                  type="text" 
                  placeholder="Filter projects or clients..." 
                  class="search-input-sm" 
                />
              </div>

              <!-- Status Filter -->
              <div class="status-filter-pills">
                <button 
                  v-for="st in ['All', 'In Progress', 'Approved', 'Pending', 'Completed']" 
                  :key="st"
                  class="st-pill-btn"
                  :class="{ active: statusFilter === st }"
                  @click="statusFilter = st"
                >
                  {{ st === 'Approved' ? 'Ready for Client' : st }}
                </button>
              </div>

              <!-- Scale Switcher (Weeks vs Months) -->
              <div class="scale-toggle-group">
                <button 
                  class="scale-btn" 
                  :class="{ active: timelineScale === 'week' }"
                  @click="timelineScale = 'week'"
                >
                  14-DAY
                </button>
                <button 
                  class="scale-btn" 
                  :class="{ active: timelineScale === 'month' }"
                  @click="timelineScale = 'month'"
                >
                  6-WEEK
                </button>
              </div>
            </div>
          </div>

          <!-- Timeline Grid View -->
          <div v-if="filteredProjects.length === 0" class="timeline-empty-state">
            <div class="empty-ico">📅</div>
            <h4>No projects matching timeline filter</h4>
            <p>Adjust your search query or contact an administrator to assign projects to your timeline.</p>
          </div>

          <div v-else class="timeline-canvas-container">
            <!-- Timeline Calendar Header Scale -->
            <div class="timeline-grid-header">
              <div class="timeline-project-col-header">
                Project & Details
              </div>
              <div class="timeline-dates-header-track">
                <div 
                  v-for="(col, idx) in timelineHeaders" 
                  :key="idx" 
                  class="timeline-header-cell"
                  :class="{ 'is-today-cell': col.isToday || col.isCurrentWeek }"
                >
                  <span class="cell-main-label">{{ col.label }}</span>
                </div>
              </div>
            </div>

            <!-- Timeline Project Rows -->
            <div class="timeline-rows-wrapper">
              <!-- Today Vertical Red Marker Line -->
              <div 
                v-if="todayMarkerPosition !== null" 
                class="timeline-today-vertical-line" 
                :style="{ left: `calc(280px + (100% - 280px) * ${todayMarkerPosition / 100})` }"
                title="Today"
              >
                <span class="today-marker-flag">Today</span>
              </div>

              <!-- Project Rows -->
              <div 
                v-for="proj in filteredProjects" 
                :key="proj.project_id"
                class="timeline-project-row"
                @click="goToProject(proj.project_id)"
              >
                <!-- Left Project Meta Column -->
                <div class="project-info-column">
                  <div class="row-top-info">
                    <h4 class="proj-name-text">{{ proj.project_name }}</h4>
                    <span class="proj-status-badge" :class="proj.statusClass">{{ proj.status }}</span>
                  </div>
                  <div class="row-sub-info">
                    <span class="client-name-text">Client: {{ proj.client_name || 'N/A' }}</span>
                    <span class="dot-sep">·</span>
                    <span class="progress-pct-text" :style="{ color: proj.barColor }">{{ proj.progress }}%</span>
                  </div>
                  <div v-if="proj.effectiveDeadline" class="deadline-indicator-tag" :class="proj.deadlineBadge.class">
                    ⏳ {{ proj.deadlineBadge.text }} ({{ formatDateShort(proj.effectiveDeadline) }})
                  </div>
                </div>

                <!-- Right Timeline Gantt Bar Track -->
                <div class="project-gantt-track">
                  <!-- Background grid lines -->
                  <div class="track-grid-lines">
                    <div v-for="i in timelineHeaders.length" :key="i" class="track-line-col"></div>
                  </div>

                  <!-- Project Timeline Bar -->
                  <div 
                    class="project-schedule-bar"
                    :style="getProjectBarStyle(proj)"
                    :title="`${proj.project_name} (${formatDate(proj.start_date)} - ${formatDate(proj.effectiveDeadline)})`"
                  >
                    <div class="bar-inner-content">
                      <span class="bar-proj-title">{{ proj.project_name }}</span>
                      <span class="bar-progress-pill">{{ proj.progress }}%</span>
                    </div>

                    <!-- Progress fill stripe inside bar -->
                    <div class="bar-fill-stripe" :style="{ width: proj.progress + '%' }"></div>
                  </div>
                </div>
              </div>
            </div>

          </div>
        </div>

        <!-- ================= 2-COLUMN LOWER WORKSPACE ================= -->
        <div class="dashboard-lower-grid">

          <!-- Left Column: Pending Creative Asset Approvals (FULL LIST, NO HORIZONTAL SCROLL) -->
          <div class="lower-main-column">
            <div class="dashboard-panel-card">
              <div class="panel-header-inline">
                <div class="panel-title-with-badge">
                  <h3 class="panel-heading">🎨 Pending Creative Asset Approvals</h3>
                  <span class="count-pill">{{ pendingAssets.length }} Waiting</span>
                </div>
                <router-link to="/creativelead/assets" class="btn-link-action">All Creative Assets →</router-link>
              </div>

              <div v-if="pendingAssets.length === 0" class="panel-empty-state-sm">
                <p>All creative deliverables have been reviewed and approved!</p>
              </div>

              <!-- Sleek Card Feed: Zero Horizontal Scrolling, Perfectly Responsive -->
              <div v-else class="assets-feed-container">
                <div 
                  v-for="asset in pendingAssets" 
                  :key="asset.asset_id" 
                  class="asset-approval-card"
                  @click="goToAsset(asset.asset_id)"
                >
                  <div class="asset-card-left">
                    <div class="asset-type-badge">
                      {{ getFileIconForType(asset.fileType) }}
                    </div>

                    <div class="asset-details-block">
                      <div class="asset-title-row">
                        <h4 class="asset-name-heading">{{ asset.name }}</h4>
                        <span class="status-pill-sm" :class="asset.statusClass">{{ asset.displayStatus }}</span>
                      </div>

                      <div class="asset-meta-subline">
                        <span class="meta-project-badge">📁 {{ asset.project }}</span>
                        <span class="dot-separator">·</span>
                        <div class="author-inline">
                          <div class="author-avatar-tiny">
                            <img v-if="asset.authorAvatar" :src="asset.authorAvatar" :alt="asset.author" class="author-img" />
                            <span v-else>{{ asset.author.charAt(0).toUpperCase() }}</span>
                          </div>
                          <span class="author-name-text">{{ asset.author }}</span>
                        </div>
                        <span class="dot-separator">·</span>
                        <span class="meta-time-text">⏱️ {{ asset.submitted }}</span>
                      </div>
                    </div>
                  </div>

                  <div class="asset-card-right">
                    <button class="btn-review-asset-action" @click.stop="goToAsset(asset.asset_id)">
                      <span>Review</span>
                      <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
                    </button>
                  </div>
                </div>
              </div>

            </div>
          </div>

          <!-- Right Column: Designer Team Capacity with Profiles -->
          <div class="lower-side-column">
            <div class="dashboard-panel-card">
              <div class="panel-header-inline">
                <div class="panel-title-with-badge">
                  <h3 class="panel-heading">👥 Designer Team Capacity</h3>
                  <span class="count-pill">{{ designersList.length }}</span>
                </div>
                <router-link to="/creativelead/designers" class="btn-link-action">Manage →</router-link>
              </div>

              <div v-if="designersList.length === 0" class="panel-empty-state-sm">
                <p>No active designers registered.</p>
              </div>

              <div v-else class="designers-capacity-list">
                <div v-for="designer in designersList" :key="designer.user_id" class="designer-capacity-card">
                  <!-- Designer Profile Avatar with Image Support -->
                  <div class="designer-avatar-circle">
                    <img 
                      v-if="designer.avatar_url" 
                      :src="designer.avatar_url" 
                      :alt="designer.name" 
                      class="designer-avatar-img"
                    />
                    <span v-else class="designer-avatar-fallback">{{ designer.name.charAt(0).toUpperCase() }}</span>
                  </div>
                  
                  <div class="designer-info-wrap">
                    <span class="designer-name-txt">{{ designer.name }}</span>
                    <span class="designer-tasks-txt">{{ designer.activeTasksCount }} active {{ designer.activeTasksCount === 1 ? 'task' : 'tasks' }}</span>
                  </div>

                  <span class="capacity-status-badge" :class="designer.status.toLowerCase()">
                    {{ designer.status }}
                  </span>
                </div>
              </div>
            </div>
          </div>

        </div>

      </template>

    </div>
  </DashboardLayout>
</template>

<style scoped>
.lead-dashboard-container {
  padding: 32px 40px 64px;
  background-color: #fafbfc;
  min-height: 100vh;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

/* Loading */
.dashboard-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 120px 0;
  gap: 16px;
  color: #64748b;
}
.spinner {
  width: 38px;
  height: 38px;
  border: 3px solid #e2e8f0;
  border-top-color: #0152cc;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
@keyframes spin {
  to { transform: rotate(360deg); }
}

/* Top Workspace Header */
.dashboard-top-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
  flex-wrap: wrap;
  gap: 16px;
}
.header-titles {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.role-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #eff6ff;
  color: #0152cc;
  font-size: 11px;
  font-weight: 700;
  padding: 3px 10px;
  border-radius: 20px;
  width: fit-content;
}
.role-dot {
  width: 6px;
  height: 6px;
  background: #0152cc;
  border-radius: 50%;
}
.main-title {
  font-size: 24px;
  font-weight: 800;
  color: #0f172a;
  margin: 2px 0 0;
  letter-spacing: -0.3px;
}
.subtitle {
  font-size: 13px;
  color: #64748b;
  margin: 0;
}
.header-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}
.btn-primary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 9px 16px;
  border-radius: 8px;
  border: none;
  background: #0152cc;
  color: white;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
  font-family: inherit;
  box-shadow: 0 1px 2px rgba(1, 82, 204, 0.2);
}
.btn-primary:hover {
  background: #0143a8;
}

.btn-secondary-notes {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: 8px;
  border: 1px solid #cbd5e1;
  background: white;
  color: #334155;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  text-decoration: none;
  transition: all 0.15s ease;
  font-family: inherit;
}
.btn-secondary-notes:hover {
  background: #f1f5f9;
  border-color: #94a3b8;
  color: #0152cc;
}

/* Metrics Grid */
.metrics-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin-bottom: 24px;
}
@media (max-width: 1050px) {
  .metrics-grid { grid-template-columns: repeat(2, 1fr); }
}
@media (max-width: 600px) {
  .metrics-grid { grid-template-columns: 1fr; }
}

.metric-card {
  background: white;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  padding: 16px 20px;
  display: flex;
  align-items: center;
  gap: 14px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.01);
  transition: transform 0.15s ease, border-color 0.15s ease;
}
.metric-card:hover {
  border-color: #cbd5e1;
}
.metric-icon-wrap {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.metric-icon-wrap.blue { background: #eff6ff; color: #0152cc; }
.metric-icon-wrap.amber { background: #fef3c7; color: #d97706; }
.metric-icon-wrap.purple { background: #f5f3ff; color: #7c3aed; }
.metric-icon-wrap.emerald { background: #ecfdf5; color: #059669; }

.metric-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.metric-label {
  font-size: 11px;
  font-weight: 600;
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
  font-size: 22px;
  font-weight: 800;
  color: #0f172a;
}
.metric-sub {
  font-size: 11px;
  color: #94a3b8;
}

/* ================= TIMELINE MASTER CARD ================= */
.timeline-master-card {
  background: white;
  border: 1px solid #edf0f4;
  border-radius: 14px;
  padding: 24px;
  margin-bottom: 24px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.02);
}
.timeline-header-bar {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 20px;
  flex-wrap: wrap;
  gap: 16px;
}
.timeline-title-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.title-with-badge {
  display: flex;
  align-items: center;
  gap: 8px;
}
.section-title {
  font-size: 18px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}
.count-pill {
  font-size: 11px;
  font-weight: 800;
  background: #e2e8f0;
  color: #334155;
  padding: 2px 8px;
  border-radius: 99px;
}
.section-subtitle {
  font-size: 12px;
  color: #64748b;
  margin: 0;
}

.timeline-controls {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.timeline-search-box {
  position: relative;
  width: 200px;
}
.search-ico {
  position: absolute;
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  color: #94a3b8;
}
.search-input-sm {
  width: 100%;
  padding: 6px 10px 6px 30px;
  border-radius: 6px;
  border: 1px solid #e2e8f0;
  font-size: 12px;
  outline: none;
  font-family: inherit;
  box-sizing: border-box;
}
.search-input-sm:focus { border-color: #0152cc; }

.status-filter-pills {
  display: flex;
  gap: 4px;
}
.st-pill-btn {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  padding: 4px 8px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.15s ease;
}
.st-pill-btn:hover { background: #f1f5f9; }
.st-pill-btn.active {
  background: #eff6ff;
  border-color: #93c5fd;
  color: #0152cc;
}

.scale-toggle-group {
  display: flex;
  background: #f1f5f9;
  padding: 2px;
  border-radius: 6px;
}
.scale-btn {
  background: transparent;
  border: none;
  padding: 4px 8px;
  font-size: 10px;
  font-weight: 700;
  color: #64748b;
  border-radius: 4px;
  cursor: pointer;
  font-family: inherit;
}
.scale-btn.active {
  background: white;
  color: #0f172a;
  box-shadow: 0 1px 2px rgba(0,0,0,0.06);
}

/* Timeline Canvas Grid */
.timeline-empty-state {
  text-align: center;
  padding: 40px 20px;
  color: #64748b;
}
.empty-ico { font-size: 32px; margin-bottom: 8px; }

.timeline-canvas-container {
  overflow-x: auto;
  border: 1px solid #edf0f4;
  border-radius: 10px;
  background: white;
}

.timeline-grid-header {
  display: flex;
  background: #f8fafc;
  border-bottom: 1px solid #edf0f4;
}
.timeline-project-col-header {
  width: 280px;
  min-width: 280px;
  padding: 10px 16px;
  font-size: 11px;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.3px;
  border-right: 1px solid #edf0f4;
}
.timeline-dates-header-track {
  display: flex;
  flex: 1;
  min-width: 600px;
}
.timeline-header-cell {
  flex: 1;
  padding: 10px 4px;
  text-align: center;
  font-size: 10px;
  font-weight: 600;
  color: #64748b;
  border-right: 1px solid #edf0f4;
}
.timeline-header-cell:last-child { border-right: none; }
.timeline-header-cell.is-today-cell {
  background: #eff6ff;
  color: #0152cc;
  font-weight: 700;
}

/* Timeline Rows */
.timeline-rows-wrapper {
  position: relative;
  display: flex;
  flex-direction: column;
}

.timeline-today-vertical-line {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  background: #ef4444;
  z-index: 10;
  pointer-events: none;
}
.today-marker-flag {
  position: absolute;
  top: -8px;
  left: -18px;
  background: #ef4444;
  color: white;
  font-size: 9px;
  font-weight: 700;
  padding: 1px 5px;
  border-radius: 3px;
}

.timeline-project-row {
  display: flex;
  border-bottom: 1px solid #edf0f4;
  cursor: pointer;
  transition: background 0.15s ease;
}
.timeline-project-row:last-child { border-bottom: none; }
.timeline-project-row:hover {
  background: #fbfcfe;
}

.project-info-column {
  width: 280px;
  min-width: 280px;
  padding: 12px 16px;
  border-right: 1px solid #edf0f4;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.row-top-info {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.proj-name-text {
  font-size: 13px;
  font-weight: 700;
  color: #1e293b;
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.proj-status-badge {
  font-size: 9px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 4px;
  flex-shrink: 0;
}
.proj-status-badge.planning { background: #f1f5f9; color: #64748b; }
.proj-status-badge.progress { background: #eff6ff; color: #0152cc; }
.proj-status-badge.completed { background: #f0fdf4; color: #16a34a; }

.row-sub-info {
  font-size: 11px;
  color: #64748b;
  display: flex;
  align-items: center;
  gap: 4px;
}
.dot-sep { color: #cbd5e1; }
.progress-pct-text { font-weight: 700; }

.deadline-indicator-tag {
  font-size: 10px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 4px;
  width: fit-content;
  margin-top: 2px;
}
.deadline-indicator-tag.overdue { background: #fee2e2; color: #dc2626; }
.deadline-indicator-tag.due-today { background: #fef3c7; color: #b45309; }
.deadline-indicator-tag.urgent { background: #fef3c7; color: #b45309; }
.deadline-indicator-tag.warning { background: #fef9c3; color: #854d0e; }
.deadline-indicator-tag.normal { background: #f1f5f9; color: #475569; }
.deadline-indicator-tag.neutral { background: #f8fafc; color: #94a3b8; }

/* Gantt Bar Track */
.project-gantt-track {
  position: relative;
  flex: 1;
  min-width: 600px;
  display: flex;
  align-items: center;
  padding: 8px 0;
}
.track-grid-lines {
  position: absolute;
  top: 0; bottom: 0; left: 0; right: 0;
  display: flex;
  pointer-events: none;
}
.track-line-col {
  flex: 1;
  border-right: 1px solid #f1f5f9;
}
.track-line-col:last-child { border-right: none; }

.project-schedule-bar {
  position: absolute;
  height: 28px;
  border-radius: 6px;
  overflow: hidden;
  box-shadow: 0 1px 3px rgba(0,0,0,0.08);
  transition: transform 0.15s ease, box-shadow 0.15s ease;
  display: flex;
  align-items: center;
}
.project-schedule-bar:hover {
  transform: translateY(-1px);
  box-shadow: 0 4px 6px -1px rgba(0,0,0,0.12);
}

.bar-inner-content {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 0 8px;
  color: white;
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bar-proj-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bar-progress-pill {
  font-size: 9px;
  background: rgba(0, 0, 0, 0.2);
  padding: 1px 4px;
  border-radius: 3px;
  margin-left: 4px;
}
.bar-fill-stripe {
  position: absolute;
  top: 0; bottom: 0; left: 0;
  background: rgba(255, 255, 255, 0.25);
  pointer-events: none;
}

/* ================= 2-COLUMN LOWER WORKSPACE ================= */
.dashboard-lower-grid {
  display: grid;
  grid-template-columns: 66% calc(34% - 20px);
  gap: 20px;
  align-items: start;
}
@media (max-width: 1100px) {
  .dashboard-lower-grid {
    grid-template-columns: 1fr;
  }
}

.lower-main-column {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
}
.lower-side-column {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
}

/* Panel Card */
.dashboard-panel-card {
  background: white;
  border: 1px solid #edf0f4;
  border-radius: 14px;
  padding: 20px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.02);
}
.panel-header-inline {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
  flex-wrap: wrap;
  gap: 8px;
}
.panel-title-with-badge {
  display: flex;
  align-items: center;
  gap: 8px;
}
.panel-heading {
  font-size: 15px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}
.btn-link-action {
  font-size: 12px;
  font-weight: 700;
  color: #0152cc;
  text-decoration: none;
  background: none;
  border: none;
  cursor: pointer;
  font-family: inherit;
}
.btn-link-action:hover {
  text-decoration: underline;
}

.panel-empty-state-sm {
  font-size: 12px;
  color: #94a3b8;
  text-align: center;
  padding: 24px 0;
}

/* ================= SLEEK ASSETS FEED (NO HORIZONTAL SCROLL) ================= */
.assets-feed-container {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
}

.asset-approval-card {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 14px;
  background: #fdfdfd;
  border: 1px solid #edf0f4;
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.15s ease;
  width: 100%;
  box-sizing: border-box;
}
.asset-approval-card:hover {
  background: #ffffff;
  border-color: #cbd5e1;
  box-shadow: 0 2px 5px rgba(0,0,0,0.03);
}

.asset-card-left {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 1;
  min-width: 0;
}
.asset-type-badge {
  width: 36px;
  height: 36px;
  border-radius: 8px;
  background: #f1f5f9;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  flex-shrink: 0;
}

.asset-details-block {
  display: flex;
  flex-direction: column;
  gap: 3px;
  flex: 1;
  min-width: 0;
}
.asset-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.asset-name-heading {
  font-size: 13px;
  font-weight: 700;
  color: #1e293b;
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.asset-meta-subline {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: #64748b;
  flex-wrap: wrap;
}
.meta-project-badge {
  color: #334155;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dot-separator {
  color: #cbd5e1;
}

.author-inline {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.author-avatar-tiny {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #0152cc;
  color: white;
  font-size: 8px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
}
.author-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.author-name-text {
  color: #475569;
}
.meta-time-text {
  color: #94a3b8;
}

.asset-card-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  margin-left: 12px;
}

.btn-review-asset-action {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  color: #0152cc;
  font-size: 11px;
  font-weight: 700;
  padding: 5px 12px;
  border-radius: 6px;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.15s ease;
}
.btn-review-asset-action:hover {
  background: #0152cc;
  color: white;
  border-color: #0152cc;
}

.status-pill-sm {
  font-size: 9px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 4px;
  display: inline-flex;
  align-items: center;
  white-space: nowrap;
  line-height: 1.3;
}
.status-pill-sm.waiting-feedback,
.status-pill-sm.waiting-for-feedback { background: #fef9c3; color: #854d0e; }
.status-pill-sm.pending { background: #fef9c3; color: #854d0e; }
.status-pill-sm.in-progress { background: #e0f2fe; color: #0284c7; }
.status-pill-sm.revision { background: #fee2e2; color: #b91c1c; }
.status-pill-sm.approved { background: #dcfce7; color: #15803d; }

/* Designer Capacity List with Profile Pictures */
.designers-capacity-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.designer-capacity-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  background: #f8fafc;
  border: 1px solid #edf0f4;
  border-radius: 10px;
  transition: border-color 0.15s ease;
}
.designer-capacity-card:hover {
  border-color: #cbd5e1;
  background: white;
}
.designer-avatar-circle {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: #0152cc;
  color: white;
  font-size: 13px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
  border: 1.5px solid #e2e8f0;
}
.designer-avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.designer-avatar-fallback {
  line-height: 1;
}

.designer-info-wrap {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.designer-name-txt {
  font-size: 13px;
  font-weight: 700;
  color: #1e293b;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.designer-tasks-txt {
  font-size: 11px;
  color: #64748b;
}
.capacity-status-badge {
  font-size: 10px;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 6px;
  flex-shrink: 0;
}
.capacity-status-badge.available { background: #dcfce7; color: #15803d; }
.capacity-status-badge.active { background: #e0f2fe; color: #0369a1; }
.capacity-status-badge.busy { background: #fef3c7; color: #b45309; }
</style>