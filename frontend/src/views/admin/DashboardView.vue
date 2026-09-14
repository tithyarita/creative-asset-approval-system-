<script setup>
import { onMounted, ref, computed, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { useAdminStore } from '../../stores/admin'
import { useAuthStore } from '../../stores/auth'
import { supabase } from '../../lib/supabase'
import AdminUploadAssetModal from './components/AdminUploadAssetModal.vue'
import AdminCreateProjectModal from './components/AdminCreateProjectModal.vue'

const router = useRouter()
const adminStore = useAdminStore()
const authStore = useAuthStore()

// State
const showUploadAssetModal = ref(false)
const showCreateModal = ref(false)
const isRefreshing = ref(false)
const pendingSearch = ref('')
const selectedTypeFilter = ref('all') // 'all' | 'image' | 'document' | 'video' | 'design'
const updatingAssetId = ref(null)
const toastMessage = ref('')
const showToast = ref(false)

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

// Metrics configuration
const metricCards = computed(() => [
  {
    id: 'users',
    title: 'Total Users',
    value: adminStore.stats.activeUsers.toLocaleString(),
    sub: `${adminStore.stats.adminUsers || 0} Admins · ${adminStore.stats.activeNow || 0} active now`,
    badge: 'Team Capacity',
    badgeClass: 'badge-purple',
    icon: 'users',
    iconColor: '#6366f1',
    iconBg: '#eef2ff',
    route: '/admin/users'
  },
  {
    id: 'projects',
    title: 'Active Projects',
    value: adminStore.stats.totalProjects.toLocaleString(),
    sub: `${adminStore.projectStatus.inProgress || 0} In Progress · ${adminStore.projectStatus.completed || 0} Delivered`,
    badge: 'Workload',
    badgeClass: 'badge-blue',
    icon: 'projects',
    iconColor: '#0152cc',
    iconBg: '#eff6ff',
    route: '/admin/projects'
  },
  {
    id: 'pending',
    title: 'Pending Approvals',
    value: adminStore.stats.pendingApprovals.toLocaleString(),
    sub: 'Requires reviewer sign-off',
    badge: adminStore.stats.pendingApprovals > 0 ? 'Action Required' : 'All Clear',
    badgeClass: adminStore.stats.pendingApprovals > 0 ? 'badge-amber' : 'badge-emerald',
    icon: 'pending',
    iconColor: '#ea580c',
    iconBg: '#fff7ed',
    route: '/admin/assets'
  },
  {
    id: 'approved',
    title: 'Approved Assets',
    value: adminStore.stats.assetsApproved.toLocaleString(),
    sub: 'Completed deliverables',
    badge: '+24% Velocity',
    badgeClass: 'badge-emerald',
    icon: 'approved',
    iconColor: '#10b981',
    iconBg: '#ecfdf5',
    route: '/admin/assets'
  }
])

// Filtered pending assets
const filteredPendingAssets = computed(() => {
  let list = adminStore.pendingAssets || []
  
  if (pendingSearch.value.trim()) {
    const q = pendingSearch.value.toLowerCase().trim()
    list = list.filter(a =>
      (a.fileName && a.fileName.toLowerCase().includes(q)) ||
      (a.project && a.project.toLowerCase().includes(q)) ||
      (a.uploader && a.uploader.toLowerCase().includes(q))
    )
  }

  if (selectedTypeFilter.value !== 'all') {
    if (selectedTypeFilter.value === 'image') {
      list = list.filter(a => isImage(a.file_type))
    } else if (selectedTypeFilter.value === 'video') {
      list = list.filter(a => a.file_type && a.file_type.startsWith('video/'))
    } else if (selectedTypeFilter.value === 'document') {
      list = list.filter(a => a.file_type && (a.file_type.includes('pdf') || a.file_type.includes('doc')))
    } else if (selectedTypeFilter.value === 'design') {
      list = list.filter(a => a.file_type && (a.file_type.includes('psd') || a.file_type.includes('ai') || a.file_type.includes('sketch') || a.file_type.includes('figma')))
    }
  }

  return list
})

// Utilities
function formatFileSize(bytes) {
  if (!bytes) return 'N/A'
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

function isImage(fileType) {
  return !!(fileType && fileType.startsWith('image/'))
}

function getPublicUrl(storagePath) {
  if (!storagePath) return ''
  if (storagePath.startsWith('http://') || storagePath.startsWith('https://')) return storagePath
  const { data } = supabase.storage.from('assets').getPublicUrl(storagePath)
  return data?.publicUrl || storagePath
}

function getFileTypeBadge(fileType) {
  if (!fileType) return { label: 'FILE', class: 'type-neutral' }
  if (fileType.startsWith('image/')) return { label: 'IMG', class: 'type-blue' }
  if (fileType.startsWith('video/')) return { label: 'VID', class: 'type-purple' }
  if (fileType.includes('pdf')) return { label: 'PDF', class: 'type-red' }
  if (fileType.includes('zip') || fileType.includes('rar')) return { label: 'ZIP', class: 'type-amber' }
  if (fileType.includes('psd') || fileType.includes('ai')) return { label: 'PSD', class: 'type-indigo' }
  return { label: 'DOC', class: 'type-neutral' }
}

function triggerToast(msg) {
  toastMessage.value = msg
  showToast.value = true
  setTimeout(() => {
    showToast.value = false
  }, 3500)
}

// Status Updates
async function handleUpdateAssetStatus(asset, newStatus) {
  updatingAssetId.value = asset.id || asset.asset_id
  try {
    const userId = authStore.user?.id
    const assetId = asset.id || asset.asset_id
    await adminStore.updateAssetStatus(assetId, newStatus, userId)
    await Promise.all([
      adminStore.fetchPendingAssets(),
      adminStore.fetchStats(),
      adminStore.fetchRecentActivity(),
      adminStore.fetchProjectStatus()
    ])
    triggerToast(
      newStatus === 'Approved'
        ? `✅ "${asset.fileName}" has been approved!`
        : `🔄 Revision requested for "${asset.fileName}"`
    )
  } catch (err) {
    console.error('updateAssetStatus error', err)
    triggerToast('❌ Failed to update asset status.')
  } finally {
    updatingAssetId.value = null
  }
}

async function refreshDashboard() {
  isRefreshing.value = true
  try {
    await Promise.all([
      adminStore.fetchStats(),
      adminStore.fetchRecentActivity(),
      adminStore.fetchPendingAssets(),
      adminStore.fetchAssetActivity(),
      adminStore.fetchRecentProjects(),
      adminStore.fetchProjectStatus(),
    ])
    triggerToast('Dashboard data refreshed.')
  } catch (err) {
    console.error('Refresh dashboard error:', err)
  } finally {
    isRefreshing.value = false
  }
}

async function onUploadAssetSuccess() {
  showUploadAssetModal.value = false
  triggerToast('Asset uploaded successfully.')
  await refreshDashboard()
}

async function onCreateProjectSuccess() {
  showCreateModal.value = false
  triggerToast('Project created successfully.')
  await refreshDashboard()
}

const teamAvatarColors = ['#4f46e5', '#0891b2', '#7c3aed', '#dc2626', '#16a34a']

let channel = null
onMounted(() => {
  refreshDashboard()

  channel = supabase
    .channel('admin-dashboard-changes')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'assets' }, () => {
      adminStore.fetchPendingAssets()
      adminStore.fetchStats()
      adminStore.fetchRecentActivity()
    })
    .subscribe()
})

onBeforeUnmount(() => {
  if (channel) {
    supabase.removeChannel(channel)
  }
})
</script>

<template>
  <DashboardLayout>
    <div class="admin-dashboard-root">
      
      <!-- Notification Toast -->
      <transition name="toast-slide">
        <div v-if="showToast" class="admin-toast-banner">
          <span>{{ toastMessage }}</span>
          <button class="toast-dismiss" @click="showToast = false">✕</button>
        </div>
      </transition>

      <!-- 1. Executive Hero Header -->
      <header class="executive-header-card">
        <div class="header-left">
          <div class="status-badge-row">
            <span class="pulse-dot"></span>
            <span class="role-title">Enterprise Operations Cockpit</span>
            <span class="date-chip">📅 {{ currentDateStr }}</span>
          </div>
          <h1 class="greeting-heading">
            {{ greeting }}, <span class="admin-highlight">{{ adminName }}</span>
          </h1>
          <p class="greeting-sub">
            Real-time workspace velocity, pending sign-offs, and creative asset health.
          </p>
        </div>

        <div class="header-actions-wrap">
          <button class="btn-refresh" :disabled="isRefreshing" @click="refreshDashboard" title="Refresh Live Data">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" :class="{ 'spin-icon': isRefreshing }">
              <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/>
            </svg>
            <span>{{ isRefreshing ? 'Syncing...' : 'Sync' }}</span>
          </button>
          
          <button class="btn-hero-secondary" @click="showCreateModal = true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 5v14M5 12h14"/>
            </svg>
            <span>New Project</span>
          </button>

          <button class="btn-hero-primary" @click="showUploadAssetModal = true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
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
              <svg v-if="card.icon === 'users'" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
              </svg>
              <svg v-else-if="card.icon === 'projects'" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
              </svg>
              <svg v-else-if="card.icon === 'pending'" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
              </svg>
              <svg v-else viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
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

      <!-- 3. Two-Column Dashboard Cockpit -->
      <div class="cockpit-layout">
        
        <!-- ================= LEFT MAIN COLUMN (65%) ================= -->
        <main class="cockpit-main">
          
          <!-- PENDING APPROVALS COMMAND HUB -->
          <section class="panel-card">
            <div class="panel-header-row">
              <div class="panel-title-wrap">
                <div class="title-with-badge">
                  <h2 class="panel-heading">Pending Approvals</h2>
                  <span v-if="adminStore.pendingAssets.length > 0" class="counter-badge">
                    {{ adminStore.pendingAssets.length }}
                  </span>
                </div>
                <p class="panel-sub">Deliverables requiring admin sign-off or design revision feedback.</p>
              </div>

              <!-- Search input -->
              <div class="panel-search-box">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#94a3b8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                </svg>
                <input
                  v-model="pendingSearch"
                  type="text"
                  placeholder="Filter assets, projects..."
                  class="panel-search-input"
                />
              </div>
            </div>

            <!-- Filter Type Chips -->
            <div class="filter-chips-row">
              <button
                v-for="tab in [
                  { id: 'all', label: 'All Files' },
                  { id: 'image', label: 'Images' },
                  { id: 'design', label: 'Designs (PSD/AI)' },
                  { id: 'document', label: 'Documents' },
                  { id: 'video', label: 'Videos' }
                ]"
                :key="tab.id"
                class="chip-btn"
                :class="{ active: selectedTypeFilter === tab.id }"
                @click="selectedTypeFilter = tab.id"
              >
                {{ tab.label }}
              </button>
            </div>

            <!-- Pending Approvals Table -->
            <div v-if="adminStore.pendingLoading" class="table-state-box">
              <div class="spinner-small"></div>
              <span>Fetching pending asset queues...</span>
            </div>

            <div v-else-if="filteredPendingAssets.length === 0" class="table-empty-box">
              <div class="empty-icon-wrap">🎉</div>
              <h3 class="empty-title">Inbox Zero — All Reviews Complete</h3>
              <p class="empty-desc">There are currently no deliverables awaiting administrative sign-off.</p>
            </div>

            <div v-else class="table-responsive-wrapper">
              <table class="modern-cockpit-table">
                <thead>
                  <tr>
                    <th>Asset Details</th>
                    <th>Type & Size</th>
                    <th>Submitted By</th>
                    <th>Submitted</th>
                    <th class="text-right">Decisions</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in filteredPendingAssets" :key="item.id || item.asset_id" class="table-asset-row">
                    <!-- Asset Info -->
                    <td>
                      <div class="asset-meta-cell">
                        <div class="thumb-container" @click="router.push(`/admin/assets/${item.id || item.asset_id}`)">
                          <img
                            v-if="item.cover_url"
                            :src="getPublicUrl(item.cover_url)"
                            class="asset-thumb-img"
                            alt="preview"
                          />
                          <img
                            v-else-if="isImage(item.file_type)"
                            :src="getPublicUrl(item.file_path)"
                            class="asset-thumb-img"
                            alt="preview"
                          />
                          <div v-else class="thumb-fallback">
                            <span>{{ getFileTypeBadge(item.file_type).label }}</span>
                          </div>
                        </div>

                        <div class="asset-names-wrap">
                          <router-link :to="`/admin/assets/${item.id || item.asset_id}`" class="asset-primary-name">
                            {{ item.fileName || item.asset_name }}
                          </router-link>
                          <span class="project-subtitle-tag">
                            📁 {{ item.project || 'Creative Project' }}
                          </span>
                        </div>
                      </div>
                    </td>

                    <!-- Type & Size -->
                    <td>
                      <div class="file-spec-wrap">
                        <span class="type-pill-badge" :class="getFileTypeBadge(item.file_type).class">
                          {{ getFileTypeBadge(item.file_type).label }}
                        </span>
                        <span class="size-label">{{ formatFileSize(item.file_size) }}</span>
                      </div>
                    </td>

                    <!-- Submitted By -->
                    <td>
                      <div class="user-meta-cell">
                        <div class="user-avatar-mini" :style="item.uploaderAvatar ? {} : { background: '#6366f1' }">
                          <img v-if="item.uploaderAvatar" :src="item.uploaderAvatar" alt="avatar" />
                          <span v-else>{{ item.uploaderInitials || 'D' }}</span>
                        </div>
                        <div class="user-name-block">
                          <span class="user-name-text">{{ item.uploader || 'Creator' }}</span>
                          <span class="user-role-text">{{ item.role || 'Designer' }}</span>
                        </div>
                      </div>
                    </td>

                    <!-- Submitted Time -->
                    <td>
                      <span class="timestamp-tag">{{ item.submitted || 'Recent' }}</span>
                    </td>

                    <!-- Decisions / Action Buttons -->
                    <td class="text-right">
                      <div class="action-btn-group">
                        <button
                          class="btn-action-reject"
                          title="Request Revision"
                          :disabled="updatingAssetId === (item.id || item.asset_id)"
                          @click="handleUpdateAssetStatus(item, 'Revision')"
                        >
                          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                          </svg>
                          <span>Revise</span>
                        </button>

                        <button
                          class="btn-action-approve"
                          title="Approve Deliverable"
                          :disabled="updatingAssetId === (item.id || item.asset_id)"
                          @click="handleUpdateAssetStatus(item, 'Approved')"
                        >
                          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                            <polyline points="20 6 9 17 4 12"/>
                          </svg>
                          <span>Approve</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <!-- 7-DAY ASSET VELOCITY BAR CHART -->
          <section class="panel-card">
            <div class="panel-header-row">
              <div>
                <h2 class="panel-heading">Asset Submission Velocity</h2>
                <p class="panel-sub">Deliverables uploaded and processed over the last 7 calendar days.</p>
              </div>
              <div class="chart-summary-chip">
                <span>Total uploads tracked: <strong>{{ adminStore.stats.totalAssets || 0 }}</strong></span>
              </div>
            </div>

            <div v-if="adminStore.assetActivityLoading" class="table-state-box">
              <div class="spinner-small"></div>
              <span>Rendering velocity graph...</span>
            </div>

            <div v-else class="velocity-chart-container">
              <div
                v-for="day in adminStore.assetActivity"
                :key="day.date"
                class="velocity-bar-col"
              >
                <div class="bar-value-bubble">{{ day.count }}</div>
                <div class="bar-track">
                  <div
                    class="bar-fill-element"
                    :class="{ 'is-today-bar': day.isToday }"
                    :style="{ height: `${Math.max(day.heightPercent || 0, 8)}%` }"
                    :title="`${day.count} uploads on ${day.name}`"
                  ></div>
                </div>
                <span class="bar-day-name" :class="{ 'is-today-label': day.isToday }">
                  {{ day.name }}
                </span>
              </div>
            </div>
          </section>

          <!-- RECENT PROJECTS MATRIX -->
          <section class="panel-card">
            <div class="panel-header-row">
              <div>
                <h2 class="panel-heading">Recent Projects</h2>
                <p class="panel-sub">Active project milestones and assigned creative personnel.</p>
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
              <p class="empty-desc">No projects found. Click "New Project" above to create one.</p>
            </div>

            <div v-else class="table-responsive-wrapper">
              <table class="modern-cockpit-table">
                <thead>
                  <tr>
                    <th>Project Name</th>
                    <th>Status</th>
                    <th>Team Assigned</th>
                    <th>Timeline Start</th>
                    <th>Progress</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="proj in adminStore.recentProjects" :key="proj.id || proj.name" class="table-project-row">
                    <td>
                      <router-link :to="`/admin/projects?projectId=${proj.id || ''}`" class="project-name-bold">
                        {{ proj.name }}
                      </router-link>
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

                    <td style="min-width: 140px;">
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
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

        </main>

        <!-- ================= RIGHT SIDEBAR (35%) ================= -->
        <aside class="cockpit-sidebar">
          
          <!-- 1. PROJECT STATUS DONUT BREAKDOWN -->
          <div class="panel-card">
            <h3 class="panel-heading-sm">Project Distribution</h3>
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
                    <span>Completed</span>
                  </div>
                  <span class="legend-val"><strong>{{ adminStore.projectStatus.completed }}</strong> ({{ adminStore.projectStatus.completedPct }}%)</span>
                </div>

                <div class="legend-row">
                  <div class="legend-dot-label">
                    <span class="dot-indicator amber"></span>
                    <span>On Hold</span>
                  </div>
                  <span class="legend-val"><strong>{{ adminStore.projectStatus.onHold }}</strong> ({{ adminStore.projectStatus.onHoldPct }}%)</span>
                </div>
              </div>
            </div>
          </div>

          <!-- 2. RECENT ACTIVITY STREAM -->
          <div class="panel-card">
            <div class="panel-header-row mb-sm">
              <h3 class="panel-heading-sm">Live Operations Stream</h3>
              <router-link to="/admin/audit-logs" class="btn-inline-link">
                Full Audit Trail →
              </router-link>
            </div>

            <div v-if="adminStore.recentActivity.length === 0" class="empty-stream-text">
              No recent activity recorded yet.
            </div>

            <div v-else class="activity-stream-list">
              <div
                v-for="(act, idx) in adminStore.recentActivity.slice(0, 6)"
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
          <div class="panel-card">
            <h3 class="panel-heading-sm">Admin Shortcuts</h3>
            <p class="panel-sub-sm">Frequently accessed management utilities.</p>

            <div class="shortcuts-grid">
              <router-link to="/admin/users" class="shortcut-tile">
                <div class="shortcut-icon" style="color: #6366f1; background: #eef2ff;">👥</div>
                <div class="shortcut-text">
                  <span class="shortcut-title">User Accounts</span>
                  <span class="shortcut-desc">Manage system roles & access</span>
                </div>
              </router-link>

              <router-link to="/admin/audit-logs" class="shortcut-tile">
                <div class="shortcut-icon" style="color: #0284c7; background: #f0f9ff;">📜</div>
                <div class="shortcut-text">
                  <span class="shortcut-title">Security & Audit</span>
                  <span class="shortcut-desc">Track DB operation logs</span>
                </div>
              </router-link>

              <router-link to="/admin/settings" class="shortcut-tile">
                <div class="shortcut-icon" style="color: #059669; background: #ecfdf5;">⚙️</div>
                <div class="shortcut-text">
                  <span class="shortcut-title">Global Settings</span>
                  <span class="shortcut-desc">Telegram bot & preferences</span>
                </div>
              </router-link>

              <router-link to="/notes" class="shortcut-tile">
                <div class="shortcut-icon" style="color: #d97706; background: #fffbeb;">📌</div>
                <div class="shortcut-text">
                  <span class="shortcut-title">Personal Scratchpad</span>
                  <span class="shortcut-desc">Sticky notes & Kanban board</span>
                </div>
              </router-link>
            </div>
          </div>

        </aside>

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
  padding: 32px 40px 64px;
  background-color: #f8fafc;
  min-height: 100vh;
  font-family: 'Quicksand', system-ui, -apple-system, sans-serif;
  color: #0f172a;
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

.status-badge-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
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
  font-size: 11.5px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: #0152cc;
}

.date-chip {
  font-size: 11.5px;
  font-weight: 600;
  color: #64748b;
  background: #f1f5f9;
  padding: 2px 8px;
  border-radius: 6px;
  margin-left: 6px;
}

.greeting-heading {
  font-size: 26px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.4px;
}

.admin-highlight {
  color: #0152cc;
}

.greeting-sub {
  font-size: 13.5px;
  color: #64748b;
  margin: 6px 0 0;
  font-weight: 500;
}

.header-actions-wrap {
  display: flex;
  align-items: center;
  gap: 12px;
}

.btn-refresh {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 10px 16px;
  border-radius: 10px;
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
  color: #0152cc;
  border-color: #cbd5e1;
}
.spin-icon {
  animation: spin 0.8s linear infinite;
}
@keyframes spin {
  to { transform: rotate(360deg); }
}

.btn-hero-secondary {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #0152cc;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
}
.btn-hero-secondary:hover {
  background: #f0f7ff;
  border-color: #bfdbfe;
  transform: translateY(-1px);
}

.btn-hero-primary {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 20px;
  border-radius: 10px;
  border: none;
  background: #0152cc;
  color: #ffffff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 4px 14px rgba(1, 82, 204, 0.25);
  transition: all 0.15s ease;
}
.btn-hero-primary:hover {
  background: #0143a8;
  transform: translateY(-1px);
}

/* 2. KPI Cards Grid */
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 20px;
  margin-bottom: 24px;
}

.kpi-card {
  background: #ffffff;
  border-radius: 16px;
  padding: 22px;
  border: 1px solid #eef2f6;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02), 0 4px 12px rgba(15, 23, 42, 0.02);
  cursor: pointer;
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}
.kpi-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.06);
  border-color: #cbd5e1;
}

.kpi-top-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 14px;
}

.kpi-icon-badge {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.kpi-pill {
  font-size: 11px;
  font-weight: 800;
  padding: 3px 8px;
  border-radius: 999px;
  text-transform: uppercase;
  letter-spacing: 0.3px;
}
.badge-purple { background: #f3e8ff; color: #7e22ce; }
.badge-blue { background: #eff6ff; color: #1d4ed8; }
.badge-amber { background: #fef3c7; color: #b45309; }
.badge-emerald { background: #ecfdf5; color: #047857; }

.kpi-label {
  font-size: 12.5px;
  color: #64748b;
  font-weight: 600;
  display: block;
}

.kpi-value-row {
  margin: 4px 0 2px;
}

.kpi-value {
  font-size: 28px;
  font-weight: 800;
  color: #0f172a;
  letter-spacing: -0.5px;
}

.kpi-subtext {
  font-size: 12px;
  color: #94a3b8;
  font-weight: 500;
}

/* 3. Cockpit Two-Column Layout */
.cockpit-layout {
  display: grid;
  grid-template-columns: 1fr 360px;
  gap: 24px;
  align-items: start;
}

.cockpit-main {
  display: flex;
  flex-direction: column;
  gap: 24px;
  min-width: 0;
}

.cockpit-sidebar {
  display: flex;
  flex-direction: column;
  gap: 24px;
  min-width: 0;
}

/* Panel Card Container */
.panel-card {
  background: #ffffff;
  border-radius: 16px;
  padding: 24px;
  border: 1px solid #eef2f6;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02), 0 4px 12px rgba(15, 23, 42, 0.02);
}

.panel-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}

.title-with-badge {
  display: flex;
  align-items: center;
  gap: 10px;
}

.panel-heading {
  font-size: 18px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}

.panel-heading-sm {
  font-size: 16px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}

.panel-sub {
  font-size: 12.5px;
  color: #64748b;
  margin: 4px 0 0;
}

.panel-sub-sm {
  font-size: 12px;
  color: #64748b;
  margin: 4px 0 16px;
}

.counter-badge {
  font-size: 11px;
  font-weight: 800;
  background: #0152cc;
  color: #ffffff;
  padding: 2px 8px;
  border-radius: 999px;
}

.panel-search-box {
  display: flex;
  align-items: center;
  gap: 8px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 6px 12px;
  width: 240px;
}

.panel-search-input {
  border: none;
  background: transparent;
  outline: none;
  font-size: 12.5px;
  color: #0f172a;
  width: 100%;
  font-family: inherit;
}

.filter-chips-row {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}

.chip-btn {
  padding: 5px 12px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b;
  cursor: pointer;
  transition: all 0.15s ease;
}
.chip-btn.active {
  background: #0152cc;
  color: #ffffff;
  border-color: #0152cc;
}
.chip-btn:hover:not(.active) {
  background: #f8fafc;
  border-color: #cbd5e1;
}

/* Modern Tables */
.table-responsive-wrapper {
  overflow-x: auto;
  border: 1px solid #f1f5f9;
  border-radius: 12px;
}

.modern-cockpit-table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}

.modern-cockpit-table th {
  padding: 12px 16px;
  font-size: 11.5px;
  font-weight: 800;
  text-transform: uppercase;
  color: #64748b;
  letter-spacing: 0.5px;
  background: #f8fafc;
  border-bottom: 1px solid #e2e8f0;
}

.modern-cockpit-table td {
  padding: 14px 16px;
  font-size: 13px;
  border-bottom: 1px solid #f1f5f9;
  vertical-align: middle;
}

.modern-cockpit-table tbody tr:hover {
  background-color: #f8fafc;
}

.text-right {
  text-align: right;
}

/* Asset Row Styling */
.asset-meta-cell {
  display: flex;
  align-items: center;
  gap: 12px;
}

.thumb-container {
  width: 44px;
  height: 44px;
  border-radius: 8px;
  background: #f1f5f9;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  cursor: pointer;
  border: 1px solid #e2e8f0;
}
.asset-thumb-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.2s ease;
}
.thumb-container:hover .asset-thumb-img {
  transform: scale(1.08);
}
.thumb-fallback {
  font-size: 11px;
  font-weight: 800;
  color: #64748b;
}

.asset-names-wrap {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.asset-primary-name {
  font-size: 13.5px;
  font-weight: 700;
  color: #0f172a;
  text-decoration: none;
  max-width: 220px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.asset-primary-name:hover {
  color: #0152cc;
}
.project-subtitle-tag {
  font-size: 11.5px;
  color: #64748b;
  font-weight: 500;
}

.file-spec-wrap {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.type-pill-badge {
  display: inline-block;
  font-size: 10px;
  font-weight: 800;
  padding: 2px 6px;
  border-radius: 4px;
  width: fit-content;
}
.type-blue { background: #eff6ff; color: #1d4ed8; }
.type-purple { background: #f3e8ff; color: #7e22ce; }
.type-red { background: #fef2f2; color: #b91c1c; }
.type-amber { background: #fffbeb; color: #b45309; }
.type-indigo { background: #eef2ff; color: #4338ca; }
.type-neutral { background: #f1f5f9; color: #475569; }

.size-label {
  font-size: 11.5px;
  color: #94a3b8;
}

/* User Avatar */
.user-meta-cell {
  display: flex;
  align-items: center;
  gap: 10px;
}
.user-avatar-mini {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
  font-size: 12px;
  font-weight: 700;
  overflow: hidden;
}
.user-avatar-mini img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.user-name-block {
  display: flex;
  flex-direction: column;
}
.user-name-text {
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
}
.user-role-text {
  font-size: 11px;
  color: #64748b;
}

.timestamp-tag {
  font-size: 12px;
  color: #64748b;
}

/* Table Actions */
.action-btn-group {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.btn-action-reject {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid #fecaca;
  background: #ffffff;
  color: #dc2626;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
}
.btn-action-reject:hover:not(:disabled) {
  background: #fef2f2;
}

.btn-action-approve {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 12px;
  border-radius: 6px;
  border: none;
  background: #10b981;
  color: #ffffff;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
}
.btn-action-approve:hover:not(:disabled) {
  background: #059669;
}

/* States */
.table-state-box {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 48px 0;
  color: #64748b;
  font-size: 13px;
}
.spinner-small {
  width: 20px;
  height: 20px;
  border: 2px solid #e2e8f0;
  border-top-color: #0152cc;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

.table-empty-box {
  text-align: center;
  padding: 40px 16px;
}
.empty-icon-wrap {
  font-size: 36px;
  margin-bottom: 8px;
}
.empty-title {
  font-size: 16px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}
.empty-desc {
  font-size: 13px;
  color: #64748b;
  margin: 4px 0 0;
}

/* Velocity Chart */
.chart-summary-chip {
  font-size: 12px;
  color: #475569;
  background: #f8fafc;
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid #e2e8f0;
}

.velocity-chart-container {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  height: 180px;
  padding-top: 24px;
  gap: 16px;
}

.velocity-bar-col {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  height: 100%;
  gap: 8px;
}

.bar-value-bubble {
  font-size: 11px;
  font-weight: 800;
  color: #64748b;
}

.bar-track {
  flex: 1;
  width: 100%;
  max-width: 42px;
  background: #f1f5f9;
  border-radius: 8px 8px 0 0;
  display: flex;
  align-items: flex-end;
  overflow: hidden;
}

.bar-fill-element {
  width: 100%;
  background: linear-gradient(180deg, #93c5fd 0%, #3b82f6 100%);
  border-radius: 6px 6px 0 0;
  transition: height 0.3s ease;
}
.bar-fill-element.is-today-bar {
  background: linear-gradient(180deg, #60a5fa 0%, #0152cc 100%);
}

.bar-day-name {
  font-size: 12px;
  font-weight: 600;
  color: #64748b;
}
.bar-day-name.is-today-label {
  color: #0152cc;
  font-weight: 800;
}

/* Recent Projects Table */
.btn-inline-link {
  font-size: 12.5px;
  font-weight: 700;
  color: #0152cc;
  text-decoration: none;
}
.btn-inline-link:hover {
  text-decoration: underline;
}

.project-name-bold {
  font-size: 13.5px;
  font-weight: 700;
  color: #0f172a;
  text-decoration: none;
}
.project-name-bold:hover {
  color: #0152cc;
}

.project-status-tag {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 6px;
}
.project-status-tag .tag-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}
.project-status-tag.progress { background: #eff6ff; color: #1d4ed8; }
.project-status-tag.progress .tag-dot { background: #3b82f6; }
.project-status-tag.completed { background: #ecfdf5; color: #047857; }
.project-status-tag.completed .tag-dot { background: #10b981; }
.project-status-tag.hold { background: #fffbeb; color: #b45309; }
.project-status-tag.hold .tag-dot { background: #f59e0b; }

.team-avatar-stack {
  display: flex;
  align-items: center;
}
.avatar-stack-circle {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: 2px solid #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
  font-size: 10px;
  font-weight: 700;
  margin-left: -6px;
  overflow: hidden;
}
.avatar-stack-circle:first-child {
  margin-left: 0;
}
.avatar-stack-circle img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.stack-overflow-badge {
  font-size: 10px;
  font-weight: 700;
  background: #e2e8f0;
  color: #475569;
  padding: 2px 5px;
  border-radius: 4px;
  margin-left: 4px;
}
.unassigned-pill {
  font-size: 11px;
  color: #94a3b8;
}

.date-text-sm {
  font-size: 12px;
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
  background: #f1f5f9;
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
  color: #64748b;
  min-width: 32px;
}

/* Right Sidebar: Donut Chart */
.radial-chart-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20px;
  padding: 12px 0 6px;
}

.conic-donut-circle {
  width: 160px;
  height: 160px;
  border-radius: 50%;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.05);
}

.donut-inner-hole {
  width: 110px;
  height: 110px;
  background: #ffffff;
  border-radius: 50%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.donut-center-total {
  font-size: 26px;
  font-weight: 800;
  color: #0f172a;
}
.donut-center-label {
  font-size: 11px;
  color: #94a3b8;
  font-weight: 700;
  text-transform: uppercase;
}

.donut-legend-stack {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.legend-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12.5px;
  color: #475569;
}
.legend-dot-label {
  display: flex;
  align-items: center;
  gap: 8px;
}
.dot-indicator {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
.dot-indicator.blue { background: #0152cc; }
.dot-indicator.green { background: #10b981; }
.dot-indicator.amber { background: #f59e0b; }
.legend-val {
  font-size: 12px;
  color: #64748b;
}

/* Activity Stream */
.mb-sm {
  margin-bottom: 12px;
}
.empty-stream-text {
  font-size: 12.5px;
  color: #94a3b8;
  text-align: center;
  padding: 24px 0;
}
.activity-stream-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.stream-node {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}
.node-icon-circle {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  flex-shrink: 0;
  margin-top: 1px;
}
.node-icon-circle.approved { background: #ecfdf5; color: #047857; }
.node-icon-circle.uploaded { background: #eff6ff; color: #1d4ed8; }
.node-icon-circle.comment { background: #fef3c7; color: #b45309; }

.node-content {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.node-text {
  font-size: 12.5px;
  color: #334155;
  margin: 0;
  line-height: 1.4;
}
.node-timestamp {
  font-size: 11px;
  color: #94a3b8;
}

/* Shortcuts */
.shortcuts-grid {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.shortcut-tile {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-radius: 10px;
  background: #f8fafc;
  text-decoration: none;
  border: 1px solid #f1f5f9;
  transition: all 0.15s ease;
}
.shortcut-tile:hover {
  background: #ffffff;
  border-color: #cbd5e1;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
  transform: translateX(3px);
}
.shortcut-icon {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  flex-shrink: 0;
}
.shortcut-text {
  display: flex;
  flex-direction: column;
}
.shortcut-title {
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
}
.shortcut-desc {
  font-size: 11px;
  color: #64748b;
}

/* Responsive */
@media (max-width: 1280px) {
  .cockpit-layout {
    grid-template-columns: 1fr;
  }
  .kpi-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}
@media (max-width: 768px) {
  .admin-dashboard-root {
    padding: 20px 16px;
  }
  .kpi-grid {
    grid-template-columns: 1fr;
  }
  .executive-header-card {
    padding: 20px;
  }
}
</style>