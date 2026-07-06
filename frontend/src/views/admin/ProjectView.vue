<script setup>
import { ref, computed } from 'vue'
import DashboardLayout from '../../components/DashboardLayout.vue'

// Synchronized mock project data to perfectly mirror your template view state
const projects = ref([
  {
    id: 1,
    name: 'Q4 Global Campaign',
    client: 'Zenith Electronics',
    status: 'In Progress',
    statusClass: 'progress',
    dueDate: 'Oct 24, 2023',
    progress: 65,
    barColor: '#0152cc',
    manager: 'Sarah J.',
    teamCount: 4
  },
  {
    id: 2,
    name: 'Sustainable Rebrand',
    client: 'EcoVerse Textiles',
    status: 'Review Required',
    statusClass: 'review',
    dueDate: 'Oct 18, 2023',
    progress: 92,
    barColor: '#854d0e',
    manager: 'David L.',
    teamCount: 1
  },
  {
    id: 3,
    name: 'Mobile App Launch',
    client: 'Velocity Bank',
    status: 'Planning',
    statusClass: 'planning',
    dueDate: 'Nov 12, 2023',
    progress: 15,
    barColor: '#475569',
    manager: 'Sarah J.',
    teamCount: 2
  },
  {
    id: 4,
    name: 'Social Media Sprint',
    client: 'Aura Beauty',
    status: 'Urgent Attention',
    statusClass: 'urgent',
    dueDate: 'Oct 12, 2023',
    progress: 40,
    barColor: '#ef4444',
    manager: 'Marcus T.',
    teamCount: 1
  },
  {
    id: 5,
    name: 'Annual Impact Report',
    client: 'Oceanic NGO',
    status: 'In Progress',
    statusClass: 'progress',
    dueDate: 'Dec 01, 2023',
    progress: 32,
    barColor: '#0152cc',
    manager: 'David L.',
    teamCount: 2
  }
])

const searchQuery = ref('')
const showCreateModal = ref(false)

const statsCards = [
  { label: 'Active Projects', value: '24', icon: 'active' },
  { label: 'Awaiting Review', value: '08', icon: 'review' },
  { label: 'Approved Today', value: '12', icon: 'approved' },
  { label: 'Overdue Tasks', value: '03', icon: 'overdue' }
]

const newProject = ref({
  name: '',
  client: '',
  dueDate: '',
  status: 'In Progress'
})

function createProject() {
  if (!newProject.value.name.trim()) return
  projects.value.push({
    id: projects.value.length + 1,
    name: newProject.value.name,
    client: newProject.value.client || 'Internal Client',
    status: 'In Progress',
    statusClass: 'progress',
    dueDate: newProject.value.dueDate || 'No Due Date',
    progress: 0,
    barColor: '#0152cc',
    manager: 'Alex Rivera',
    teamCount: 1
  })
  newProject.value = { name: '', client: '', dueDate: '', status: 'In Progress' }
  showCreateModal.value = false
}
</script>

<template>
  <DashboardLayout>
    <div class="project-management-container">
      
      <div class="page-header-box">
        <div>
          <h1 class="main-title">Project Management</h1>
          <p class="sub-title">Track and manage your creative workflows across all active clients.</p>
        </div>
        <button class="btn-create-project" @click="showCreateModal = true">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <path d="M12 5v14M5 12h14"/>
          </svg>
          Create New Project
        </button>
      </div>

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

      <div class="projects-masonry-grid">
        
        <div v-for="proj in projects" :key="proj.id" class="project-board-card">
          <div class="card-top-row">
            <span class="pill-badge-status" :class="proj.statusClass">{{ proj.status }}</span>
            <button class="options-trigger-btn">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/>
              </svg>
            </button>
          </div>

          <h3 class="card-project-title">{{ proj.name }}</h3>
          <p class="card-client-desc">Client: {{ proj.client }}</p>

          <div class="card-meta-mid-row">
            <div class="avatar-stack-mock">
              <span class="stack-dot"></span>
              <span v-if="proj.teamCount > 1" class="stack-dot shadow-move"></span>
              <span v-if="proj.teamCount > 2" class="stack-count">+{{ proj.teamCount - 1 }}</span>
            </div>
            <div class="deadline-block">
              <span class="meta-label">Due Date</span>
              <span class="meta-value" :class="{ 'text-danger': proj.statusClass === 'urgent' }">{{ proj.dueDate }}</span>
            </div>
          </div>

          <div class="progress-section-container">
            <div class="progress-header-labels">
              <span class="lbl-left">Project Progress</span>
              <span class="lbl-right">{{ proj.progress }}%</span>
            </div>
            <div class="progress-track-line">
              <div class="progress-fill-line" :style="{ width: proj.progress + '%', backgroundColor: proj.barColor }"></div>
            </div>
          </div>

          <div class="card-footer-action-bar">
            <span class="manager-signature-text">👤 Manager: <strong>{{ proj.manager }}</strong></span>
            <a href="#" class="view-details-action-link">View Details ↗</a>
          </div>
        </div>

        <div class="project-board-card create-placeholder-box" @click="showCreateModal = true">
          <div class="dashed-inner-wrap">
            <div class="plus-circle-icon">+</div>
            <h3 class="placeholder-title-heading">Start New Project</h3>
            <p class="placeholder-subtext-heading">Initialize a fresh workflow for a new client.</p>
          </div>
        </div>

      </div>

      <div v-if="showCreateModal" class="modal-backdrop-shield" @click.self="showCreateModal = false">
        <div class="modal-window-surface">
          <div class="modal-top-heading-bar">
            <h2>Launch New Project Entry</h2>
            <button class="close-icon-btn" @click="showCreateModal = false">✕</button>
          </div>
          <form @submit.prevent="createProject" class="modal-content-form">
            <div class="input-field-group">
              <label>Project Pipeline Name</label>
              <input v-model="newProject.name" type="text" placeholder="e.g., Q1 Rebrand Campaign" required />
            </div>
            <div class="input-field-group">
              <label>Target Corporate Client Name</label>
              <input v-model="newProject.client" type="text" placeholder="e.g., Zenith Electronics" />
            </div>
            <div class="input-field-group">
              <label>Expected Target Completion Deadline</label>
              <input v-model="newProject.dueDate" type="text" placeholder="e.g., Oct 24, 2023" />
            </div>
            <div class="modal-form-actions-row">
              <button type="button" class="btn-cancel-action" @click="showCreateModal = false">Cancel</button>
              <button type="submit" class="btn-submit-action">Launch Project</button>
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
  margin-bottom: 32px;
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
  margin: 4px 0 0 0;
}

.btn-create-project {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background-color: #0152cc;
  color: #ffffff;
  border: none;
  padding: 10px 18px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.btn-create-project:hover {
  background-color: #0043aa;
}

/* Overview Metrics Rows Row styles styling specifications */
.metrics-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin-bottom: 32px;
}

.metric-card {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  padding: 16px 20px;
  display: flex;
  align-items: center;
  gap: 16px;
}

.metric-icon-wrap {
  width: 42px;
  height: 42px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
}

.metric-icon-wrap.active { background-color: #eff6ff; color: #0152cc; }
.metric-icon-wrap.review { background-color: #fef9c3; color: #854d0e; }
.metric-icon-wrap.approved { background-color: #f0fdf4; color: #10b981; }
.metric-icon-wrap.overdue { background-color: #fef2f2; color: #ef4444; }

.metric-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.metric-label-text {
  font-size: 12px;
  color: #64748b;
  font-weight: 500;
}

.metric-value-num {
  font-size: 22px;
  font-weight: 700;
  color: #0f172a;
}

/* Grid Layout definitions blocks rendering maps mapping */
.projects-masonry-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 20px;
}

@media (max-width: 1100px) {
  .projects-masonry-grid { grid-template-columns: repeat(2, 1fr); }
}
@media (max-width: 750px) {
  .projects-masonry-grid { grid-template-columns: 1fr; }
}

.project-board-card {
  background: #ffffff;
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
  margin-bottom: 16px;
}

.pill-badge-status {
  font-size: 11px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 12px;
}

.pill-badge-status.progress { background-color: #eff6ff; color: #0152cc; }
.pill-badge-status.review { background-color: #fef9c3; color: #854d0e; }
.pill-badge-status.planning { background-color: #f1f5f9; color: #475569; }
.pill-badge-status.urgent { background-color: #fef2f2; color: #ef4444; }

.options-trigger-btn {
  background: transparent;
  border: none;
  color: #94a3b8;
  cursor: pointer;
  padding: 4px;
}

.card-project-title {
  font-size: 16px;
  font-weight: 700;
  color: #0f172a;
  margin: 0 0 6px 0;
}

.card-client-desc {
  font-size: 13px;
  color: #64748b;
  margin: 0 0 20px 0;
}

.card-meta-mid-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}

/* User avatar stacks icons circle metrics configurations layouts */
.avatar-stack-mock {
  display: flex;
  align-items: center;
}

.stack-dot {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background-color: #cbd5e1;
  border: 2px solid #ffffff;
  display: inline-block;
}

.shadow-move {
  margin-left: -8px;
  background-color: #94a3b8;
}

.stack-count {
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
  margin-left: 6px;
}

.deadline-block {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}

.meta-label {
  font-size: 11px;
  color: #94a3b8;
  text-transform: uppercase;
}

.meta-value {
  font-size: 12px;
  font-weight: 600;
  color: #334155;
}

.text-danger {
  color: #ef4444;
}

/* Interactive Progress Horizontal display slider graphics panels lines */
.progress-section-container {
  margin-bottom: 20px;
}

.progress-header-labels {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  font-weight: 500;
  color: #94a3b8;
  margin-bottom: 6px;
}

.progress-track-line {
  width: 100%;
  height: 6px;
  background-color: #f1f5f9;
  border-radius: 3px;
  overflow: hidden;
}

.progress-fill-line {
  height: 100%;
  border-radius: 3px;
  transition: width 0.3s ease;
}

/* Interactive line bar boundaries borders definitions bottom labels */
.card-footer-action-bar {
  border-top: 1px solid #f1f5f9;
  padding-top: 14px;
  margin-top: auto;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.manager-signature-text {
  font-size: 12px;
  color: #64748b;
}

.view-details-action-link {
  font-size: 12px;
  font-weight: 600;
  color: #0152cc;
  text-decoration: none;
}

/* Style layouts block specs for empty creation dashboard items squares */
.create-placeholder-box {
  border: 2px dashed #e2e8f0;
  background: transparent;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  min-height: 250px;
}

.create-placeholder-box:hover {
  background-color: #f8fafc;
  border-color: #cbd5e1;
}

.dashed-inner-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 20px;
}

.plus-circle-icon {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background-color: #f1f5f9;
  color: #64748b;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 20px;
  font-weight: 600;
  margin-bottom: 12px;
}

.placeholder-title-heading {
  font-size: 15px;
  font-weight: 700;
  color: #334155;
  margin: 0 0 4px 0;
}

.placeholder-subtext-heading {
  font-size: 12px;
  color: #94a3b8;
  margin: 0;
  max-width: 200px;
}

/* Modal Form styling properties setups definitions specifications sheets */
.modal-backdrop-shield {
  position: fixed;
  inset: 0;
  background-color: rgba(15, 23, 42, 0.3);
  backdrop-filter: blur(2px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 999;
}

.modal-window-surface {
  background: #ffffff;
  border-radius: 12px;
  width: 440px;
  max-width: 90vw;
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1);
  overflow: hidden;
}

.modal-top-heading-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 24px;
  border-bottom: 1px solid #f1f5f9;
}

.modal-top-heading-bar h2 {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}

.close-icon-btn {
  background: transparent;
  border: none;
  font-size: 14px;
  color: #94a3b8;
  cursor: pointer;
}

.modal-content-form {
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.input-field-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.input-field-group label {
  font-size: 12px;
  font-weight: 600;
  color: #475569;
}

.input-field-group input {
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 8px 12px;
  font-size: 13px;
  outline: none;
}

.input-field-group input:focus {
  border-color: #0152cc;
}

.modal-form-actions-row {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 8px;
}

.btn-cancel-action {
  background: transparent;
  border: 1px solid #e2e8f0;
  padding: 8px 16px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
  color: #64748b;
  cursor: pointer;
}

.btn-submit-action {
  background-color: #0152cc;
  border: none;
  padding: 8px 16px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
  color: #ffffff;
  cursor: pointer;
}
</style>