<script setup>
import { ref, computed, onMounted } from 'vue'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { supabase } from '../../lib/supabase'

const projects = ref([])
const searchQuery = ref('')
const loading = ref(false)
const usersList = ref([])

// Modal states
const showCreateModal = ref(false)
const showEditModal = ref(false)
const showDetailModal = ref(false)
const editingProject = ref(null)
const viewingProject = ref(null)
const projectFile = ref(null)
const projectFilePreview = ref(null)
const editProjectFile = ref(null)
const editProjectFilePreview = ref(null)

const statsCards = [
  { label: 'Active Projects', value: '24', icon: 'active' },
  { label: 'Awaiting Review', value: '08', icon: 'review' },
  { label: 'Approved Today', value: '12', icon: 'approved' },
  { label: 'Overdue Tasks', value: '03', icon: 'overdue' }
]

const newProject = ref({
  project_name: '',
  client_name: '',
  description: '',
  manager_lead_name: '',
  designer_name: '',
  status: 'Planning',
  start_date: '',
  end_date: '',
})

const editForm = ref({
  project_name: '',
  client_name: '',
  description: '',
  manager_lead_name: '',
  designer_name: '',
  status: 'Planning',
  start_date: '',
  end_date: '',
})

// Filter
const filteredProjects = computed(() => {
  if (!searchQuery.value.trim()) return projects.value
  const q = searchQuery.value.toLowerCase()
  return projects.value.filter(p =>
    p.name.toLowerCase().includes(q) ||
    p.client.toLowerCase().includes(q) ||
    p.status.toLowerCase().includes(q)
  )
})

async function fetchUsers() {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('name, email, role, user_id')
      .order('name', { ascending: true })
    if (error) throw error
    usersList.value = data || []
  } catch (err) {
    console.error('fetchUsers error', err)
  }
}

async function fetchProjects() {
  loading.value = true
  try {
    const { data, error } = await supabase
      .from('projects')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) throw error
    projects.value = (data || []).map(p => ({
      id: p.project_id || p.id,
      project_id: p.project_id,
      name: p.project_name || '',
      client: p.client_name || '',
      description: p.description || '',
      status: p.status || 'Planning',
      statusClass: getStatusClass(p.status),
      dueDate: p.end_date ? formatDate(p.end_date) : 'No Due Date',
      startDate: p.start_date || null,
      endDate: p.end_date || null,
      progress: 0,
      barColor: getStatusColor(p.status),
      manager: p.manager_lead_name || 'Unassigned',
      designer: p.designer_name || '',
      project_url: p.project_url || null,
      teamCount: 1,
      raw: p,
    }))
  } catch (err) {
    console.error('fetchProjects error', err)
  } finally {
    loading.value = false
  }
}

function getStatusClass(status) {
  const map = {
    'Planning': 'planning',
    'In Progress': 'progress',
    'Review Required': 'review',
    'Urgent Attention': 'urgent',
    'Completed': 'completed',
    'On Hold': 'planning',
  }
  return map[status] || 'planning'
}

function getStatusColor(status) {
  const map = {
    'Planning': '#475569',
    'In Progress': '#0152cc',
    'Review Required': '#854d0e',
    'Urgent Attention': '#ef4444',
    'Completed': '#10b981',
    'On Hold': '#64748b',
  }
  return map[status] || '#475569'
}

function formatDate(dateStr) {
  if (!dateStr) return 'No Due Date'
  const d = new Date(dateStr)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function formatDateFull(dateStr) {
  if (!dateStr) return 'N/A'
  return new Date(dateStr).toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric'
  })
}

function isImage(url) {
  return url && /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(url)
}

function isVideo(url) {
  return url && /\.(mp4|webm|ogg|mov|avi)$/i.test(url)
}

function isFile(url) {
  return url && !isImage(url) && !isVideo(url)
}

function getFileName(url) {
  if (!url) return ''
  return url.split('/').pop()
}

function openFileInNewTab(url) {
  window.open(url, '_blank')
}

// === FILE UPLOAD ===
async function uploadProjectFile(file, projectId) {
  if (!file) return null
  try {
    const ext = file.name.split('.').pop()
    const filename = `project-${projectId}/${Date.now()}-${file.name}`
    const { data, error } = await supabase.storage
      .from('projects')
      .upload(filename, file, {
        contentType: file.type || 'application/octet-stream',
        upsert: true,
      })
    if (error) throw error
    const { data: urlData } = supabase.storage
      .from('projects')
      .getPublicUrl(data.path)
    return urlData.publicUrl || null
  } catch (err) {
    console.error('upload error', err)
    return null
  }
}

function handleProjectFileChange(e) {
  const f = e.target.files && e.target.files[0]
  if (!f) return
  projectFile.value = f
  if (f.type.startsWith('image/')) {
    projectFilePreview.value = URL.createObjectURL(f)
  } else {
    projectFilePreview.value = null
  }
}

function handleEditProjectFileChange(e) {
  const f = e.target.files && e.target.files[0]
  if (!f) return
  editProjectFile.value = f
  if (f.type.startsWith('image/')) {
    editProjectFilePreview.value = URL.createObjectURL(f)
  } else {
    editProjectFilePreview.value = null
  }
}

// === CREATE ===
function openCreateModal() {
  newProject.value = {
    project_name: '', client_name: '', description: '',
    manager_lead_name: '', designer_name: '',
    status: 'Planning', start_date: '', end_date: '',
  }
  projectFile.value = null
  projectFilePreview.value = null
  showCreateModal.value = true
}

async function createProject() {
  if (!newProject.value.project_name.trim()) return
  loading.value = true
  try {
    const payload = {
      project_name: newProject.value.project_name,
      client_name: newProject.value.client_name || 'Internal Client',
      description: newProject.value.description || null,
      manager_lead_name: newProject.value.manager_lead_name || null,
      designer_name: newProject.value.designer_name || null,
      status: newProject.value.status || 'Planning',
      start_date: newProject.value.start_date || null,
      end_date: newProject.value.end_date || null,
    }
    const { data: inserted, error } = await supabase
      .from('projects')
      .insert(payload)
      .select()
      .single()
    if (error) throw error

    // Upload file if selected
    const projectId = inserted.project_id
    if (projectFile.value) {
      const url = await uploadProjectFile(projectFile.value, projectId)
      if (url) {
        await supabase.from('projects').update({ project_url: url }).eq('project_id', projectId)
      }
    }

    showCreateModal.value = false
    await fetchProjects()
  } catch (err) {
    console.error('createProject error', err)
    alert('Failed to create project: ' + (err.message || err))
  } finally {
    loading.value = false
  }
}

// === VIEW DETAILS ===
function openDetailModal(proj) {
  viewingProject.value = proj
  showDetailModal.value = true
}

// === EDIT ===
function openEditModal(proj) {
  editingProject.value = proj
  editForm.value = {
    project_name: proj.name,
    client_name: proj.client,
    description: proj.description || '',
    manager_lead_name: proj.manager === 'Unassigned' ? '' : proj.manager,
    designer_name: proj.designer || '',
    status: proj.status,
    start_date: proj.startDate || '',
    end_date: proj.endDate || '',
  }
  editProjectFile.value = null
  editProjectFilePreview.value = proj.project_url
  showEditModal.value = true
}

async function updateProject() {
  if (!editingProject.value) return
  loading.value = true
  try {
    const projectId = editingProject.value.project_id || editingProject.value.id
    const payload = {
      project_name: editForm.value.project_name,
      client_name: editForm.value.client_name,
      description: editForm.value.description || null,
      manager_lead_name: editForm.value.manager_lead_name || null,
      designer_name: editForm.value.designer_name || null,
      status: editForm.value.status,
      start_date: editForm.value.start_date || null,
      end_date: editForm.value.end_date || null,
    }

    // Upload new file if selected
    if (editProjectFile.value) {
      const url = await uploadProjectFile(editProjectFile.value, projectId)
      if (url) payload.project_url = url
    }

    const { error } = await supabase.from('projects').update(payload).eq('project_id', projectId)
    if (error) throw error
    showEditModal.value = false
    editingProject.value = null
    await fetchProjects()
  } catch (err) {
    console.error('updateProject error', err)
    alert('Failed to update project: ' + (err.message || err))
  } finally {
    loading.value = false
  }
}

// === DELETE ===
async function deleteProject(proj) {
  const ok = confirm(`Delete project "${proj.name}"? This cannot be undone.`)
  if (!ok) return
  loading.value = true
  try {
    const projectId = proj.project_id || proj.id
    const { error } = await supabase.from('projects').delete().eq('project_id', projectId)
    if (error) throw error
    await fetchProjects()
  } catch (err) {
    console.error('deleteProject error', err)
    alert('Failed to delete project: ' + (err.message || err))
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  fetchProjects()
  fetchUsers()
})
</script>

<template>
  <DashboardLayout>
    <div class="project-management-container">
      
      <!-- Header -->
      <div class="page-header-box">
        <div>
          <h1 class="main-title">Project Management</h1>
          <p class="sub-title">Track and manage your creative workflows across all active clients.</p>
        </div>
        <button class="btn-create-project" @click="openCreateModal">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <path d="M12 5v14M5 12h14"/>
          </svg>
          Create New Project
        </button>
      </div>

      <!-- Search & Filter -->
      <div class="toolbar-row">
        <div class="search-wrapper">
          <svg viewBox="0 0 24 24" width="16" height="16" class="search-icon">
            <circle cx="11" cy="11" r="8" stroke="#9ca3af" stroke-width="1.5" fill="none"/>
            <path d="M21 21L16.65 16.65" stroke="#9ca3af" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          <input v-model="searchQuery" type="text" placeholder="Search projects, clients, or status..." class="search-input" />
        </div>
      </div>

      <!-- Metrics -->
      <div class="metrics-grid">
        <div v-for="card in statsCards" :key="card.label" class="metric-card">
          <div class="metric-icon-wrap" :class="card.icon">
            <span v-if="card.icon === 'active'">📁</span>
            <span v-if="card.icon === 'review'">⏳</span>
            <span v-if="card.icon === 'approved'">✓</span>
            <span v-if="card.icon === 'overdue'">⚠️</span>
          </div>
          <div class="metric-info">
            <span class="metric-label-text">{{ card.label }}</span>
            <div class="metric-value-num">{{ card.value }}</div>
          </div>
        </div>
      </div>

      <!-- Loading -->
      <div v-if="loading && projects.length === 0" class="loading-state">
        <p>Loading projects...</p>
      </div>

      <!-- Project Grid -->
      <div v-else class="projects-masonry-grid">
        
        <div v-for="proj in filteredProjects" :key="proj.id" class="project-board-card">
          <div class="card-top-row">
            <span class="pill-badge-status" :class="proj.statusClass">{{ proj.status }}</span>
            <div class="card-actions-top">
              <button class="icon-btn view-btn" title="View Details" @click="openDetailModal(proj)">
                <svg viewBox="0 0 24 24" width="15" height="15"><path d="M1 12S4 4 12 4S23 12 23 12S20 20 12 20S1 12 1 12Z" stroke="currentColor" stroke-width="1.5" fill="none"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.5" fill="none"/></svg>
              </button>
              <button class="icon-btn edit-btn" title="Edit" @click="openEditModal(proj)">
                <svg viewBox="0 0 24 24" width="15" height="15"><path d="M11 4H4C3.46957 4 2.96086 4.21071 2.58579 4.58579C2.21071 4.96086 2 5.46957 2 6V20C2 20.5304 2.21071 21.0391 2.58579 21.4142C2.96086 21.7893 3.46957 22 4 22H18C18.5304 22 19.0391 21.7893 19.4142 21.4142C19.7893 21.0391 20 20.5304 20 20V13" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M18.5 2.5C18.8978 2.10217 19.4374 1.87868 20 1.87868C20.5626 1.87868 21.1022 2.10217 21.5 2.5C21.8978 2.89782 22.1213 3.43739 22.1213 4C22.1213 4.56261 21.8978 5.10217 21.5 5.5L12 15L8 16L9 12L18.5 2.5Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>
              </button>
              <button class="icon-btn delete-btn" title="Delete" @click="deleteProject(proj)">
                <svg viewBox="0 0 24 24" width="15" height="15"><path d="M3 6H21" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M19 6V20C19 21 18 22 17 22H7C6 22 5 21 5 20V6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M8 6V4C8 3 9 2 10 2H14C15 2 16 3 16 4V6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>
              </button>
            </div>
          </div>

          <h3 class="card-project-title">{{ proj.name }}</h3>
          <p class="card-client-desc">Client: {{ proj.client }}</p>
          <p v-if="proj.description" class="card-description">{{ proj.description }}</p>

          <div class="card-meta-mid-row">
            <div class="meta-chip">
              <span class="meta-label">Manager</span>
              <span class="meta-value">{{ proj.manager }}</span>
            </div>
            <div class="meta-chip right">
              <span class="meta-label">Due Date</span>
              <span class="meta-value" :class="{ 'text-danger': proj.statusClass === 'urgent' }">{{ proj.dueDate }}</span>
            </div>
          </div>

          <div class="progress-section-container">
            <div class="progress-header-labels">
              <span>Project Progress</span>
              <span>{{ proj.progress }}%</span>
            </div>
            <div class="progress-track-line">
              <div class="progress-fill-line" :style="{ width: proj.progress + '%', backgroundColor: proj.barColor }"></div>
            </div>
          </div>
        </div>

        <!-- Add placeholder -->
        <div class="project-board-card create-placeholder-box" @click="openCreateModal">
          <div class="dashed-inner-wrap">
            <div class="plus-circle-icon">+</div>
            <h3 class="placeholder-title-heading">Start New Project</h3>
            <p class="placeholder-subtext-heading">Initialize a fresh workflow for a new client.</p>
          </div>
        </div>

      </div>

      <!-- ====== CREATE MODAL ====== -->
      <div v-if="showCreateModal" class="modal-overlay" @click.self="showCreateModal = false">
        <div class="modal-card">
          <div class="modal-header">
            <h2>Create New Project</h2>
            <button class="modal-close" @click="showCreateModal = false">✕</button>
          </div>
          <form @submit.prevent="createProject" class="modal-body-form">
            <div class="form-row">
              <div class="form-group">
                <label>Project Name <span class="req">*</span></label>
                <input v-model="newProject.project_name" type="text" placeholder="e.g., Q1 Rebrand Campaign" required />
              </div>
              <div class="form-group">
                <label>Client Name <span class="req">*</span></label>
                <input v-model="newProject.client_name" type="text" placeholder="e.g., Zenith Electronics" required />
              </div>
            </div>
            <div class="form-group">
              <label>Description</label>
              <textarea v-model="newProject.description" placeholder="Brief description..." rows="2"></textarea>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label>Status</label>
                <select v-model="newProject.status">
                  <option value="Planning">Planning</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Review Required">Review Required</option>
                  <option value="Urgent Attention">Urgent Attention</option>
                  <option value="Completed">Completed</option>
                  <option value="On Hold">On Hold</option>
                </select>
              </div>
              <div class="form-group">
                <label>Manager Lead</label>
                <select v-model="newProject.manager_lead_name">
                  <option value="">-- Select --</option>
                  <option v-for="u in usersList" :key="u.user_id" :value="u.name">{{ u.name }}</option>
                </select>
              </div>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label>Start Date</label>
                <input v-model="newProject.start_date" type="date" />
              </div>
              <div class="form-group">
                <label>End Date</label>
                <input v-model="newProject.end_date" type="date" />
              </div>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label>Assign Designer</label>
                <select v-model="newProject.designer_name">
                  <option value="">-- Select --</option>
                  <option v-for="u in usersList" :key="u.user_id" :value="u.name">{{ u.name }}</option>
                </select>
              </div>
              <div class="form-group">
                <label>Project File (Image/Video/Doc)</label>
                <div class="file-upload-wrapper">
                  <input type="file" accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.zip" @change="handleProjectFileChange" class="file-input" id="createFile" />
                  <label for="createFile" class="file-upload-label">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 15V19C21 20.1 20.1 21 19 21H5C3.9 21 3 20.1 3 19V15"/><path d="M17 8L12 3L7 8"/><path d="M12 3V15"/></svg>
                    {{ projectFile ? projectFile.name : 'Choose file' }}
                  </label>
                  <span v-if="projectFilePreview" class="file-preview-badge">📷 Image selected</span>
                </div>
              </div>
            </div>
            <div class="modal-actions">
              <button type="button" class="btn-cancel" @click="showCreateModal = false">Cancel</button>
              <button type="submit" class="btn-primary" :disabled="loading">{{ loading ? 'Creating...' : 'Create Project' }}</button>
            </div>
          </form>
        </div>
      </div>

      <!-- ====== VIEW DETAIL MODAL ====== -->
      <div v-if="showDetailModal && viewingProject" class="modal-overlay" @click.self="showDetailModal = false">
        <div class="modal-card detail-card">
          <div class="modal-header">
            <h2>Project Details</h2>
            <button class="modal-close" @click="showDetailModal = false">✕</button>
          </div>
          <div class="detail-body">
            <div class="detail-hero">
              <div class="detail-title-row">
                <h3>{{ viewingProject.name }}</h3>
                <span class="pill-badge-status" :class="viewingProject.statusClass">{{ viewingProject.status }}</span>
              </div>
              <p class="detail-client">Client: <strong>{{ viewingProject.client }}</strong></p>
            </div>

            <!-- Project File Display -->
            <div v-if="viewingProject.project_url" class="detail-file-section">
              <span class="detail-label">Project File</span>
              <div v-if="isImage(viewingProject.project_url)" class="file-preview-image">
                <img :src="viewingProject.project_url" alt="Project file" @click="openFileInNewTab(viewingProject.project_url)" style="cursor:pointer" />
              </div>
              <div v-else-if="isVideo(viewingProject.project_url)" class="file-preview-video">
                <video :src="viewingProject.project_url" controls style="width:100%;max-height:300px;border-radius:8px;"></video>
              </div>
              <div v-else class="file-preview-doc">
                <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#64748b" stroke-width="1.5"><path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z"/><path d="M14 2V8H20"/></svg>
                <a :href="viewingProject.project_url" target="_blank" class="file-link">{{ getFileName(viewingProject.project_url) }}</a>
              </div>
            </div>

            <div class="detail-grid">
              <div class="detail-item">
                <span class="detail-label">Description</span>
                <p class="detail-value">{{ viewingProject.description || 'No description provided' }}</p>
              </div>
              <div class="detail-item">
                <span class="detail-label">Manager Lead</span>
                <span class="detail-value">{{ viewingProject.manager }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Designer</span>
                <span class="detail-value">{{ viewingProject.designer || 'Not assigned' }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Start Date</span>
                <span class="detail-value">{{ formatDateFull(viewingProject.startDate) }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">End Date</span>
                <span class="detail-value">{{ formatDateFull(viewingProject.endDate) }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Created</span>
                <span class="detail-value">{{ formatDateFull(viewingProject.raw?.created_at) }}</span>
              </div>
            </div>
            <div class="detail-actions">
              <button class="btn-secondary" @click="showDetailModal = false">Close</button>
              <button class="btn-primary" @click="showDetailModal = false; openEditModal(viewingProject)">Edit Project</button>
            </div>
          </div>
        </div>
      </div>

      <!-- ====== EDIT MODAL ====== -->
      <div v-if="showEditModal && editingProject" class="modal-overlay" @click.self="showEditModal = false">
        <div class="modal-card">
          <div class="modal-header">
            <h2>Edit Project</h2>
            <button class="modal-close" @click="showEditModal = false">✕</button>
          </div>
          <form @submit.prevent="updateProject" class="modal-body-form">
            <div class="form-row">
              <div class="form-group">
                <label>Project Name <span class="req">*</span></label>
                <input v-model="editForm.project_name" type="text" required />
              </div>
              <div class="form-group">
                <label>Client Name <span class="req">*</span></label>
                <input v-model="editForm.client_name" type="text" required />
              </div>
            </div>
            <div class="form-group">
              <label>Description</label>
              <textarea v-model="editForm.description" placeholder="Brief description..." rows="2"></textarea>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label>Status</label>
                <select v-model="editForm.status">
                  <option value="Planning">Planning</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Review Required">Review Required</option>
                  <option value="Urgent Attention">Urgent Attention</option>
                  <option value="Completed">Completed</option>
                  <option value="On Hold">On Hold</option>
                </select>
              </div>
              <div class="form-group">
                <label>Manager Lead</label>
                <select v-model="editForm.manager_lead_name">
                  <option value="">-- Select --</option>
                  <option v-for="u in usersList" :key="u.user_id" :value="u.name">{{ u.name }}</option>
                </select>
              </div>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label>Start Date</label>
                <input v-model="editForm.start_date" type="date" />
              </div>
              <div class="form-group">
                <label>End Date</label>
                <input v-model="editForm.end_date" type="date" />
              </div>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label>Assign Designer</label>
                <select v-model="editForm.designer_name">
                  <option value="">-- Select --</option>
                  <option v-for="u in usersList" :key="u.user_id" :value="u.name">{{ u.name }}</option>
                </select>
              </div>
              <div class="form-group">
                <label>Project File (Image/Video/Doc)</label>
                <div class="file-upload-wrapper">
                  <input type="file" accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.zip" @change="handleEditProjectFileChange" class="file-input" id="editFile" />
                  <label for="editFile" class="file-upload-label">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 15V19C21 20.1 20.1 21 19 21H5C3.9 21 3 20.1 3 19V15"/><path d="M17 8L12 3L7 8"/><path d="M12 3V15"/></svg>
                    {{ editProjectFile ? editProjectFile.name : 'Change file' }}
                  </label>
                  <span v-if="editProjectFilePreview" class="file-preview-badge">📎 Current file exists</span>
                </div>
              </div>
            </div>
            <div class="modal-actions">
              <button type="button" class="btn-cancel" @click="showEditModal = false">Cancel</button>
              <button type="submit" class="btn-primary" :disabled="loading">{{ loading ? 'Saving...' : 'Save Changes' }}</button>
            </div>
          </form>
        </div>
      </div>

    </div>
  </DashboardLayout>
</template>

<style scoped>
.project-management-container {
  padding: 32px 40px;
  background-color: #fafbfc;
  min-height: 100vh;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

.page-header-box {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
}
.main-title { font-size: 24px; font-weight: 700; color: #111827; margin: 0; }
.sub-title { font-size: 13px; color: #64748b; margin: 4px 0 0; }
.btn-create-project {
  display: inline-flex; align-items: center; gap: 8px;
  background-color: #0152cc; color: white;
  border: none; padding: 10px 18px; border-radius: 8px;
  font-size: 13px; font-weight: 600; cursor: pointer;
}
.btn-create-project:hover { background-color: #0043aa; }

/* Toolbar */
.toolbar-row { margin-bottom: 24px; }
.search-wrapper { position: relative; width: 100%; max-width: 400px; }
.search-icon { position: absolute; left: 12px; top: 50%; transform: translateY(-50%); color: #9ca3af; }
.search-input {
  width: 100%; padding: 10px 12px 10px 38px; border-radius: 8px;
  border: 1px solid #e5e7eb; font-size: 13px; outline: none; box-sizing: border-box;
}

/* Metrics */
.metrics-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 24px; }
.metric-card {
  background: white; border: 1px solid #edf0f4; border-radius: 12px;
  padding: 16px 20px; display: flex; align-items: center; gap: 16px;
}
.metric-icon-wrap { width: 42px; height: 42px; border-radius: 10px; display: flex; align-items: center; justify-content: center; font-size: 16px; }
.metric-icon-wrap.active { background-color: #eff6ff; color: #0152cc; }
.metric-icon-wrap.review { background-color: #fef9c3; color: #854d0e; }
.metric-icon-wrap.approved { background-color: #f0fdf4; color: #10b981; }
.metric-icon-wrap.overdue { background-color: #fef2f2; color: #ef4444; }
.metric-info { display: flex; flex-direction: column; gap: 2px; }
.metric-label-text { font-size: 12px; color: #64748b; font-weight: 500; }
.metric-value-num { font-size: 22px; font-weight: 700; color: #0f172a; }

.loading-state { text-align: center; padding: 60px; color: #64748b; }

/* Project Grid */
.projects-masonry-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; }
@media (max-width: 1100px) { .projects-masonry-grid { grid-template-columns: repeat(2, 1fr); } }
@media (max-width: 750px) { .projects-masonry-grid { grid-template-columns: 1fr; } }

.project-board-card {
  background: white; border: 1px solid #edf0f4; border-radius: 14px;
  padding: 24px; display: flex; flex-direction: column; box-shadow: 0 1px 3px rgba(0,0,0,0.01);
}

.card-top-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }

.pill-badge-status { font-size: 11px; font-weight: 600; padding: 4px 10px; border-radius: 12px; }
.pill-badge-status.progress { background-color: #eff6ff; color: #0152cc; }
.pill-badge-status.review { background-color: #fef9c3; color: #854d0e; }
.pill-badge-status.planning { background-color: #f1f5f9; color: #475569; }
.pill-badge-status.urgent { background-color: #fef2f2; color: #ef4444; }
.pill-badge-status.completed { background-color: #f0fdf4; color: #10b981; }

.card-actions-top { display: flex; gap: 4px; }
.icon-btn {
  width: 30px; height: 30px; border-radius: 6px; border: none;
  display: flex; align-items: center; justify-content: center;
  cursor: pointer; background: transparent; color: #9ca3af; transition: all 0.15s;
}
.icon-btn:hover { background: #f1f5f9; }
.view-btn:hover { background: #f0fdf4; color: #22c55e; }
.edit-btn:hover { background: #eff6ff; color: #3b82f6; }
.delete-btn:hover { background: #fef2f2; color: #ef4444; }

.card-project-title { font-size: 16px; font-weight: 700; color: #0f172a; margin: 0 0 4px; }
.card-client-desc { font-size: 13px; color: #64748b; margin: 0 0 4px; }
.card-description {
  font-size: 12px; color: #94a3b8; margin: 0 0 16px;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; line-height: 1.4;
}

.card-meta-mid-row { display: flex; justify-content: space-between; margin-bottom: 16px; }
.meta-chip { display: flex; flex-direction: column; gap: 2px; }
.meta-chip.right { align-items: flex-end; }
.meta-label { font-size: 11px; color: #94a3b8; text-transform: uppercase; }
.meta-value { font-size: 12px; font-weight: 600; color: #334155; }
.text-danger { color: #ef4444; }

.progress-section-container { margin-bottom: 0; }
.progress-header-labels { display: flex; justify-content: space-between; font-size: 11px; font-weight: 500; color: #94a3b8; margin-bottom: 6px; }
.progress-track-line { width: 100%; height: 6px; background-color: #f1f5f9; border-radius: 3px; overflow: hidden; }
.progress-fill-line { height: 100%; border-radius: 3px; }

/* Create placeholder */
.create-placeholder-box {
  border: 2px dashed #e2e8f0; background: transparent; cursor: pointer;
  display: flex; align-items: center; justify-content: center; text-align: center; min-height: 250px;
}
.create-placeholder-box:hover { background-color: #f8fafc; border-color: #cbd5e1; }
.dashed-inner-wrap { display: flex; flex-direction: column; align-items: center; padding: 20px; }
.plus-circle-icon {
  width: 36px; height: 36px; border-radius: 50%; background-color: #f1f5f9;
  color: #64748b; display: flex; align-items: center; justify-content: center;
  font-size: 20px; font-weight: 600; margin-bottom: 12px;
}
.placeholder-title-heading { font-size: 15px; font-weight: 700; color: #334155; margin: 0 0 4px; }
.placeholder-subtext-heading { font-size: 12px; color: #94a3b8; margin: 0; max-width: 200px; }

/* ===== MODAL COMMON ===== */
.modal-overlay {
  position: fixed; inset: 0; background: rgba(15, 23, 42, 0.4);
  backdrop-filter: blur(4px); display: flex; align-items: center;
  justify-content: center; z-index: 1000;
}
.modal-card {
  background: white; border-radius: 14px; width: 520px; max-width: 90vw;
  max-height: 85vh; overflow-y: auto; box-shadow: 0 25px 50px rgba(0,0,0,0.15);
  animation: slideUp 0.25s ease;
}
@keyframes slideUp {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}
.detail-card { width: 580px; }

.modal-header {
  display: flex; justify-content: space-between; align-items: center;
  padding: 20px 24px; border-bottom: 1px solid #f1f5f9;
}
.modal-header h2 { font-size: 16px; font-weight: 700; color: #0f172a; margin: 0; }
.modal-close {
  width: 32px; height: 32px; border-radius: 8px; border: none;
  background: #f3f4f6; color: #6b7280; cursor: pointer; font-size: 14px;
  display: flex; align-items: center; justify-content: center;
}
.modal-close:hover { background: #e5e7eb; }

.modal-body-form { padding: 24px; display: flex; flex-direction: column; gap: 16px; }
.form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.form-group { display: flex; flex-direction: column; gap: 6px; }
.form-group label { font-size: 12px; font-weight: 600; color: #475569; }
.req { color: #ef4444; }
.form-group input, .form-group select, .form-group textarea {
  border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 12px;
  font-size: 13px; outline: none; font-family: inherit; width: 100%; box-sizing: border-box;
}
.form-group textarea { resize: vertical; min-height: 50px; }
.form-group input:focus, .form-group select:focus, .form-group textarea:focus { border-color: #0152cc; }

/* File Upload */
.file-upload-wrapper { position: relative; }
.file-input { position: absolute; opacity: 0; width: 0; height: 0; }
.file-upload-label {
  display: flex; align-items: center; gap: 8px;
  padding: 8px 12px; border: 1px dashed #cbd5e1; border-radius: 6px;
  background: #f8fafc; font-size: 12px; color: #64748b; cursor: pointer;
  transition: all 0.15s; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
}
.file-upload-label:hover { border-color: #0152cc; background: #eff6ff; color: #0152cc; }
.file-preview-badge { font-size: 11px; color: #10b981; margin-top: 4px; }

.modal-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 4px; }
.btn-cancel {
  padding: 8px 16px; border-radius: 6px; border: 1px solid #e2e8f0;
  background: white; font-size: 12px; font-weight: 600; color: #64748b; cursor: pointer;
}
.btn-primary {
  padding: 8px 16px; border-radius: 6px; border: none;
  background: #0152cc; font-size: 12px; font-weight: 600; color: white; cursor: pointer;
}
.btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }
.btn-secondary {
  padding: 8px 16px; border-radius: 6px; border: 1px solid #e2e8f0;
  background: white; font-size: 12px; font-weight: 600; color: #475569; cursor: pointer;
}

/* ===== DETAIL MODAL ===== */
.detail-body { padding: 24px; }
.detail-hero { margin-bottom: 20px; padding-bottom: 16px; border-bottom: 1px solid #f1f5f9; }
.detail-title-row { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; }
.detail-title-row h3 { font-size: 20px; font-weight: 700; color: #0f172a; margin: 0; }
.detail-client { font-size: 14px; color: #64748b; margin: 0; }

/* File display in detail */
.detail-file-section { margin-bottom: 20px; padding-bottom: 16px; border-bottom: 1px solid #f1f5f9; }
.file-preview-image img { width: 100%; max-height: 300px; object-fit: cover; border-radius: 8px; margin-top: 8px; }
.file-preview-doc { display: flex; align-items: center; gap: 8px; margin-top: 8px; padding: 12px; background: #f8fafc; border-radius: 8px; }
.file-link { font-size: 13px; color: #0152cc; font-weight: 500; text-decoration: none; }
.file-link:hover { text-decoration: underline; }

.detail-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 24px; }
.detail-item { display: flex; flex-direction: column; gap: 4px; }
.detail-label { font-size: 11px; font-weight: 600; color: #9ca3af; text-transform: uppercase; letter-spacing: 0.3px; }
.detail-value { font-size: 14px; color: #334155; margin: 0; }
.detail-item:first-child { grid-column: span 2; }
.detail-actions { display: flex; justify-content: flex-end; gap: 10px; padding-top: 16px; border-top: 1px solid #f1f5f9; }

@media (max-width: 768px) {
  .project-management-container { padding: 20px; }
  .page-header-box { flex-direction: column; align-items: flex-start; gap: 12px; }
  .metrics-grid { grid-template-columns: 1fr 1fr; }
  .form-row { grid-template-columns: 1fr; }
  .detail-grid { grid-template-columns: 1fr; }
  .detail-item:first-child { grid-column: span 1; }
}
</style>