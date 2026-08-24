<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/auth'
import { getUserTelegramChatId, BOT_USERNAME } from '../../services/telegramService'

const router = useRouter()
const authStore = useAuthStore()

// State
const loading = ref(true)
const userProfile = ref(null)
const tasks = ref([])
const assets = ref([])
const projects = ref([])
const recentComments = ref([])
const telegramLinked = ref(false)

const currentUserId = computed(() => authStore.user?.id || '')
const userName = computed(() => userProfile.value?.name || authStore.user?.email?.split('@')[0] || 'Designer')

// Fetch all dashboard data for designer
async function loadDesignerDashboard() {
  if (!currentUserId.value) return
  loading.value = true

  try {
    // 1. Fetch user profile
    const { data: userData } = await supabase
      .from('users')
      .select('name, role, avatar_url, telegram_chat_id')
      .eq('user_id', currentUserId.value)
      .single()

    if (userData) {
      userProfile.value = userData
      telegramLinked.value = !!userData.telegram_chat_id
    }

    // 2. Fetch tasks assigned to designer
    const { data: assignments } = await supabase
      .from('task_assignments')
      .select('*, project_tasks(*, projects(project_name, status, end_date, creative_lead_id))')
      .eq('designer_id', currentUserId.value)

    tasks.value = (assignments || []).map(a => ({
      assignment_id: a.assignment_id,
      task_id: a.task_id,
      task_name: a.project_tasks?.task_name || 'Task',
      status: a.project_tasks?.status || 'In Progress',
      priority: a.project_tasks?.priority || 'Medium',
      deadline: a.project_tasks?.deadline || a.project_tasks?.projects?.end_date,
      project_id: a.project_tasks?.project_id,
      project_name: a.project_tasks?.projects?.project_name || 'Project',
      created_at: a.created_at,
    }))

    // 3. Fetch assets uploaded by this designer
    const { data: assetsData } = await supabase
      .from('assets')
      .select('*, projects(project_name)')
      .eq('uploaded_by', currentUserId.value)
      .order('created_at', { ascending: false })

    assets.value = (assetsData || []).map(a => ({
      ...a,
      project_name: a.projects?.project_name || 'Project',
    }))

    // 4. Fetch all projects handled by this designer (via task assignments, uploaded assets, or comments)
    const { data: assignedTasks } = await supabase
      .from('task_assignments')
      .select('project_tasks(project_id)')
      .eq('designer_id', currentUserId.value)

    const { data: uploadedAssets } = await supabase
      .from('assets')
      .select('project_id')
      .eq('uploaded_by', currentUserId.value)

    const idSet = new Set()
    ;(assignedTasks || []).forEach(a => {
      if (a.project_tasks?.project_id) idSet.add(a.project_tasks.project_id)
    })
    ;(uploadedAssets || []).forEach(a => {
      if (a.project_id) idSet.add(a.project_id)
    })

    const allProjectIds = Array.from(idSet)
    if (allProjectIds.length > 0) {
      const { data: pData } = await supabase
        .from('projects')
        .select('*')
        .in('project_id', allProjectIds)
        .order('created_at', { ascending: false })

      projects.value = pData || []
    } else {
      projects.value = []
    }

    // 5. Fetch recent comments on designer's assets
    const assetIds = assets.value.map(a => a.asset_id).filter(Boolean)
    if (assetIds.length > 0) {
      const { data: commentsData } = await supabase
        .from('comments')
        .select('*, users!comments_comment_by_fkey(name, role, avatar_url), assets(asset_name)')
        .in('asset_id', assetIds)
        .order('created_at', { ascending: false })
        .limit(6)

      recentComments.value = (commentsData || []).map(c => ({
        comment_id: c.comment_id,
        comment_text: c.comment_text,
        created_at: c.created_at,
        author_name: c.users?.name || 'Reviewer',
        author_role: c.users?.role || 'Creative Lead',
        asset_name: c.assets?.asset_name || 'Asset',
        asset_id: c.asset_id,
        project_id: c.project_id,
      }))
    }
  } catch (err) {
    console.error('loadDesignerDashboard error:', err)
  } finally {
    loading.value = false
  }
}

// Computed Metrics
const activeTasksCount = computed(() => tasks.value.filter(t => t.status !== 'Completed').length)
const pendingReviewCount = computed(() => assets.value.filter(a => a.status === 'Pending' || a.status === 'Review Required' || a.status === 'In Progress').length)
const revisionCount = computed(() => assets.value.filter(a => a.status === 'Revision' || a.status === 'Revision Requested').length)
const approvedCount = computed(() => assets.value.filter(a => a.status === 'Approved').length)
const completedProjectsCount = computed(() => projects.value.filter(p => p.status === 'Completed').length)

// Urgent revision assets
const revisionAssets = computed(() => assets.value.filter(a => a.status === 'Revision' || a.status === 'Revision Requested'))

// Recent assets preview
const recentAssets = computed(() => assets.value.slice(0, 4))

// Completed Project History preview
const completedProjectsList = computed(() => projects.value.filter(p => p.status === 'Completed').slice(0, 3))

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

function timeAgo(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  const diffMs = Date.now() - d.getTime()
  const mins = Math.floor(diffMs / 60000)
  const hours = Math.floor(diffMs / 3600000)
  const days = Math.floor(diffMs / 86400000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  if (hours < 24) return `${hours}h ago`
  return `${days}d ago`
}

function getFileIcon(fileType) {
  if (!fileType) return '📄'
  if (fileType.startsWith('image/')) return '🖼️'
  if (fileType.startsWith('video/')) return '🎬'
  if (fileType.includes('pdf')) return '📕'
  return '📄'
}

function isImage(fileType) {
  return fileType && fileType.startsWith('image/')
}

function openAsset(assetId) {
  router.push({ name: 'designer-asset-detail', params: { assetId } })
}

function goToAssets() {
  router.push({ name: 'designer-assets' })
}

function goToProjects() {
  router.push({ name: 'designer-projects' })
}

function goToSettings() {
  router.push({ name: 'designer-settings' })
}

onMounted(() => {
  loadDesignerDashboard()
})
</script>

<template>
  <DashboardLayout>
    <div class="designer-dashboard-page">
      <!-- Loading State -->
      <div v-if="loading" class="dashboard-loading">
        <div class="spinner"></div>
        <p>Loading your creative workspace...</p>
      </div>

      <template v-else>
        <!-- 1. Header Hero Card -->
        <div class="dashboard-hero-card">
          <div class="hero-left">
            <div class="hero-role-pill">
              <span class="pulse-dot"></span>
              <span>Designer Workspace</span>
            </div>
            <h1 class="hero-greeting">Welcome back, {{ userName }}! 👋</h1>
            <p class="hero-sub">
              Here is your active deliverable queue, revision requests, and Creative Lead feedback.
            </p>
          </div>

          <div class="hero-right">
            <!-- Telegram Status Widget -->
            <router-link to="/designer/settings" class="hero-telegram-widget" title="Telegram Bot Sync Status">
              <div class="tg-status-icon-wrap" :class="{ linked: telegramLinked }">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/>
                </svg>
              </div>
              <div class="tg-status-texts">
                <span class="tg-status-label">Telegram Notifications</span>
                <span class="tg-status-sub">{{ telegramLinked ? '✅ Connected' : '⚡ Click to Connect' }}</span>
              </div>
            </router-link>

            <button class="btn-hero-action" @click="goToAssets">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="17 8 12 3 7 8"/>
                <line x1="12" y1="3" x2="12" y2="15"/>
              </svg>
              <span>Upload Deliverable</span>
            </button>
          </div>
        </div>

        <!-- 2. Urgent Revisions Banner (if any) -->
        <div v-if="revisionAssets.length > 0" class="urgent-revisions-banner">
          <div class="revision-banner-header">
            <div class="banner-title-wrap">
              <span class="badge-revision-pulse">⚠️ REVISION REQUIRED ({{ revisionAssets.length }})</span>
              <h3 class="banner-title">Creative Lead requested changes on your deliverables</h3>
            </div>
            <button class="btn-view-all-revisions" @click="goToAssets">
              View All in Assets ↗
            </button>
          </div>

          <div class="revision-cards-row">
            <div
              v-for="rev in revisionAssets"
              :key="rev.asset_id"
              class="revision-item-card"
              @click="openAsset(rev.asset_id)"
            >
              <div class="rev-card-thumb">
                <img v-if="rev.file_path && isImage(rev.file_type)" :src="rev.file_path" :alt="rev.asset_name" />
                <span v-else class="rev-file-icon">{{ getFileIcon(rev.file_type) }}</span>
              </div>
              <div class="rev-card-details">
                <span class="rev-asset-name">{{ rev.asset_name }}</span>
                <span class="rev-project-name">📁 {{ rev.project_name }} · v{{ rev.current_version || 1 }}</span>
                <span class="rev-action-hint">Click to inspect feedback & upload v{{ (rev.current_version || 1) + 1 }} ↗</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 3. KPI Metrics Grid (4 Clean Cards) -->
        <div class="metrics-grid">
          <!-- 1. Active Tasks -->
          <div class="metric-card" @click="goToProjects">
            <div class="metric-icon-box blue">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>
                <rect x="8" y="2" width="8" height="4" rx="1" ry="1"/>
              </svg>
            </div>
            <div class="metric-info">
              <span class="metric-label">Active Tasks</span>
              <div class="metric-num-row">
                <span class="metric-num">{{ activeTasksCount }}</span>
                <span class="metric-sub">{{ tasks.length }} total</span>
              </div>
            </div>
          </div>

          <!-- 2. Pending Review -->
          <div class="metric-card" @click="goToAssets">
            <div class="metric-icon-box amber">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"/>
                <polyline points="12 6 12 12 16 14"/>
              </svg>
            </div>
            <div class="metric-info">
              <span class="metric-label">In Review</span>
              <div class="metric-num-row">
                <span class="metric-num">{{ pendingReviewCount }}</span>
                <span class="metric-sub">Under Lead review</span>
              </div>
            </div>
          </div>

          <!-- 3. Revisions Requested -->
          <div class="metric-card" :class="{ alert: revisionCount > 0 }" @click="goToAssets">
            <div class="metric-icon-box red">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="23 4 23 10 17 10"/>
                <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
              </svg>
            </div>
            <div class="metric-info">
              <span class="metric-label">Needs Revision</span>
              <div class="metric-num-row">
                <span class="metric-num">{{ revisionCount }}</span>
                <span class="metric-sub">Action required</span>
              </div>
            </div>
          </div>

          <!-- 4. Projects Completed & Handled -->
          <div class="metric-card" @click="goToProjects">
            <div class="metric-icon-box green">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
                <polyline points="22 4 12 14.01 9 11.01"/>
              </svg>
            </div>
            <div class="metric-info">
              <span class="metric-label">Completed History</span>
              <div class="metric-num-row">
                <span class="metric-num">{{ completedProjectsCount }}</span>
                <span class="metric-sub">{{ projects.length }} handled</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 4. Main Two-Column Layout -->
        <div class="dashboard-columns-grid">
          <!-- Left Column: Active Tasks Deliverables Queue -->
          <div class="col-main">
            <div class="dashboard-panel">
              <div class="panel-header">
                <div>
                  <h3 class="panel-title">My Assigned Tasks</h3>
                  <p class="panel-desc">Current project deliverables assigned to you.</p>
                </div>
                <button class="btn-panel-action" @click="goToProjects">
                  Manage Projects ↗
                </button>
              </div>

              <!-- Task List -->
              <div v-if="tasks.length === 0" class="panel-empty-state">
                <div class="empty-icon-text">✨</div>
                <h4>No assigned tasks right now</h4>
                <p>You have completed all your deliverables or have not been assigned new tasks yet.</p>
              </div>

              <div v-else class="tasks-queue-list">
                <div
                  v-for="task in tasks"
                  :key="task.assignment_id"
                  class="task-queue-card"
                  @click="goToProjects"
                >
                  <div class="task-status-indicator" :class="task.status.toLowerCase().replace(/\s+/g, '-')"></div>
                  <div class="task-card-body">
                    <div class="task-top-row">
                      <span class="task-project-tag">📁 {{ task.project_name }}</span>
                      <span
                        v-if="task.deadline"
                        class="deadline-chip"
                        :class="getDeadlineBadge(getDaysRemaining(task.deadline)).class"
                      >
                        ⏱️ {{ getDeadlineBadge(getDaysRemaining(task.deadline)).text }}
                      </span>
                    </div>
                    <h4 class="task-title-text">{{ task.task_name }}</h4>
                    <div class="task-footer-row">
                      <span class="task-status-pill" :class="task.status.toLowerCase().replace(/\s+/g, '-')">
                        {{ task.status }}
                      </span>
                      <span class="task-priority-badge" :class="task.priority.toLowerCase()">
                        {{ task.priority }} Priority
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Recent Assets Uploaded -->
            <div class="dashboard-panel mt-lg">
              <div class="panel-header">
                <div>
                  <h3 class="panel-title">My Recent Deliverables</h3>
                  <p class="panel-desc">Latest creative files and artwork you uploaded.</p>
                </div>
                <button class="btn-panel-action" @click="goToAssets">
                  View All Assets ↗
                </button>
              </div>

              <div v-if="recentAssets.length === 0" class="panel-empty-state">
                <div class="empty-icon-text">🎨</div>
                <h4>No deliverables uploaded yet</h4>
                <p>Upload your first design asset to start collaborating with your team.</p>
              </div>

              <div v-else class="recent-assets-grid">
                <div
                  v-for="a in recentAssets"
                  :key="a.asset_id"
                  class="recent-asset-card"
                  @click="openAsset(a.asset_id)"
                >
                  <div class="recent-asset-thumb">
                    <img v-if="a.file_path && isImage(a.file_type)" :src="a.file_path" :alt="a.asset_name" />
                    <span v-else class="recent-icon-preview">{{ getFileIcon(a.file_type) }}</span>
                    <span class="version-tag">v{{ a.current_version || 1 }}</span>
                  </div>
                  <div class="recent-asset-meta">
                    <span class="recent-asset-title">{{ a.asset_name }}</span>
                    <span class="recent-asset-project">📁 {{ a.project_name }}</span>
                    <div class="recent-asset-status-row">
                      <span class="asset-status-dot" :class="a.status.toLowerCase().replace(/\s+/g, '-')"></span>
                      <span class="status-name-text">{{ a.status }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Right Column: Recent Feedback & Project History -->
          <div class="col-side">
            <!-- Creative Lead Feedback Stream -->
            <div class="dashboard-panel">
              <div class="panel-header">
                <div>
                  <h3 class="panel-title">Creative Lead Feedback</h3>
                  <p class="panel-desc">Recent comments & review notes on your files.</p>
                </div>
              </div>

              <div v-if="recentComments.length === 0" class="panel-empty-state">
                <div class="empty-icon-text">💬</div>
                <h4>No comments yet</h4>
                <p>When leads review your assets, their feedback will appear here in real time.</p>
              </div>

              <div v-else class="comments-stream-list">
                <div
                  v-for="c in recentComments"
                  :key="c.comment_id"
                  class="comment-stream-item"
                  @click="openAsset(c.asset_id)"
                >
                  <div class="comment-stream-top">
                    <div class="commenter-meta">
                      <span class="commenter-name">{{ c.author_name }}</span>
                      <span class="commenter-role-tag">{{ c.author_role }}</span>
                    </div>
                    <span class="comment-time-ago">{{ timeAgo(c.created_at) }}</span>
                  </div>
                  <div class="comment-asset-ref">
                    <span>🎨 On <strong>{{ c.asset_name }}</strong></span>
                  </div>
                  <p class="comment-quote-text">
                    "{{ c.comment_text }}"
                  </p>
                </div>
              </div>
            </div>

            <!-- Completed Project History Archive -->
            <div class="dashboard-panel mt-lg">
              <div class="panel-header">
                <div>
                  <h3 class="panel-title">🏆 Project History</h3>
                  <p class="panel-desc">Past projects you handled & completed.</p>
                </div>
                <button class="btn-panel-action" @click="goToProjects">
                  All ({{ completedProjectsCount }}) ↗
                </button>
              </div>

              <div v-if="completedProjectsList.length === 0" class="panel-empty-state">
                <div class="empty-icon-text">📁</div>
                <h4>No completed projects yet</h4>
                <p>Completed projects you worked on remain archived in your permanent history.</p>
              </div>

              <div v-else class="history-projects-list">
                <div
                  v-for="p in completedProjectsList"
                  :key="p.project_id"
                  class="history-project-item"
                  @click="goToProjects"
                >
                  <div class="history-project-top">
                    <span class="history-project-title">{{ p.project_name }}</span>
                    <span class="history-completed-tag">✓ Completed</span>
                  </div>
                  <span class="history-project-client">🏢 {{ p.client_name || 'Client' }}</span>
                </div>
              </div>
            </div>

            <!-- Quick Tip Card -->
            <div class="designer-tip-card">
              <div class="tip-header">
                <span class="tip-icon">💡</span>
                <span class="tip-title">Workflow Tip</span>
              </div>
              <p class="tip-body">
                Enable Telegram notifications in <router-link to="/designer/settings" class="tip-link">Settings</router-link> to get instant review alerts on your phone the second your lead approves or requests revisions!
              </p>
            </div>
          </div>
        </div>
      </template>
    </div>
  </DashboardLayout>
</template>

<style scoped>
.designer-dashboard-page {
  padding: 32px 40px 64px;
  background-color: #fafbfc;
  min-height: 100vh;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  color: #0f172a;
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

/* 1. Hero Card */
.dashboard-hero-card {
  background: #ffffff;
  border-radius: 18px;
  padding: 26px 30px;
  border: 1px solid #eef2f6;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02), 0 6px 16px rgba(15, 23, 42, 0.02);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 24px;
  margin-bottom: 24px;
}

.hero-role-pill {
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
  margin-bottom: 6px;
}

.pulse-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background-color: #0152cc;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.25);
  animation: pulse 2s infinite;
}

@keyframes pulse {
  0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(1, 82, 204, 0.5); }
  70% { transform: scale(1); box-shadow: 0 0 0 6px rgba(1, 82, 204, 0); }
  100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(1, 82, 204, 0); }
}

.hero-greeting {
  font-size: 24px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.3px;
}

.hero-sub {
  font-size: 13px;
  color: #64748b;
  margin: 4px 0 0;
}

.hero-right {
  display: flex;
  align-items: center;
  gap: 14px;
}

.hero-telegram-widget {
  display: flex;
  align-items: center;
  gap: 10px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  padding: 8px 14px;
  border-radius: 12px;
  text-decoration: none;
  transition: all 0.15s ease;
}

.hero-telegram-widget:hover {
  background: #eff6ff;
  border-color: #0088cc;
}

.tg-status-icon-wrap {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: #cbd5e1;
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
}

.tg-status-icon-wrap.linked {
  background: #0088cc;
}

.tg-status-texts {
  display: flex;
  flex-direction: column;
}

.tg-status-label {
  font-size: 11px;
  font-weight: 700;
  color: #475569;
}

.tg-status-sub {
  font-size: 11.5px;
  font-weight: 700;
  color: #0088cc;
}

.btn-hero-action {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  border-radius: 10px;
  border: none;
  background: #0152cc;
  color: white;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(1, 82, 204, 0.2);
  transition: all 0.18s ease;
}

.btn-hero-action:hover {
  background: #0143a8;
  transform: translateY(-1px);
}

/* 2. Urgent Revisions Banner */
.urgent-revisions-banner {
  background: #fff5f5;
  border: 1px solid #fed7d7;
  border-radius: 16px;
  padding: 20px 24px;
  margin-bottom: 24px;
}

.revision-banner-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.badge-revision-pulse {
  display: inline-block;
  background: #dc2626;
  color: white;
  font-size: 10px;
  font-weight: 800;
  padding: 2px 8px;
  border-radius: 6px;
  letter-spacing: 0.5px;
  margin-bottom: 4px;
}

.banner-title {
  font-size: 16px;
  font-weight: 800;
  color: #991b1b;
  margin: 0;
}

.btn-view-all-revisions {
  background: none;
  border: none;
  color: #dc2626;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
}

.btn-view-all-revisions:hover {
  text-decoration: underline;
}

.revision-cards-row {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
}

@media (max-width: 900px) {
  .revision-cards-row { grid-template-columns: 1fr; }
}

.revision-item-card {
  display: flex;
  align-items: center;
  gap: 12px;
  background: white;
  border: 1px solid #fecaca;
  border-radius: 12px;
  padding: 12px 14px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.revision-item-card:hover {
  transform: translateY(-1px);
  border-color: #dc2626;
  box-shadow: 0 4px 12px rgba(220, 38, 38, 0.08);
}

.rev-card-thumb {
  width: 46px;
  height: 46px;
  border-radius: 8px;
  background: #fef2f2;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.rev-card-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.rev-card-details {
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow: hidden;
}

.rev-asset-name {
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.rev-project-name {
  font-size: 11.5px;
  color: #64748b;
}

.rev-action-hint {
  font-size: 11px;
  font-weight: 700;
  color: #dc2626;
  margin-top: 2px;
}

/* 3. Metrics Grid */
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
  border-radius: 14px;
  padding: 18px 20px;
  display: flex;
  align-items: center;
  gap: 14px;
  cursor: pointer;
  box-shadow: 0 1px 3px rgba(0,0,0,0.01);
  transition: all 0.15s ease;
}

.metric-card:hover {
  border-color: #0152cc;
  transform: translateY(-1px);
}

.metric-card.alert {
  border-color: #fecaca;
  background: #fffafa;
}

.metric-icon-box {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.metric-icon-box.blue { background: #eff6ff; color: #0152cc; }
.metric-icon-box.amber { background: #fffbeb; color: #d97706; }
.metric-icon-box.red { background: #fef2f2; color: #dc2626; }
.metric-icon-box.green { background: #ecfdf5; color: #059669; }

.metric-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.metric-label {
  font-size: 12px;
  font-weight: 700;
  color: #64748b;
}

.metric-num-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.metric-num {
  font-size: 22px;
  font-weight: 800;
  color: #0f172a;
}

.metric-sub {
  font-size: 11px;
  color: #94a3b8;
}

/* 4. Columns Grid */
.dashboard-columns-grid {
  display: grid;
  grid-template-columns: 1.6fr 1fr;
  gap: 24px;
}

@media (max-width: 1000px) {
  .dashboard-columns-grid { grid-template-columns: 1fr; }
}

.dashboard-panel {
  background: white;
  border-radius: 16px;
  border: 1px solid #edf0f4;
  padding: 22px 24px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.01);
}

.mt-lg {
  margin-top: 24px;
}

.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 18px;
}

.panel-title {
  font-size: 16px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}

.panel-desc {
  font-size: 12px;
  color: #64748b;
  margin: 2px 0 0;
}

.btn-panel-action {
  background: none;
  border: none;
  color: #0152cc;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
}

.btn-panel-action:hover {
  text-decoration: underline;
}

.panel-empty-state {
  text-align: center;
  padding: 40px 20px;
  color: #64748b;
}

.empty-icon-text {
  font-size: 32px;
  margin-bottom: 8px;
}

.panel-empty-state h4 {
  font-size: 14px;
  font-weight: 700;
  color: #1e293b;
  margin: 0 0 4px;
}

.panel-empty-state p {
  font-size: 12px;
  margin: 0;
}

/* Tasks Queue List */
.tasks-queue-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.task-queue-card {
  display: flex;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  overflow: hidden;
  cursor: pointer;
  transition: all 0.15s ease;
}

.task-queue-card:hover {
  background: #ffffff;
  border-color: #0152cc;
  box-shadow: 0 4px 12px rgba(1, 82, 204, 0.06);
}

.task-status-indicator {
  width: 5px;
  background: #cbd5e1;
}

.task-status-indicator.in-progress { background: #0152cc; }
.task-status-indicator.review-required { background: #d97706; }
.task-status-indicator.completed { background: #10b981; }

.task-card-body {
  padding: 14px 16px;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.task-top-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.task-project-tag {
  font-size: 11.5px;
  font-weight: 700;
  color: #475569;
}

.deadline-chip {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 6px;
}

.deadline-chip.urgent, .deadline-chip.due-today, .deadline-chip.overdue {
  background: #fef2f2;
  color: #dc2626;
}
.deadline-chip.warning {
  background: #fffbeb;
  color: #b45309;
}
.deadline-chip.normal, .deadline-chip.neutral {
  background: #f1f5f9;
  color: #475569;
}

.task-title-text {
  font-size: 14px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}

.task-footer-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 2px;
}

.task-status-pill {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 6px;
  background: #f1f5f9;
  color: #475569;
}

.task-status-pill.in-progress { background: #eff6ff; color: #0152cc; }
.task-status-pill.review-required { background: #fffbeb; color: #d97706; }
.task-status-pill.completed { background: #ecfdf5; color: #059669; }

.task-priority-badge {
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
}

/* Recent Assets Grid */
.recent-assets-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
}

@media (max-width: 600px) {
  .recent-assets-grid { grid-template-columns: 1fr; }
}

.recent-asset-card {
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  overflow: hidden;
  cursor: pointer;
  background: #ffffff;
  transition: all 0.15s ease;
}

.recent-asset-card:hover {
  border-color: #0152cc;
  box-shadow: 0 4px 12px rgba(1, 82, 204, 0.08);
}

.recent-asset-thumb {
  height: 110px;
  background: #f8fafc;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.recent-asset-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.recent-icon-preview {
  font-size: 32px;
}

.version-tag {
  position: absolute;
  top: 8px;
  right: 8px;
  background: rgba(15, 23, 42, 0.75);
  color: white;
  font-size: 10.5px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 4px;
}

.recent-asset-meta {
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.recent-asset-title {
  font-size: 12.5px;
  font-weight: 700;
  color: #0f172a;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.recent-asset-project {
  font-size: 11px;
  color: #64748b;
}

.recent-asset-status-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
}

.asset-status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #94a3b8;
}

.asset-status-dot.approved { background: #10b981; }
.asset-status-dot.revision { background: #dc2626; }
.asset-status-dot.pending { background: #d97706; }

.status-name-text {
  font-size: 11px;
  font-weight: 700;
  color: #475569;
}

/* Comments Stream */
.comments-stream-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.comment-stream-item {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 12px 14px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.comment-stream-item:hover {
  background: #ffffff;
  border-color: #0152cc;
}

.comment-stream-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}

.commenter-meta {
  display: flex;
  align-items: center;
  gap: 6px;
}

.commenter-name {
  font-size: 12.5px;
  font-weight: 700;
  color: #0f172a;
}

.commenter-role-tag {
  font-size: 10.5px;
  font-weight: 700;
  background: #eff6ff;
  color: #0152cc;
  padding: 1px 6px;
  border-radius: 4px;
}

.comment-time-ago {
  font-size: 11px;
  color: #94a3b8;
}

.comment-asset-ref {
  font-size: 11.5px;
  color: #64748b;
  margin-bottom: 6px;
}

.comment-quote-text {
  font-size: 12px;
  color: #334155;
  margin: 0;
  line-height: 1.4;
  font-style: italic;
}

/* Tip Card */
.designer-tip-card {
  background: #f0fdf4;
  border: 1px solid #bbf7d0;
  border-radius: 16px;
  padding: 16px 20px;
  margin-top: 20px;
}

.tip-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.tip-icon {
  font-size: 16px;
}

.tip-title {
  font-size: 13px;
  font-weight: 800;
  color: #065f46;
}

.tip-body {
  font-size: 12px;
  color: #047857;
  margin: 0;
  line-height: 1.5;
}

.tip-link {
  color: #065f46;
  font-weight: 700;
  text-decoration: underline;
}

/* History Projects List */
.history-projects-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.history-project-item {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 12px 14px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
  transition: all 0.15s ease;
}

.history-project-item:hover {
  background: #ffffff;
  border-color: #059669;
  box-shadow: 0 4px 12px rgba(5, 150, 105, 0.08);
  transform: translateY(-1px);
}

.history-project-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.history-project-title {
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
}

.history-completed-tag {
  font-size: 11px;
  font-weight: 700;
  background: #ecfdf5;
  color: #059669;
  padding: 2px 8px;
  border-radius: 6px;
}

.history-project-client {
  font-size: 11.5px;
  color: #64748b;
}
</style>
