<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { supabase } from '../../lib/supabase.js'
import { useAuthStore } from '../../stores/auth'
import { useCreativeStore } from '../../stores/creative'

// Modular Components
import CreativeProjectFormModal from './components/CreativeProjectFormModal.vue'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const creativeStore = useCreativeStore()

// State
const searchQuery = ref('')
const selectedStatusFilter = ref('All')
const sortOption = ref('newest')
const viewMode = ref('grid') // 'grid' | 'list' | 'kanban'
const isRefreshing = ref(false)

// Modals
const showEditModal = ref(false)
const editingProject = ref(null)
const showDeleteModal = ref(false)
const projectToDelete = ref(null)
const isDeleting = ref(false)

// Realtime
let realtimeSubscription = null

// Status Tabs with Counts
const statusTabs = computed(() => {
  const all = creativeStore.projects || []
  return [
    { label: 'All Projects', value: 'All', count: all.length },
    { label: 'In Progress', value: 'In Progress', count: all.filter((p) => p.status === 'In Progress').length },
    { label: 'Ready for Client', value: 'Approved', count: all.filter((p) => p.status === 'Approved').length },
    { label: 'Planning', value: 'Planning', count: all.filter((p) => p.status === 'Planning' || p.status === 'Pending').length },
    { label: 'Completed', value: 'Completed', count: all.filter((p) => p.status === 'Completed').length },
  ]
})

// Filtered & Sorted Projects
const filteredProjects = computed(() => {
  let list = [...(creativeStore.projects || [])]

  // 1. Status Tab filter
  if (selectedStatusFilter.value !== 'All') {
    if (selectedStatusFilter.value === 'Planning') {
      list = list.filter((p) => p.status === 'Planning' || p.status === 'Pending')
    } else {
      list = list.filter((p) => p.status === selectedStatusFilter.value)
    }
  }

  // 2. Search Query
  if (searchQuery.value.trim()) {
    const q = searchQuery.value.toLowerCase().trim()
    list = list.filter(
      (p) =>
        (p.name && p.name.toLowerCase().includes(q)) ||
        (p.client && p.client.toLowerCase().includes(q)) ||
        (p.status && p.status.toLowerCase().includes(q)) ||
        (p.manager && p.manager.toLowerCase().includes(q)) ||
        (p.designer && p.designer.toLowerCase().includes(q)) ||
        (p.description && p.description.toLowerCase().includes(q))
    )
  }

  // 3. Sort
  list.sort((a, b) => {
    if (sortOption.value === 'newest') {
      return new Date(b.raw?.created_at || 0) - new Date(a.raw?.created_at || 0)
    }
    if (sortOption.value === 'oldest') {
      return new Date(a.raw?.created_at || 0) - new Date(b.raw?.created_at || 0)
    }
    if (sortOption.value === 'name-asc') {
      return (a.name || '').localeCompare(b.name || '')
    }
    if (sortOption.value === 'name-desc') {
      return (b.name || '').localeCompare(a.name || '')
    }
    if (sortOption.value === 'progress-desc') {
      return (b.progress || 0) - (a.progress || 0)
    }
    if (sortOption.value === 'progress-asc') {
      return (a.progress || 0) - (b.progress || 0)
    }
    if (sortOption.value === 'client') {
      return (a.client || '').localeCompare(b.client || '')
    }
    return 0
  })

  return list
})

// Kanban Groups
const kanbanColumns = computed(() => {
  const groups = [
    { key: 'Planning', label: 'Planning & Specs', color: '#64748b', bg: '#f8fafc' },
    { key: 'In Progress', label: 'In Production', color: '#0152cc', bg: '#eff6ff' },
    { key: 'Approved', label: 'Lead Approved (Client Review)', color: '#d97706', bg: '#fffbeb' },
    { key: 'Completed', label: 'Completed & Delivered', color: '#10b981', bg: '#f0fdf4' },
  ]

  return groups.map((col) => {
    let items = (creativeStore.projects || []).filter((p) => {
      if (col.key === 'Planning') {
        return p.status === 'Planning' || p.status === 'Pending'
      }
      return p.status === col.key
    })

    if (searchQuery.value.trim()) {
      const q = searchQuery.value.toLowerCase().trim()
      items = items.filter(
        (p) =>
          (p.name && p.name.toLowerCase().includes(q)) ||
          (p.client && p.client.toLowerCase().includes(q)) ||
          (p.manager && p.manager.toLowerCase().includes(q))
      )
    }

    return {
      ...col,
      projects: items,
    }
  })
})

// Active Filters Count
const activeFilterCount = computed(() => {
  let count = 0
  if (searchQuery.value.trim()) count++
  if (selectedStatusFilter.value !== 'All') count++
  return count
})

// Helpers
function formatDate(dateStr) {
  if (!dateStr) return 'No start date'
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function getInitials(name) {
  if (!name || name === 'Unassigned') return '?'
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .substring(0, 2)
}

function getStatusBadgeClass(status) {
  const map = {
    'Planning': 'badge-planning',
    'In Progress': 'badge-progress',
    'Review Required': 'badge-review',
    'Urgent Attention': 'badge-urgent',
    'Completed': 'badge-completed',
    'On Hold': 'badge-onhold',
  }
  return map[status] || 'badge-planning'
}

function getStatusDotColor(status) {
  const map = {
    'Planning': '#94a3b8',
    'In Progress': '#3b82f6',
    'Review Required': '#f59e0b',
    'Urgent Attention': '#ef4444',
    'Approved': '#8b5cf6',
    'Completed': '#10b981',
    'On Hold': '#94a3b8',
  }
  return map[status] || '#94a3b8'
}

function getProgressColor(percent, status) {
  if (status === 'Completed' || percent >= 100) return 'linear-gradient(90deg, #10b981 0%, #059669 100%)'
  if (status === 'Approved' || percent >= 80) return 'linear-gradient(90deg, #8b5cf6 0%, #7c3aed 100%)'
  if (status === 'In Progress' || percent >= 50) return 'linear-gradient(90deg, #0152cc 0%, #3b82f6 100%)'
  if (status === 'Review Required' || status === 'Urgent Attention') return 'linear-gradient(90deg, #f59e0b 0%, #d97706 100%)'
  return 'linear-gradient(90deg, #f59e0b 0%, #d97706 100%)'
}

// User Actions
function openEditModal(proj, event) {
  if (event) event.stopPropagation()
  editingProject.value = proj
  showEditModal.value = true
}

function openDeleteModal(proj, event) {
  if (event) event.stopPropagation()
  projectToDelete.value = proj
  showDeleteModal.value = true
}

async function handleDeleteProject() {
  if (!projectToDelete.value) return
  isDeleting.value = true
  try {
    const pId = projectToDelete.value.project_id || projectToDelete.value.id
    await creativeStore.deleteProject(pId, authStore.user?.id)
    showDeleteModal.value = false
    projectToDelete.value = null
  } catch (err) {
    alert('Failed to delete project: ' + (err.message || err))
  } finally {
    isDeleting.value = false
  }
}

function goToProjectDetail(proj) {
  const pId = proj.project_id || proj.id
  router.push({ name: 'creativelead-project-detail', params: { projectId: pId } })
}

function selectStatusTab(status) {
  selectedStatusFilter.value = status
}

function clearFilters() {
  searchQuery.value = ''
  selectedStatusFilter.value = 'All'
}

async function refreshData() {
  isRefreshing.value = true
  const userId = authStore.user?.id
  if (userId) {
    await Promise.all([
      creativeStore.fetchProjects(userId),
      creativeStore.fetchUsers(),
      creativeStore.fetchDesigners(),
    ])
  }
  setTimeout(() => {
    isRefreshing.value = false
  }, 400)
}

watch(
  () => route.query.projectId,
  (newProjectId) => {
    if (newProjectId) {
      router.replace({ name: 'creativelead-project-detail', params: { projectId: newProjectId } })
    }
  },
  { immediate: true }
)

onMounted(async () => {
  const userId = authStore.user?.id
  if (userId) {
    await Promise.all([
      creativeStore.fetchProjects(userId),
      creativeStore.fetchUsers(),
      creativeStore.fetchDesigners(),
    ])

    realtimeSubscription = supabase
      .channel('creative-project-changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'projects' },
        () => {
          creativeStore.fetchProjects(userId)
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'project_tasks' },
        () => {
          creativeStore.fetchProjects(userId)
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'assets' },
        () => {
          creativeStore.fetchProjects(userId)
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'task_assignments' },
        () => {
          creativeStore.fetchProjects(userId)
          creativeStore.fetchDesigners()
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'users' },
        () => {
          creativeStore.fetchUsers()
          creativeStore.fetchDesigners()
        }
      )
      .subscribe()
  }
})

onBeforeUnmount(() => {
  if (realtimeSubscription) {
    supabase.removeChannel(realtimeSubscription)
  }
})
</script>

<template>
  <DashboardLayout>
    <div class="projects-page-container">
      <!-- 1. Hero / Header Section -->
      <div class="hero-header-card">
        <div class="hero-text-wrap">
          <div class="hero-badge">
            <span class="pulse-dot"></span>
            Creative Lead Workspace
          </div>
          <h1 class="hero-main-title">Project Management</h1>
          <p class="hero-subtitle">
            Lead creative production, orchestrate campaigns, track deliverables, and guide your design team to completion.
          </p>
        </div>

        <div class="hero-actions">
          <button
            class="btn-action-refresh"
            :class="{ spinning: isRefreshing }"
            @click="refreshData"
            title="Refresh Projects"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M23 4v6h-6M1 20v-6h6"/>
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
            </svg>
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <!-- 2. Smart Controls & Filter Bar -->
      <div class="controls-card">
        <!-- Left: Search & Status Tabs -->
        <div class="controls-left">
          <!-- Live Search Bar -->
          <div class="search-field-wrapper">
            <svg viewBox="0 0 24 24" width="16" height="16" class="search-input-icon">
              <circle cx="11" cy="11" r="8" stroke="currentColor" stroke-width="2" fill="none"/>
              <path d="M21 21L16.65 16.65" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            </svg>
            <input
              v-model="searchQuery"
              type="text"
              placeholder="Search projects, clients, designers, or status..."
              class="search-input-element"
            />
            <button
              v-if="searchQuery"
              class="search-clear-btn"
              @click="searchQuery = ''"
              title="Clear search"
            >
              ✕
            </button>
          </div>

          <!-- Status Segmented Tabs -->
          <div class="status-tab-group">
            <button
              v-for="tab in statusTabs"
              :key="tab.value"
              class="status-tab-btn"
              :class="{ active: selectedStatusFilter === tab.value }"
              @click="selectStatusTab(tab.value)"
            >
              <span>{{ tab.label }}</span>
              <span class="tab-count-badge">{{ tab.count }}</span>
            </button>
          </div>
        </div>

        <!-- Right: Sort & View Mode Switcher -->
        <div class="controls-right">
          <!-- Sort Dropdown -->
          <div class="sort-selector-wrapper">
            <span class="sort-label">Sort:</span>
            <select v-model="sortOption" class="sort-select">
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="name-asc">Name (A → Z)</option>
              <option value="name-desc">Name (Z → A)</option>
              <option value="progress-desc">Progress (Highest)</option>
              <option value="progress-asc">Progress (Lowest)</option>
              <option value="client">Client Name</option>
            </select>
          </div>

          <!-- View Mode Switcher -->
          <div class="view-mode-toggle">
            <button
              class="view-mode-btn"
              :class="{ active: viewMode === 'grid' }"
              @click="viewMode = 'grid'"
              title="Grid View"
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
              :class="{ active: viewMode === 'list' }"
              @click="viewMode = 'list'"
              title="List / Table View"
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
            <button
              class="view-mode-btn"
              :class="{ active: viewMode === 'kanban' }"
              @click="viewMode = 'kanban'"
              title="Kanban Board View"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="3" width="5" height="18" rx="1"/>
                <rect x="10" y="3" width="5" height="12" rx="1"/>
                <rect x="17" y="3" width="5" height="16" rx="1"/>
              </svg>
            </button>
          </div>
        </div>
      </div>

      <!-- Active Filter Banner (if any) -->
      <div v-if="activeFilterCount > 0" class="active-filter-banner">
        <div class="active-filter-text">
          Showing <strong>{{ filteredProjects.length }}</strong> of {{ creativeStore.projects.length }} projects
          <span v-if="selectedStatusFilter !== 'All'"> • Status: <strong>{{ selectedStatusFilter }}</strong></span>
          <span v-if="searchQuery"> • Query: "<strong>{{ searchQuery }}</strong>"</span>
        </div>
        <button class="btn-clear-all-filters" @click="clearFilters">
          Clear Filters ✕
        </button>
      </div>

      <!-- 3. Main Content Area -->
      <!-- Loading Skeleton -->
      <div v-if="creativeStore.loading && creativeStore.projects.length === 0" class="skeleton-grid">
        <div v-for="i in 6" :key="i" class="skeleton-card">
          <div class="skeleton-shimmer skeleton-badge"></div>
          <div class="skeleton-shimmer skeleton-title"></div>
          <div class="skeleton-shimmer skeleton-desc"></div>
          <div class="skeleton-shimmer skeleton-bar"></div>
        </div>
      </div>

      <!-- Empty State -->
      <div v-else-if="filteredProjects.length === 0" class="empty-state-card">
        <div class="empty-icon-circle">
          <svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="#94a3b8" stroke-width="1.5">
            <path d="M22 19C22 20.1 21.1 21 20 21H4C2.9 21 2 20.1 2 19V5C2 3.9 2.9 3 4 3H9L11 5H20C21.1 5 22 5.9 22 7V19Z"/>
            <line x1="9" y1="14" x2="15" y2="14"/>
          </svg>
        </div>
        <h3 class="empty-title">No matching projects found</h3>
        <p class="empty-subtext">
          {{ searchQuery ? `No results match your search "${searchQuery}". Try a different keyword or reset filters.` : 'You do not have any projects assigned. Projects are created and assigned by an Administrator.' }}
        </p>
        <div v-if="activeFilterCount > 0" class="empty-actions">
          <button class="btn-secondary" @click="clearFilters">
            Reset Filters
          </button>
        </div>
      </div>

      <!-- VIEW 1: Modern Grid Cards -->
      <div v-else-if="viewMode === 'grid'" class="projects-cards-grid">
        <div
          v-for="proj in filteredProjects"
          :key="proj.id"
          class="project-card"
          @click="goToProjectDetail(proj)"
        >
          <!-- Top Row: Badges & Menu -->
          <div class="card-header-row">
            <div class="badges-cluster">
              <span class="status-pill" :class="getStatusBadgeClass(proj.status)">
                <span class="status-dot" :style="{ backgroundColor: getStatusDotColor(proj.status) }"></span>
                {{ proj.status }}
              </span>
              <span v-if="proj.raw?.client_approval_status === 'Approved' || proj.clientApproved" class="badge-client-signoff">
                ✓ Client Signed-Off
              </span>
            </div>

            <!-- Card Quick Action Menu -->
            <div class="card-action-menu" @click.stop>
              <button class="action-menu-btn" title="Edit Project" @click="openEditModal(proj, $event)">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                </svg>
              </button>
              <button class="action-menu-btn delete-btn" title="Delete Project" @click="openDeleteModal(proj, $event)">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="3 6 5 6 21 6"/>
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                </svg>
              </button>
            </div>
          </div>

          <!-- Project Title & Client -->
          <div class="card-main-content">
            <h3 class="project-card-title">{{ proj.name }}</h3>
            
            <div class="client-name-chip">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="2" y="7" width="20" height="14" rx="2" ry="2"/>
                <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>
              </svg>
              <span>{{ proj.client || 'Internal Project' }}</span>
            </div>

            <p class="project-card-desc">
              {{ proj.description || 'No detailed project brief provided for this campaign yet.' }}
            </p>
          </div>

          <!-- Team Attribution Row -->
          <div class="team-meta-row">
            <div class="user-chip-wrap" title="Creative Lead">
              <div class="avatar-circle lead-avatar">{{ getInitials(proj.manager) }}</div>
              <div class="user-meta-text">
                <span class="user-role-label">Lead</span>
                <span class="user-name-text">{{ proj.manager }}</span>
              </div>
            </div>

            <div class="user-chip-wrap" title="Assigned Designer">
              <div class="avatar-circle designer-avatar">{{ getInitials(proj.designer) }}</div>
              <div class="user-meta-text">
                <span class="user-role-label">Designer</span>
                <span class="user-name-text">{{ proj.designer || 'Unassigned' }}</span>
              </div>
            </div>
          </div>

          <!-- Progress Section -->
          <div class="card-progress-box">
            <div class="progress-info-row">
              <span class="progress-title">Production Progress</span>
              <span class="progress-pct-value" :style="{ color: getStatusDotColor(proj.status) }">
                {{ proj.progress || 0 }}%
              </span>
            </div>
            <div class="progress-bar-track">
              <div
                class="progress-bar-fill"
                :style="{
                  width: (proj.progress || 0) + '%',
                  background: getProgressColor(proj.progress, proj.status),
                }"
              ></div>
            </div>
          </div>

          <!-- Card Footer -->
          <div class="card-footer-row">
            <div class="footer-date-info">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
                <line x1="16" y1="2" x2="16" y2="6"/>
                <line x1="8" y1="2" x2="8" y2="6"/>
                <line x1="3" y1="10" x2="21" y2="10"/>
              </svg>
              <span>{{ formatDate(proj.startDate) }}</span>
            </div>

            <div class="open-detail-link">
              <span>View Workspace</span>
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5">
                <path d="M5 12h14M12 5l7 7-7 7"/>
              </svg>
            </div>
          </div>
        </div>
      </div>

      <!-- VIEW 2: Modern High-Density Table / List View -->
      <div v-else-if="viewMode === 'list'" class="table-view-card">
        <div class="table-scroll-wrapper">
          <table class="projects-data-table">
            <thead>
              <tr>
                <th>Project & Client</th>
                <th>Status</th>
                <th>Creative Lead</th>
                <th>Assigned Designer</th>
                <th>Progress</th>
                <th>Start Date</th>
                <th class="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="proj in filteredProjects"
                :key="proj.id"
                class="table-row-clickable"
                @click="goToProjectDetail(proj)"
              >
                <!-- Project Name & Client -->
                <td class="td-project-title">
                  <div class="tbl-title-block">
                    <span class="tbl-name">{{ proj.name }}</span>
                    <span class="tbl-client">{{ proj.client }}</span>
                  </div>
                </td>

                <!-- Status -->
                <td>
                  <div class="tbl-status-cell">
                    <span class="status-pill" :class="getStatusBadgeClass(proj.status)">
                      <span class="status-dot" :style="{ backgroundColor: getStatusDotColor(proj.status) }"></span>
                      {{ proj.status }}
                    </span>
                    <span v-if="proj.raw?.client_approval_status === 'Approved' || proj.clientApproved" class="badge-client-signoff-sm">
                      ✓ Approved
                    </span>
                  </div>
                </td>

                <!-- Lead -->
                <td>
                  <div class="tbl-avatar-cell">
                    <div class="avatar-circle-sm lead-avatar">{{ getInitials(proj.manager) }}</div>
                    <span>{{ proj.manager }}</span>
                  </div>
                </td>

                <!-- Designer -->
                <td>
                  <div class="tbl-avatar-cell">
                    <div class="avatar-circle-sm designer-avatar">{{ getInitials(proj.designer) }}</div>
                    <span>{{ proj.designer || 'Unassigned' }}</span>
                  </div>
                </td>

                <!-- Progress -->
                <td class="td-progress">
                  <div class="tbl-progress-box">
                    <div class="tbl-progress-bar">
                      <div
                        class="tbl-progress-fill"
                        :style="{
                          width: (proj.progress || 0) + '%',
                          background: getProgressColor(proj.progress, proj.status),
                        }"
                      ></div>
                    </div>
                    <span class="tbl-progress-num">{{ proj.progress || 0 }}%</span>
                  </div>
                </td>

                <!-- Start Date -->
                <td class="td-date">{{ formatDate(proj.startDate) }}</td>

                <!-- Actions -->
                <td class="text-right" @click.stop>
                  <div class="tbl-actions-wrap">
                    <button class="tbl-icon-btn" title="Edit Project" @click="openEditModal(proj, $event)">
                      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                      </svg>
                    </button>
                    <button class="tbl-icon-btn delete-btn" title="Delete Project" @click="openDeleteModal(proj, $event)">
                      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                        <polyline points="3 6 5 6 21 6"/>
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                      </svg>
                    </button>
                    <button class="tbl-open-btn" @click="goToProjectDetail(proj)">
                      <span>Open</span>
                      <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5">
                        <path d="M5 12h14M12 5l7 7-7 7"/>
                      </svg>
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- VIEW 3: Kanban Pipeline View -->
      <div v-else-if="viewMode === 'kanban'" class="kanban-board-container">
        <div v-for="col in kanbanColumns" :key="col.key" class="kanban-lane-card">
          <div class="kanban-lane-header">
            <div class="lane-title-wrap">
              <span class="lane-status-dot" :style="{ backgroundColor: col.color }"></span>
              <h4 class="lane-title">{{ col.label }}</h4>
            </div>
            <span class="lane-count-badge">{{ col.projects.length }}</span>
          </div>

          <div class="kanban-cards-stack">
            <div
              v-for="proj in col.projects"
              :key="proj.id"
              class="kanban-item-card"
              @click="goToProjectDetail(proj)"
            >
              <div class="kanban-item-top">
                <span class="kanban-client-tag">{{ proj.client || 'Client' }}</span>
                <span v-if="proj.raw?.client_approval_status === 'Approved' || proj.clientApproved" class="kanban-approved-pill">✓</span>
              </div>

              <h5 class="kanban-item-title">{{ proj.name }}</h5>

              <div class="kanban-item-progress">
                <div class="kanban-bar-track">
                  <div
                    class="kanban-bar-fill"
                    :style="{
                      width: (proj.progress || 0) + '%',
                      background: getProgressColor(proj.progress, proj.status),
                    }"
                  ></div>
                </div>
                <span class="kanban-bar-num">{{ proj.progress || 0 }}%</span>
              </div>

              <div class="kanban-item-footer">
                <div class="kanban-avatar-chip" :title="'Lead: ' + proj.manager">
                  <div class="avatar-circle-xs">{{ getInitials(proj.manager) }}</div>
                  <span>{{ proj.manager }}</span>
                </div>
                <div class="kanban-date">{{ formatDate(proj.startDate) }}</div>
              </div>
            </div>

            <div v-if="col.projects.length === 0" class="kanban-empty-lane">
              <span>No projects in this stage</span>
            </div>
          </div>
        </div>
      </div>

      <!-- ====== FORM MODAL (Edit Only) ====== -->
      <CreativeProjectFormModal
        :show="showEditModal"
        :project="editingProject"
        :users-list="creativeStore.usersList"
        @close="showEditModal = false"
        @saved="refreshData"
      />

      <!-- ====== DELETE CONFIRMATION MODAL ====== -->
      <Teleport to="body">
        <Transition name="modal-fade">
          <div v-if="showDeleteModal" class="confirm-overlay" @click.self="showDeleteModal = false">
            <div class="confirm-card">
              <div class="confirm-icon-danger">
                <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="3 6 5 6 21 6"/>
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                  <line x1="10" y1="11" x2="10" y2="17"/>
                  <line x1="14" y1="11" x2="14" y2="17"/>
                </svg>
              </div>
              <h3 class="confirm-title">Delete Project?</h3>
              <p class="confirm-message">
                Are you sure you want to permanently delete
                <strong>"{{ projectToDelete?.name }}"</strong>?
                All associated tasks, assets, and comment discussions will also be removed.
              </p>
              <div class="confirm-actions">
                <button class="btn-cancel" @click="showDeleteModal = false" :disabled="isDeleting">
                  Cancel
                </button>
                <button class="btn-danger-confirm" @click="handleDeleteProject" :disabled="isDeleting">
                  <span v-if="isDeleting" class="spinner-sm"></span>
                  <span v-else>Delete Project</span>
                </button>
              </div>
            </div>
          </div>
        </Transition>
      </Teleport>

    </div>
  </DashboardLayout>
</template>

<style scoped>
/* Page Layout */
.projects-page-container {
  padding: 32px 40px;
  background-color: #f8fafc;
  min-height: 100vh;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  color: #0f172a;
}

/* 1. Hero / Header Card */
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

.hero-main-title {
  font-size: 26px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.5px;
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
  gap: 12px;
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

.btn-primary-create {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 20px;
  border-radius: 10px;
  border: none;
  background: linear-gradient(135deg, #0152cc 0%, #1e40af 100%);
  color: #ffffff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(1, 82, 204, 0.32);
  transition: all 0.18s ease;
}

.btn-primary-create:hover {
  transform: translateY(-1px);
  box-shadow: 0 5px 14px rgba(1, 82, 204, 0.4);
}

/* 2. Controls & Filter Bar */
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
  max-width: 320px;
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
  padding: 2px;
}

.search-clear-btn:hover {
  color: #ef4444;
}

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
  gap: 14px;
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

.sort-select:focus {
  border-color: #0152cc;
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

/* Skeletons & Empty State */
.skeleton-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 20px;
}

.skeleton-card {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 16px;
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.skeleton-shimmer {
  background: linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%);
  background-size: 200% 100%;
  animation: shimmer 1.5s infinite;
  border-radius: 6px;
}

.skeleton-badge { width: 80px; height: 22px; }
.skeleton-title { width: 75%; height: 24px; }
.skeleton-desc { width: 100%; height: 40px; }
.skeleton-bar { width: 100%; height: 12px; }

@keyframes shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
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
  margin: 0 0 12px;
}

.empty-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

/* 3. Grid View: Project Cards */
.projects-cards-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 20px;
}

.project-card {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 18px;
  padding: 24px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.015);
  cursor: pointer;
  transition: all 0.22s cubic-bezier(0.16, 1, 0.3, 1);
  position: relative;
}

.project-card:hover {
  transform: translateY(-4px);
  border-color: #cbd5e1;
  box-shadow: 0 12px 28px rgba(15, 23, 42, 0.07);
}

.card-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.badges-cluster {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 8px;
  font-size: 11.5px;
  font-weight: 700;
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.badge-planning { background: #f1f5f9; color: #475569; }
.badge-progress { background: #eff6ff; color: #0152cc; }
.badge-review { background: #fffbeb; color: #d97706; }
.badge-urgent { background: #fef2f2; color: #dc2626; }
.badge-completed { background: #ecfdf5; color: #059669; }
.badge-onhold { background: #f8fafc; color: #64748b; }

.badge-client-signoff {
  font-size: 11px;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 6px;
  background: #ecfdf5;
  color: #047857;
  border: 1px solid #a7f3d0;
}

.badge-client-signoff-sm {
  font-size: 10px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 4px;
  background: #ecfdf5;
  color: #047857;
}

.card-action-menu {
  display: flex;
  align-items: center;
  gap: 4px;
}

.action-menu-btn {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s;
}

.action-menu-btn:hover {
  background: #f1f5f9;
  color: #0152cc;
  border-color: #cbd5e1;
}

.action-menu-btn.delete-btn:hover {
  background: #fef2f2;
  color: #dc2626;
  border-color: #fca5a5;
}

.card-main-content {
  margin-bottom: 18px;
}

.project-card-title {
  font-size: 17px;
  font-weight: 700;
  color: #0f172a;
  margin: 0 0 6px;
  line-height: 1.35;
  transition: color 0.15s;
}

.project-card:hover .project-card-title {
  color: #0152cc;
}

.client-name-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: #64748b;
  margin-bottom: 10px;
}

.project-card-desc {
  font-size: 12.5px;
  color: #64748b;
  line-height: 1.45;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin: 0;
}

/* Team row */
.team-meta-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  padding: 12px 14px;
  background: #f8fafc;
  border-radius: 12px;
  margin-bottom: 18px;
}

.user-chip-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.avatar-circle {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 10.5px;
  font-weight: 700;
  flex-shrink: 0;
}

.lead-avatar { background: #dbeafe; color: #0152cc; }
.designer-avatar { background: #f3e8ff; color: #7c3aed; }

.user-meta-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.user-role-label {
  font-size: 10px;
  font-weight: 700;
  color: #94a3b8;
  text-transform: uppercase;
  letter-spacing: 0.3px;
}

.user-name-text {
  font-size: 12px;
  font-weight: 600;
  color: #1e293b;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Progress bar */
.card-progress-box {
  margin-bottom: 18px;
}

.progress-info-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11.5px;
  font-weight: 600;
  margin-bottom: 6px;
}

.progress-title {
  color: #64748b;
}

.progress-pct-value {
  font-weight: 800;
}

.progress-bar-track {
  width: 100%;
  height: 7px;
  background: #f1f5f9;
  border-radius: 999px;
  overflow: hidden;
}

.progress-bar-fill {
  height: 100%;
  border-radius: 999px;
  transition: width 0.35s ease;
}

/* Footer */
.card-footer-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 14px;
  border-top: 1px solid #f1f5f9;
}

.footer-date-info {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: #94a3b8;
  font-weight: 500;
}

.open-detail-link {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  font-weight: 700;
  color: #0152cc;
  transition: gap 0.15s ease;
}

.project-card:hover .open-detail-link {
  gap: 7px;
}

/* 4. List / Table View */
.table-view-card {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 18px;
  overflow: hidden;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.015);
}

.table-scroll-wrapper {
  overflow-x: auto;
}

.projects-data-table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
  font-size: 13px;
}

.projects-data-table th {
  padding: 14px 18px;
  background: #f8fafc;
  color: #64748b;
  font-size: 11.5px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.4px;
  border-bottom: 1px solid #edf0f4;
}

.projects-data-table td {
  padding: 16px 18px;
  border-bottom: 1px solid #f1f5f9;
  vertical-align: middle;
}

.table-row-clickable {
  cursor: pointer;
  transition: background-color 0.15s;
}

.table-row-clickable:hover {
  background-color: #f8fafc;
}

.tbl-title-block {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.tbl-name {
  font-weight: 700;
  color: #0f172a;
}

.tbl-client {
  font-size: 11.5px;
  color: #64748b;
}

.tbl-status-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: flex-start;
}

.tbl-avatar-cell {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
  color: #334155;
  font-size: 12.5px;
}

.avatar-circle-sm {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 9.5px;
  font-weight: 700;
}

.tbl-progress-box {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 140px;
}

.tbl-progress-bar {
  flex: 1;
  height: 6px;
  background: #f1f5f9;
  border-radius: 999px;
  overflow: hidden;
}

.tbl-progress-fill {
  height: 100%;
  border-radius: 999px;
}

.tbl-progress-num {
  font-size: 11.5px;
  font-weight: 700;
  color: #0f172a;
  width: 32px;
}

.td-date {
  color: #64748b;
  font-size: 12px;
}

.text-right {
  text-align: right;
}

.tbl-actions-wrap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.tbl-icon-btn {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s;
}

.tbl-icon-btn:hover {
  background: #eff6ff;
  color: #0152cc;
  border-color: #bfdbfe;
}

.tbl-icon-btn.delete-btn:hover {
  background: #fef2f2;
  color: #dc2626;
  border-color: #fca5a5;
}

.tbl-open-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 10px;
  border-radius: 6px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #0152cc;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s;
}

.tbl-open-btn:hover {
  background: #0152cc;
  color: #ffffff;
  border-color: #0152cc;
}

/* 5. Kanban Board View */
.kanban-board-container {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  align-items: start;
}

.kanban-lane-card {
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  border-radius: 16px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  min-height: 480px;
}

.kanban-lane-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 14px;
  padding-bottom: 10px;
  border-bottom: 1px solid #e2e8f0;
}

.lane-title-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.lane-status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.lane-title {
  font-size: 13px;
  font-weight: 700;
  color: #1e293b;
  margin: 0;
}

.lane-count-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 999px;
  background: #ffffff;
  color: #475569;
  border: 1px solid #e2e8f0;
}

.kanban-cards-stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
  flex: 1;
}

.kanban-item-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 14px;
  cursor: pointer;
  transition: all 0.18s ease;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
}

.kanban-item-card:hover {
  transform: translateY(-2px);
  border-color: #0152cc;
  box-shadow: 0 4px 12px rgba(1, 82, 204, 0.1);
}

.kanban-item-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}

.kanban-client-tag {
  font-size: 10.5px;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
}

.kanban-approved-pill {
  font-size: 10px;
  font-weight: 800;
  color: #059669;
  background: #ecfdf5;
  padding: 1px 5px;
  border-radius: 4px;
}

.kanban-item-title {
  font-size: 13.5px;
  font-weight: 700;
  color: #0f172a;
  margin: 0 0 10px;
  line-height: 1.35;
}

.kanban-item-progress {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.kanban-bar-track {
  flex: 1;
  height: 5px;
  background: #f1f5f9;
  border-radius: 999px;
  overflow: hidden;
}

.kanban-bar-fill {
  height: 100%;
  border-radius: 999px;
}

.kanban-bar-num {
  font-size: 10.5px;
  font-weight: 700;
  color: #64748b;
}

.kanban-item-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 8px;
  border-top: 1px solid #f8fafc;
}

.kanban-avatar-chip {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 600;
  color: #475569;
}

.avatar-circle-xs {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #dbeafe;
  color: #0152cc;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 8.5px;
  font-weight: 800;
}

.kanban-date {
  font-size: 10.5px;
  color: #94a3b8;
}

.kanban-empty-lane {
  padding: 30px 12px;
  text-align: center;
  font-size: 12px;
  color: #94a3b8;
  border: 1px dashed #cbd5e1;
  border-radius: 10px;
}

/* Delete Modal */
.confirm-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.6);
  backdrop-filter: blur(6px);
  z-index: 1300;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.confirm-card {
  background: #ffffff;
  border-radius: 18px;
  padding: 28px;
  max-width: 440px;
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.2);
}

.confirm-icon-danger {
  width: 52px;
  height: 52px;
  border-radius: 16px;
  background: #fee2e2;
  color: #dc2626;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 16px;
}

.confirm-title {
  font-size: 18px;
  font-weight: 700;
  color: #0f172a;
  margin: 0 0 8px;
}

.confirm-message {
  font-size: 13px;
  color: #64748b;
  line-height: 1.5;
  margin: 0 0 22px;
}

.confirm-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  width: 100%;
}

.btn-cancel {
  flex: 1;
  padding: 10px 16px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #475569;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-cancel:hover {
  background: #f8fafc;
  color: #0f172a;
}

.btn-danger-confirm {
  flex: 1;
  padding: 10px 16px;
  border-radius: 10px;
  border: none;
  background: #dc2626;
  color: #ffffff;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  transition: all 0.15s;
}

.btn-danger-confirm:hover:not(:disabled) {
  background: #b91c1c;
}

.btn-danger-confirm:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.spinner-sm {
  width: 14px;
  height: 14px;
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-top-color: #ffffff;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

/* Responsive Media Queries */
@media (max-width: 1280px) {
  .projects-cards-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  .kanban-board-container {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 1024px) {
  .hero-header-card {
    flex-direction: column;
    align-items: flex-start;
  }
  .hero-actions {
    width: 100%;
    justify-content: flex-start;
  }
}

@media (max-width: 768px) {
  .projects-page-container {
    padding: 0;
  }
  .projects-cards-grid {
    grid-template-columns: 1fr;
  }
  .kanban-board-container {
    grid-template-columns: 1fr;
  }
  .controls-card {
    flex-direction: column;
    align-items: stretch;
  }
  .search-field-wrapper {
    max-width: 100%;
  }
  .controls-left, .controls-right {
    flex-direction: column;
    align-items: stretch;
  }
  .status-tab-group {
    overflow-x: auto;
  }
}
</style>
