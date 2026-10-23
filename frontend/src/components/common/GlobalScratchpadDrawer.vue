<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { usePersonalNotesStore } from '../../stores/personalNotes'
import { useAuthStore } from '../../stores/auth'

const router = useRouter()
const notesStore = usePersonalNotesStore()
const authStore = useAuthStore()

// Drawer State
const isOpen = ref(false)
const activeTab = ref('memo') // 'memo' | 'sticky' | 'todo'

// Local state for memo auto-save
const memoContent = ref('')
const memoSavedNotice = ref(false)
let memoSaveTimeout = null

// New sticky note inside drawer
const stickyTitle = ref('')
const stickyContent = ref('')
const stickyColor = ref('yellow')
const stickySuccess = ref(false)

// New mini todo inside drawer
const newTodoText = ref('')

onMounted(() => {
  notesStore.loadBoard()
  memoContent.value = notesStore.scratchpadMemo || ''
})

watch(() => notesStore.scratchpadMemo, (newVal) => {
  if (!memoSaveTimeout) {
    memoContent.value = newVal || ''
  }
})

function toggleDrawer() {
  isOpen.value = !isOpen.value
  if (isOpen.value) {
    memoContent.value = notesStore.scratchpadMemo || ''
  }
}

function handleMemoInput() {
  clearTimeout(memoSaveTimeout)
  memoSaveTimeout = setTimeout(() => {
    notesStore.saveScratchpadMemo(memoContent.value)
    memoSavedNotice.value = true
    setTimeout(() => { memoSavedNotice.value = false }, 1500)
  }, 400)
}

function handleAddStickyFromDrawer() {
  const title = stickyTitle.value.trim() || 'New Quick Note'
  const content = stickyContent.value.trim() || ''
  notesStore.addStickyNote(title, content, stickyColor.value)
  stickyTitle.value = ''
  stickyContent.value = ''
  stickySuccess.value = true
  setTimeout(() => { stickySuccess.value = false }, 2000)
}

function handleAddMiniTodo() {
  if (!newTodoText.value.trim()) return
  // Add to first column or to-do column
  const targetCol = notesStore.columns.find(c => c.id === 'col-todo') || notesStore.columns[0]
  if (targetCol) {
    notesStore.addCard(targetCol.id, {
      title: newTodoText.value.trim(),
      priority: 'Medium'
    })
    newTodoText.value = ''
  }
}

function goToFullBoard() {
  isOpen.value = false
  const role = authStore.user?.role || ''
  if (role === 'Designer') {
    router.push('/designer/notes')
  } else if (role === 'Creative Lead') {
    router.push('/creativelead/notes')
  } else if (role.includes('Admin')) {
    router.push('/admin/notes')
  } else if (role === 'Account Service' || role === 'Service') {
    router.push('/service/notes')
  } else {
    router.push('/notes')
  }
}
</script>

<template>
  <div class="global-scratchpad-root">
    <!-- Floating Action Button on Bottom Right -->
    <button 
      class="floating-scratchpad-btn" 
      :class="{ active: isOpen }"
      @click="toggleDrawer"
      title="Quick Notes & Scratchpad"
    >
      <span class="btn-icon">📝</span>
      <span v-if="notesStore.stickyNotes.length > 0" class="btn-badge">
        {{ notesStore.stickyNotes.length }}
      </span>
      <span class="cute-tooltip">Scratchpad</span>
    </button>

    <!-- Slide-over Drawer Backdrop -->
    <div v-if="isOpen" class="drawer-backdrop" @click="isOpen = false">
      <div class="scratchpad-drawer" @click.stop>
        
        <!-- Drawer Header -->
        <div class="drawer-header">
          <div class="header-left">
            <span class="header-icon">📝</span>
            <div class="header-titles">
              <h3>Quick Scratchpad</h3>
              <p>Instant personal memos, brainstorms & sticky notes</p>
            </div>
          </div>

          <div class="header-right">
            <button class="btn-open-board" @click="goToFullBoard" title="Open Full Kanban Board">
              <span>Full Board ↗</span>
            </button>
            <button class="btn-close-drawer" @click="isOpen = false">✕</button>
          </div>
        </div>

        <!-- Drawer Navigation Tabs -->
        <div class="drawer-tabs">
          <button 
            class="tab-btn" 
            :class="{ active: activeTab === 'memo' }" 
            @click="activeTab = 'memo'"
          >
            📋 Freeform Memo
          </button>
          <button 
            class="tab-btn" 
            :class="{ active: activeTab === 'sticky' }" 
            @click="activeTab = 'sticky'"
          >
            📌 New Sticky Note
          </button>
          <button 
            class="tab-btn" 
            :class="{ active: activeTab === 'todo' }" 
            @click="activeTab = 'todo'"
          >
            ⚡ Quick To-Do
          </button>
        </div>

        <!-- Drawer Body Content -->
        <div class="drawer-body">
          
          <!-- TAB 1: Freeform Auto-saving Memo -->
          <div v-if="activeTab === 'memo'" class="memo-tab-pane">
            <div class="memo-status-bar">
              <span class="status-indicator">
                <span class="dot-live"></span>
                <span v-if="memoSavedNotice" class="saved-txt">✓ Auto-saved!</span>
                <span v-else class="synced-txt">Live auto-saving notepad</span>
              </span>
              <button class="btn-clear-memo" @click="memoContent = ''; handleMemoInput()">
                Clear
              </button>
            </div>

            <textarea 
              id="drawerScratchpadMemo"
              name="drawerScratchpadMemo"
              v-model="memoContent" 
              class="scratchpad-textarea" 
              placeholder="Jot down quick hex colors, asset IDs, feedback snippets, meeting memos, or brainstorming ideas here..."
              @input="handleMemoInput"
            ></textarea>
          </div>

          <!-- TAB 2: Quick Sticky Note Creator -->
          <div v-else-if="activeTab === 'sticky'" class="sticky-tab-pane">
            <div class="form-item">
              <label for="drawerStickyTitle">Sticky Note Title</label>
              <input 
                id="drawerStickyTitle"
                name="drawerStickyTitle"
                v-model="stickyTitle" 
                type="text" 
                placeholder="e.g. 🎨 Neon Aesthetic Palette" 
                class="drawer-input" 
              />
            </div>

            <div class="form-item">
              <label for="drawerStickyContent">Note Content / Thoughts</label>
              <textarea 
                id="drawerStickyContent"
                name="drawerStickyContent"
                v-model="stickyContent" 
                rows="4" 
                placeholder="Type your note or bullet points..." 
                class="drawer-textarea"
              ></textarea>
            </div>

            <div class="form-item">
              <label>Paper Color</label>
              <div class="drawer-color-swatches">
                <button 
                  v-for="c in notesStore.stickyColors" 
                  :key="c.id"
                  class="color-btn"
                  :style="{ backgroundColor: c.bg, borderColor: c.border }"
                  :class="{ active: stickyColor === c.id }"
                  @click="stickyColor = c.id"
                  :title="c.name"
                >
                  <span v-if="stickyColor === c.id">✓</span>
                </button>
              </div>
            </div>

            <div v-if="stickySuccess" class="alert-success">
              ✓ Sticky note added to your Sticky Wall!
            </div>

            <button class="btn-submit-sticky" @click="handleAddStickyFromDrawer">
              📌 Pin to Sticky Notes Wall
            </button>
          </div>

          <!-- TAB 3: Quick To-Do -->
          <div v-else-if="activeTab === 'todo'" class="todo-tab-pane">
            <div class="quick-add-todo-row">
              <input 
                id="drawerNewTodoInput"
                name="drawerNewTodoInput"
                v-model="newTodoText" 
                type="text" 
                placeholder="Add a fast task to your board..."
                class="drawer-input"
                @keydown.enter="handleAddMiniTodo"
              />
              <button class="btn-add-todo" @click="handleAddMiniTodo">Add</button>
            </div>

            <div class="recent-todos-list">
              <h4>Active Tasks on Board</h4>
              <div v-if="notesStore.allCardsList.length === 0" class="empty-todo-msg">
                No active tasks. Add one above!
              </div>
              <div 
                v-for="card in notesStore.allCardsList.slice(0, 6)" 
                :key="card.id" 
                class="drawer-task-row"
              >
                <span class="task-dot" :style="{ backgroundColor: card.coverColor || '#3b82f6' }"></span>
                <span class="task-title-txt">{{ card.title }}</span>
                <span v-if="card.priority" class="task-pri-pill" :class="card.priority.toLowerCase()">
                  {{ card.priority }}
                </span>
              </div>
            </div>
          </div>

        </div>

        <!-- Drawer Footer -->
        <div class="drawer-footer">
          <button class="btn-full-view" @click="goToFullBoard">
            🗂️ View Complete Personal Board & Timeline →
          </button>
        </div>

      </div>
    </div>
  </div>
</template>

<style scoped>
.global-scratchpad-root {
  font-family: 'Quicksand', system-ui, -apple-system, sans-serif;
}

/* Floating Action Button */
.floating-scratchpad-btn {
  position: fixed;
  bottom: 24px;
  right: 28px;
  width: 48px;
  height: 48px;
  background: #0f172a;
  color: white;
  border: 2px solid rgba(255, 255, 255, 0.2);
  border-radius: 50%;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.28), 0 2px 6px rgba(0, 0, 0, 0.1);
  z-index: 990;
  transition: all 0.25s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.floating-scratchpad-btn:hover {
  background: #0152cc;
  transform: translateY(-3px) scale(1.08);
  box-shadow: 0 12px 28px rgba(1, 82, 204, 0.4), 0 0 16px rgba(56, 189, 248, 0.25);
  border-color: rgba(255, 255, 255, 0.4);
}

.floating-scratchpad-btn:active {
  transform: scale(0.95);
}

.floating-scratchpad-btn.active {
  background: #0152cc;
  box-shadow: 0 8px 24px rgba(1, 82, 204, 0.35);
  transform: rotate(12deg) scale(1.05);
}

.btn-icon {
  font-size: 22px;
  line-height: 1;
  transition: transform 0.25s ease;
}

.floating-scratchpad-btn:hover .btn-icon {
  transform: scale(1.15) rotate(-8deg);
}

.btn-badge {
  position: absolute;
  top: -4px;
  right: -4px;
  background: #f59e0b;
  color: #ffffff;
  font-size: 10px;
  font-weight: 800;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 2px solid #ffffff;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.15);
  animation: cutePulse 2s infinite;
}

@keyframes cutePulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.15); }
}

/* Cute Tooltip on Hover */
.cute-tooltip {
  position: absolute;
  right: calc(100% + 10px);
  background: #0f172a;
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
  padding: 4px 10px;
  border-radius: 8px;
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
  transform: translateX(6px);
  transition: all 0.2s ease;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
}

.floating-scratchpad-btn:hover .cute-tooltip {
  opacity: 1;
  transform: translateX(0);
}

/* Drawer Backdrop */
.drawer-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.4);
  backdrop-filter: blur(2px);
  z-index: 998;
  display: flex;
  justify-content: flex-end;
}

/* Slide-over Drawer */
.scratchpad-drawer {
  width: 100%;
  max-width: 400px;
  height: 100vh;
  background: white;
  box-shadow: -8px 0 32px rgba(0,0,0,0.15);
  display: flex;
  flex-direction: column;
  animation: slideLeft 0.25s cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes slideLeft {
  from { transform: translateX(100%); }
  to { transform: translateX(0); }
}

/* Header */
.drawer-header {
  padding: 18px 20px;
  border-bottom: 1px solid #e2e8f0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: #f8fafc;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.header-icon {
  font-size: 20px;
}

.header-titles h3 {
  font-size: 15px;
  font-weight: 800;
  margin: 0;
  color: #0f172a;
}
.header-titles p {
  font-size: 11px;
  color: #64748b;
  margin: 0;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.btn-open-board {
  background: #eff6ff;
  color: #0152cc;
  border: 1px solid #bfdbfe;
  border-radius: 6px;
  padding: 4px 8px;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}
.btn-open-board:hover {
  background: #dbeafe;
}

.btn-close-drawer {
  background: none;
  border: none;
  font-size: 16px;
  color: #64748b;
  cursor: pointer;
  padding: 4px;
}
.btn-close-drawer:hover {
  color: #0f172a;
}

/* Tabs */
.drawer-tabs {
  display: flex;
  border-bottom: 1px solid #e2e8f0;
  background: white;
}

.tab-btn {
  flex: 1;
  padding: 10px;
  border: none;
  background: transparent;
  font-size: 12px;
  font-weight: 700;
  color: #64748b;
  cursor: pointer;
  border-bottom: 2px solid transparent;
  transition: all 0.15s;
}
.tab-btn:hover {
  color: #0f172a;
  background: #f8fafc;
}
.tab-btn.active {
  color: #0152cc;
  border-bottom-color: #0152cc;
  background: #eff6ff;
}

/* Body */
.drawer-body {
  flex: 1;
  overflow-y: auto;
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
}

/* Memo Tab */
.memo-tab-pane {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.memo-status-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
}

.status-indicator {
  display: flex;
  align-items: center;
  gap: 5px;
  color: #64748b;
}

.dot-live {
  width: 6px;
  height: 6px;
  background: #10b981;
  border-radius: 50%;
}

.saved-txt {
  color: #059669;
  font-weight: 700;
}

.btn-clear-memo {
  background: none;
  border: none;
  color: #94a3b8;
  font-size: 11px;
  cursor: pointer;
}
.btn-clear-memo:hover {
  color: #dc2626;
}

.scratchpad-textarea {
  flex: 1;
  min-height: 280px;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 12px;
  font-size: 13px;
  font-family: inherit;
  line-height: 1.5;
  resize: none;
  outline: none;
  color: #0f172a;
  background: #fafbfc;
}
.scratchpad-textarea:focus {
  border-color: #0152cc;
  background: white;
}

/* Sticky Tab */
.sticky-tab-pane {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.form-item label {
  display: block;
  font-size: 11px;
  font-weight: 700;
  color: #475569;
  margin-bottom: 4px;
  text-transform: uppercase;
}

.drawer-input {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font-size: 12px;
  font-family: inherit;
  outline: none;
}
.drawer-input:focus {
  border-color: #0152cc;
}

.drawer-textarea {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font-size: 12px;
  font-family: inherit;
  outline: none;
  resize: none;
}

.drawer-color-swatches {
  display: flex;
  gap: 8px;
}

.color-btn {
  width: 32px;
  height: 32px;
  border-radius: 6px;
  border: 1px solid transparent;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 800;
  transition: transform 0.1s;
}
.color-btn:hover {
  transform: scale(1.1);
}
.color-btn.active {
  box-shadow: 0 0 0 2px #0f172a;
}

.alert-success {
  background: #ecfdf5;
  color: #065f46;
  padding: 6px 10px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
}

.btn-submit-sticky {
  background: #0152cc;
  color: white;
  border: none;
  padding: 10px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.15s;
}
.btn-submit-sticky:hover {
  background: #0041a8;
}

/* To-Do Tab */
.todo-tab-pane {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.quick-add-todo-row {
  display: flex;
  gap: 6px;
}

.btn-add-todo {
  background: #0152cc;
  color: white;
  border: none;
  padding: 0 14px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.recent-todos-list h4 {
  font-size: 12px;
  font-weight: 800;
  text-transform: uppercase;
  color: #64748b;
  margin: 10px 0 8px;
}

.empty-todo-msg {
  font-size: 12px;
  color: #94a3b8;
  font-style: italic;
}

.drawer-task-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  margin-bottom: 6px;
}

.task-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.task-title-txt {
  font-size: 12px;
  font-weight: 600;
  color: #1e293b;
  flex: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.task-pri-pill {
  font-size: 9px;
  font-weight: 800;
  padding: 2px 5px;
  border-radius: 4px;
  text-transform: uppercase;
}
.task-pri-pill.urgent { background: #fee2e2; color: #dc2626; }
.task-pri-pill.high { background: #fef3c7; color: #d97706; }
.task-pri-pill.medium { background: #e0f2fe; color: #0284c7; }
.task-pri-pill.low { background: #f1f5f9; color: #64748b; }

/* Footer */
.drawer-footer {
  padding: 12px 20px;
  border-top: 1px solid #e2e8f0;
  background: #f8fafc;
}

.btn-full-view {
  width: 100%;
  background: white;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 8px;
  font-size: 12px;
  font-weight: 700;
  color: #0152cc;
  cursor: pointer;
  transition: all 0.15s;
}
.btn-full-view:hover {
  background: #eff6ff;
  border-color: #93c5fd;
}
</style>
