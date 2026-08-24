<script setup>
import { ref, watch } from 'vue'
import { useAuthStore } from '../../../stores/auth'
import { useCreativeStore } from '../../../stores/creative'

const props = defineProps({
  show: {
    type: Boolean,
    default: false,
  },
  project: {
    type: Object,
    default: null,
  },
  usersList: {
    type: Array,
    default: () => [],
  },
})

const emit = defineEmits(['close', 'saved'])
const authStore = useAuthStore()
const creativeStore = useCreativeStore()
const loading = ref(false)
const errorMessage = ref('')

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

watch(
  () => props.project,
  (newVal) => {
    errorMessage.value = ''
    if (newVal) {
      form.value = {
        project_name: newVal.name || newVal.project_name || '',
        client_name: newVal.client || newVal.client_name || '',
        description: newVal.description || '',
        manager_lead_name:
          newVal.manager === 'Unassigned' || newVal.manager_lead_name === 'Unassigned'
            ? ''
            : (newVal.manager || newVal.manager_lead_name || ''),
        designer_name: newVal.designer || newVal.designer_name || '',
        status: newVal.status || 'Planning',
        start_date: newVal.startDate || newVal.start_date || '',
      }
      existingFiles.value = [...(newVal.projects_files || [])]
    } else {
      // Default manager to current user name if available
      const currentUserName =
        authStore.user?.user_metadata?.name || authStore.user?.name || ''
      form.value = {
        project_name: '',
        client_name: '',
        description: '',
        manager_lead_name: currentUserName,
        designer_name: '',
        status: 'Planning',
        start_date: new Date().toISOString().split('T')[0],
      }
      existingFiles.value = []
    }
    projectFiles.value = []
    projectFilePreviews.value = []
  },
  { immediate: true }
)

function handleFilesChange(e) {
  const files = e.target.files
  if (!files || files.length === 0) return
  const newSelected = Array.from(files)
  projectFiles.value = [...projectFiles.value, ...newSelected]
  const newPreviews = newSelected.map((f) => {
    if (f.type.startsWith('image/')) {
      return URL.createObjectURL(f)
    }
    return null
  })
  projectFilePreviews.value = [...projectFilePreviews.value, ...newPreviews]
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
  const parts = url.split('/')
  const raw = parts[parts.length - 1]
  return raw.replace(/^\d+-/, '')
}

function getFileIcon(url) {
  if (url && /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(url)) return '🖼️'
  if (url && /\.(mp4|webm|ogg|mov|avi)$/i.test(url)) return '🎬'
  if (url && /\.(pdf)$/i.test(url)) return '📕'
  if (url && /\.(zip|rar|7z|tar)$/i.test(url)) return '📦'
  return '📄'
}

async function handleSubmit() {
  if (!form.value.project_name.trim()) {
    errorMessage.value = 'Project Name is required.'
    return
  }
  if (!form.value.client_name.trim()) {
    errorMessage.value = 'Client Name is required.'
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    const userId = authStore.user?.id
    const isEdit = !!props.project
    const projectId = isEdit
      ? props.project.project_id || props.project.id
      : null

    const payload = {
      project_name: form.value.project_name.trim(),
      client_name: form.value.client_name.trim(),
      description: form.value.description.trim() || null,
      manager_lead_name: form.value.manager_lead_name.trim() || null,
      designer_name: form.value.designer_name.trim() || null,
      status: form.value.status || 'Planning',
      start_date: form.value.start_date || null,
    }

    if (form.value.status === 'Completed') {
      payload.completed_date = new Date().toISOString()
    }

    if (isEdit) {
      await creativeStore.updateProject(
        projectId,
        payload,
        projectFiles.value,
        existingFiles.value,
        userId
      )
    } else {
      await creativeStore.createProject(payload, projectFiles.value, userId)
    }

    emit('saved')
    emit('close')
  } catch (err) {
    console.error('Failed to save project:', err)
    errorMessage.value = err.message || 'Failed to save project. Please try again.'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="modal-fade">
      <div v-if="show" class="modal-overlay" @click.self="emit('close')">
        <div class="modal-card">
          <!-- Header -->
          <div class="modal-header">
            <div class="header-icon-badge">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M22 19C22 20.1 21.1 21 20 21H4C2.9 21 2 20.1 2 19V5C2 3.9 2.9 3 4 3H9L11 5H20C21.1 5 22 5.9 22 7V19Z" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </div>
            <div class="header-titles">
              <h2 class="modal-title">{{ project ? 'Edit Creative Project' : 'Create New Project' }}</h2>
              <p class="modal-subtitle">
                {{ project ? 'Update project scope, metadata, and assigned creative team.' : 'Define project details, schedule, client requirements, and team.' }}
              </p>
            </div>
            <button class="modal-close-btn" @click="emit('close')" title="Close (Esc)">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M18 6L6 18M6 6l12 12" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </button>
          </div>

          <!-- Error message banner -->
          <div v-if="errorMessage" class="error-banner">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
            <span>{{ errorMessage }}</span>
          </div>

          <!-- Body Form -->
          <form @submit.prevent="handleSubmit" class="modal-body-form">
            <div class="form-grid">
              <!-- Project Name -->
              <div class="form-group full-width">
                <label class="form-label">Project Name <span class="req">*</span></label>
                <div class="input-container">
                  <input
                    v-model="form.project_name"
                    type="text"
                    placeholder="e.g., Summer Brand Refresh 2026"
                    required
                    class="form-input"
                  />
                </div>
              </div>

              <!-- Client Name -->
              <div class="form-group">
                <label class="form-label">Client / Brand <span class="req">*</span></label>
                <div class="input-container">
                  <input
                    v-model="form.client_name"
                    type="text"
                    placeholder="e.g., Acme Innovations"
                    required
                    class="form-input"
                  />
                </div>
              </div>

              <!-- Status -->
              <div class="form-group">
                <label class="form-label">Initial Status</label>
                <div class="input-container">
                  <select v-model="form.status" class="form-select">
                    <option value="Planning">Planning</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Review Required">Review Required</option>
                    <option value="Urgent Attention">Urgent Attention</option>
                    <option value="Completed">Completed</option>
                    <option value="On Hold">On Hold</option>
                  </select>
                </div>
              </div>

              <!-- Manager / Creative Lead -->
              <div class="form-group">
                <label class="form-label">Creative Lead</label>
                <div class="input-container">
                  <select v-model="form.manager_lead_name" class="form-select">
                    <option value="">-- Select Creative Lead --</option>
                    <option v-for="u in usersList" :key="u.user_id" :value="u.name">
                      {{ u.name }} ({{ u.role || 'User' }})
                    </option>
                  </select>
                </div>
              </div>

              <!-- Designer Name -->
              <div class="form-group">
                <label class="form-label">Assigned Designer</label>
                <div class="input-container">
                  <select v-model="form.designer_name" class="form-select">
                    <option value="">-- Unassigned --</option>
                    <option v-for="u in usersList" :key="u.user_id" :value="u.name">
                      {{ u.name }} ({{ u.role || 'User' }})
                    </option>
                  </select>
                </div>
              </div>

              <!-- Start Date -->
              <div class="form-group">
                <label class="form-label">Start Date</label>
                <div class="input-container">
                  <input v-model="form.start_date" type="date" class="form-input" />
                </div>
              </div>

              <!-- Description -->
              <div class="form-group full-width">
                <label class="form-label">Project Brief & Objectives</label>
                <div class="input-container">
                  <textarea
                    v-model="form.description"
                    placeholder="Describe project deliverables, creative direction, target audience, or requirements..."
                    rows="3"
                    class="form-textarea"
                  ></textarea>
                </div>
              </div>

              <!-- Project Attachments / Creative Briefs -->
              <div class="form-group full-width">
                <label class="form-label">Project Assets & Briefs (Specs, Brand Guidelines, Moodboards)</label>

                <!-- Existing Files -->
                <div v-if="project && existingFiles.length > 0" class="existing-files-box">
                  <div class="section-sub-label">Current Attachments ({{ existingFiles.length }}):</div>
                  <div class="files-chip-grid">
                    <div v-for="(fileUrl, idx) in existingFiles" :key="'exist-' + idx" class="file-chip">
                      <span class="file-chip-icon">{{ getFileIcon(fileUrl) }}</span>
                      <a :href="fileUrl" target="_blank" rel="noopener noreferrer" class="file-chip-name" :title="getFileName(fileUrl)">
                        {{ getFileName(fileUrl) }}
                      </a>
                      <button
                        type="button"
                        class="file-chip-remove"
                        @click="removeExistingFile(idx)"
                        title="Remove file"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                </div>

                <!-- Dropzone / Upload box -->
                <div class="upload-dropzone">
                  <input
                    type="file"
                    multiple
                    accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.zip,.rar"
                    @change="handleFilesChange"
                    class="file-input-hidden"
                    :id="project ? 'editProjectFilesInput' : 'createProjectFilesInput'"
                  />
                  <label :for="project ? 'editProjectFilesInput' : 'createProjectFilesInput'" class="dropzone-label">
                    <div class="upload-icon-circle">
                      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" stroke-linecap="round" stroke-linejoin="round"/>
                      </svg>
                    </div>
                    <div class="dropzone-text">
                      <span class="dropzone-cta">Click to upload documents or media</span>
                      <span class="dropzone-hint">Supports PNG, JPG, MP4, PDF, ZIP, DOCX up to 50MB</span>
                    </div>
                  </label>
                </div>

                <!-- Newly attached files list -->
                <div v-if="projectFiles.length > 0" class="new-files-list">
                  <div class="section-sub-label">Pending Upload ({{ projectFiles.length }}):</div>
                  <div class="files-chip-grid">
                    <div v-for="(f, idx) in projectFiles" :key="idx" class="file-chip new-file">
                      <span class="file-chip-icon">📎</span>
                      <span class="file-chip-name">{{ f.name }}</span>
                      <button
                        type="button"
                        class="file-chip-remove"
                        @click="removeNewFile(idx)"
                        title="Remove file"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Footer Actions -->
            <div class="modal-footer">
              <button type="button" class="btn-secondary" @click="emit('close')">Cancel</button>
              <button type="submit" class="btn-primary" :disabled="loading">
                <span v-if="loading" class="spinner-icon"></span>
                <span v-else>{{ project ? 'Save Changes' : 'Create Project' }}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
/* Modal Transition */
.modal-fade-enter-active,
.modal-fade-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.modal-fade-enter-from,
.modal-fade-leave-to {
  opacity: 0;
  transform: scale(0.98);
}

/* Modal Overlay */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.6);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 16px;
  overflow-y: auto;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

/* Modal Card */
.modal-card {
  background: #ffffff;
  border-radius: 20px;
  width: 100%;
  max-width: 680px;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25), 0 0 0 1px rgba(226, 232, 240, 0.8);
  overflow: hidden;
  animation: modalSlideUp 0.25s cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes modalSlideUp {
  from {
    opacity: 0;
    transform: translateY(16px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

/* Modal Header */
.modal-header {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 22px 28px;
  background: linear-gradient(180deg, #f8fafc 0%, #ffffff 100%);
  border-bottom: 1px solid #eef2f6;
}

.header-icon-badge {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%);
  color: #0152cc;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-shadow: 0 2px 6px rgba(1, 82, 204, 0.12);
}

.header-titles {
  flex: 1;
  min-width: 0;
}

.modal-title {
  font-size: 18px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.3px;
}

.modal-subtitle {
  font-size: 12px;
  color: #64748b;
  margin: 2px 0 0;
  line-height: 1.4;
}

.modal-close-btn {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s ease;
}

.modal-close-btn:hover {
  background: #f1f5f9;
  color: #0f172a;
  border-color: #cbd5e1;
}

/* Error Banner */
.error-banner {
  margin: 16px 28px 0;
  padding: 10px 14px;
  background: #fef2f2;
  border: 1px solid #fecaca;
  border-radius: 10px;
  color: #dc2626;
  font-size: 13px;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 10px;
}

/* Modal Body */
.modal-body-form {
  padding: 24px 28px;
  overflow-y: auto;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 18px 16px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.form-group.full-width {
  grid-column: span 2;
}

.form-label {
  font-size: 12px;
  font-weight: 600;
  color: #334155;
  letter-spacing: 0.1px;
}

.req {
  color: #ef4444;
  font-weight: 700;
}

.input-container {
  position: relative;
  width: 100%;
}

.form-input,
.form-select,
.form-textarea {
  width: 100%;
  padding: 10px 14px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #fcfdfe;
  color: #0f172a;
  font-size: 13.5px;
  font-family: inherit;
  outline: none;
  box-sizing: border-box;
  transition: all 0.18s ease;
}

.form-input:focus,
.form-select:focus,
.form-textarea:focus {
  border-color: #0152cc;
  background: #ffffff;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.12);
}

.form-input::placeholder,
.form-textarea::placeholder {
  color: #94a3b8;
  font-size: 13px;
}

.form-textarea {
  resize: vertical;
  min-height: 75px;
  line-height: 1.5;
}

/* File Upload & Attachments */
.section-sub-label {
  font-size: 11px;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 8px;
}

.existing-files-box {
  margin-bottom: 12px;
}

.files-chip-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.file-chip {
  display: flex;
  align-items: center;
  gap: 8px;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  padding: 6px 12px;
  border-radius: 8px;
  font-size: 12px;
  color: #1e293b;
  max-width: 100%;
}

.file-chip.new-file {
  background: #eff6ff;
  border-color: #bfdbfe;
  color: #1e40af;
}

.file-chip-icon {
  font-size: 14px;
}

.file-chip-name {
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: inherit;
  text-decoration: none;
  font-weight: 500;
}

.file-chip-name:hover {
  text-decoration: underline;
}

.file-chip-remove {
  background: none;
  border: none;
  color: #94a3b8;
  cursor: pointer;
  padding: 0 2px;
  font-size: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: color 0.15s;
}

.file-chip-remove:hover {
  color: #ef4444;
}

.upload-dropzone {
  position: relative;
  width: 100%;
}

.file-input-hidden {
  position: absolute;
  opacity: 0;
  width: 0;
  height: 0;
}

.dropzone-label {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 18px;
  border: 1.5px dashed #cbd5e1;
  border-radius: 12px;
  background: #f8fafc;
  cursor: pointer;
  transition: all 0.2s ease;
}

.dropzone-label:hover {
  border-color: #0152cc;
  background: #eff6ff;
}

.upload-icon-circle {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  color: #0152cc;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
}

.dropzone-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.dropzone-cta {
  font-size: 13px;
  font-weight: 600;
  color: #1e293b;
}

.dropzone-hint {
  font-size: 11px;
  color: #64748b;
}

.new-files-list {
  margin-top: 12px;
}

/* Modal Footer */
.modal-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  padding-top: 12px;
  border-top: 1px solid #f1f5f9;
}

.btn-secondary {
  padding: 10px 20px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #475569;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-secondary:hover {
  background: #f8fafc;
  color: #0f172a;
  border-color: #cbd5e1;
}

.btn-primary {
  padding: 10px 24px;
  border-radius: 10px;
  border: none;
  background: linear-gradient(135deg, #0152cc 0%, #1e40af 100%);
  color: #ffffff;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  box-shadow: 0 2px 8px rgba(1, 82, 204, 0.28);
  transition: all 0.18s ease;
}

.btn-primary:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(1, 82, 204, 0.36);
  background: linear-gradient(135deg, #024dbf 0%, #1d3ba0 100%);
}

.btn-primary:disabled {
  opacity: 0.65;
  cursor: not-allowed;
  transform: none;
}

.spinner-icon {
  width: 16px;
  height: 16px;
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-top-color: #ffffff;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 640px) {
  .form-grid {
    grid-template-columns: 1fr;
  }
  .form-group.full-width {
    grid-column: span 1;
  }
}
</style>
