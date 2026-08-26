<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { useProjectStore } from '../../stores/projects'
import { useAssetStore } from '../../stores/assets'
import { useCommentStore } from '../../stores/comments'
import { useAuthStore } from '../../stores/auth'
import { dispatchTelegramNotification } from '../../services/telegramService'
import { jsPDF } from 'jspdf'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const projectStore = useProjectStore()
const assetStore = useAssetStore()
const commentStore = useCommentStore()

const filters = ['All projects', 'Pending approval', 'Completed']
const selectedFilter = ref('All projects')
const searchQuery = ref('')
const projects = ref([])
const loading = ref(false)

// Detail modal state
const showDetailModal = ref(false)
const viewingProject = ref(null)
const projectAssets = ref([])
const projectAssetsLoading = ref(false)

// Project comments
const projectComments = ref([])
const projectCommentsLoading = ref(false)
const showProjectCommentModal = ref(false)
const newProjectComment = ref('')
const projectCommentLoading = ref(false)

function formatDateFull(dateStr) {
  if (!dateStr) return 'N/A'
  return new Date(dateStr).toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric'
  })
}

function getFileIcon(fileName) {
  if (!fileName) return '📄'
  const ext = fileName.split('.').pop().toLowerCase()
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp'].includes(ext)) return '🖼️'
  if (['mp4', 'webm', 'ogg', 'mov', 'avi'].includes(ext)) return '🎬'
  if (['pdf'].includes(ext)) return '📕'
  if (['doc', 'docx'].includes(ext)) return '📝'
  if (['xls', 'xlsx'].includes(ext)) return '📊'
  if (['zip', 'rar', '7z'].includes(ext)) return '📦'
  return '📄'
}

function formatAssetStatusLabel(status) {
  const map = {
    'Pending': 'Waiting for Feedback',
    'Draft': 'Waiting for Feedback',
    'Revision': 'Needs Revision',
    'Approved': 'Approved',
  }
  return map[status] || status || 'Waiting for Feedback'
}

function getAssetStatusClass(status) {
  const map = {
    'Approved': 'approved',
    'Pending': 'pending',
    'Revision': 'revision',
    'Draft': 'draft',
  }
  return map[status] || 'pending'
}

async function openDetailModal(proj) {
  viewingProject.value = proj
  showDetailModal.value = true
  await fetchProjectAssets(proj.raw.project_id)
}

function closeDetailModal() {
  showDetailModal.value = false
  viewingProject.value = null
  projectAssets.value = []
}

async function approveProject(project) {
  if (!confirm(`Are you sure you want to approve the project "${project.title || project.raw?.project_name}"? This will set the project to Completed and approve all of its assets.`)) return
  
  try {
    const projectId = project.raw?.project_id || project.id
    if (!projectId) return

    // 1. Update project status to 'Completed' and set completed_date
    const now = new Date().toISOString()
    const { error: projErr } = await supabase
      .from('projects')
      .update({ status: 'Completed', completed_date: now })
      .eq('project_id', projectId)
    if (projErr) throw projErr

    // 2. Update all assets of this project to 'Approved'
    await assetStore.approveAllProjectAssets(projectId)

    // 3. Add comment stating project was approved
    const userId = authStore.user?.id
    if (userId) {
      const loggedBy = authStore.userName || authStore.user?.email || 'Account Service'
      await commentStore.insertComment({
        asset_id: null,
        project_id: projectId,
        comment_by: userId,
        comment: `[Client Approval - Logged by ${loggedBy}] Project approved and completed by client.`,
      })
    }

    // 4. Dispatch Telegram notification directly
    dispatchTelegramNotification({
      type: 'project_completed',
      project_id: projectId,
      title: 'Project Completed & Delivered',
      message: `Project "${project.title || project.raw?.project_name}" has been approved and completed by client.`,
    }).catch(e => console.warn('Telegram notification error:', e))

    alert(`Project approved successfully!`)
    
    if (viewingProject.value && (viewingProject.value.project_id === projectId || viewingProject.value.raw?.project_id === projectId)) {
      viewingProject.value.status = 'Completed'
      viewingProject.value.clientApproved = true
      await fetchProjectAssets(projectId)
    }

    showDetailModal.value = false
    await fetchProjects()

  } catch (err) {
    console.error('Error approving project:', err)
    alert('Failed to approve project: ' + (err.message || err))
  }
}

function openProjectCommentModal(proj) {
  viewingProject.value = proj
  newProjectComment.value = ''
  showProjectCommentModal.value = true
  fetchProjectComments(proj.raw.project_id)
}

function closeProjectCommentModal() {
  showProjectCommentModal.value = false
  newProjectComment.value = ''
  projectComments.value = []
}

function formatDateTime(dateStr) {
  if (!dateStr) return 'N/A'
  return new Date(dateStr).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  })
}

async function fetchProjectComments(projectId) {
  if (!projectId) return
  projectCommentsLoading.value = true
  try {
    projectComments.value = await commentStore.fetchProjectComments(projectId)
  } catch (err) {
    console.error('fetchProjectComments error', err)
    projectComments.value = []
  } finally {
    projectCommentsLoading.value = false
  }
}



async function fetchProjectAssets(projectId) {
  if (!projectId) return
  projectAssetsLoading.value = true
  try {
    projectAssets.value = await assetStore.fetchProjectAssets(projectId)
  } catch (err) {
    console.error('fetchProjectAssets error', err)
    projectAssets.value = []
  } finally {
    projectAssetsLoading.value = false
  }
}

function getProjectStatusClass(status) {
  const map = {
    'Completed': 'completed',
    'Pending': 'pending',
    'In Progress': 'progress',
  }
  return map[status] || 'pending'
}

function getProgressColor(status) {
  const map = {
    'Completed': '#10b981',
    'In Progress': '#3b82f6',
    'Pending': '#f59e0b',
  }
  return map[status] || '#3b82f6'
}

async function fetchProjects() {
  loading.value = true
  try {
    await projectStore.fetchCompletedProjects()
    projects.value = projectStore.projects

    // Auto-open project detail modal if projectId query parameter is present
    const queryProjectId = route.query.projectId
    if (queryProjectId) {
      const proj = projects.value.find(p => p.raw.project_id === queryProjectId)
      if (proj) {
        openDetailModal(proj)
      }
    }
  } catch (err) {
    console.error('Error fetching projects:', err)
    projects.value = []
  } finally {
    loading.value = false
  }
}

const filteredProjects = computed(() => {
  return projects.value.filter(project => {
    const matchesFilter =
      selectedFilter.value === 'All projects' ||
      (selectedFilter.value === 'Pending approval' && !project.clientApproved) ||
      (selectedFilter.value === 'Completed' && project.clientApproved)

    const matchesSearch =
      [project.title, project.category, project.client, project.status, project.notes]
        .join(' ')
        .toLowerCase()
        .includes(searchQuery.value.toLowerCase())

    return matchesFilter && matchesSearch
  })
})

async function exportProjectReport(project) {
  // First fetch the assets for this project
  let assets = []
  try {
    assets = await assetStore.fetchProjectAssets(project.raw.project_id)
  } catch {}

  const doc = new jsPDF('p', 'mm', 'a4')
  const pageWidth = doc.internal.pageSize.getWidth()
  const margin = 20
  const contentWidth = pageWidth - margin * 2
  let y = margin

  // Helper functions
  function addSectionTitle(text) {
    doc.setFontSize(12)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(1, 82, 204)
    doc.text(text, margin, y)
    y += 7
    doc.setDrawColor(1, 82, 204)
    doc.setLineWidth(0.5)
    doc.line(margin, y, pageWidth - margin, y)
    y += 6
  }

  function addField(label, value) {
    doc.setFontSize(9)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(148, 163, 184)
    doc.text(label, margin, y)
    y += 4
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(51, 65, 85)
    doc.text(value || 'N/A', margin, y)
    y += 7
  }

  // Report Header
  doc.setFontSize(20)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(15, 23, 42)
  doc.text('Project Report', margin, y)
  y += 8

  // Divider
  doc.setDrawColor(230, 232, 236)
  doc.setLineWidth(0.5)
  doc.line(margin, y, pageWidth - margin, y)
  y += 10

  // Project Info Section
  addSectionTitle('Project Information')
  addField('Project Name', project.raw.project_name)
  addField('Client Name', project.raw.client_name)
  addField('Status', project.raw.status || 'Completed')

  if (project.raw.description) {
    addField('Description', project.raw.description)
  }

  if (project.raw.manager_lead_name) {
    addField('Creative Lead', project.raw.manager_lead_name)
  }

  if (project.raw.designer_name) {
    addField('Designer', project.raw.designer_name)
  }

  addField('Start Date', formatDateFull(project.raw.start_date))
  addField('Created At', formatDateFull(project.raw.created_at))

  // Check if we need a new page
  if (y > 230) {
    doc.addPage()
    y = margin
  }

  // Assets Section
  addSectionTitle('Assets')
  if (assets.length === 0) {
    doc.setFontSize(9)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(148, 163, 184)
    doc.text('No assets in this project.', margin, y)
    y += 7
  } else {
    // Table header
    doc.setFontSize(9)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(51, 65, 85)
    doc.setFillColor(241, 245, 249)
    doc.rect(margin, y - 3, contentWidth, 7, 'F')
    const col1 = margin + 4
    const col2 = margin + 70
    const col3 = margin + contentWidth - 30
    doc.text('Asset Name', col1, y + 1)
    doc.text('File', col2, y + 1)
    doc.text('Status', col3, y + 1)
    y += 10

    // Table rows
    doc.setFont('helvetica', 'normal')
    for (const asset of assets) {
      if (y > 270) {
        doc.addPage()
        y = margin
      }
      doc.setTextColor(51, 65, 85)
      doc.text(asset.asset_name || '-', col1, y)
      doc.text(asset.file_name || '-', col2, y)
      doc.text(asset.status || '-', col3, y)
      y += 7
    }
  }

  // Footer
  y = doc.internal.pageSize.getHeight() - margin
  doc.setFontSize(8)
  doc.setFont('helvetica', 'italic')
  doc.setTextColor(148, 163, 184)
  doc.text(`Generated on ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}`, margin, y)

  doc.save(`${project.raw.project_name || 'project'}-report.pdf`)
}

watch(() => route.query.projectId, (newProjectId) => {
  if (newProjectId) {
    const proj = projects.value.find(p => p.raw.project_id === newProjectId)
    if (proj) {
      openDetailModal(proj)
    }
  } else {
    showDetailModal.value = false
  }
})

onMounted(() => {
  fetchProjects()
})
</script>

<template>
  <DashboardLayout>
    <div class="approval-container">
      <!-- Header -->
      <div class="page-header-box">
        <div>
          <h1 class="main-title">Project Folders</h1>
          <p class="sub-title">Track your folders, review approvals, and file completed cases.</p>
        </div>
        <div class="header-actions">
          <button class="btn-secondary">Filter</button>
        </div>
      </div>

      <!-- Toolbar -->
      <div class="toolbar-row">
        <div class="search-wrapper">
          <svg viewBox="0 0 24 24" width="14" height="14" class="search-icon"><circle cx="11" cy="11" r="8" stroke="#9ca3af" stroke-width="1.5" fill="none"/><path d="M21 21L16.65 16.65" stroke="#9ca3af" stroke-width="1.5" stroke-linecap="round"/></svg>
          <input v-model="searchQuery" type="text" placeholder="Search folders, clients..." class="search-input" />
        </div>
        <div class="filter-select">
          <label for="project-filter">Status</label>
          <select id="project-filter" v-model="selectedFilter">
            <option v-for="option in filters" :key="option" :value="option">{{ option }}</option>
          </select>
        </div>
      </div>

      <!-- Loading -->
      <div v-if="loading" class="loading-state">Retrieving folders...</div>

      <!-- Empty -->
      <div v-else-if="filteredProjects.length === 0" class="loading-state">No folders found matching the filter.</div>

      <!-- Project Grid -->
      <div v-else class="projects-grid">
        <div v-for="project in filteredProjects" :key="project.title" class="project-card clickable-card" @click="openDetailModal(project)">
          <div class="card-top-row">
            <span class="chip-label">{{ project.category }}</span>
            <span :class="['pill-status', getProjectStatusClass(project.status)]">{{ project.status }}</span>
          </div>

          <h3 class="card-title">{{ project.title }}</h3>
          <p class="card-client">Client: {{ project.client }}</p>

          <div class="card-progress">
            <div class="progress-header">
              <span>Progress</span>
              <span>{{ project.progress }}%</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" :style="{ width: project.progress + '%', background: getProgressColor(project.status) }"></div>
            </div>
          </div>

          <div class="card-actions">
            <button v-if="!project.clientApproved" class="btn-primary btn-sm btn-approve-proj" @click.stop="approveProject(project)">Mark as Signed-Off</button>
            <span v-else class="client-approved-badge" @click.stop>✓ Signed-Off</span>
            <button class="btn-primary btn-sm" @click.stop="exportProjectReport(project)">Print Report</button>
            <button class="btn-icon btn-sm" title="Client Memos" @click.stop="openProjectCommentModal(project)">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- ====== PROJECT COMMENTS MODAL ====== -->
    <div v-if="showProjectCommentModal && viewingProject" class="modal-overlay" @click.self="closeProjectCommentModal">
      <div class="modal-card">
        <div class="modal-header">
          <h2>Client Memos — {{ viewingProject.raw.project_name }}</h2>
          <button class="modal-close" @click="closeProjectCommentModal">✕</button>
        </div>
        <div class="modal-body">
          <!-- Comments list -->
          <div class="modal-comments-section">
            <div v-if="projectCommentsLoading" class="loading-text">Loading memos...</div>
            <div v-else-if="projectComments.length === 0" class="empty-text">No client memos yet for this project.</div>
            <div v-else class="comments-list">
              <div v-for="c in projectComments" :key="c.comment_id" class="comment-item">
                <div class="comment-header">
                  <span class="comment-author">{{ c.author }}</span>
                  <span class="comment-date">{{ formatDateTime(c.created_at) }}</span>
                </div>
                <p class="comment-text">{{ c.comment }}</p>
              </div>
            </div>
          </div>

          <!-- Action actions -->
          <div class="modal-actions" style="margin-top: 20px; justify-content: flex-end; display: flex;">
            <button class="btn-secondary" @click="closeProjectCommentModal">Close</button>
          </div>
        </div>
      </div>
    </div>

    <!-- ====== PROJECT DETAIL MODAL ====== -->
    <div v-if="showDetailModal && viewingProject" class="modal-overlay" @click.self="closeDetailModal">
      <div class="modal-card detail-card">
        <div class="modal-header">
          <h2>Project Details</h2>
          <button class="modal-close" @click="closeDetailModal">✕</button>
        </div>
        <div class="modal-body">
          <div class="detail-hero-section">
            <div class="detail-title-row">
              <h3>{{ viewingProject.raw.project_name }}</h3>
              <span :class="['pill-status', getProjectStatusClass(viewingProject.status)]">{{ viewingProject.status }}</span>
            </div>
            <p class="detail-client">Client: <strong>{{ viewingProject.raw.client_name }}</strong></p>
          </div>

          <div class="detail-section">
            <div class="detail-info-grid">
              <div class="detail-item" style="grid-column: span 2;">
                <span class="detail-label">Description</span>
                <p class="detail-value">{{ viewingProject.raw.description || 'No description provided' }}</p>
              </div>
              <div class="detail-item" v-if="viewingProject.raw.manager_lead_name">
                <span class="detail-label">Creative Lead</span>
                <span class="detail-value">{{ viewingProject.raw.manager_lead_name }}</span>
              </div>
              <div class="detail-item" v-if="viewingProject.raw.designer_name">
                <span class="detail-label">Designer</span>
                <span class="detail-value">{{ viewingProject.raw.designer_name }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Start Date</span>
                <span class="detail-value">{{ formatDateFull(viewingProject.raw.start_date) }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Created</span>
                <span class="detail-value">{{ formatDateFull(viewingProject.raw.created_at) }}</span>
              </div>
              <div class="detail-item" v-if="viewingProject.raw.updated_at">
                <span class="detail-label">Updated</span>
                <span class="detail-value">{{ formatDateFull(viewingProject.raw.updated_at) }}</span>
              </div>
            </div>
          </div>

          <!-- Project Files -->
          <div v-if="viewingProject.raw.projects_file" class="detail-section">
            <span class="detail-label">Project Files</span>
            <div class="detail-files">
              <div v-for="(fileUrl, idx) in (() => {
                try {
                  const parsed = JSON.parse(viewingProject.raw.projects_file)
                  return Array.isArray(parsed) ? parsed : [viewingProject.raw.projects_file]
                } catch { return [viewingProject.raw.projects_file] }
              })()" :key="idx" class="file-row">
                <a :href="fileUrl" target="_blank" class="file-link">{{ fileUrl.split('/').pop() || fileUrl }}</a>
              </div>
            </div>
          </div>

          <!-- Assets -->
          <div class="detail-section">
            <span class="detail-label">Assets ({{ projectAssets.length }})</span>
            <div v-if="projectAssetsLoading" class="assets-placeholder">Loading assets...</div>
            <div v-else-if="projectAssets.length === 0" class="assets-placeholder">No assets in this project yet.</div>
              <div v-else class="assets-list">
              <div v-for="asset in projectAssets" :key="asset.asset_id" class="asset-row" @click="router.push({ name: 'service-asset-detail', params: { assetId: asset.asset_id } })">
                <span class="asset-icon">{{ getFileIcon(asset.file_name) }}</span>
                <div class="asset-info">
                  <span class="asset-name">{{ asset.asset_name }}</span>
                  <span class="asset-sub">{{ asset.file_name || 'No file' }} · v{{ asset.current_version }} · {{ asset.author }}</span>
                </div>
                <span class="pill-badge" :class="getAssetStatusClass(asset.status)">{{ formatAssetStatusLabel(asset.status) }}</span>
              </div>
            </div>
          </div>

          <div class="detail-actions">
            <button v-if="!viewingProject.clientApproved" class="btn-primary btn-approve-proj" @click="approveProject(viewingProject)">Mark as Signed-Off</button>
            <span v-else class="client-approved-badge-detail">✓ Signed-Off</span>
            <button class="btn-primary btn-sm" @click="exportProjectReport(viewingProject)">Print Report</button>
            <button class="btn-secondary" @click="closeDetailModal">Close</button>
          </div>
        </div>
      </div>
    </div>
  </DashboardLayout>
</template>

<style scoped>
.approval-container {
  padding: 32px 40px;
  background-color: #fafbfc;
  min-height: 100vh;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

.page-header-box {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
}

.main-title {
  font-size: 24px;
  font-weight: 700;
  color: #111827;
  margin: 0;
}

.sub-title {
  font-size: 13px;
  color: #64748b;
  margin: 4px 0 0;
}

.header-actions {
  display: flex;
  gap: 10px;
}

.btn-primary {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background-color: #0152cc;
  color: white;
  border: none;
  padding: 10px 18px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

.btn-primary:hover { background-color: #0043aa; }

.btn-secondary {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: white;
  border: 1px solid #e2e8f0;
  padding: 10px 18px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  color: #475569;
  cursor: pointer;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

.btn-secondary:hover { background: #f8fafc; }

.btn-link {
  background: transparent;
  border: none;
  color: #0152cc;
  padding: 10px 18px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

.btn-sm {
  padding: 8px 14px;
  font-size: 12px;
}

.btn-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  padding: 0;
  background: white;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  color: #475569;
  cursor: pointer;
  transition: all 0.15s;
  flex: 0 0 auto !important;
}

.btn-icon:hover {
  background: #f8fafc;
  color: #0152cc;
  border-color: #0152cc;
}

/* Toolbar */
.toolbar-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 16px;
  margin-bottom: 24px;
  flex-wrap: wrap;
}

.search-wrapper {
  position: relative;
  flex: 1;
  max-width: 360px;
}

.search-icon {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: #9ca3af;
}

.search-input {
  width: 100%;
  padding: 10px 12px 10px 38px;
  border-radius: 8px;
  border: 1px solid #e5e7eb;
  font-size: 13px;
  outline: none;
  box-sizing: border-box;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

.search-input:focus {
  border-color: #0152cc;
}

.filter-select {
  display: flex;
  align-items: center;
  gap: 8px;
}

.filter-select label {
  font-size: 12px;
  font-weight: 600;
  color: #475569;
  white-space: nowrap;
}

.filter-select select {
  padding: 10px 12px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  font-size: 13px;
  color: #0f172a;
  background: white;
  outline: none;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  cursor: pointer;
}

.loading-state {
  text-align: center;
  padding: 60px;
  color: #64748b;
  font-size: 14px;
}

/* Project Grid */
.projects-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 20px;
}

@media (max-width: 1100px) {
  .projects-grid { grid-template-columns: repeat(2, 1fr); }
}

@media (max-width: 750px) {
  .projects-grid { grid-template-columns: 1fr; }
}

.project-card {
  background: white;
  border: 1px solid #edf0f4;
  border-radius: 14px;
  padding: 24px;
  display: flex;
  flex-direction: column;
  box-shadow: 0 1px 3px rgba(0,0,0,0.01);
}

.card-top-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.chip-label {
  display: inline-flex;
  padding: 4px 10px;
  border-radius: 12px;
  background: #eff6ff;
  color: #0152cc;
  font-size: 11px;
  font-weight: 600;
}

.pill-status {
  font-size: 11px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 12px;
}

.pill-status.completed {
  background-color: #f0fdf4;
  color: #10b981;
}

.pill-status.pending {
  background-color: #fef3c7;
  color: #b45309;
}

.pill-status.progress {
  background-color: #eff6ff;
  color: #3b82f6;
}

.card-title {
  font-size: 16px;
  font-weight: 700;
  color: #0f172a;
  margin: 0 0 4px;
}

.card-client {
  font-size: 13px;
  color: #64748b;
  margin: 0 0 16px;
}

.card-progress {
  margin-bottom: 16px;
}

.progress-header {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  font-weight: 500;
  color: #94a3b8;
  margin-bottom: 6px;
}

.progress-track {
  width: 100%;
  height: 6px;
  background-color: #f1f5f9;
  border-radius: 3px;
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: #10b981;
  border-radius: 3px;
}

.card-meta {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin-bottom: 16px;
}

.meta-label {
  display: block;
  font-size: 11px;
  color: #94a3b8;
  text-transform: uppercase;
  font-weight: 600;
  margin-bottom: 2px;
}

.meta-value {
  font-size: 13px;
  font-weight: 600;
  color: #334155;
}

.card-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-top: auto;
}

.card-actions .btn-sm {
  flex: 1;
}

.card-actions .btn-link.btn-sm {
  flex: 0 0 auto;
}

/* ===== MODAL ===== */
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
  width: 520px;
  max-width: 90vw;
  max-height: 85vh;
  overflow-y: auto;
  box-shadow: 0 25px 50px rgba(0,0,0,0.15);
  animation: slideUp 0.25s ease;
}

.detail-card {
  width: 620px;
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

.modal-body {
  padding: 24px;
}

/* Modal comments section */
.modal-comments-section {
  margin-bottom: 20px;
  padding-bottom: 16px;
  border-bottom: 1px solid #f1f5f9;
  max-height: 300px;
  overflow-y: auto;
}

.modal-comment-form {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.modal-comment-form label {
  font-size: 12px;
  font-weight: 600;
  color: #475569;
}

.comment-textarea {
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 10px 12px;
  font-size: 13px;
  outline: none;
  font-family: inherit;
  resize: vertical;
  min-height: 70px;
}

.comment-textarea:focus { border-color: #0152cc; }

.comments-list { display: flex; flex-direction: column; gap: 10px; }

.comment-item {
  padding: 10px 12px;
  background: #f8fafc;
  border: 1px solid #f1f5f9;
  border-radius: 8px;
}

.comment-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}

.comment-author {
  font-size: 12px;
  font-weight: 600;
  color: #334155;
}

.comment-date {
  font-size: 10px;
  color: #94a3b8;
}

.comment-text {
  margin: 0;
  font-size: 12px;
  color: #475569;
  line-height: 1.5;
  white-space: pre-wrap;
}

.loading-text, .empty-text {
  font-size: 13px;
  color: #94a3b8;
  text-align: center;
  padding: 20px;
}

.required { color: #ef4444; }

/* Detail sections */
.detail-hero-section {
  margin-bottom: 20px;
  padding-bottom: 16px;
  border-bottom: 1px solid #f1f5f9;
}

.detail-title-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 8px;
}

.detail-title-row h3 {
  font-size: 20px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}

.detail-client {
  font-size: 14px;
  color: #64748b;
  margin: 0;
}

.detail-section {
  margin-bottom: 20px;
  padding-bottom: 16px;
  border-bottom: 1px solid #f1f5f9;
}

.detail-section:last-of-type {
  border-bottom: none;
  margin-bottom: 0;
  padding-bottom: 0;
}

.detail-section .detail-label {
  margin-bottom: 8px;
  display: block;
}

.detail-info-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.detail-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.detail-label {
  font-size: 11px;
  font-weight: 600;
  color: #9ca3af;
  text-transform: uppercase;
  letter-spacing: 0.3px;
}

.detail-value {
  font-size: 14px;
  color: #334155;
  margin: 0;
}

/* Files */
.detail-files {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.file-row {
  padding: 8px 12px;
  background: #f8fafc;
  border: 1px solid #f1f5f9;
  border-radius: 8px;
}

.file-link {
  font-size: 13px;
  color: #0152cc;
  font-weight: 500;
  text-decoration: none;
  word-break: break-all;
}

.file-link:hover { text-decoration: underline; }

/* Assets */
.assets-placeholder {
  font-size: 13px;
  color: #94a3b8;
  padding: 16px;
  text-align: center;
}

.assets-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.asset-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  background: #f8fafc;
  border-radius: 8px;
  cursor: pointer;
  transition: background 0.15s;
}
.asset-row:hover {
  background: #eef2f6;
}

.asset-icon {
  font-size: 20px;
  flex-shrink: 0;
}

.asset-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.asset-name {
  font-size: 13px;
  font-weight: 600;
  color: #334155;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.asset-sub {
  font-size: 11px;
  color: #94a3b8;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pill-badge {
  flex-shrink: 0;
  padding: 4px 10px;
  border-radius: 12px;
  font-size: 11px;
  font-weight: 600;
}

.pill-badge.approved { background: #f0fdf4; color: #10b981; }
.pill-badge.pending { background: #eff6ff; color: #3b82f6; }
.pill-badge.revision { background: #fef2f2; color: #ef4444; }
.pill-badge.draft { background: #f1f5f9; color: #6b7280; }

.detail-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding-top: 16px;
  border-top: 1px solid #f1f5f9;
  margin-top: 16px;
}

.btn-approve-proj {
  background-color: #10b981 !important;
  border-color: #10b981 !important;
  color: white !important;
}

.btn-approve-proj:hover {
  background-color: #059669 !important;
  border-color: #059669 !important;
}

.client-approved-badge {
  font-size: 12px;
  font-weight: 700;
  color: #059669;
  align-self: center;
  padding: 4px 8px;
}

.client-approved-badge-detail {
  font-size: 14px;
  font-weight: 700;
  color: #059669;
  margin-right: auto;
  align-self: center;
}

.clickable-card {
  cursor: pointer;
  transition: transform 0.22s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.22s ease-in-out;
}

.clickable-card:hover {
  transform: translateY(-4px);
  box-shadow: 0 12px 24px -8px rgba(15, 98, 254, 0.12), 0 4px 12px rgba(0, 0, 0, 0.04);
}
</style>