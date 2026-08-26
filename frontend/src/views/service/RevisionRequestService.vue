<script setup>
import { ref, computed, onMounted } from 'vue'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { useProjectStore } from '../../stores/projects'
import { useAssetStore } from '../../stores/assets'
import { useCommentStore } from '../../stores/comments'
import { useUserStore } from '../../stores/users'
import { useAuthStore } from '../../stores/auth'
import BaseModal from '../../components/common/BaseModal.vue'
import BaseInput from '../../components/common/BaseInput.vue'
import BaseButton from '../../components/common/BaseButton.vue'
import { notifyTelegramRevisionRequested } from '../../services/telegramService'

const authStore = useAuthStore()
const projectStore = useProjectStore()
const assetStore = useAssetStore()
const commentStore = useCommentStore()
const userStore = useUserStore()

const stats = ref([
  { label: 'Pending Memos', value: '0', tone: 'warning' },
  { label: 'Awaiting Client Sign-Off', value: '0', tone: 'info' },
  { label: 'Signed-Off', value: '0', tone: 'positive' },
  { label: 'Past Due', value: '0', tone: 'danger' },
])

const requests = ref([])
const selectedRequest = ref(null)
const searchQuery = ref('')
const statusFilter = ref('all')
const loading = ref(true)

// Modal state for logging client feedback
const showCreateModal = ref(false)
const submitLoading = ref(false)
const projectsList = ref([])
const assetsList = ref([])

const newRequestForm = ref({
  project_id: '',
  asset_id: '',
  feedback: '',
  priority: 'High',
  due_date: '',
})

function formatFileSize(bytes) {
  if (!bytes) return 'N/A'
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

async function fetchRevisionRequests() {
  loading.value = true
  try {
    const fetchedRequests = []

    // 1. Fetch assets with status 'Revision' using store
    const assetsData = await assetStore.fetchAssetsByStatus('Revision')

    for (const asset of assetsData) {
      // Fetch comments for this asset using store
      const comments = await commentStore.fetchAssetComments(asset.asset_id)
      const instructions = comments.map(c => c.comment)
      const lastComment = comments.length > 0 ? comments[comments.length - 1].comment : 'Revision requested by team'

      // Construct a realistic timeline
      const timeline = [
        { label: 'Asset Uploaded', date: new Date(asset.created_at).toLocaleString(), tone: 'positive' },
        ...comments.map(c => ({
          label: `Comment by ${c.author || 'User'}`,
          date: new Date(c.created_at).toLocaleString(),
          tone: 'info'
        }))
      ]

      fetchedRequests.push({
        id: `#REV-${asset.asset_id.slice(0, 4).toUpperCase()}`,
        asset_id: asset.asset_id,
        project_id: asset.project_id,
        title: asset.asset_name,
        project: asset.projects?.project_name || 'N/A',
        client: asset.projects?.client_name || 'N/A',
        status: 'Revision Requested',
        priority: 'High',
        dueDate: new Date(asset.updated_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
        requestedBy: 'Client Feedback',
        summary: lastComment,
        instructions: instructions.length > 0 ? instructions : ['Please check comments for requested changes.'],
        timeline: timeline,
        attachments: asset.file_name ? [{ name: asset.file_name, size: formatFileSize(asset.file_size) }] : []
      })
    }

    // 2. Fetch project-level client comments using store
    const projectCommentsData = await commentStore.fetchProjectLevelFeedbackLogs()

    for (const comment of projectCommentsData) {
      const timeline = [
        { label: 'Feedback Logged', date: new Date(comment.created_at).toLocaleString(), tone: 'warning' }
      ]

      fetchedRequests.push({
        id: `#PRJ-${comment.comment_id.toString().slice(-4).toUpperCase()}`,
        asset_id: null,
        project_id: comment.project_id,
        title: 'General Project Revision',
        project: comment.projects?.project_name || 'N/A',
        client: comment.projects?.client_name || 'N/A',
        status: 'Revision Requested',
        priority: 'Medium',
        dueDate: new Date(comment.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
        requestedBy: comment.users?.name || 'Account Service',
        summary: comment.comment,
        instructions: [comment.comment],
        timeline: timeline,
        attachments: []
      })
    }

    requests.value = fetchedRequests
    if (fetchedRequests.length > 0) {
      const currentSelectedId = selectedRequest.value?.asset_id || selectedRequest.value?.id
      const match = fetchedRequests.find(r => (r.asset_id && r.asset_id === currentSelectedId) || r.id === currentSelectedId)
      selectedRequest.value = match || fetchedRequests[0]
    } else {
      selectedRequest.value = null
    }

    // 3. Fetch stats using store
    const [openCount, pendingCount, approvedCount] = await Promise.all([
      assetStore.fetchAssetsCountByStatus('Revision'),
      assetStore.fetchAssetsCountByStatus('Pending'),
      assetStore.fetchAssetsCountByStatus('Approved'),
    ])

    stats.value[0].value = openCount + projectCommentsData.length
    stats.value[1].value = pendingCount
    stats.value[2].value = approvedCount
    stats.value[3].value = 0 // Overdue default
  } catch (err) {
    console.error('Error fetching revision requests:', err)
  } finally {
    loading.value = false
  }
}

async function fetchProjectsAndAssets() {
  try {
    projectsList.value = await projectStore.fetchAllProjects('Completed')
  } catch (err) {
    console.error('Error fetching projects list:', err)
  }
}

async function handleProjectChange() {
  assetsList.value = []
  newRequestForm.value.asset_id = ''
  if (!newRequestForm.value.project_id) return
  
  try {
    assetsList.value = await assetStore.fetchProjectAssets(newRequestForm.value.project_id)
  } catch (err) {
    console.error('Error fetching assets list:', err)
  }
}

// Ensure selectedRequest in script updates correctly on selection change
function selectRequest(request) {
  selectedRequest.value = request
}

function openCreateRequestModal() {
  newRequestForm.value = {
    project_id: '',
    asset_id: '',
    feedback: '',
    priority: 'High',
    due_date: '',
  }
  assetsList.value = []
  showCreateModal.value = true
  fetchProjectsAndAssets()
}

const currentUserName = ref('')

async function fetchCurrentUserName() {
  if (!authStore.user?.id) return
  try {
    const profile = await userStore.fetchUserProfile(authStore.user.id)
    currentUserName.value = profile?.name || authStore.user.email || 'Account Service'
  } catch (err) {
    console.error('Error fetching current user name:', err)
    currentUserName.value = authStore.user?.email || 'Account Service'
  }
}

async function submitRevisionRequest() {
  if (!newRequestForm.value.project_id || !newRequestForm.value.feedback.trim()) return
  submitLoading.value = true
  try {
    const userId = authStore.user?.id
    if (!userId) throw new Error('User not authenticated')

    const loggedBy = currentUserName.value || authStore.user?.email || 'Account Service'
    const commentText = `[Client Feedback - Logged by ${loggedBy}] ${newRequestForm.value.feedback.trim()}`

    if (newRequestForm.value.asset_id) {
      // 1. Update specific asset status to 'Revision'
      await assetStore.updateAssetStatus(newRequestForm.value.asset_id, 'Revision')

      // 2. Insert comment using store
      await commentStore.insertComment({
        asset_id: newRequestForm.value.asset_id,
        project_id: newRequestForm.value.project_id,
        comment_by: userId,
        comment: commentText,
      })

      // 3. Update project status to 'In Progress'
      await projectStore.updateProjectStatus(newRequestForm.value.project_id, 'In Progress')

      // 4. Dispatch Telegram notification directly
      notifyTelegramRevisionRequested({
        assetId: newRequestForm.value.asset_id,
        projectId: newRequestForm.value.project_id,
        requesterId: userId,
        requesterName: loggedBy,
        feedback: newRequestForm.value.feedback.trim(),
      }).catch(e => console.warn('Telegram revision notification error:', e))
    } else {
      // 1. Insert comment containing client feedback at project level using store
      await commentStore.insertComment({
        asset_id: null,
        project_id: newRequestForm.value.project_id,
        comment_by: userId,
        comment: commentText,
      })

      // 2. Update project status to 'In Progress'
      await projectStore.updateProjectStatus(newRequestForm.value.project_id, 'In Progress')

      // 3. Dispatch Telegram notification directly
      notifyTelegramRevisionRequested({
        assetId: null,
        projectId: newRequestForm.value.project_id,
        requesterId: userId,
        requesterName: loggedBy,
        feedback: newRequestForm.value.feedback.trim(),
      }).catch(e => console.warn('Telegram revision notification error:', e))
    }

    showCreateModal.value = false
    await fetchRevisionRequests()
  } catch (err) {
    console.error('Error submitting revision request:', err)
    alert('Failed to submit revision request: ' + (err.message || err))
  } finally {
    submitLoading.value = false
  }
}

const filteredRequests = computed(() => {
  return (requests.value || []).filter(request => {
    const matchesSearch = [request.id, request.title, request.project, request.client]
      .join(' ')
      .toLowerCase()
      .includes(searchQuery.value.toLowerCase())

    const matchesStatus = statusFilter.value === 'all' || request.status === statusFilter.value
    return matchesSearch && matchesStatus
  })
})

onMounted(() => {
  fetchRevisionRequests()
  fetchCurrentUserName()
})
</script>

<template>
  <DashboardLayout>
    <div class="dashboard-wrapper">
      <div v-if="loading" class="dashboard-loading-overlay">
        <div class="spinner"></div>
        <p>Organizing your desk...</p>
      </div>

      <section v-else class="revision-page">
        <header class="revision-header">
          <div>
            <p class="eyebrow">Feedback Tray</p>
            <h1>Review client revision notes and forward adjustments to your team.</h1>
          </div>
          <BaseButton variant="primary" @click="openCreateRequestModal">Log Client Memo</BaseButton>
        </header>

        <div class="stats-grid">
          <article v-for="stat in stats" :key="stat.label" class="stat-card">
            <div class="stat-label-row">
              <span class="stat-label">{{ stat.label }}</span>
              <span class="stat-badge" :class="stat.tone">{{ stat.value }}</span>
            </div>
          </article>
        </div>

        <div v-if="filteredRequests.length === 0" class="empty-state-card">
          <h3>No active client memos found</h3>
          <p>Great job! Your desk is clear and there are no adjustments pending.</p>
        </div>
        
        <div v-else class="revision-layout">
          <!-- Left Panel: Scrollable list of memos -->
          <aside class="request-panel">
            <div class="panel-header">
              <h2>Pending Memos</h2>
              <p>Newest client feedback notes assigned to the team.</p>
            </div>

            <div class="search-panel">
              <div class="search-input-wrapper">
                <svg viewBox="0 0 24 24" width="16" height="16" class="search-icon"><circle cx="11" cy="11" r="8" stroke="#9ca3af" stroke-width="1.5" fill="none"/><path d="M21 21L16.65 16.65" stroke="#9ca3af" stroke-width="1.5" stroke-linecap="round"/></svg>
                <input
                  v-model="searchQuery"
                  type="text"
                  placeholder="Search memos, projects, clients..."
                />
              </div>
              <select v-model="statusFilter" class="filter-select">
                <option value="all">All statuses</option>
                <option value="Revision Requested">Revision Requested</option>
              </select>
            </div>

            <ul class="request-list">
              <li
                v-for="request in filteredRequests"
                :key="request.id"
                :class="['request-item', { active: request.id === selectedRequest?.id }]"
                @click="selectRequest(request)"
              >
                <div class="request-item-indicator"></div>
                <div class="request-item-content">
                  <div class="request-item-header">
                    <span class="request-id">{{ request.id }}</span>
                    <span class="request-date">{{ request.dueDate }}</span>
                  </div>
                  <h3>{{ request.title }}</h3>
                  <p class="request-meta-text">{{ request.project }} • {{ request.client }}</p>
                  <div class="request-item-footer">
                    <span class="status-pill" :class="request.status.replace(/\s+/g, '-').toLowerCase()">{{ request.status }}</span>
                    <span class="priority-badge" :class="request.priority.toLowerCase()">{{ request.priority }}</span>
                  </div>
                </div>
              </li>
            </ul>
          </aside>

          <!-- Right Panel: Unified Memo Details & Metadata Sidebar -->
          <main class="request-detail">
            <div v-if="selectedRequest" class="detail-split-view">
              <!-- Left side: Memo Directives and Summary -->
              <div class="detail-main">
                <div class="detail-header-card">
                  <p class="eyebrow">Selected Memo</p>
                  <h1>{{ selectedRequest?.id }}: {{ selectedRequest?.title }}</h1>
                  <p class="detail-subtitle">{{ selectedRequest?.project }} • <strong>{{ selectedRequest?.client }}</strong></p>
                </div>

                <div class="review-summary-section">
                  <h3>Client Memo Summary</h3>
                  <div class="summary-bubble">
                    <p>{{ selectedRequest?.summary }}</p>
                  </div>
                </div>

                <div class="directives-section">
                  <h3>Adjustment Directives</h3>
                  <ol class="directives-list">
                    <li v-for="(item, index) in (selectedRequest?.instructions || [])" :key="index">
                      <span class="directive-num">{{ index + 1 }}</span>
                      <p class="directive-text">{{ item }}</p>
                    </li>
                  </ol>
                </div>

                <div v-if="selectedRequest?.attachments && selectedRequest?.attachments.length > 0" class="attachments-section">
                  <h3>Paperwork Attachments</h3>
                  <div class="attachments-grid">
                    <div v-for="(file, index) in selectedRequest.attachments" :key="file?.name || index" class="attachment-card-modern">
                      <span class="file-icon-modern">📁</span>
                      <div class="attachment-info-modern">
                        <strong>{{ file.name }}</strong>
                        <span>{{ file.size }}</span>
                      </div>
                      <button class="btn-download-modern" title="Download File">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Right side: Sidebar with metadata & Activity timeline -->
              <div class="detail-sidebar">
                <div class="sidebar-block info-block">
                  <h4>Memo Info</h4>
                  <div class="info-row">
                    <span class="info-label">Priority</span>
                    <span class="priority-pill" :class="selectedRequest?.priority?.toLowerCase()">{{ selectedRequest?.priority }}</span>
                  </div>
                  <div class="info-row">
                    <span class="info-label">Due Date</span>
                    <span class="due-date-text">📅 {{ selectedRequest?.dueDate }}</span>
                  </div>
                  <div class="info-row">
                    <span class="info-label">Logged By</span>
                    <span class="user-chip">{{ selectedRequest?.requestedBy }}</span>
                  </div>
                </div>

                <div class="sidebar-block timeline-block">
                  <h4>Memo Activity Log</h4>
                  <div class="timeline-stepper">
                    <div v-for="(item, index) in (selectedRequest?.timeline || [])" :key="item?.label || index" class="timeline-step">
                      <div class="timeline-track" v-if="index < selectedRequest.timeline.length - 1"></div>
                      <div class="step-dot" :class="item.tone"></div>
                      <div class="step-content">
                        <strong>{{ item.label }}</strong>
                        <span>{{ item.date }}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Empty State when no memo is selected -->
            <div v-else class="empty-detail-modern">
              <div class="empty-illustration">🗂️</div>
              <h3>No memo selected</h3>
              <p>Click on a client memo from the pending list on the left to view directives, checklists, and attachments.</p>
            </div>
          </main>
        </div>
      </section>
    </div>

    <!-- ====== LOG CLIENT FEEDBACK MODAL ====== -->
    <BaseModal :show="showCreateModal" title="Log Client Memo" @close="showCreateModal = false">
      <BaseInput
        v-model="newRequestForm.project_id"
        label="Select Project"
        type="select"
        required
        placeholder="-- Choose Project --"
        :options="projectsList.map(p => ({ value: p.project_id, label: p.project_name }))"
        @change="handleProjectChange"
      />

      <BaseInput
        v-model="newRequestForm.asset_id"
        label="Select Asset (Optional)"
        type="select"
        placeholder="-- General Project Level Feedback --"
        :disabled="!newRequestForm.project_id"
        :options="assetsList.map(a => ({ value: a.asset_id, label: a.asset_name }))"
      />

      <BaseInput
        v-model="newRequestForm.feedback"
        label="Client Memo / Instructions"
        type="textarea"
        required
        placeholder="Write the client's notes or memo details clearly..."
        rows="4"
      />

      <BaseInput
        v-model="newRequestForm.priority"
        label="Priority"
        type="select"
        :options="['Low', 'Medium', 'High', 'Urgent']"
      />

      <template #footer>
        <BaseButton variant="secondary" @click="showCreateModal = false" :disabled="submitLoading">
          Cancel
        </BaseButton>
        <BaseButton
          variant="primary"
          :loading="submitLoading"
          :disabled="!newRequestForm.project_id || !newRequestForm.feedback.trim()"
          @click="submitRevisionRequest"
        >
          File Memo
        </BaseButton>
      </template>
    </BaseModal>
  </DashboardLayout>
</template>

<style scoped>
.dashboard-wrapper {
  color: #1e293b;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

.dashboard-loading-overlay {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 60vh;
  gap: 16px;
  color: #64748b;
  font-size: 14px;
  font-weight: 600;
}

.spinner {
  width: 40px;
  height: 40px;
  border: 3px solid rgba(1, 82, 204, 0.1);
  border-radius: 50%;
  border-top-color: #0152cc;
  animation: spin 1s ease-in-out infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.revision-page {
  max-width: 1440px;
  margin: 0 auto;
  display: grid;
  gap: 24px;
}

.revision-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 24px;
  padding: 24px 32px;
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 16px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.02);
}

.revision-header h1 {
  margin: 4px 0 0;
  font-size: 24px;
  color: #0f172a;
  font-weight: 700;
}

.eyebrow {
  margin: 0;
  color: #64748b;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}

.stat-card {
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 16px;
  padding: 20px 24px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.01);
  transition: transform 0.2s, box-shadow 0.2s;
}

.stat-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.02);
}

.stat-label-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.stat-label {
  color: #64748b;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.stat-badge {
  padding: 6px 12px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 700;
}

.stat-badge.warning { background: #fff9e6; color: #b45309; }
.stat-badge.info { background: #eef7ff; color: #0152cc; }
.stat-badge.positive { background: #ecfdf5; color: #027a48; }
.stat-badge.danger { background: #fff5f5; color: #b91c1c; }

.empty-state-card {
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 16px;
  padding: 60px 40px;
  text-align: center;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.01);
}

.empty-state-card h3 {
  font-size: 20px;
  color: #0f172a;
  margin: 0 0 8px;
}

.empty-state-card p {
  color: #64748b;
  margin: 0;
}

/* Redesigned 2-column layout */
.revision-layout {
  display: grid;
  grid-template-columns: 360px 1fr;
  gap: 24px;
  align-items: start;
}

.request-panel {
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 16px;
  padding: 20px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.01);
  display: flex;
  flex-direction: column;
  max-height: 80vh;
}

.panel-header h2 {
  margin: 0 0 4px;
  font-size: 18px;
  color: #0f172a;
}

.panel-header p {
  margin: 0;
  color: #64748b;
  font-size: 12px;
}

.search-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 16px 0;
}

.search-input-wrapper {
  position: relative;
  width: 100%;
}

.search-icon {
  position: absolute;
  left: 14px;
  top: 50%;
  transform: translateY(-50%);
  color: #94a3b8;
}

.search-panel input {
  width: 100%;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 10px 14px 10px 38px;
  font-size: 13px;
  color: #334155;
  outline: none;
  background: #f8fafc;
  transition: all 0.2s;
  box-sizing: border-box;
}

.search-panel input:focus {
  border-color: #0152cc;
  background: #ffffff;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.1);
}

.filter-select {
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 10px 12px;
  font-size: 13px;
  color: #334155;
  outline: none;
  background: #ffffff;
  cursor: pointer;
  width: 100%;
}

.request-list {
  list-style: none;
  margin: 0;
  padding: 0 4px 0 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow-y: auto;
  max-height: calc(80vh - 180px);
}

.request-item {
  display: flex;
  border-radius: 12px;
  background: #f8fafc;
  border: 1px solid #f1f5f9;
  cursor: pointer;
  transition: all 0.2s ease;
  overflow: hidden;
  position: relative;
}

.request-item:hover {
  background: #f1f5f9;
  transform: translateY(-1px);
}

.request-item.active {
  background: #eff6ff;
  border-color: #bfdbfe;
}

.request-item-indicator {
  width: 4px;
  background: transparent;
  flex-shrink: 0;
}

.request-item.active .request-item-indicator {
  background: #0152cc;
}

.request-item-content {
  padding: 14px 16px;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.request-item-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.request-id {
  color: #0152cc;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.05em;
}

.request-date {
  color: #94a3b8;
  font-size: 11px;
  font-weight: 500;
}

.request-item h3 {
  margin: 0;
  font-size: 14px;
  color: #0f172a;
  font-weight: 700;
  line-height: 1.4;
}

.request-meta-text {
  margin: 0;
  color: #64748b;
  font-size: 12px;
}

.request-item-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 4px;
}

.status-pill {
  padding: 4px 8px;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
}

.status-pill.revision-requested { background: #fee2e2; color: #991b1b; }
.status-pill.awaiting-approval { background: #e0f2fe; color: #075985; }
.status-pill.client-approved { background: #d1fae5; color: #065f46; }

.priority-badge {
  font-size: 10px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 4px;
  text-transform: uppercase;
}

.priority-badge.high, .priority-badge.urgent { background: #fff1f2; color: #be123c; }
.priority-badge.medium { background: #fef3c7; color: #b45309; }
.priority-badge.low { background: #f1f5f9; color: #475569; }

/* Main Workspace / Selected View */
.request-detail {
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 16px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.01);
  min-height: 500px;
  overflow: hidden;
}

.detail-split-view {
  display: grid;
  grid-template-columns: 1fr 280px;
  min-height: 500px;
}

.detail-main {
  padding: 32px;
  border-right: 1px solid #f1f5f9;
  display: flex;
  flex-direction: column;
  gap: 28px;
}

.detail-header-card h1 {
  margin: 6px 0 2px;
  font-size: 24px;
  color: #0f172a;
  line-height: 1.3;
}

.detail-subtitle {
  margin: 0;
  color: #64748b;
  font-size: 14px;
}

.review-summary-section h3,
.directives-section h3,
.attachments-section h3 {
  margin: 0 0 12px;
  font-size: 13px;
  font-weight: 700;
  color: #475569;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.summary-bubble {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-left: 4px solid #f59e0b;
  border-radius: 8px;
  padding: 16px 20px;
}

.summary-bubble p {
  margin: 0;
  font-size: 14px;
  color: #475569;
  line-height: 1.6;
}

.directives-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.directives-list li {
  display: flex;
  gap: 16px;
  align-items: flex-start;
}

.directive-num {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: #eff6ff;
  color: #0152cc;
  font-size: 12px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.directive-text {
  margin: 0;
  font-size: 14px;
  color: #334155;
  line-height: 1.6;
}

.attachments-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 12px;
}

.attachment-card-modern {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  background: #ffffff;
  transition: all 0.2s;
}

.attachment-card-modern:hover {
  border-color: #0152cc;
  box-shadow: 0 4px 12px rgba(1, 82, 204, 0.05);
}

.file-icon-modern {
  font-size: 20px;
}

.attachment-info-modern {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.attachment-info-modern strong {
  font-size: 12px;
  color: #334155;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.attachment-info-modern span {
  font-size: 11px;
  color: #94a3b8;
}

.btn-download-modern {
  background: transparent;
  border: none;
  color: #64748b;
  cursor: pointer;
  padding: 6px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
}

.btn-download-modern:hover {
  background: #f1f5f9;
  color: #0152cc;
}

/* Sidebar Inside Details */
.detail-sidebar {
  background: #f8fafc;
  padding: 32px 24px;
  display: flex;
  flex-direction: column;
  gap: 32px;
}

.sidebar-block h4 {
  margin: 0 0 16px;
  font-size: 12px;
  font-weight: 700;
  color: #475569;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.info-block {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.info-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.info-label {
  font-size: 12px;
  color: #64748b;
}

.priority-pill {
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
}

.priority-pill.high, .priority-pill.urgent { background: #fee2e2; color: #be123c; }
.priority-pill.medium { background: #fef3c7; color: #b45309; }
.priority-pill.low { background: #f1f5f9; color: #475569; }

.due-date-text {
  font-size: 12px;
  color: #334155;
  font-weight: 600;
}

.user-chip {
  font-size: 12px;
  color: #334155;
  font-weight: 600;
  background: #e2e8f0;
  padding: 2px 8px;
  border-radius: 4px;
}

/* Vertical Timeline Track Line */
.timeline-stepper {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.timeline-step {
  display: flex;
  gap: 16px;
  position: relative;
}

.timeline-track {
  position: absolute;
  left: 5px;
  top: 14px;
  bottom: -22px;
  width: 2px;
  border-left: 2px dashed #cbd5e1;
}

.step-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #94a3b8;
  margin-top: 4px;
  z-index: 1;
  flex-shrink: 0;
}

.step-dot.info { background: #0152cc; }
.step-dot.warning { background: #f59e0b; }
.step-dot.positive { background: #10b981; }
.step-dot.neutral { background: #64748b; }

.step-content {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.step-content strong {
  font-size: 12.5px;
  color: #334155;
}

.step-content span {
  font-size: 11px;
  color: #94a3b8;
}

/* Empty detail view style */
.empty-detail-modern {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 60px;
  text-align: center;
  min-height: 480px;
}

.empty-illustration {
  font-size: 48px;
  margin-bottom: 16px;
}

.empty-detail-modern h3 {
  font-size: 18px;
  color: #334155;
  margin: 0 0 8px;
}

.empty-detail-modern p {
  max-width: 320px;
  font-size: 13px;
  color: #64748b;
  margin: 0;
  line-height: 1.5;
}

/* Modal styles */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.4);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.modal-card {
  background: white;
  border-radius: 14px;
  width: 480px;
  max-width: 90vw;
  max-height: 85vh;
  overflow-y: auto;
  box-shadow: 0 25px 50px rgba(0,0,0,0.15);
  animation: slideUp 0.25s ease;
}

@keyframes slideUp {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 20px 24px;
  border-bottom: 1px solid #f1f5f9;
}

.modal-header h2 {
  font-size: 16px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}

.modal-close {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  border: none;
  background: #f3f4f6;
  color: #6b7280;
  cursor: pointer;
  font-size: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.modal-close:hover { background: #e5e7eb; }

.modal-body { padding: 24px; display: flex; flex-direction: column; gap: 16px; }

.form-group { display: flex; flex-direction: column; gap: 6px; }

.form-group label { font-size: 12px; font-weight: 600; color: #475569; }

.form-group select, .form-group input {
  padding: 10px 12px;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  font-size: 13px;
  color: #0f172a;
  background: white;
  outline: none;
  font-family: inherit;
}

.required { color: #ef4444; }

.comment-textarea {
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 10px 12px;
  font-size: 13px;
  outline: none;
  font-family: inherit;
  resize: vertical;
  min-height: 80px;
}

.comment-textarea:focus { border-color: #0152cc; }

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 10px;
}

.btn-primary, .btn-secondary {
  cursor: pointer;
  border: none;
  border-radius: 8px;
  font-weight: 600;
  font-family: inherit;
}

.btn-primary {
  background: #0152cc;
  color: white;
  padding: 10px 18px;
  font-size: 13px;
}

.btn-primary:hover { background: #0043aa; }
.btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }

.btn-secondary {
  background: white;
  border: 1px solid #e2e8f0;
  color: #475569;
  padding: 10px 18px;
  font-size: 13px;
}

.btn-secondary:hover { background: #f8fafc; }

@media (max-width: 1200px) {
  .revision-layout {
    grid-template-columns: 1fr;
  }
  .detail-split-view {
    grid-template-columns: 1fr;
  }
  .detail-main {
    border-right: none;
    border-bottom: 1px solid #f1f5f9;
  }
}

@media (max-width: 768px) {
  .revision-header {
    flex-direction: column;
    padding: 22px;
  }

  .search-panel {
    grid-template-columns: 1fr;
  }
}
</style>
