<script setup>
import { ref, onMounted } from 'vue'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/auth'

const authStore = useAuthStore()
const tasks = ref([])
const loading = ref(false)

async function fetchAssignedTasks() {
  const userId = authStore.user?.id
  if (!userId) return

  loading.value = true
  try {
    // Fetch task assignments for this designer
    const { data: assignments, error } = await supabase
      .from('task_assignments')
      .select('task_id, project_tasks(*, projects(project_name))')
      .eq('designer_id', userId)

    if (error) throw error

    tasks.value = (assignments || [])
      .map(a => {
        const t = a.project_tasks
        if (!t) return null
        return {
          id: t.task_id,
          name: t.task_name,
          project: t.projects?.project_name || 'Unknown Project',
          status: t.status || 'Pending',
          dueDate: t.due_date ? new Date(t.due_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'No Due Date',
        }
      })
      .filter(Boolean)
  } catch (err) {
    console.error('Error fetching assigned tasks:', err)
  } finally {
    loading.value = false
  }
}

async function toggleTaskStatus(task) {
  const newStatus = task.status === 'Completed' ? 'In Progress' : 'Completed'
  try {
    const { error } = await supabase
      .from('project_tasks')
      .update({ status: newStatus })
      .eq('task_id', task.id)

    if (error) throw error
    task.status = newStatus
  } catch (err) {
    console.error('Error updating task status:', err)
    alert('Failed to update task status')
  }
}

onMounted(() => {
  fetchAssignedTasks()
})
</script>

<template>
  <div class="content-card tasks-widget">
    <div class="card-header-inline">
      <h3 class="card-title-text">My Task Assignments</h3>
      <span class="task-count-badge" v-if="tasks.length > 0">
        {{ tasks.filter(t => t.status !== 'Completed').length }} pending
      </span>
    </div>

    <div v-if="loading" class="widget-loading">Loading assignments...</div>

    <div v-else-if="tasks.length === 0" class="empty-state">
      <svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
      <p>No tasks assigned to you yet.</p>
    </div>

    <div v-else class="tasks-list">
      <div v-for="task in tasks" :key="task.id" class="task-item" :class="{ completed: task.status === 'Completed' }">
        <label class="task-checkbox-container">
          <input 
            type="checkbox" 
            :checked="task.status === 'Completed'" 
            @change="toggleTaskStatus(task)" 
          />
          <span class="task-checkbox-checkmark"></span>
        </label>
        
        <div class="task-details">
          <span class="task-name">{{ task.name }}</span>
          <span class="task-project">{{ task.project }}</span>
        </div>

        <div class="task-meta">
          <span class="task-date">{{ task.dueDate }}</span>
          <span class="status-badge" :class="task.status.toLowerCase().replace(' ', '-')">
            {{ task.status }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.tasks-widget {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  padding: 24px;
}

.card-header-inline {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}

.card-title-text {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}

.task-count-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 99px;
  background: #eff6ff;
  color: #0152cc;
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

.tasks-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.task-item {
  display: flex;
  align-items: center;
  padding: 12px 16px;
  border: 1px solid #f1f5f9;
  border-radius: 8px;
  transition: all 0.15s ease;
}

.task-item:hover {
  border-color: #cbd5e1;
  background: #f8fafc;
}

.task-item.completed {
  opacity: 0.65;
}

/* Checkbox Styling */
.task-checkbox-container {
  display: block;
  position: relative;
  width: 20px;
  height: 20px;
  cursor: pointer;
  user-select: none;
  margin-right: 14px;
}

.task-checkbox-container input {
  position: absolute;
  opacity: 0;
  cursor: pointer;
  height: 0;
  width: 0;
}

.task-checkbox-checkmark {
  position: absolute;
  top: 0;
  left: 0;
  height: 20px;
  width: 20px;
  background-color: #fff;
  border: 2px solid #cbd5e1;
  border-radius: 50%;
  transition: all 0.15s ease;
}

.task-checkbox-container:hover input ~ .task-checkbox-checkmark {
  border-color: #0152cc;
}

.task-checkbox-container input:checked ~ .task-checkbox-checkmark {
  background-color: #22c55e;
  border-color: #22c55e;
}

.task-checkbox-checkmark:after {
  content: "";
  position: absolute;
  display: none;
}

.task-checkbox-container input:checked ~ .task-checkbox-checkmark:after {
  display: block;
}

.task-checkbox-container .task-checkbox-checkmark:after {
  left: 6px;
  top: 3px;
  width: 5px;
  height: 9px;
  border: solid white;
  border-width: 0 2px 2px 0;
  transform: rotate(45deg);
}

.task-details {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.task-name {
  font-size: 13px;
  font-weight: 600;
  color: #1e293b;
}

.task-item.completed .task-name {
  text-decoration: line-through;
  color: #94a3b8;
}

.task-project {
  font-size: 11px;
  color: #64748b;
}

.task-meta {
  display: flex;
  align-items: center;
  gap: 12px;
}

.task-date {
  font-size: 11px;
  color: #94a3b8;
}

.status-badge {
  font-size: 10px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 4px;
  background: #f1f5f9;
  color: #475569;
}

.status-badge.in-progress {
  background: #eff6ff;
  color: #0152cc;
}

.status-badge.completed {
  background: #f0fdf4;
  color: #16a34a;
}

:deep(.dark) .tasks-widget {
  background: #1e293b;
  border-color: #334155;
}

:deep(.dark) .card-title-text {
  color: #f1f5f9;
}

:deep(.dark) .task-item {
  border-color: #334155;
}

:deep(.dark) .task-item:hover {
  background: #1e293b;
  border-color: #475569;
}

:deep(.dark) .task-name {
  color: #cbd5e1;
}

:deep(.dark) .task-checkbox-checkmark {
  background-color: #1e293b;
  border-color: #475569;
}
</style>
