<script setup>
import { ref, onMounted, watch } from 'vue'
import { supabase } from '../../../lib/supabase'
import { resolveProjectStatus } from '../../../utils/projectStatus'
import { notifyTelegramProjectAssigned } from '../../../services/telegramService'

const props = defineProps({
  show: {
    type: Boolean,
    required: true
  }
})

const emit = defineEmits(['close', 'success'])

const createLoading = ref(false)
const creativeLeadsList = ref([])
const designersList = ref([])
const projectFiles = ref([])
const projectFilePreviews = ref([])

const teamAvatarColors = ['#4f46e5', '#0891b2', '#7c3aed', '#dc2626', '#16a34a']

const newProject = ref({
  project_name: '',
  client_name: '',
  description: '',
  manager_lead_name: '',
  designer_name: '',
  status: 'Pending',
  start_date: '',
})

watch(
  () => newProject.value.start_date,
  (newDate) => {
    if (!newDate) {
      newProject.value.status = 'Pending'
      return
    }
    newProject.value.status = resolveProjectStatus('Pending', newDate)
  }
)

async function fetchUsersForModal() {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('name, email, role, user_id')
      .order('name', { ascending: true })
    if (error) throw error
    creativeLeadsList.value = (data || []).filter(u => u.role === 'Creative Lead')
    designersList.value = (data || []).filter(u => u.role === 'Designer')
  } catch (err) {
    console.error('fetchUsersForModal error', err)
  }
}

function handleProjectFilesChange(e) {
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

function removeNewCreateFile(index) {
  projectFiles.value.splice(index, 1)
  projectFilePreviews.value.splice(index, 1)
}

async function uploadProjectFiles(files, projectId) {
  if (!files || files.length === 0) return []
  const uploadedUrls = []
  for (const file of files) {
    try {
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
      if (urlData.publicUrl) {
        uploadedUrls.push(urlData.publicUrl)
      }
    } catch (err) {
      console.error('upload error for', file.name, err)
    }
  }
  return uploadedUrls
}

async function createProject() {
  if (!newProject.value.project_name.trim()) return
  createLoading.value = true
  try {
    let creativeLeadId = null
    if (newProject.value.manager_lead_name) {
      const { data: leadUser } = await supabase
        .from('users')
        .select('user_id')
        .eq('name', newProject.value.manager_lead_name)
        .single()
      if (leadUser) {
        creativeLeadId = leadUser.user_id
      }
    }

    const resolvedStatus = resolveProjectStatus('Pending', newProject.value.start_date)
    const payload = {
      project_name: newProject.value.project_name,
      client_name: newProject.value.client_name || 'Internal Client',
      description: newProject.value.description || null,
      manager_lead_name: newProject.value.manager_lead_name || null,
      creative_lead_id: creativeLeadId,
      designer_name: newProject.value.designer_name || null,
      status: resolvedStatus,
      start_date: newProject.value.start_date || null,
    }

    const { data: inserted, error } = await supabase
      .from('projects')
      .insert(payload)
      .select()
      .single()
    if (error) throw error

    const projectId = inserted.project_id
    if (projectFiles.value.length > 0) {
      const urls = await uploadProjectFiles(projectFiles.value, projectId)
      if (urls.length > 0) {
        await supabase.from('projects').update({ projects_file: JSON.stringify(urls) }).eq('project_id', projectId)
      }
    }

    // Dispatch Telegram Notifications for assignments
    if (creativeLeadId) {
      notifyTelegramProjectAssigned({
        projectId,
        projectName: payload.project_name,
        userId: creativeLeadId,
        userName: newProject.value.manager_lead_name,
        userRole: 'Creative Lead',
        assignedByName: 'Admin',
      }).catch((err) => console.warn('notifyTelegramProjectAssigned (lead) error:', err))
    }

    if (newProject.value.designer_name && newProject.value.designer_name !== 'Unassigned') {
      const matchedDesigner = designersList.value.find(
        (d) => d.name?.toLowerCase().trim() === newProject.value.designer_name.toLowerCase().trim()
      )
      notifyTelegramProjectAssigned({
        projectId,
        projectName: payload.project_name,
        userId: matchedDesigner?.user_id,
        userName: newProject.value.designer_name,
        userRole: 'Designer',
        assignedByName: 'Admin',
      }).catch((err) => console.warn('notifyTelegramProjectAssigned (designer) error:', err))
    }

    emit('success')
  } catch (err) {
    console.error('createProject error', err)
    alert('Failed to create project: ' + (err.message || err))
  } finally {
    createLoading.value = false
  }
}

onMounted(() => {
  fetchUsersForModal()
})
</script>

<template>
  <div v-if="show" class="modal-overlay" @click.self="emit('close')">
    <div class="modal-card">
      <div class="modal-header">
        <h2>Create New Project</h2>
        <button class="modal-close" @click="emit('close')">✕</button>
      </div>
      <form @submit.prevent="createProject" class="modal-body-form">
        <div class="form-row">
          <div class="form-group">
            <label for="adminNewProjName">Project Name <span class="req">*</span></label>
            <input id="adminNewProjName" name="project_name" v-model="newProject.project_name" type="text" placeholder="e.g., Q1 Rebrand Campaign" required />
          </div>
          <div class="form-group">
            <label for="adminNewProjClient">Client Name <span class="req">*</span></label>
            <input id="adminNewProjClient" name="client_name" v-model="newProject.client_name" type="text" placeholder="e.g., Zenith Electronics" required />
          </div>
        </div>
        <div class="form-group">
          <label for="adminNewProjDesc">Description</label>
          <textarea id="adminNewProjDesc" name="description" v-model="newProject.description" placeholder="Brief description..." rows="2"></textarea>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="adminNewProjLead">Creative Lead</label>
            <select id="adminNewProjLead" name="manager_lead_name" v-model="newProject.manager_lead_name">
              <option value="">-- Select --</option>
              <option v-for="u in creativeLeadsList" :key="u.user_id" :value="u.name">{{ u.name }}</option>
            </select>
          </div>
          <div class="form-group">
            <label for="adminNewProjStartDate">Start Date</label>
            <input id="adminNewProjStartDate" name="start_date" v-model="newProject.start_date" type="date" />
          </div>
        </div>
        <div class="form-group">
          <label>Project Files (Image/Video/Doc)</label>
          <div class="file-upload-wrapper">
            <input type="file" multiple accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.zip" @change="handleProjectFilesChange" class="file-input" id="createFiles" name="project_files" />
            <label for="createFiles" class="file-upload-label">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 15V19C21 20.1 20.1 21 19 21H5C3.9 21 3 20.1 3 19V15"/><path d="M17 8L12 3L7 8"/><path d="M12 3V15"/></svg>
              {{ projectFiles.length > 0 ? projectFiles.length + ' file(s) selected' : 'Choose files' }}
            </label>
            <div v-if="projectFiles.length > 0" class="file-list">
              <div v-for="(f, idx) in projectFiles" :key="idx" class="file-list-item">
                <span>{{ f.name }}</span>
                <button type="button" class="file-remove-btn" @click="removeNewCreateFile(idx)">✕</button>
              </div>
            </div>
          </div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn-cancel" @click="emit('close')">Cancel</button>
          <button type="submit" class="btn-primary" :disabled="createLoading">
            {{ createLoading ? 'Creating...' : 'Create Project' }}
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

.file-list { margin-top: 8px; display: flex; flex-direction: column; gap: 6px; }
.file-list-item { display: flex; justify-content: space-between; align-items: center; background: #f1f5f9; padding: 6px 12px; border-radius: 6px; font-size: 12px; }
.file-remove-btn { background: transparent; border: none; color: #b91c1c; cursor: pointer; font-weight: 700; }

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