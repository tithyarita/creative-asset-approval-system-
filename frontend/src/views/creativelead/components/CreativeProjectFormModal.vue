<script setup>
import { ref, watch } from 'vue'
import { useAuthStore } from '../../../stores/auth'
import { useCreativeStore } from '../../../stores/creative'

const props = defineProps({
  show: Boolean,
  project: {
    type: Object,
    default: null
  },
  usersList: {
    type: Array,
    default: () => []
  }
})

const emit = defineEmits(['close', 'saved'])
const authStore = useAuthStore()
const creativeStore = useCreativeStore()
const loading = ref(false)

const form = ref({
  project_name: '',
  client_name: '',
  description: '',
  manager_lead_name: '',
  designer_name: '',
  status: 'Planning',
  start_date: '',
})

const projectFiles = ref([])
const projectFilePreviews = ref([])
const existingFiles = ref([])

watch(() => props.project, (newVal) => {
  if (newVal) {
    form.value = {
      project_name: newVal.name,
      client_name: newVal.client,
      description: newVal.description || '',
      manager_lead_name: newVal.manager === 'Unassigned' ? '' : newVal.manager,
      designer_name: newVal.designer || '',
      status: newVal.status,
      start_date: newVal.startDate || '',
    }
    existingFiles.value = [...(newVal.projects_files || [])]
  } else {
    form.value = {
      project_name: '',
      client_name: '',
      description: '',
      manager_lead_name: '',
      designer_name: '',
      status: 'Planning',
      start_date: '',
    }
    existingFiles.value = []
  }
  projectFiles.value = []
  projectFilePreviews.value = []
}, { immediate: true })

function handleFilesChange(e) {
  const files = e.target.files
  if (!files || files.length === 0) return
  projectFiles.value = Array.from(files)
  projectFilePreviews.value = projectFiles.value.map(f => {
    if (f.type.startsWith('image/')) {
      return URL.createObjectURL(f)
    }
    return null
  })
}

function removeNewFile(index) {
  projectFiles.value.splice(index, 1)
  projectFilePreviews.value.splice(index, 1)
}

function removeExistingFile(index) {
  existingFiles.value.splice(index, 1)
}

function getFileName(url) {
  if (!url) return ''
  return url.split('/').pop()
}

function getFileIcon(url) {
  if (url && /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(url)) return '🖼️'
  if (url && /\.(mp4|webm|ogg|mov|avi)$/i.test(url)) return '🎬'
  return '📄'
}

async function handleSubmit() {
  if (!form.value.project_name.trim()) return
  loading.value = true
  try {
    const userId = authStore.user?.id
    const isEdit = !!props.project
    const projectId = isEdit ? (props.project.project_id || props.project.id) : null

    const payload = {
      project_name: form.value.project_name,
      client_name: form.value.client_name || 'Internal Client',
      description: form.value.description || null,
      manager_lead_name: form.value.manager_lead_name || null,
      designer_name: form.value.designer_name || null,
      status: form.value.status || 'Planning',
      start_date: form.value.start_date || null,
    }

    if (form.value.status === 'Completed') {
      payload.completed_date = new Date().toISOString()
    }

    if (isEdit) {
      await creativeStore.updateProject(projectId, payload, projectFiles.value, existingFiles.value, userId)
    } else {
      await creativeStore.createProject(payload, projectFiles.value, userId)
    }

    emit('saved')
    emit('close')
  } catch (err) {
    alert('Failed to save project: ' + (err.message || err))
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div v-if="show" class="modal-overlay" @click.self="emit('close')">
    <div class="modal-card">
      <div class="modal-header">
        <h2>{{ project ? 'Edit Project' : 'Create New Project' }}</h2>
        <button class="modal-close" @click="emit('close')">✕</button>
      </div>
      <form @submit.prevent="handleSubmit" class="modal-body-form">
        <div class="form-row">
          <div class="form-group">
            <label>Project Name <span class="req">*</span></label>
            <input v-model="form.project_name" type="text" placeholder="e.g., Q1 Rebrand Campaign" required />
          </div>
          <div class="form-group">
            <label>Client Name <span class="req">*</span></label>
            <input v-model="form.client_name" type="text" placeholder="e.g., Zenith Electronics" required />
          </div>
        </div>
        <div class="form-group">
          <label>Description</label>
          <textarea v-model="form.description" placeholder="Brief description..." rows="2"></textarea>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Status</label>
            <select v-model="form.status">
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
            <select v-model="form.manager_lead_name">
              <option value="">-- Select --</option>
              <option v-for="u in usersList" :key="u.user_id" :value="u.name">{{ u.name }}</option>
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Start Date</label>
            <input v-model="form.start_date" type="date" />
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label>Assign Designer</label>
            <select v-model="form.designer_name">
              <option value="">-- Select --</option>
              <option v-for="u in usersList" :key="u.user_id" :value="u.name">{{ u.name }}</option>
            </select>
          </div>
          <div class="form-group">
            <label>Project Files (Image/Video/Doc)</label>
            
            <!-- Existing files -->
            <div v-if="project && existingFiles.length > 0" class="file-list existing-files">
              <span class="file-list-label">Current files:</span>
              <div v-for="(fileUrl, idx) in existingFiles" :key="'exist-'+idx" class="file-list-item">
                <span class="file-icon-sm">{{ getFileIcon(fileUrl) }}</span>
                <a :href="fileUrl" target="_blank" class="file-link-sm">{{ getFileName(fileUrl) }}</a>
                <button type="button" class="file-remove-btn" @click="removeExistingFile(idx)">✕</button>
              </div>
            </div>

            <!-- New upload -->
            <div class="file-upload-wrapper">
              <input type="file" multiple accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.zip" @change="handleFilesChange" class="file-input" :id="project ? 'editFiles' : 'createFiles'" />
              <label :for="project ? 'editFiles' : 'createFiles'" class="file-upload-label">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 15V19C21 20.1 20.1 21 19 21H5C3.9 21 3 20.1 3 19V15"/><path d="M17 8L12 3L7 8"/><path d="M12 3V15"/></svg>
                {{ projectFiles.length > 0 ? projectFiles.length + ' file(s) selected' : 'Choose files' }}
              </label>
              <div v-if="projectFiles.length > 0" class="file-list">
                <div v-for="(f, idx) in projectFiles" :key="idx" class="file-list-item">
                  <span>{{ f.name }}</span>
                  <button type="button" class="file-remove-btn" @click="removeNewFile(idx)">✕</button>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn-cancel" @click="emit('close')">Cancel</button>
          <button type="submit" class="btn-primary" :disabled="loading">{{ loading ? 'Saving...' : (project ? 'Save Changes' : 'Create Project') }}</button>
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

/* File list */
.file-list { display: flex; flex-direction: column; gap: 4px; margin-top: 4px; }
.file-list.existing-files { margin-bottom: 8px; }
.file-list-label { font-size: 11px; font-weight: 600; color: #64748b; text-transform: uppercase; }
.file-list-item {
  display: flex; align-items: center; gap: 6px;
  padding: 4px 8px; background: #f8fafc; border-radius: 4px;
  font-size: 12px; color: #334155;
}
.file-list-item .file-link-sm {
  font-size: 12px; color: #0152cc; text-decoration: none; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.file-list-item .file-link-sm:hover { text-decoration: underline; }
.file-icon-sm { font-size: 14px; }
.file-remove-btn {
  background: none; border: none; color: #ef4444; cursor: pointer;
  font-size: 12px; padding: 0 2px; margin-left: auto;
}
.file-remove-btn:hover { color: #dc2626; }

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
</style>
