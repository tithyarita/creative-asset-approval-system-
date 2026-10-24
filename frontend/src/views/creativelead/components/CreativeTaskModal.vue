<script setup>
import { ref, watch } from 'vue'
import { supabase } from '../../../lib/supabase'
import { useAuthStore } from '../../../stores/auth'
import { useCreativeStore } from '../../../stores/creative'

const props = defineProps({
  show: Boolean,
  task: {
    type: Object,
    default: null
  },
  projectId: {
    type: String,
    required: true
  },
  project: {
    type: Object,
    default: null
  },
  designersList: {
    type: Array,
    default: () => []
  }
})

const emit = defineEmits(['close', 'saved'])
const authStore = useAuthStore()
const creativeStore = useCreativeStore()
const loading = ref(false)

const form = ref({
  task_name: '',
  description: '',
  status: 'Pending',
  start_date: '',
  due_date: '',
  designer_ids: [],
})

watch(() => props.task, (newVal) => {
  if (newVal && newVal.task_id) {
    form.value = {
      task_name: newVal.task_name,
      description: newVal.description || '',
      status: newVal.resolvedStatus || (newVal.status === 'Completed' || newVal.status === 'Submitted' ? 'Submitted' : (newVal.status === 'Approval' || newVal.status === 'Approved' ? 'Approved' : (newVal.status || 'Pending'))),
      start_date: newVal.start_date ? newVal.start_date.split('T')[0] : '',
      due_date: newVal.due_date ? newVal.due_date.split('T')[0] : '',
      designer_ids: [],
    }
    // Fetch assigned designers
    supabase
      .from('task_assignments')
      .select('designer_id')
      .eq('task_id', newVal.task_id)
      .then(({ data }) => {
        form.value.designer_ids = (data || []).map(a => a.designer_id)
      })
  } else {
    // If project has an assigned designer, preselect that designer by default
    let defaultDesignerIds = []
    const projDesignerName = props.project?.designer || props.project?.designer_name
    if (projDesignerName && props.designersList && props.designersList.length > 0) {
      const matched = props.designersList.find(d => 
        d.name && d.name.trim().toLowerCase() === projDesignerName.trim().toLowerCase()
      )
      if (matched && matched.user_id) {
        defaultDesignerIds = [matched.user_id]
      }
    }

    form.value = {
      task_name: '',
      description: '',
      status: 'Pending',
      start_date: new Date().toISOString().split('T')[0],
      due_date: '',
      designer_ids: defaultDesignerIds,
    }
  }
}, { immediate: true })

async function handleSave() {
  if (!form.value.task_name.trim()) {
    alert('Please enter a task name.')
    return
  }
  loading.value = true
  try {
    const userId = authStore.user?.id
    const taskId = props.task?.task_id

    const payload = {
      task_name: form.value.task_name,
      description: form.value.description || null,
      status: form.value.status,
      start_date: form.value.start_date || null,
      due_date: form.value.due_date || null,
    }

    await creativeStore.saveTask(props.projectId, taskId, payload, form.value.designer_ids, userId)

    emit('saved')
    emit('close')
  } catch (err) {
    alert('Failed to save task: ' + (err.message || err))
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div v-if="show" class="modal-overlay" @click.self="emit('close')">
    <div class="modal-card">
      <div class="modal-header">
        <h2>{{ task?.task_id ? 'Edit Task' : 'Create Task' }}</h2>
        <button class="modal-close" @click="emit('close')">✕</button>
      </div>
      <form @submit.prevent="handleSave" class="modal-body-form">
        <div class="form-row">
          <div class="form-group" style="grid-column: span 2">
            <label for="taskNameInput">Task Name <span class="req">*</span></label>
            <input 
              id="taskNameInput"
              name="task_name"
              v-model="form.task_name" 
              type="text" 
              placeholder="e.g., Design homepage banner" 
              required 
            />
          </div>
        </div>
        <div class="form-group" style="grid-column: span 2">
          <label for="taskDescTextarea">Description</label>
          <textarea 
            id="taskDescTextarea"
            name="description"
            v-model="form.description" 
            placeholder="Brief description of the task..." 
            rows="2"
          ></textarea>
        </div>
        <div class="form-row" style="grid-template-columns: 1fr 1fr 1fr;">
          <div class="form-group">
            <label for="taskStatusSelect">Status</label>
            <select id="taskStatusSelect" name="status" v-model="form.status">
              <option value="Pending">Pending</option>
              <option value="In Progress">In Progress</option>
              <option value="Submitted">Waiting for Feedback</option>
              <option value="Revise">Needs Revision</option>
              <option value="Approved">Approved</option>
            </select>
          </div>
          <div class="form-group">
            <label for="taskStartDateInput">Start Date</label>
            <input id="taskStartDateInput" name="start_date" v-model="form.start_date" type="date" />
          </div>
          <div class="form-group">
            <label for="taskDueDateInput">Due Date</label>
            <input id="taskDueDateInput" name="due_date" v-model="form.due_date" type="date" />
          </div>
        </div>
        <div class="form-group" style="grid-column: span 2">
          <label>Assign Designers (select multiple)</label>
          <div class="designer-checkbox-list">
            <label 
              v-for="designer in designersList" 
              :key="designer.user_id" 
              :for="'designer-check-' + designer.user_id"
              class="designer-checkbox-item"
            >
              <input 
                :id="'designer-check-' + designer.user_id"
                :name="'designer_' + designer.user_id"
                type="checkbox" 
                :value="designer.user_id" 
                v-model="form.designer_ids" 
              />
              <span class="designer-checkbox-name">{{ designer.name }}</span>
              <span class="designer-checkbox-email">{{ designer.email }}</span>
            </label>
            <div v-if="designersList.length === 0" class="no-designers-msg">No active designers available.</div>
          </div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn-cancel" @click="emit('close')">Cancel</button>
          <button type="submit" class="btn-primary" :disabled="loading">{{ loading ? 'Saving...' : 'Save Task' }}</button>
        </div>
      </form>
    </div>
  </div>
</template>

<style scoped>
.form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.form-group { display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px; }
.form-group label { font-size: 12px; font-weight: 600; color: #475569; }
.req { color: #ef4444; }
.form-group input, .form-group select, .form-group textarea {
  border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 12px;
  font-size: 13px; outline: none; font-family: inherit; width: 100%; box-sizing: border-box;
}
.form-group textarea { resize: vertical; min-height: 50px; }
.form-group input:focus, .form-group select:focus, .form-group textarea:focus { border-color: #0152cc; }

.modal-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 12px; }
.btn-cancel {
  padding: 8px 16px; border-radius: 6px; border: 1px solid #e2e8f0;
  background: white; font-size: 12px; font-weight: 600; color: #64748b; cursor: pointer;
}
.btn-primary {
  padding: 8px 16px; border-radius: 6px; border: none;
  background: #0152cc; font-size: 12px; font-weight: 600; color: white; cursor: pointer;
}
.btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }

.designer-checkbox-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 150px;
  overflow-y: auto;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 10px;
  background-color: #fafbfc;
}
.designer-checkbox-item {
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  font-size: 13px;
  padding: 4px 6px;
  border-radius: 4px;
}
.designer-checkbox-item:hover {
  background-color: #f1f5f9;
}
.designer-checkbox-name {
  font-weight: 600;
  color: #1e293b;
}
.designer-checkbox-email {
  color: #94a3b8;
  font-size: 11px;
}
.no-designers-msg {
  font-size: 12px;
  color: #94a3b8;
  text-align: center;
  padding: 12px;
}
</style>
