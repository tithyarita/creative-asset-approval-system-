<script setup>
import { ref, onMounted } from 'vue'
import { supabase } from '../../../lib/supabase'
import { useAuthStore } from '../../../stores/auth'

const props = defineProps({
  show: {
    type: Boolean,
    required: true
  }
})

const emit = defineEmits(['close', 'success'])

const authStore = useAuthStore()

const uploadAssetLoading = ref(false)
const uploadAssetForm = ref({
  asset_name: '',
  project_id: '',
})
const uploadAssetFile = ref(null)
const uploadAssetCoverFile = ref(null)
const uploadProjects = ref([])
const projectTasks = ref([])
const tasksLoading = ref(false)
const selectedTaskId = ref('')
const selectedTaskObject = ref(null)

function getFileTypeLabel(fileType) {
  if (!fileType) return 'File'
  if (fileType.startsWith('image/')) return 'Image'
  if (fileType.startsWith('video/')) return 'Video'
  if (fileType.startsWith('audio/')) return 'Audio'
  if (fileType.includes('pdf')) return 'Document'
  if (fileType.includes('zip') || fileType.includes('rar')) return 'Archive'
  if (fileType.includes('photoshop') || fileType.includes('psd')) return 'Design'
  if (fileType.includes('illustrator') || fileType.includes('ai')) return 'Design'
  if (fileType.includes('sketch')) return 'Design'
  return 'File'
}

function formatFileSize(bytes) {
  if (!bytes) return 'N/A'
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

function handleUploadAssetFileChange(e) {
  const f = e.target.files && e.target.files[0]
  if (!f) return
  uploadAssetFile.value = f
}

function handleUploadAssetCoverChange(e) {
  const f = e.target.files && e.target.files[0]
  if (!f) return
  uploadAssetCoverFile.value = f
}

async function fetchProjectsForUpload() {
  try {
    const { data, error } = await supabase
      .from('projects')
      .select('project_id, project_name')
      .order('project_name', { ascending: true })
    if (error) throw error
    uploadProjects.value = data || []
  } catch (err) {
    console.error('fetchProjectsForUpload error', err)
  }
}

async function fetchProjectTasks(projectId) {
  if (!projectId) {
    projectTasks.value = []
    selectedTaskId.value = ''
    selectedTaskObject.value = null
    return
  }
  tasksLoading.value = true
  try {
    const { data, error } = await supabase
      .from('project_tasks')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: true })
    if (error) throw error
    projectTasks.value = data || []
  } catch (err) {
    console.error('fetchProjectTasks error', err)
    projectTasks.value = []
  } finally {
    tasksLoading.value = false
  }
}

function onProjectChange() {
  uploadAssetForm.value.asset_name = ''
  selectedTaskId.value = ''
  selectedTaskObject.value = null
  if (uploadAssetForm.value.project_id) {
    fetchProjectTasks(uploadAssetForm.value.project_id)
  } else {
    projectTasks.value = []
  }
}

function onSelectTask(taskId) {
  selectedTaskId.value = taskId
  if (taskId && taskId !== '__custom__') {
    const task = projectTasks.value.find(t => t.task_id === taskId)
    if (task) {
      selectedTaskObject.value = task
      uploadAssetForm.value.asset_name = task.task_name
      return
    }
  }
  selectedTaskObject.value = null
  if (taskId === '__custom__') {
    uploadAssetForm.value.asset_name = ''
  }
}

async function uploadAssetFromDashboard() {
  if (!uploadAssetForm.value.asset_name.trim() || !uploadAssetFile.value || !uploadAssetForm.value.project_id) {
    alert('Please fill in all required fields (Asset Name, Project, and file).')
    return
  }

  uploadAssetLoading.value = true
  try {
    const { data: existingAsset, error: checkError } = await supabase
      .from('assets')
      .select('asset_id')
      .eq('project_id', uploadAssetForm.value.project_id)
      .eq('asset_name', uploadAssetForm.value.asset_name.trim())
      .maybeSingle()
    if (checkError && checkError.code !== 'PGRST116') throw checkError
    if (existingAsset) {
      alert('An asset with this name already exists in the selected project. Please use a different name.')
      uploadAssetLoading.value = false
      return
    }

    const file = uploadAssetFile.value
    const timestamp = Date.now()
    const storagePath = `assets/files/${timestamp}-${file.name}`

    const { data: storageData, error: storageError } = await supabase.storage
      .from('assets')
      .upload(storagePath, file, {
        contentType: file.type || 'application/octet-stream',
        upsert: false,
      })
    if (storageError) throw storageError

    const filePath = storageData.path

    let coverPath = null
    if (uploadAssetCoverFile.value) {
      const coverStoragePath = `assets/covers/${Date.now()}-${uploadAssetCoverFile.value.name}`
      const { data: coverData, error: coverError } = await supabase.storage
        .from('assets')
        .upload(coverStoragePath, uploadAssetCoverFile.value, {
          contentType: uploadAssetCoverFile.value.type || 'image/jpeg',
          upsert: false,
        })
      if (!coverError) {
        coverPath = coverData.path
      }
    }

    const userId = authStore.user?.id
    if (!userId) throw new Error('User not authenticated')

    const { data: assetData, error: assetError } = await supabase
      .from('assets')
      .insert({
        asset_name: uploadAssetForm.value.asset_name.trim(),
        project_id: uploadAssetForm.value.project_id,
        uploaded_by: userId,
        file_name: file.name,
        file_path: filePath,
        file_type: file.type || 'application/octet-stream',
        file_size: file.size,
        current_version: 1,
        status: 'Pending',
        cover_url: coverPath,
      })
      .select()
      .single()
    if (assetError) throw assetError

    const { error: versionError } = await supabase
      .from('asset_versions')
      .insert({
        asset_id: assetData.asset_id,
        version_number: 1,
        uploaded_by: userId,
        file_name: file.name,
        file_path: filePath,
        file_type: file.type || 'application/octet-stream',
        file_size: file.size,
      })
    if (versionError) throw versionError

    // Advance task status if pending
    if (selectedTaskObject.value && selectedTaskObject.value.status === 'Pending') {
      try {
        await supabase
          .from('project_tasks')
          .update({ status: 'In Progress' })
          .eq('task_id', selectedTaskObject.value.task_id)
      } catch (taskErr) {
        console.warn('Could not update task status:', taskErr)
      }
    }

    emit('success')
  } catch (err) {
    console.error('uploadAssetFromDashboard error', err)
    alert('Failed to upload asset: ' + (err.message || err))
  } finally {
    uploadAssetLoading.value = false
  }
}

onMounted(() => {
  fetchProjectsForUpload()
})
</script>

<template>
  <div v-if="show" class="modal-overlay" @click.self="emit('close')">
    <div class="modal-card">
      <div class="modal-header">
        <div>
          <h2>Upload New Asset</h2>
          <p class="modal-subtitle">Add a creative file and keep it aligned with your project workflow.</p>
        </div>
        <button class="modal-close" @click="emit('close')">✕</button>
      </div>
      <form @submit.prevent="uploadAssetFromDashboard" class="modal-body-form">
        <div class="form-group">
          <label for="uploadAssetProjectSelect">Project <span class="req">*</span></label>
          <select id="uploadAssetProjectSelect" name="project_id" v-model="uploadAssetForm.project_id" @change="onProjectChange" required>
            <option value="">-- Select Project --</option>
            <option v-for="project in uploadProjects" :key="project.project_id" :value="project.project_id">
              {{ project.project_name }}
            </option>
          </select>
        </div>

        <div v-if="uploadAssetForm.project_id" class="form-group">
          <label for="uploadAssetTaskSelect">Select Project Task Name</label>
          <select
            id="uploadAssetTaskSelect"
            name="task_id"
            v-if="!tasksLoading && projectTasks.length > 0"
            :value="selectedTaskId"
            @change="onSelectTask($event.target.value)"
          >
            <option value="">-- Choose Task Name from Project --</option>
            <option v-for="t in projectTasks" :key="t.task_id" :value="t.task_id">
              🎯 {{ t.task_name }} ({{ t.status }})
            </option>
            <option value="__custom__">✏️ Custom Asset Name (Enter manually)</option>
          </select>
          <div v-else-if="!tasksLoading && projectTasks.length === 0" style="padding: 8px 12px; background: #f8fafc; border-radius: 6px; font-size: 12px; color: #64748b;">
            ℹ️ No tasks in this project. You can type a custom asset name below.
          </div>
        </div>

        <div class="form-group">
          <label for="uploadAssetNameInput">Asset Name <span class="req">*</span></label>
          <input id="uploadAssetNameInput" name="asset_name" v-model="uploadAssetForm.asset_name" type="text" placeholder="e.g., Hero Banner v1" required />
          <span v-if="selectedTaskObject" style="font-size: 11px; color: #64748b; font-style: italic;">Auto-filled from task name. You can refine or edit if needed.</span>
        </div>
        <div class="form-group">
          <label>File <span class="req">*</span></label>
          <div class="file-upload-wrapper">
            <input type="file" accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.zip,.psd,.ai,.svg" @change="handleUploadAssetFileChange" class="file-input" id="dashboardAssetUpload" name="asset_file" />
            <label for="dashboardAssetUpload" class="file-upload-label">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 15V19C21 20.1 20.1 21 19 21H5C3.9 21 3 20.1 3 19V15"/><path d="M17 8L12 3L7 8"/><path d="M12 3V15"/></svg>
              {{ uploadAssetFile ? uploadAssetFile.name : 'Choose file' }}
            </label>
          </div>
          <div v-if="uploadAssetFile" class="file-info">
            <span>{{ getFileTypeLabel(uploadAssetFile.type) }} {{ uploadAssetFile.name }}</span>
            <span class="file-size">{{ formatFileSize(uploadAssetFile.size) }}</span>
          </div>
        </div>
        <div class="form-group">
          <label>Cover Image (optional)</label>
          <div class="file-upload-wrapper">
            <input type="file" accept="image/*" @change="handleUploadAssetCoverChange" class="file-input" id="dashboardAssetCover" name="asset_cover" />
            <label for="dashboardAssetCover" class="file-upload-label">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 15V19C21 20.1 20.1 21 19 21H5C3.9 21 3 20.1 3 19V15"/><path d="M17 8L12 3L7 8"/><path d="M12 3V15"/></svg>
              {{ uploadAssetCoverFile ? uploadAssetCoverFile.name : 'Choose cover image' }}
            </label>
          </div>
          <div v-if="uploadAssetCoverFile" class="file-info">
            <span>🖼️ {{ uploadAssetCoverFile.name }}</span>
            <span class="file-size">{{ formatFileSize(uploadAssetCoverFile.size) }}</span>
          </div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn-cancel" @click="emit('close')">Cancel</button>
          <button type="submit" class="btn-primary" :disabled="uploadAssetLoading">
            {{ uploadAssetLoading ? 'Uploading...' : 'Upload Asset' }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>

<style scoped>
.form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.form-group { display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px; }
.form-group label { font-size: 12px; font-weight: 700; color: #475569; text-transform: uppercase; }
.req { color: #ef4444; }
.form-group input, .form-group select, .form-group textarea {
  padding: 10px 14px; border: 1px solid #e2e8f0; border-radius: 8px;
  font-size: 13.5px; color: #0f172a; background: white; outline: none; font-family: inherit;
  width: 100%; box-sizing: border-box;
}
.form-group input:focus, .form-group select:focus, .form-group textarea:focus {
  border-color: #0152cc; box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.1);
}
.form-group textarea { resize: vertical; min-height: 50px; }

/* File upload */
.file-upload-wrapper { position: relative; }
.file-input { display: none; }
.file-upload-label {
  display: flex; align-items: center; justify-content: center; gap: 8px;
  border: 1px dashed #cbd5e1; background: #f8fafc; border-radius: 10px;
  padding: 16px 20px; cursor: pointer; font-size: 13px; font-weight: 600; color: #475569;
  transition: all 0.2s ease;
}
.file-upload-label:hover { border-color: #0152cc; background: #eff6ff; color: #0152cc; }

.file-info {
  display: flex; justify-content: space-between; align-items: center;
  background: #f1f5f9; border-radius: 8px; padding: 8px 12px;
  font-size: 12px; color: #475569; font-weight: 500; margin-top: 6px;
}
.file-size { color: #94a3b8; }

/* Modal overlay & card */
.modal-overlay {
  position: fixed; inset: 0; background: rgba(15, 23, 42, 0.4); backdrop-filter: blur(4px);
  display: flex; align-items: center; justify-content: center; z-index: 1000;
}
.modal-card {
  background: white; border-radius: 16px; width: 520px; max-width: 90vw; max-height: 85vh;
  overflow-y: auto; box-shadow: 0 25px 50px rgba(0, 0, 0, 0.15); color: #1e293b;
}
.modal-header { display: flex; justify-content: space-between; align-items: flex-start; padding: 24px 28px; border-bottom: 1px solid #f1f5f9; }
.modal-header h2 { font-size: 18px; font-weight: 700; color: #0f172a; margin: 0; }
.modal-subtitle { margin: 4px 0 0; color: #64748b; font-size: 12px; }
.modal-close {
  background: #f1f5f9; border: none; width: 28px; height: 28px; border-radius: 50%;
  color: #64748b; cursor: pointer; display: flex; align-items: center; justify-content: center; font-size: 11px;
}
.modal-close:hover { background: #e2e8f0; }
.modal-body-form { padding: 28px; display: flex; flex-direction: column; gap: 20px; }
.modal-actions { display: flex; justify-content: flex-end; gap: 12px; margin-top: 10px; }
.btn-cancel {
  background: white; border: 1px solid #e2e8f0; color: #475569; padding: 10px 18px;
  border-radius: 10px; font-size: 13px; font-weight: 700; cursor: pointer; font-family: inherit;
}
.btn-cancel:hover { background: #f8fafc; }
.btn-primary {
  padding: 10px 18px; border-radius: 10px; border: none;
  background: #0152cc; font-size: 13px; font-weight: 700; color: white; cursor: pointer;
  font-family: inherit;
}
.btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }
</style>