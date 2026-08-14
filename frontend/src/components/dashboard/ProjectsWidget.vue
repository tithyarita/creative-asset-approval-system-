<script setup>
import { ref, onMounted } from 'vue'
import { supabase } from '../../lib/supabase'

const projects = ref([])
const loading = ref(false)

async function fetchRecentProjects() {
  loading.value = true
  try {
    const { data, error } = await supabase
      .from('projects')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(5)

    if (error) throw error
    projects.value = data || []
  } catch (err) {
    console.error('Error fetching recent projects:', err)
  } finally {
    loading.value = false
  }
}

function getProjectStatusClass(status) {
  const map = {
    'Planning': 'planning',
    'Pending': 'pending',
    'In Progress': 'progress',
    'Completed': 'completed',
    'On Hold': 'hold',
    'Approved': 'approved',
    'Rejected': 'rejected',
  }
  return map[status] || 'planning'
}

onMounted(() => {
  fetchRecentProjects()
})
</script>

<template>
  <div class="content-card projects-widget">
    <div class="card-header-inline">
      <div>
        <h3 class="card-title-text">Recent Projects</h3>
        <p class="card-subtitle-text">Latest projects added to the approval system.</p>
      </div>
      <router-link to="/admin/projects" class="view-all-link">View All</router-link>
    </div>

    <div v-if="loading" class="widget-loading">Loading projects...</div>

    <div v-else-if="projects.length === 0" class="empty-state">
      <svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M22 19C22 20.1 21.1 21 20 21H4C2.9 21 2 20.1 2 19V5C2 3.9 2.9 3 4 3H9L11 5H20C21.1 5 22 5.9 22 7V19Z"/></svg>
      <p>No active projects found. Initiate a new project structure to start.</p>
    </div>

    <div v-else class="project-list">
      <div v-for="proj in projects" :key="proj.project_id" class="project-item">
        <div class="project-info">
          <span class="project-name">{{ proj.project_name }}</span>
          <span class="project-client">{{ proj.client_name || 'No Client' }}</span>
        </div>
        <div class="project-meta">
          <span class="status-pill" :class="getProjectStatusClass(proj.status)">
            {{ proj.status }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.projects-widget {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  padding: 24px;
}

.card-header-inline {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 20px;
}

.card-title-text {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}

.card-subtitle-text {
  font-size: 11px;
  color: #64748b;
  margin: 2px 0 0;
}

.view-all-link {
  font-size: 12px;
  font-weight: 700;
  color: #0152cc;
  text-decoration: none;
}

.view-all-link:hover {
  text-decoration: underline;
}

.widget-loading {
  font-size: 13px;
  color: #64748b;
  padding: 20px 0;
  text-align: center;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px 20px;
  color: #94a3b8;
  gap: 12px;
  font-size: 13px;
}

.project-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.project-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px;
  border: 1px solid #f8fafc;
  border-radius: 8px;
  background: #fafbfc;
  transition: all 0.15s ease;
}

.project-item:hover {
  border-color: #cbd5e1;
  background: #f8fafc;
}

.project-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.project-name {
  font-size: 13px;
  font-weight: 600;
  color: #1e293b;
}

.project-client {
  font-size: 11px;
  color: #64748b;
}

.status-pill {
  font-size: 10px;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 99px;
  text-transform: uppercase;
}

.status-pill.planning {
  background: #f1f5f9;
  color: #475569;
}

.status-pill.pending {
  background: #fef3c7;
  color: #d97706;
}

.status-pill.progress {
  background: #eff6ff;
  color: #0152cc;
}

.status-pill.completed {
  background: #f0fdf4;
  color: #16a34a;
}

.status-pill.hold {
  background: #fff7ed;
  color: #ea580c;
}

.status-pill.approved {
  background: #ecfdf5;
  color: #059669;
}

.status-pill.rejected {
  background: #fdf2f2;
  color: #dc2626;
}

:deep(.dark) .projects-widget {
  background: #1e293b;
  border-color: #334155;
}

:deep(.dark) .card-title-text {
  color: #f1f5f9;
}

:deep(.dark) .project-item {
  background: #1e293b;
  border-color: #334155;
}

:deep(.dark) .project-item:hover {
  border-color: #475569;
}

:deep(.dark) .project-name {
  color: #cbd5e1;
}
</style>
