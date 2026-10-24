<template>
  <div class="project-gantt-container">
    <!-- Controls Toolbar -->
    <div class="gantt-toolbar">
      <div class="toolbar-left">
        <span class="toolbar-title">Project Schedule Timeline</span>
        <span v-if="readOnly" class="toolbar-readonly-badge">View Only</span>
      </div>
      <div class="toolbar-right">
        <!-- Scale Selector -->
        <div class="btn-group">
          <button 
            v-for="scaleOpt in ['day', 'week', 'month']" 
            :key="scaleOpt"
            class="btn-scale"
            :class="{ active: scale === scaleOpt }"
            @click="scale = scaleOpt"
          >
            {{ scaleOpt.toUpperCase() }}S
          </button>
        </div>
      </div>
    </div>

    <!-- Gantt Main Board -->
    <div v-if="localTasks.length === 0" class="gantt-empty">
      No tasks scheduled with valid dates. Add a Start Date and Due Date to tasks to view them on the timeline.
    </div>
    <div v-else class="gantt-board" ref="boardRef">
      <!-- Grid Columns Header -->
      <div class="gantt-header-row">
        <div class="gantt-task-meta-header">Task & Assigned Designers</div>
        <div class="gantt-timeline-grid-header">
          <div 
            v-for="(header, idx) in gridHeaders" 
            :key="idx" 
            class="grid-header-col"
            :style="{ width: colWidthPct + '%' }"
          >
            {{ header }}
          </div>
        </div>
      </div>

      <!-- Gantt Task Rows -->
      <div class="gantt-rows-container">
        <!-- Background Grid Lines Overlay -->
        <div class="grid-lines-overlay">
          <div 
            v-for="i in totalCols" 
            :key="i" 
            class="grid-line-col"
            :style="{ width: colWidthPct + '%' }"
          ></div>
        </div>

        <div 
          v-for="task in localTasks" 
          :key="task.task_id" 
          class="gantt-task-row"
        >
          <!-- Left Col: Metadata -->
          <div class="gantt-task-meta-cell">
            <span class="task-row-status-dot" :class="task.statusClass || getTaskStatusClass(task.status)"></span>
            <div class="task-row-info">
              <span class="task-row-name">{{ task.task_name }}</span>
              <div class="task-row-tags">
                <span class="task-row-badge" :class="task.statusClass || getTaskStatusClass(task.status)">{{ task.displayStatus || (['Approval', 'Approved'].includes(task.status) ? 'Approved' : (task.status === 'Completed' || task.status === 'Submitted' ? 'Waiting for Feedback' : task.status)) }}</span>
                <span v-if="designersMap[task.task_id] && designersMap[task.task_id].length > 0" class="task-row-assignees">
                  👤 {{ designersMap[task.task_id].join(', ') }}
                </span>
              </div>
            </div>
          </div>

          <!-- Right Col: Bar Slot -->
          <div class="gantt-timeline-bar-cell">
            <div 
              class="gantt-task-bar"
              :class="[task.statusClass || getTaskStatusClass(task.status), { 'is-overdue': isOverdue(task), 'is-read-only': readOnly }]"
              :style="{ 
                left: getBarLeft(task) + '%', 
                width: getBarWidth(task) + '%' 
              }"
              @pointerdown="onPointerDown($event, task, 'drag')"
            >
              <div class="bar-label">{{ task.task_name }}</div>
              
              <!-- Resize Handle (Right Side) -->
              <div 
                v-if="!readOnly" 
                class="bar-resize-handle"
                @pointerdown.stop="onPointerDown($event, task, 'resize')"
              ></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue'

const props = defineProps({
  tasks: {
    type: Array,
    required: true
  },
  designersMap: {
    type: Object,
    default: () => ({})
  },
  readOnly: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['update-dates'])

const scale = ref('week') // 'day' | 'week' | 'month'
const boardRef = ref(null)

// Local state for dragging & resizing
const localTasks = ref([])
const activeDrag = ref(null)

// Initialize and watch parent tasks
watch(() => props.tasks, (newVal) => {
  localTasks.value = (newVal || []).map(t => {
    // If no start_date, fallback to created_at or due_date - 5 days
    const createdStr = t.created_at || new Date().toISOString()
    const rawStart = t.start_date || t.created_at
    const start = rawStart ? new Date(rawStart) : new Date(Date.now() - 5 * 24 * 60 * 60 * 1000)
    
    // If no due_date, fallback to start + 5 days
    const due = t.due_date ? new Date(t.due_date) : new Date(start.getTime() + 5 * 24 * 60 * 60 * 1000)

    return {
      ...t,
      parsedStart: start,
      parsedDue: due
    }
  })
}, { immediate: true, deep: true })

// Schedule boundaries
const scheduleBounds = computed(() => {
  if (localTasks.value.length === 0) return { min: new Date(), max: new Date() }
  
  let minTime = Infinity
  let maxTime = -Infinity

  localTasks.value.forEach(t => {
    if (t.parsedStart.getTime() < minTime) minTime = t.parsedStart.getTime()
    if (t.parsedDue.getTime() > maxTime) maxTime = t.parsedDue.getTime()
  })

  // Padding: add 2 days on left, 5 days on right
  const min = new Date(minTime - 2 * 24 * 60 * 60 * 1000)
  const max = new Date(maxTime + 5 * 24 * 60 * 60 * 1000)
  
  return { min, max }
})

// Column computation based on zoom scale
const totalCols = computed(() => {
  const diffTime = scheduleBounds.value.max.getTime() - scheduleBounds.value.min.getTime()
  const diffDays = Math.ceil(diffTime / (24 * 60 * 60 * 1000))
  
  if (scale.value === 'day') return Math.max(diffDays, 7)
  if (scale.value === 'week') return Math.max(Math.ceil(diffDays / 7), 4)
  return Math.max(Math.ceil(diffDays / 30), 3) // month scale
})

const colWidthPct = computed(() => 100 / totalCols.value)

const gridHeaders = computed(() => {
  const headers = []
  const start = new Date(scheduleBounds.value.min.getTime())
  
  for (let i = 0; i < totalCols.value; i++) {
    if (scale.value === 'day') {
      headers.push(start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }))
      start.setDate(start.getDate() + 1)
    } else if (scale.value === 'week') {
      headers.push('Wk ' + getWeekNumber(start))
      start.setDate(start.getDate() + 7)
    } else {
      headers.push(start.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }))
      start.setMonth(start.getMonth() + 1)
    }
  }
  return headers
})

function getWeekNumber(d) {
  const date = new Date(d.getTime())
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() + 3 - (date.getDay() + 6) % 7)
  const week1 = new Date(date.getFullYear(), 0, 4)
  return 1 + Math.round(((date.getTime() - week1.getTime()) / 86400000 - 3 + (week1.getDay() + 6) % 7) / 7)
}

// Visual positions
function getBarLeft(task) {
  const minTime = scheduleBounds.value.min.getTime()
  const maxTime = scheduleBounds.value.max.getTime()
  const taskStart = task.parsedStart.getTime()
  
  const val = ((taskStart - minTime) / (maxTime - minTime)) * 100
  return Math.max(0, Math.min(val, 99))
}

function getBarWidth(task) {
  const minTime = scheduleBounds.value.min.getTime()
  const maxTime = scheduleBounds.value.max.getTime()
  const taskStart = task.parsedStart.getTime()
  const taskEnd = task.parsedDue.getTime()
  
  const val = ((taskEnd - taskStart) / (maxTime - minTime)) * 100
  return Math.max(3, Math.min(val, 100 - getBarLeft(task)))
}

function isOverdue(task) {
  return task.status !== 'Completed' && task.status !== 'Approval' && task.status !== 'Approved' && task.status !== 'Submitted' && task.parsedDue.getTime() < Date.now()
}

function getTaskStatusClass(status) {
  const map = {
    'Completed': 'submitted',
    'Approved': 'completed',
    'Approval': 'completed',
    'Submitted': 'submitted',
    'In Progress': 'inprogress',
    'Revise': 'revision',
    'Revision': 'revision',
    'Pending': 'pending'
  }
  return map[status] || 'pending'
}

// Pointer Events for dragging and resizing
function onPointerDown(e, task, type) {
  if (props.readOnly) return
  
  e.preventDefault()
  boardRef.value.setPointerCapture(e.pointerId)
  
  const bounds = boardRef.value.getBoundingClientRect()
  const gridWidth = bounds.width - 240 // Subtract left column offset
  
  activeDrag.value = {
    taskId: task.task_id,
    type,
    startX: e.clientX,
    startLeft: getBarLeft(task),
    startWidth: getBarWidth(task),
    gridWidth,
    originalStart: new Date(task.parsedStart),
    originalDue: new Date(task.parsedDue),
    pointerId: e.pointerId
  }
  
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
}

function onPointerMove(e) {
  if (!activeDrag.value) return
  
  const drag = activeDrag.value
  const deltaX = e.clientX - drag.startX
  const deltaPct = (deltaX / drag.gridWidth) * 100
  
  const minTime = scheduleBounds.value.min.getTime()
  const maxTime = scheduleBounds.value.max.getTime()
  const totalDuration = maxTime - minTime
  
  const taskIndex = localTasks.value.findIndex(t => t.task_id === drag.taskId)
  if (taskIndex === -1) return
  
  const task = localTasks.value[taskIndex]
  const deltaDays = Math.round((deltaPct / 100) * (totalDuration / (24 * 60 * 60 * 1000)))

  if (drag.type === 'drag') {
    const newStart = new Date(drag.originalStart.getTime() + deltaDays * 24 * 60 * 60 * 1000)
    const newDue = new Date(drag.originalDue.getTime() + deltaDays * 24 * 60 * 60 * 1000)
    
    task.parsedStart = newStart
    task.parsedDue = newDue
  } else if (drag.type === 'resize') {
    const newDue = new Date(drag.originalDue.getTime() + deltaDays * 24 * 60 * 60 * 1000)
    // Make sure due date is at least 1 day after start date
    const minDue = new Date(task.parsedStart.getTime() + 1 * 24 * 60 * 60 * 1000)
    
    task.parsedDue = newDue.getTime() >= minDue.getTime() ? newDue : minDue
  }
}

function onPointerUp(e) {
  if (!activeDrag.value) return
  
  const drag = activeDrag.value
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  
  try {
    boardRef.value.releasePointerCapture(drag.pointerId)
  } catch (err) {}
  
  const task = localTasks.value.find(t => t.task_id === drag.taskId)
  if (task) {
    emit('update-dates', {
      task_id: task.task_id,
      start_date: task.parsedStart.toISOString(),
      due_date: task.parsedDue.toISOString()
    })
  }
  
  activeDrag.value = null
}
</script>

<style scoped>
.project-gantt-container {
  display: flex;
  flex-direction: column;
  background: white;
  border-radius: 12px;
  border: 1px solid #e2e8f0;
  overflow: hidden;
  margin-top: 16px;
}

/* Toolbar */
.gantt-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 20px;
  background: #f8fafc;
  border-bottom: 1px solid #e2e8f0;
}

.toolbar-left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.toolbar-title {
  font-size: 14px;
  font-weight: 700;
  color: #1e293b;
}

.toolbar-readonly-badge {
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
  background: #f1f5f9;
  padding: 2px 8px;
  border-radius: 4px;
  border: 1px solid #e2e8f0;
}

.btn-group {
  display: flex;
  background: #cbd5e1;
  padding: 2px;
  border-radius: 6px;
}

.btn-scale {
  background: transparent;
  border: none;
  font-size: 10px;
  font-weight: 800;
  padding: 4px 10px;
  border-radius: 4px;
  color: #64748b;
  cursor: pointer;
  transition: all 0.2s;
}

.btn-scale.active {
  background: white;
  color: #0f172a;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
}

/* Empty View */
.gantt-empty {
  padding: 40px;
  text-align: center;
  color: #64748b;
  font-size: 13px;
  background: #fafbfc;
}

/* Gantt Board Area */
.gantt-board {
  display: flex;
  flex-direction: column;
  width: 100%;
  overflow-x: auto;
  user-select: none;
  touch-action: none;
}

/* Row Header */
.gantt-header-row {
  display: flex;
  background: #f1f5f9;
  border-bottom: 1px solid #cbd5e1;
  font-size: 11px;
  font-weight: 800;
  color: #475569;
}

.gantt-task-meta-header {
  width: 240px;
  padding: 12px 16px;
  flex-shrink: 0;
  border-right: 1px solid #cbd5e1;
}

.gantt-timeline-grid-header {
  flex-grow: 1;
  display: flex;
}

.grid-header-col {
  padding: 12px 4px;
  text-align: center;
  border-right: 1px solid #e2e8f0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Gantt rows container */
.gantt-rows-container {
  position: relative;
  display: flex;
  flex-direction: column;
}

/* Grid Lines Overlay background */
.grid-lines-overlay {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 240px;
  right: 0;
  display: flex;
  pointer-events: none;
}

.grid-line-col {
  height: 100%;
  border-right: 1px solid #f1f5f9;
}

/* Gantt task row */
.gantt-task-row {
  display: flex;
  border-bottom: 1px solid #e2e8f0;
  position: relative;
  background: transparent;
}

.gantt-task-row:hover {
  background: rgba(248, 250, 252, 0.5);
}

.gantt-task-meta-cell {
  width: 240px;
  padding: 12px 16px;
  flex-shrink: 0;
  border-right: 1px solid #e2e8f0;
  display: flex;
  align-items: center;
  gap: 10px;
  z-index: 2;
  background: white;
}

.gantt-timeline-bar-cell {
  flex-grow: 1;
  position: relative;
  height: 52px;
}

.task-row-status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}

.task-row-status-dot.completed { background: #10b981; }
.task-row-status-dot.submitted { background: #f59e0b; }
.task-row-status-dot.revision { background: #ef4444; }
.task-row-status-dot.inprogress { background: #0152cc; }
.task-row-status-dot.pending { background: #94a3b8; }
.task-row-status-dot.onhold { background: #f59e0b; }

.task-row-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.task-row-name {
  font-size: 13px;
  font-weight: 700;
  color: #1e293b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.task-row-tags {
  display: flex;
  align-items: center;
  gap: 6px;
}

.task-row-badge {
  font-size: 9px;
  font-weight: 800;
  padding: 1px 4px;
  border-radius: 3px;
  text-transform: uppercase;
}

.task-row-badge.completed { background: #e6f7f0; color: #10b981; }
.task-row-badge.submitted { background: #fef9c3; color: #854d0e; }
.task-row-badge.revision { background: #fee2e2; color: #b91c1c; }
.task-row-badge.inprogress { background: #e0ebff; color: #0152cc; }
.task-row-badge.pending { background: #f1f5f9; color: #64748b; }
.task-row-badge.onhold { background: #fef3c7; color: #d97706; }

.task-row-assignees {
  font-size: 10px;
  color: #64748b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Timeline bars */
.gantt-task-bar {
  position: absolute;
  top: 12px;
  height: 28px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  padding: 0 12px;
  cursor: grab;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.05);
  transition: box-shadow 0.2s;
  z-index: 10;
  overflow: hidden;
}

.gantt-task-bar.is-read-only {
  cursor: default;
}

.gantt-task-bar.is-read-only:active {
  cursor: default;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.05);
}

.gantt-task-bar.completed { background: #10b981; color: white; }
.gantt-task-bar.submitted { background: #f59e0b; color: white; }
.gantt-task-bar.revision { background: #ef4444; color: white; }
.gantt-task-bar.inprogress { background: #0152cc; color: white; }
.gantt-task-bar.pending { background: #cbd5e1; color: #475569; }
.gantt-task-bar.onhold { background: #f59e0b; color: white; }

.gantt-task-bar.is-overdue {
  background: #ef4444 !important;
  color: white !important;
  animation: pulse-border 2s infinite;
}

.bar-label {
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  pointer-events: none;
  flex-grow: 1;
}

/* Drag to extend handle */
.bar-resize-handle {
  position: absolute;
  right: 0;
  top: 0;
  bottom: 0;
  width: 8px;
  cursor: ew-resize;
  background: rgba(255, 255, 255, 0.15);
  transition: background 0.2s;
}

.bar-resize-handle:hover {
  background: rgba(255, 255, 255, 0.4);
}

@keyframes pulse-border {
  0% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.4); }
  70% { box-shadow: 0 0 0 6px rgba(239, 68, 68, 0); }
  100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0); }
}
</style>
