<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRoute } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { supabase } from '../../lib/supabase.js'
import { useAuthStore } from '../../stores/auth'
import { useCreativeStore } from '../../stores/creative'

// Modular Components
import CreativeProjectFormModal from './components/CreativeProjectFormModal.vue'
import CreativeProjectDetailModal from './components/CreativeProjectDetailModal.vue'

const route = useRoute()
const authStore = useAuthStore()
const creativeStore = useCreativeStore()

const searchQuery = ref('')

// Modal States
const showCreateModal = ref(false)
const showEditModal = ref(false)
const showDetailModal = ref(false)
const editingProject = ref(null)
const viewingProject = ref(null)

const statsCards = computed(() => [
  { 
    label: 'Total Projects', 
    value: creativeStore.projects.length.toString(), 
    icon: 'active' 
  },
  { 
    label: 'Planning', 
    value: creativeStore.projects.filter(p => p.status === 'Planning').length.toString(), 
    icon: 'review' 
  },
  { 
    label: 'Completed', 
    value: creativeStore.projects.filter(p => p.status === 'Completed').length.toString(), 
    icon: 'approved' 
  },
])

const filteredProjects = computed(() => {
  if (!searchQuery.value.trim()) return creativeStore.projects
  const q = searchQuery.value.toLowerCase()
  return creativeStore.projects.filter(p =>
    p.name.toLowerCase().includes(q) ||
    p.client.toLowerCase().includes(q) ||
    p.status.toLowerCase().includes(q)
  )
})

function openCreateModal() {
  editingProject.value = null
  showCreateModal.value = true
}

function openDetailModal(proj) {
  viewingProject.value = proj
  showDetailModal.value = true
}

watch(() => route.query.projectId, (newProjectId) => {
  if (newProjectId) {
    const proj = creativeStore.projects.find(p => p.project_id === newProjectId)
    if (proj) {
      openDetailModal(proj)
    }
  } else {
    showDetailModal.value = false
  }
})

let realtimeSubscription = null

onMounted(async () => {
  const userId = authStore.user?.id
  if (userId) {
    await creativeStore.fetchProjects(userId)
    await creativeStore.fetchUsers()
    await creativeStore.fetchDesigners()

    realtimeSubscription = supabase
      .channel('creative-project-changes')
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'projects' },
        () => {
          creativeStore.fetchProjects(userId)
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
    <div class="project-management-container">
      <!-- Header -->
      <div class="page-header-box">
        <div>
          <h1 class="main-title">Project Management</h1>
          <p class="sub-title">Browse active projects and review their progress without making changes.</p>
        </div>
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
      <div v-if="creativeStore.loading && creativeStore.projects.length === 0" class="loading-state">
        <p>Loading projects...</p>
      </div>

      <!-- Project Grid -->
      <div v-else class="projects-masonry-grid">
        
        <div v-for="proj in filteredProjects" :key="proj.id" class="project-board-card" @click="openDetailModal(proj)" style="cursor: pointer;">
          <div class="card-top-row">
            <div style="display: flex; gap: 8px; align-items: center;">
              <span class="pill-badge-status" :class="proj.statusClass">{{ proj.status }}</span>
              <span v-if="proj.clientApproved" class="client-approved-small-badge">✓ Client Approved</span>
            </div>
            <div class="card-actions-top">
              <button class="icon-btn view-btn" title="View Details" @click.stop="openDetailModal(proj)">
                <svg viewBox="0 0 24 24" width="15" height="15"><path d="M1 12S4 4 12 4S23 12 23 12S20 20 12 20S1 12 1 12Z" stroke="currentColor" stroke-width="1.5" fill="none"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.5" fill="none"/></svg>
              </button>
            </div>
          </div>

          <h3 class="card-project-title">{{ proj.name }}</h3>
          <p class="card-client-desc">Client: {{ proj.client }}</p>
          <p v-if="proj.description" class="card-description">{{ proj.description }}</p>

          <div class="card-meta-mid-row">
            <div class="meta-chip">
              <span class="meta-label">Creative Lead</span>
              <span class="meta-value">{{ proj.manager }}</span>
            </div>
          </div>

          <div class="progress-section-container">
            <div class="progress-header-labels">
              <span>Project Progress</span>
              <span :style="{ color: proj.barColor, fontWeight: 700 }">{{ proj.progress }}%</span>
            </div>
            <div class="progress-track-line">
              <div class="progress-fill-line" :style="{ width: proj.progress + '%', backgroundColor: proj.barColor }"></div>
            </div>
          </div>
        </div>

      </div>

      <!-- ====== FORM MODAL (Create/Edit) ====== -->
      <CreativeProjectFormModal
        :show="showCreateModal"
        :users-list="creativeStore.usersList"
        @close="showCreateModal = false"
        @saved="creativeStore.fetchProjects(authStore.user?.id)"
      />

      <CreativeProjectFormModal
        :show="showEditModal"
        :project="editingProject"
        :users-list="creativeStore.usersList"
        @close="showEditModal = false"
        @saved="creativeStore.fetchProjects(authStore.user?.id)"
      />

      <!-- ====== VIEW DETAIL MODAL ====== -->
      <CreativeProjectDetailModal
        :show="showDetailModal"
        :project="viewingProject"
        :users-list="creativeStore.usersList"
        :designers-list="creativeStore.designersList"
        @close="showDetailModal = false"
        @saved="creativeStore.fetchProjects(authStore.user?.id)"
      />

    </div>
  </DashboardLayout>
</template>
\n\n<style scoped>
.project-management-container {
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
.main-title { font-size: 24px; font-weight: 700; color: #111827; margin: 0; }
.sub-title { font-size: 13px; color: #64748b; margin: 4px 0 0; }

/* Toolbar */
.toolbar-row { margin-bottom: 24px; }
.search-wrapper { position: relative; width: 100%; max-width: 400px; }
.search-icon { position: absolute; left: 12px; top: 50%; transform: translateY(-50%); color: #9ca3af; }
.search-input {
  width: 100%; padding: 10px 12px 10px 38px; border-radius: 8px;
  border: 1px solid #e5e7eb; font-size: 13px; outline: none; box-sizing: border-box;
}

/* Metrics */
.metrics-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-bottom: 24px; }
.metric-card {
  background: white; border: 1px solid #edf0f4; border-radius: 12px;
  padding: 16px 20px; display: flex; align-items: center; gap: 16px;
}
.metric-icon-wrap { width: 42px; height: 42px; border-radius: 10px; display: flex; align-items: center; justify-content: center; font-size: 16px; }
.metric-icon-wrap.active { background-color: #eff6ff; color: #0152cc; }
.metric-icon-wrap.review { background-color: #fef9c3; color: #854d0e; }
.metric-icon-wrap.approved { background-color: #f0fdf4; color: #10b981; }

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
.pill-badge-status.pending { background-color: #f1f5f9; color: #6b7280; }
.pill-badge-status.progress { background-color: #eff6ff; color: #3b82f6; }
.pill-badge-status.completed { background-color: #f0fdf4; color: #10b981; }

.card-actions-top { display: flex; gap: 4px; }
.icon-btn {
  width: 30px; height: 30px; border-radius: 6px; border: none;
  display: flex; align-items: center; justify-content: center;
  cursor: pointer; background: transparent; color: #9ca3af; transition: all 0.15s;
}
.icon-btn:hover { background: #f1f5f9; }
.view-btn:hover { background: #f0fdf4; color: #22c55e; }

.card-project-title { font-size: 16px; font-weight: 700; color: #0f172a; margin: 0 0 4px; }
.card-client-desc { font-size: 13px; color: #64748b; margin: 0 0 4px; }
.card-description {
  font-size: 12px; color: #94a3b8; margin: 0 0 16px;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; line-height: 1.4;
}

.card-meta-mid-row { display: flex; justify-content: space-between; margin-bottom: 16px; }
.meta-chip { display: flex; flex-direction: column; gap: 2px; }
.meta-label { font-size: 11px; color: #94a3b8; text-transform: uppercase; }
.meta-value { font-size: 12px; font-weight: 600; color: #334155; }

.progress-section-container { margin-bottom: 0; }
.progress-header-labels { display: flex; justify-content: space-between; font-size: 11px; font-weight: 500; color: #94a3b8; margin-bottom: 6px; }
.progress-track-line { width: 100%; height: 6px; background-color: #f1f5f9; border-radius: 3px; overflow: hidden; }
.progress-fill-line { height: 100%; border-radius: 3px; }

.client-approved-small-badge {
  font-size: 10px;
  background-color: #ecfdf5;
  color: #047857;
  padding: 3px 8px;
  border-radius: 6px;
  font-weight: 700;
}
</style>
