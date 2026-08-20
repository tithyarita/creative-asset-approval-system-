<script setup>
import { ref, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../../../stores/auth'
import { useCreativeStore } from '../../../stores/creative'
import ProjectGantt from '../../../components/ProjectGantt.vue'
import CreativeTaskModal from './CreativeTaskModal.vue'

const props = defineProps({
  show: Boolean,
  project: {
    type: Object,
    required: true
  },
  usersList: {
    type: Array,
    default: () => []
  },
  designersList: {
    type: Array,
    default: () => []
  }
})

const emit = defineEmits(['close', 'saved'])
const router = useRouter()
const authStore = useAuthStore()
const creativeStore = useCreativeStore()

// State
const taskViewMode = ref('list')
const expandedAssetId = ref(null)

// Comments Modals
const showAssetCommentModal = ref(false)
const commentingAsset = ref(null)
const newAssetComment = ref('')
const assetCommentLoading = ref(false)

const showProjectCommentModal = ref(false)
const newProjectComment = ref('')
const projectCommentLoading = ref(false)

// Task modal trigger
const showTaskModal = ref(false)
const editingTask = ref(null)

// Derived status
const derivedProjectStatus = computed(() => {
  if (!creativeStore.activeProjectAssets || creativeStore.activeProjectAssets.length === 0) {
    return { label: 'Pending', class: 'planning' }
  }
  const statuses = creativeStore.activeProjectAssets.map(a => a.status)
  const allApproved = statuses.every(s => s === 'Approved')
  const anyRevision = statuses.some(s => s === 'Revision')
  const anyPending = statuses.some(s => s === 'Pending' || s === 'Draft')
  
  if (allApproved) return { label: 'Completed', class: 'completed' }
  if (anyRevision) return { label: 'In Progress', class: 'progress' }
  if (anyPending) return { label: 'In Progress', class: 'progress' }
  return { label: 'Pending', class: 'planning' }
})

watch(() => props.project, (newVal) => {
  if (newVal) {
    const projectId = newVal.project_id || newVal.id
    const userId = authStore.user?.id
    creativeStore.fetchProjectTasks(projectId)
    creativeStore.fetchProjectAssets(projectId, userId)
    creativeStore.fetchProjectComments(projectId)
  }
}, { immediate: true })

function openCreateTaskModal() {
  editingTask.value = null
  showTaskModal.value = true
}

function openEditTaskModal(task) {
  editingTask.value = task
  showTaskModal.value = true
}

async function updateTaskStatus(task, newStatus) {
  try {
    const projectId = props.project.project_id || props.project.id
    const userId = authStore.user?.id
    await creativeStore.updateTaskStatus(task, newStatus, projectId, userId)
    emit('saved')
  } catch (err) {
    alert('Failed to update task status: ' + (err.message || err))
  }
}

function handleTaskDragStart(e, task) {
  e.dataTransfer.setData('text/plain', JSON.stringify({ task_id: task.task_id }))
  e.dataTransfer.effectAllowed = 'move'
}

async function handleTaskDrop(e, columnStatus) {
  e.preventDefault()
  try {
    const dataStr = e.dataTransfer.getData('text/plain')
    if (!dataStr) return
    const { task_id } = JSON.parse(dataStr)
    const task = creativeStore.activeProjectTasks.find(t => t.task_id === task_id)
    if (task && task.status !== columnStatus) {
      await updateTaskStatus(task, columnStatus)
    }
  } catch (err) {
    console.error('handleTaskDrop error', err)
  }
}

async function handleTaskDatesUpdate({ task_id, start_date, due_date }) {
  try {
    const projectId = props.project.project_id || props.project.id
    const userId = authStore.user?.id
    const task = creativeStore.activeProjectTasks.find(t => t.task_id === task_id)
    if (task) {
      const payload = {
        task_name: task.task_name,
        description: task.description,
        status: task.status,
        start_date,
        due_date
      }
      await creativeStore.saveTask(projectId, task_id, payload, [], userId)
    }
  } catch (err) {
    console.error('handleTaskDatesUpdate error', err)
  }
}

async function deleteTask(task) {
  const ok = confirm(`Delete task "${task.task_name}"? This cannot be undone.`)
  if (!ok) return
  try {
    await creativeStore.deleteTask(task.task_id, task.project_id)
  } catch (err) {
    alert('Failed to delete task: ' + (err.message || err))
  }
}

function onTaskSaved() {
  const projectId = props.project.project_id || props.project.id
  creativeStore.fetchProjectTasks(projectId)
  emit('saved')
}

function toggleAssetComments(asset) {
  if (expandedAssetId.value === asset.asset_id) {
    expandedAssetId.value = null
  } else {
    expandedAssetId.value = asset.asset_id
  }
}

function openAssetCommentModal(asset) {
  commentingAsset.value = asset
  newAssetComment.value = ''
  showAssetCommentModal.value = true
}

async function submitAssetComment() {
  if (!newAssetComment.value.trim() || !commentingAsset.value || !props.project) {
    alert('Please enter a comment.')
    return
  }
  assetCommentLoading.value = true
  try {
    const userId = authStore.user?.id
    const projectId = props.project.project_id || props.project.id
    await creativeStore.submitAssetComment(commentingAsset.value.asset_id, projectId, newAssetComment.value, userId)
    showAssetCommentModal.value = false
    newAssetComment.value = ''
    commentingAsset.value = null
  } catch (err) {
    alert('Failed to submit comment: ' + (err.message || err))
  } finally {
    assetCommentLoading.value = false
  }
}

async function deleteAssetComment(commentId, assetId) {
  try {
    const userId = authStore.user?.id
    const projectId = props.project.project_id || props.project.id
    await creativeStore.deleteAssetComment(commentId, assetId, projectId, userId)
  } catch (err) {
    alert('Failed to delete comment: ' + (err.message || err))
  }
}

function openProjectCommentModal() {
  newProjectComment.value = ''
  showProjectCommentModal.value = true
}

async function submitProjectComment() {
  if (!newProjectComment.value.trim() || !props.project) {
    alert('Please enter a comment.')
    return
  }
  projectCommentLoading.value = true
  try {
    const userId = authStore.user?.id
    const projectId = props.project.project_id || props.project.id
    await creativeStore.submitProjectComment(projectId, newProjectComment.value, userId)
    showProjectCommentModal.value = false
    newProjectComment.value = ''
  } catch (err) {
    alert('Failed to submit comment: ' + (err.message || err))
  } finally {
    projectCommentLoading.value = false
  }
}

async function deleteProjectComment(commentId) {
  try {
    const projectId = props.project.project_id || props.project.id
    await creativeStore.deleteProjectComment(commentId, projectId)
  } catch (err) {
    alert('Failed to delete comment: ' + (err.message || err))
  }
}

// Helpers
function getTaskStatusClass(status) {
  const map = {
    'Pending': 'planning',
    'In Progress': 'progress',
    'Completed': 'completed',
    'On Hold': 'planning',
  }
  return map[status] || 'planning'
}

function formatTaskDate(dateStr) {
  if (!dateStr) return 'No date'
  return new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function formatDateTime(dateStr) {
  if (!dateStr) return 'N/A'
  return new Date(dateStr).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  })
}

function getFileIconForType(fileType) {
  if (!fileType) return '📄'
  if (fileType.startsWith('image/')) return '🖼️'
  if (fileType.startsWith('video/')) return '🎬'
  if (fileType.startsWith('audio/')) return '🎵'
  if (fileType.includes('pdf')) return '📕'
  if (fileType.includes('zip') || fileType.includes('rar')) return '📦'
  return '📄'
}

function getStatusClassFromAssets(status) {
  const map = {
    'Approved': 'completed',
    'Pending': 'review',
    'Revision': 'urgent',
    'Draft': 'planning',
  }
  return map[status] || 'planning'
}

function viewAssetDetail(asset) {
  emit('close')
  router.push({ name: 'creativelead-asset-detail', params: { assetId: asset.asset_id } })
}

function isImage(url) {
  return url && /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(url)
}

function isVideo(url) {
  return url && /\.(mp4|webm|ogg|mov|avi)$/i.test(url)
}

function getFileName(url) {
  if (!url) return ''
  return url.split('/').pop()
}

function getFileIcon(url) {
  if (isImage(url)) return '🖼️'
  if (isVideo(url)) return '🎬'
  return '📄'
}

function openFileInNewTab(url) {
  window.open(url, '_blank')
}

function formatDateFull(dateStr) {
  if (!dateStr) return 'N/A'
  return new Date(dateStr).toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric'
  })
}
</script>

<template>
  <div v-if="show && project" class="modal-overlay" @click.self="emit('close')">
    <div class="modal-card detail-card">
      <div class="modal-header">
        <h2>Project Details</h2>
        <button class="modal-close" @click="emit('close')">✕</button>
      </div>
      <div class="detail-body">
        <div class="detail-hero">
          <div class="detail-title-row">
            <h3>{{ project.name }}</h3>
            <span class="pill-badge-status" :class="project.statusClass">{{ project.status }}</span>
          </div>
          <p class="detail-client">Client: <strong>{{ project.client }}</strong></p>
          <!-- Derived status from assets -->
          <div class="asset-status-summary">
            <span class="detail-label" style="display:block;margin-bottom:6px;">Project Status (from Assets)</span>
            <span class="pill-badge-status" :class="derivedProjectStatus.class">{{ derivedProjectStatus.label }}</span>
          </div>
        </div>

        <!-- Project Files Display -->
        <div v-if="project.projects_files && project.projects_files.length > 0" class="detail-file-section">
          <span class="detail-label">Project Files ({{ project.projects_files.length }})</span>
          <div v-for="(fileUrl, idx) in project.projects_files" :key="idx" class="file-display-item">
            <div v-if="isImage(fileUrl)" class="file-preview-image">
              <img :src="fileUrl" :alt="'File ' + (idx + 1)" @click="openFileInNewTab(fileUrl)" style="cursor:pointer" />
            </div>
            <div v-else-if="isVideo(fileUrl)" class="file-preview-video">
              <video :src="fileUrl" controls style="width:100%;max-height:300px;border-radius:8px;"></video>
            </div>
            <div v-else class="file-preview-doc">
              <span class="file-icon">{{ getFileIcon(fileUrl) }}</span>
              <a :href="fileUrl" target="_blank" class="file-link">{{ getFileName(fileUrl) }}</a>
            </div>
          </div>
        </div>

        <div class="detail-grid">
          <div class="detail-item">
            <span class="detail-label">Description</span>
            <p class="detail-value">{{ project.description || 'No description provided' }}</p>
          </div>
          <div class="detail-item">
            <span class="detail-label">Manager Lead</span>
            <span class="detail-value">{{ project.manager }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Designer</span>
            <span class="detail-value">{{ project.designer || 'Not assigned' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Start Date</span>
            <span class="detail-value">{{ formatDateFull(project.startDate) }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Completed Date</span>
            <span class="detail-value" v-if="project.status === 'Completed' && project.raw?.completed_date">
              {{ formatDateFull(project.raw.completed_date) }}
            </span>
            <span class="detail-value" v-else>
              Not yet completed
            </span>
          </div>
        </div>
        
        <!-- Tasks Section -->
        <div class="project-tasks-section">
          <div class="tasks-section-header" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 16px;">
            <div style="display: flex; align-items: center; gap: 16px;">
              <span class="detail-label" style="margin-bottom: 0;">Tasks ({{ creativeStore.activeProjectTasks.length }})</span>
              
              <!-- List/Kanban/Timeline view Toggle -->
              <div class="view-toggle-group" style="display: flex; background: #e2e8f0; padding: 2px; border-radius: 6px;">
                <button 
                  type="button"
                  class="toggle-btn"
                  :style="taskViewMode === 'list' ? 'background: white; color: #0f172a; font-weight: 800; font-size: 10px; border: none; padding: 4px 10px; border-radius: 4px; cursor: pointer;' : 'background: transparent; color: #64748b; font-weight: 800; font-size: 10px; border: none; padding: 4px 10px; border-radius: 4px; cursor: pointer;'"
                  @click="taskViewMode = 'list'"
                >
                  LIST
                </button>
                <button 
                  type="button"
                  class="toggle-btn"
                  :style="taskViewMode === 'kanban' ? 'background: white; color: #0f172a; font-weight: 800; font-size: 10px; border: none; padding: 4px 10px; border-radius: 4px; cursor: pointer;' : 'background: transparent; color: #64748b; font-weight: 800; font-size: 10px; border: none; padding: 4px 10px; border-radius: 4px; cursor: pointer;'"
                  @click="taskViewMode = 'kanban'"
                >
                  KANBAN
                </button>
                <button 
                  type="button"
                  class="toggle-btn"
                  :style="taskViewMode === 'timeline' ? 'background: white; color: #0f172a; font-weight: 800; font-size: 10px; border: none; padding: 4px 10px; border-radius: 4px; cursor: pointer;' : 'background: transparent; color: #64748b; font-weight: 800; font-size: 10px; border: none; padding: 4px 10px; border-radius: 4px; cursor: pointer;'"
                  @click="taskViewMode = 'timeline'"
                >
                  TIMELINE
                </button>
              </div>
            </div>

            <button class="btn-add-task animate-hover" @click="openCreateTaskModal">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5V19"/><path d="M5 12H19"/></svg>
              Add Task
            </button>
          </div>

          <div v-if="creativeStore.tasksLoading" class="tasks-loading">Loading tasks...</div>
          <div v-else-if="creativeStore.activeProjectTasks.length === 0" class="tasks-empty">No tasks defined yet. Create tasks and assign designers.</div>
          <div v-else>
            <!-- List View -->
            <div v-if="taskViewMode === 'list'" class="tasks-list">
              <div v-for="task in creativeStore.activeProjectTasks" :key="task.task_id" class="task-item-row">
                <div class="task-item-left">
                  <span class="task-status-dot" :class="getTaskStatusClass(task.status)"></span>
                  <div class="task-item-info">
                    <span class="task-item-name">{{ task.task_name }}</span>
                    <span class="task-item-meta">
                      <span class="task-status-text" :class="getTaskStatusClass(task.status)">{{ task.status }}</span>
                      <span v-if="task.due_date" class="task-due"> · Due: {{ formatTaskDate(task.due_date) }}</span>
                    </span>
                    <div v-if="creativeStore.activeTaskDesignersMap[task.task_id] && creativeStore.activeTaskDesignersMap[task.task_id].length > 0" class="task-designers">
                      <span class="task-designer-label">Designers:</span>
                      <div class="task-designer-tags">
                        <span v-for="(name, idx) in creativeStore.activeTaskDesignersMap[task.task_id]" :key="idx" class="designer-tag">{{ name }}</span>
                      </div>
                    </div>
                    <div v-else class="task-no-designers">No designers assigned</div>
                  </div>
                </div>
                <div class="task-item-actions">
                  <button class="task-action-btn edit" title="Edit Task" @click="openEditTaskModal(task)">
                    <svg viewBox="0 0 24 24" width="13" height="13"><path d="M11 4H4C3.46957 4 2.96086 4.21071 2.58579 4.58579C2.21071 4.96086 2 5.46957 2 6V20C2 20.5304 2.21071 21.0391 2.58579 21.4142C2.96086 21.7893 3.46957 22 4 22H18C18.5304 22 19.0391 21.7893 19.4142 21.4142C19.7893 21.0391 20 20.5304 20 20V13" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M18.5 2.5C18.8978 2.10217 19.4374 1.87868 20 1.87868C20.5626 1.87868 21.1022 2.10217 21.5 2.5C21.8978 2.89782 22.1213 3.43739 22.1213 4C22.1213 4.56261 21.8978 5.10217 21.5 5.5L12 15L8 16L9 12L18.5 2.5Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>
                  </button>
                  <button class="task-action-btn delete" title="Delete Task" @click="deleteTask(task)">
                    <svg viewBox="0 0 24 24" width="13" height="13"><path d="M3 6H21" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M19 6V20C19 21 18 22 17 22H7C6 22 5 21 5 20V6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M8 6V4C8 3 9 2 10 2H14C15 2 16 3 16 4V6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>
                  </button>
                </div>
              </div>
            </div>

            <!-- Kanban Board View -->
            <div v-else-if="taskViewMode === 'kanban'" class="kanban-board-container">
              <div class="kanban-board">
                <div 
                  v-for="col in ['Pending', 'In Progress', 'Completed']" 
                  :key="col" 
                  class="kanban-column"
                  @dragover.prevent
                  @drop="handleTaskDrop($event, col)"
                >
                  <div class="kanban-column-header">
                    <span class="kanban-column-dot" :class="col.toLowerCase().replace(' ', '-')"></span>
                    <h4>{{ col }}</h4>
                    <span class="kanban-card-count">{{ creativeStore.activeProjectTasks.filter(t => t.status === col).length }}</span>
                  </div>
                  
                  <div class="kanban-column-body">
                    <div v-if="creativeStore.activeProjectTasks.filter(t => t.status === col).length === 0" class="kanban-column-empty">
                      No tasks here
                    </div>
                    <div 
                      v-for="task in creativeStore.activeProjectTasks.filter(t => t.status === col)" 
                      :key="task.task_id"
                      class="kanban-card"
                      draggable="true"
                      @dragstart="handleTaskDragStart($event, task)"
                    >
                      <div class="kanban-card-title">{{ task.task_name }}</div>
                      <p v-if="task.description" class="kanban-card-desc">{{ task.description }}</p>
                      <div class="kanban-card-meta">
                        <span v-if="task.due_date" class="kanban-card-date">
                          📅 {{ formatTaskDate(task.due_date) }}
                        </span>
                        <div v-if="creativeStore.activeTaskDesignersMap[task.task_id] && creativeStore.activeTaskDesignersMap[task.task_id].length > 0" class="kanban-card-designers">
                          👤 {{ creativeStore.activeTaskDesignersMap[task.task_id].join(', ') }}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Timeline View -->
            <ProjectGantt 
              v-else
              :tasks="creativeStore.activeProjectTasks"
              :designers-map="creativeStore.activeTaskDesignersMap"
              @update-dates="handleTaskDatesUpdate"
            />
          </div>
        </div>

        <!-- Assets Section -->
        <div class="project-assets-section">
          <span class="detail-label">Assets ({{ creativeStore.activeProjectAssets.length }})</span>
          <div v-if="creativeStore.assetsLoading" class="assets-loading">Loading assets...</div>
          <div v-else-if="creativeStore.activeProjectAssets.length === 0" class="assets-empty">No assets in this project yet.</div>
          <div v-else class="assets-list">
            <div v-for="asset in creativeStore.activeProjectAssets" :key="asset.asset_id" class="asset-wrapper">
              <div class="asset-item-row clickable" :class="{ 'has-creative-lead-comment': creativeStore.activeCurrentUserCommentedAssets.has(asset.asset_id) }" @click="viewAssetDetail(asset)">
                <div class="asset-item-icon">{{ getFileIconForType(asset.file_type) }}</div>
                <div class="asset-item-info">
                  <span class="asset-item-name">
                    {{ asset.asset_name }}
                    <span v-if="creativeStore.activeCurrentUserCommentedAssets.has(asset.asset_id)" class="creative-lead-comment-badge" title="You have commented on this asset">
                      <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M21 15C21 15.5304 20.7893 16.0391 20.4142 16.4142C20.0391 16.7893 19.5304 17 19 17H7L3 21V5C3 4.46957 3.21071 3.96086 3.58579 3.58579C3.96086 3.21071 4.46957 3 5 3H19C19.5304 3 20.0391 3.21071 20.4142 3.58579C20.7893 3.96086 21 4.46957 21 5V15Z"/></svg>
                      You commented
                    </span>
                  </span>
                  <span class="asset-item-meta">{{ asset.file_name }} · {{ asset.author }}</span>
                </div>
                <span class="asset-item-status pill-badge-status" :class="getStatusClassFromAssets(asset.status)">{{ asset.status }}</span>
              </div>
              
              <!-- Asset Comments Accordion Toggle -->
              <div class="asset-comments-toggle">
                <button class="btn-toggle-comments" @click.stop="toggleAssetComments(asset)">
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15C21 15.5304 20.7893 16.0391 20.4142 16.4142C20.0391 16.7893 19.5304 17 19 17H7L3 21V5C3 4.46957 3.21071 3.96086 3.58579 3.58579C3.96086 3.21071 4.46957 3 5 3H19C19.5304 3 20.0391 3.21071 20.4142 3.58579C20.7893 3.96086 21 4.46957 21 5V15Z"/></svg>
                  Comments ({{ (creativeStore.activeAssetCommentsMap[asset.asset_id] || []).length }})
                  <span v-if="expandedAssetId === asset.asset_id" class="toggle-arrow">▲</span>
                  <span v-else class="toggle-arrow">▼</span>
                </button>
                <button class="btn-add-asset-comment" @click.stop="openAssetCommentModal(asset)" title="Add comment on this asset">
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5V19"/><path d="M5 12H19"/></svg>
                  Add
                </button>
              </div>

              <!-- Expanded Comments -->
              <div v-if="expandedAssetId === asset.asset_id" class="asset-comments-expanded">
                <div v-if="creativeStore.commentsLoading" class="asset-comments-loading">Loading comments...</div>
                <div v-else-if="!creativeStore.activeAssetCommentsMap[asset.asset_id] || creativeStore.activeAssetCommentsMap[asset.asset_id].length === 0" class="asset-comments-empty">No comments on this asset yet.</div>
                <div v-else class="asset-comments-list">
                  <div v-for="c in (creativeStore.activeAssetCommentsMap[asset.asset_id] || [])" :key="c.comment_id" class="asset-comment-item">
                    <div class="asset-comment-header">
                      <span class="asset-comment-author">{{ c.author }}</span>
                      <span class="asset-comment-date">{{ formatDateTime(c.created_at) }}</span>
                      <button v-if="authStore.user?.id === c.comment_by" class="asset-comment-delete-btn" @click.stop="deleteAssetComment(c.comment_id, asset.asset_id)" title="Delete comment">✕</button>
                    </div>
                    <div class="asset-comment-text">{{ c.comment }}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Comments Section -->
        <div class="project-comments-section">
          <div class="comments-section-header">
            <span class="detail-label">Comments ({{ creativeStore.activeProjectComments.length }})</span>
            <button class="btn-add-comment" @click="openProjectCommentModal">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5V19"/><path d="M5 12H19"/></svg>
              Add Comment
            </button>
          </div>
          <div v-if="creativeStore.commentsLoading" class="comments-loading">Loading comments...</div>
          <div v-else-if="creativeStore.activeProjectComments.length === 0" class="comments-empty">No comments on this project yet.</div>
          <div v-else class="comments-list">
            <div v-for="c in creativeStore.activeProjectComments" :key="c.comment_id" class="comment-item">
              <div class="comment-header">
                <span class="comment-author">{{ c.author }}</span>
                <span class="comment-date">{{ formatDateTime(c.created_at) }}</span>
                <button v-if="authStore.user?.id === c.comment_by" class="comment-delete-btn" @click="deleteProjectComment(c.comment_id)" title="Delete comment">✕</button>
              </div>
              <div class="comment-text">{{ c.comment }}</div>
            </div>
          </div>
        </div>

        <div class="detail-actions">
          <button class="btn btn-secondary" @click="emit('close')">Close</button>
        </div>
      </div>
    </div>

    <!-- Embedded Task Creation/Editing Modal -->
    <CreativeTaskModal
      v-if="showTaskModal"
      :show="showTaskModal"
      :task="editingTask"
      :project-id="project.project_id || project.id"
      :designers-list="designersList"
      @close="showTaskModal = false"
      @saved="onTaskSaved"
    />

    <!-- Asset comment modal -->
    <div v-if="showAssetCommentModal && commentingAsset" class="modal-overlay" @click.self="showAssetCommentModal = false">
      <div class="modal-card comment-card">
        <div class="modal-header">
          <h2>Add Comment on Asset</h2>
          <button class="modal-close" @click="showAssetCommentModal = false">✕</button>
        </div>
        <div class="modal-body-form">
          <div class="form-group">
            <label>Asset</label>
            <div class="comment-asset-info">{{ commentingAsset.asset_name }}</div>
          </div>
          <div class="form-group">
            <label>Your Comment <span class="req">*</span></label>
            <textarea v-model="newAssetComment" rows="4" placeholder="Enter your comment or feedback about this asset..." class="comment-textarea"></textarea>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn-cancel" @click="showAssetCommentModal = false">Cancel</button>
            <button type="button" class="btn-primary" :disabled="assetCommentLoading || !newAssetComment.trim()" @click="submitAssetComment">
              {{ assetCommentLoading ? 'Submitting...' : 'Submit Comment' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Project comment modal -->
    <div v-if="showProjectCommentModal" class="modal-overlay" @click.self="showProjectCommentModal = false">
      <div class="modal-card comment-card">
        <div class="modal-header">
          <h2>Add Comment to Project</h2>
          <button class="modal-close" @click="showProjectCommentModal = false">✕</button>
        </div>
        <div class="modal-body-form">
          <div class="form-group">
            <label>Your Comment <span class="req">*</span></label>
            <textarea v-model="newProjectComment" rows="4" placeholder="Enter your comment or feedback about this project..." class="comment-textarea"></textarea>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn-cancel" @click="showProjectCommentModal = false">Cancel</button>
            <button type="button" class="btn-primary" :disabled="projectCommentLoading || !newProjectComment.trim()" @click="submitProjectComment">
              {{ projectCommentLoading ? 'Submitting...' : 'Submit Comment' }}
            </button>
          </div>
        </div>
      </div>
    </div>

  </div>
</template>

<style scoped>
.detail-body { padding: 24px; }
.detail-hero { margin-bottom: 20px; padding-bottom: 16px; border-bottom: 1px solid #f1f5f9; }
.detail-title-row { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; }
.detail-title-row h3 { font-size: 20px; font-weight: 700; color: #0f172a; margin: 0; }
.detail-client { font-size: 14px; color: #64748b; margin: 0; }

/* File display in detail */
.detail-file-section { margin-bottom: 20px; padding-bottom: 16px; border-bottom: 1px solid #f1f5f9; }
.detail-file-section .detail-label { margin-bottom: 8px; display: block; }
.file-display-item { margin-bottom: 12px; }
.file-display-item:last-child { margin-bottom: 0; }
.file-preview-image img { width: 100%; max-height: 300px; object-fit: cover; border-radius: 8px; }
.file-preview-video video { width: 100%; max-height: 300px; border-radius: 8px; }
.file-preview-doc {
  display: flex; align-items: center; gap: 8px;
  padding: 10px 12px; background: #f8fafc; border-radius: 8px;
}
.file-preview-doc .file-icon { font-size: 20px; }
.file-link { font-size: 13px; color: #0152cc; font-weight: 500; text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.file-link:hover { text-decoration: underline; }

.detail-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 24px; }
.detail-item { display: flex; flex-direction: column; gap: 4px; }
.detail-label { font-size: 11px; font-weight: 600; color: #9ca3af; text-transform: uppercase; letter-spacing: 0.3px; }
.detail-value { font-size: 14px; color: #334155; margin: 0; }
.detail-item:first-child { grid-column: span 2; }
.asset-status-summary { margin-top: 12px; }

/* Assets Section in Detail */
.project-assets-section { margin-bottom: 20px; padding-bottom: 16px; border-bottom: 1px solid #f1f5f9; }
.project-assets-section .detail-label { margin-bottom: 12px; display: block; }
.assets-loading, .assets-empty { font-size: 13px; color: #94a3b8; padding: 20px; text-align: center; }
.assets-list { display: flex; flex-direction: column; gap: 8px; }
.asset-item-row {
  display: flex; align-items: center; gap: 12px;
  padding: 10px 12px; background: #f8fafc; border-radius: 8px;
}
.asset-item-row.clickable { cursor: pointer; }
.asset-item-row.clickable:hover { background: #eff6ff; }
.asset-item-icon { font-size: 20px; flex-shrink: 0; }
.asset-item-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.asset-item-name { font-size: 13px; font-weight: 600; color: #334155; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.asset-item-meta { font-size: 11px; color: #94a3b8; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.asset-item-status { flex-shrink: 0; }
.creative-lead-comment-badge {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 10px;
  font-weight: 600;
  color: #0152cc;
  background: #e0edff;
  padding: 2px 6px;
  border-radius: 4px;
  white-space: nowrap;
  flex-shrink: 0;
}
.has-creative-lead-comment {
  background: #eef4ff !important;
  border-left: 3px solid #0152cc;
}
.has-creative-lead-comment:hover {
  background: #dbeafe !important;
}
.asset-wrapper {
  display: flex;
  flex-direction: column;
  gap: 0;
  border-radius: 8px;
  overflow: hidden;
}
.asset-comments-toggle {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 12px;
  background: #f8fafc;
  border-top: 1px solid #eef2f6;
}
.btn-toggle-comments {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: none;
  border: none;
  font-size: 11px;
  color: #64748b;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 4px;
  font-family: inherit;
}
.btn-toggle-comments:hover {
  background: #eef2f6;
  color: #0152cc;
}
.toggle-arrow {
  font-size: 8px;
  margin-left: 2px;
}
.btn-add-asset-comment {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: auto;
  background: none;
  border: 1px dashed #cbd5e1;
  font-size: 10px;
  color: #0152cc;
  cursor: pointer;
  padding: 2px 8px;
  border-radius: 4px;
  font-family: inherit;
  font-weight: 600;
}
.btn-add-asset-comment:hover {
  border-color: #0152cc;
  background: #eff6ff;
}
.asset-comments-expanded {
  background: #f1f5f9;
  padding: 8px 12px;
  border-top: 1px solid #e2e8f0;
}
.asset-comments-loading,
.asset-comments-empty {
  font-size: 11px;
  color: #94a3b8;
  padding: 8px;
  text-align: center;
}
.asset-comments-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.asset-comment-item {
  padding: 8px 10px;
  background: white;
  border-radius: 6px;
  border-left: 3px solid #0152cc;
}
.asset-comment-header {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
}
.asset-comment-author {
  font-size: 11px;
  font-weight: 700;
  color: #334155;
}
.asset-comment-date {
  font-size: 10px;
  color: #94a3b8;
}
.asset-comment-delete-btn {
  margin-left: auto;
  background: none;
  border: none;
  color: #9ca3af;
  cursor: pointer;
  font-size: 10px;
  padding: 1px 4px;
  border-radius: 3px;
}
.asset-comment-delete-btn:hover {
  background: #fef2f2;
  color: #ef4444;
}
.asset-comment-text {
  font-size: 12px;
  color: #475569;
  line-height: 1.4;
  white-space: pre-wrap;
}
.comment-asset-info {
  font-size: 13px;
  font-weight: 600;
  color: #334155;
  padding: 6px 10px;
  background: #f8fafc;
  border-radius: 6px;
}

.detail-actions { display: flex; justify-content: flex-end; gap: 10px; padding-top: 16px; border-top: 1px solid #f1f5f9; }

/* ===== TASKS SECTION ===== */
.project-tasks-section { margin-bottom: 20px; padding-bottom: 16px; border-bottom: 1px solid #f1f5f9; }
.tasks-section-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.tasks-section-header .detail-label { margin-bottom: 0; }
.btn-add-task {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 5px 10px; border-radius: 6px; border: 1px solid #e2e8f0;
  background: white; font-size: 11px; font-weight: 600; color: #0152cc; cursor: pointer;
  transition: all 0.15s;
}
.btn-add-task:hover { background: #eff6ff; border-color: #0152cc; }
.tasks-loading, .tasks-empty { font-size: 13px; color: #94a3b8; padding: 16px; text-align: center; }
.tasks-list { display: flex; flex-direction: column; gap: 8px; }
.task-item-row {
  display: flex; align-items: flex-start; justify-content: space-between;
  padding: 10px 12px; background: #f8fafc; border-radius: 8px; gap: 8px;
}
.task-item-left { display: flex; align-items: flex-start; gap: 10px; flex: 1; min-width: 0; }
.task-status-dot {
  width: 8px; height: 8px; border-radius: 50%; margin-top: 5px; flex-shrink: 0;
}
.task-status-dot.planning { background: #94a3b8; }
.task-status-dot.progress { background: #0152cc; }
.task-status-dot.completed { background: #10b981; }
.task-item-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.task-item-name { font-size: 13px; font-weight: 600; color: #334155; }
.task-item-meta { font-size: 11px; color: #94a3b8; }
.task-status-text { font-weight: 600; }
.task-status-text.planning { color: #94a3b8; }
.task-status-text.progress { color: #0152cc; }
.task-status-text.completed { color: #10b981; }
.task-due { color: #94a3b8; }
.task-designers { display: flex; align-items: center; gap: 6px; margin-top: 4px; flex-wrap: wrap; }
.task-designer-label { font-size: 10px; color: #94a3b8; text-transform: uppercase; }
.task-designer-tags { display: flex; gap: 4px; flex-wrap: wrap; }
.designer-tag {
  font-size: 10px; padding: 2px 6px; border-radius: 4px;
  background: #e0f2fe; color: #0369a1; font-weight: 500;
}
.task-no-designers { font-size: 11px; color: #f59e0b; margin-top: 2px; }
.task-item-actions { display: flex; gap: 2px; flex-shrink: 0; }
.task-action-btn {
  width: 26px; height: 26px; border-radius: 4px; border: none;
  display: flex; align-items: center; justify-content: center;
  cursor: pointer; background: transparent; color: #9ca3af; transition: all 0.15s;
}
.task-action-btn.edit:hover { background: #eff6ff; color: #3b82f6; }
.task-action-btn.delete:hover { background: #fef2f2; color: #ef4444; }

/* ===== COMMENTS SECTION ===== */
.project-comments-section { margin-bottom: 20px; padding-bottom: 16px; border-bottom: 1px solid #f1f5f9; }
.comments-section-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.comments-section-header .detail-label { margin-bottom: 0; }
.btn-add-comment {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 5px 10px; border-radius: 6px; border: 1px solid #e2e8f0;
  background: white; font-size: 11px; font-weight: 600; color: #0152cc; cursor: pointer;
  transition: all 0.15s;
}
.btn-add-comment:hover { background: #eff6ff; border-color: #0152cc; }
.comments-loading, .comments-empty { font-size: 13px; color: #94a3b8; padding: 16px; text-align: center; }
.comments-list { display: flex; flex-direction: column; gap: 10px; }
.comment-item {
  padding: 12px; background: #f8fafc; border-radius: 8px;
  border-left: 3px solid #e2e8f0;
}
.comment-header { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; flex-wrap: wrap; }
.comment-author { font-size: 12px; font-weight: 600; color: #334155; }
.comment-date { font-size: 11px; color: #94a3b8; }
.comment-delete-btn {
  margin-left: auto; background: none; border: none; color: #ef4444;
  cursor: pointer; font-size: 12px; padding: 2px 4px; border-radius: 4px;
}
.comment-delete-btn:hover { background: #fef2f2; }
.comment-text { font-size: 13px; color: #475569; line-height: 1.5; white-space: pre-wrap; }
.comment-card { width: 480px; }
.comment-textarea { resize: vertical; min-height: 100px; }

/* Kanban Board */
.kanban-board-container {
  margin-top: 16px;
  overflow-x: auto;
  padding-bottom: 8px;
}
.kanban-board {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
  min-width: 600px;
}
.kanban-column {
  background: #f8fafc;
  border: 1px solid #edf2f7;
  border-radius: 10px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  min-height: 320px;
}
.kanban-column-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}
.kanban-column-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
.kanban-column-dot.pending { background: #d97706; }
.kanban-column-dot.in-progress { background: #0152cc; }
.kanban-column-dot.completed { background: #16a34a; }
.kanban-column-header h4 {
  font-size: 13px;
  font-weight: 700;
  color: #1e293b;
  margin: 0;
  flex: 1;
}
.kanban-card-count {
  font-size: 10px;
  font-weight: 700;
  padding: 2px 6px;
  background: #cbd5e1;
  color: #475569;
  border-radius: 99px;
}
.kanban-column-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1;
}
.kanban-column-empty {
  border: 2px dashed #e2e8f0;
  border-radius: 8px;
  padding: 16px;
  text-align: center;
  font-size: 11px;
  color: #94a3b8;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1;
  background: #fff;
}
.kanban-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 12px;
  cursor: grab;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
  transition: transform 0.15s, box-shadow 0.15s, border-color 0.15s;
}
.kanban-card:hover {
  transform: translateY(-1px);
  box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);
  border-color: #cbd5e1;
}
.kanban-card:active {
  cursor: grabbing;
}
.kanban-card-title {
  font-size: 12px;
  font-weight: 600;
  color: #334155;
  margin-bottom: 4px;
}
.kanban-card-desc {
  font-size: 11px;
  color: #64748b;
  margin-bottom: 8px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.kanban-card-meta {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 10px;
  color: #94a3b8;
}
.kanban-card-designers {
  font-weight: 600;
  color: #64748b;
}

/* Modal Overlay and Basic Modals styling in detail modal */
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(15, 23, 42, 0.3);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}
.modal-card {
  background: white;
  border-radius: 12px;
  width: 500px;
  max-width: 95%;
  max-height: 90vh;
  overflow-y: auto;
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04);
  display: flex;
  flex-direction: column;
}
.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 24px;
  border-bottom: 1px solid #f1f5f9;
}
.modal-header h2 {
  font-size: 16px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}
.modal-close {
  background: none;
  border: none;
  font-size: 16px;
  color: #94a3b8;
  cursor: pointer;
}
.modal-body-form {
  padding: 24px;
}
.comment-card {
  width: 480px;
}
.comment-textarea {
  width: 100%;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 8px 12px;
  font-size: 13px;
  outline: none;
  font-family: inherit;
  box-sizing: border-box;
  resize: vertical;
  min-height: 100px;
}
.comment-textarea:focus {
  border-color: #0152cc;
}
.form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
}
.form-group label {
  font-size: 12px;
  font-weight: 600;
  color: #475569;
}
.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 12px;
}
.btn-cancel {
  padding: 8px 16px;
  border-radius: 6px;
  border: 1px solid #e2e8f0;
  background: white;
  font-size: 12px;
  font-weight: 600;
  color: #64748b;
  cursor: pointer;
}
.btn-primary {
  padding: 8px 16px;
  border-radius: 6px;
  border: none;
  background: #0152cc;
  font-size: 12px;
  font-weight: 600;
  color: white;
  cursor: pointer;
}
</style>
