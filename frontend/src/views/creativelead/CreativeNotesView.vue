<script setup>
import { ref, computed, onMounted, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { usePersonalNotesStore } from '../../stores/personalNotes'
import { useAuthStore } from '../../stores/auth'

const router = useRouter()
const notesStore = usePersonalNotesStore()
const authStore = useAuthStore()

const userRoleName = computed(() => {
  return authStore.user?.role || 'Personal'
})

// Active View Mode: 'kanban' | 'calendar' | 'sticky'
const currentViewMode = ref('kanban')

// Tip Banner Dismiss
const showTipBanner = ref(true)

// Filters State
const searchQuery = ref('')
const selectedPriorityFilter = ref('All')

// Inline Quick Card Composer state (per column)
const activeInlineColId = ref(null)
const inlineCardTitle = ref('')

// Column Title Inline Editing
const editingColId = ref(null)
const editingColTitle = ref('')

// Drag and Drop State (Cards & Calendar)
const draggedCardId = ref(null)
const draggedSourceColId = ref(null)
const dragOverColId = ref(null)
const dragOverCardId = ref(null)
const dragOverPosition = ref('before') // 'before' | 'after'
const dragOverCalendarDate = ref(null)

// Column Drag & Drop State
const draggedColIndex = ref(null)
const dragOverColIndex = ref(null)

// Card Detail Modal State
const showCardModal = ref(false)
const activeCard = ref(null)
const activeCardColId = ref('')
const modalNewChecklistText = ref('')
const copySuccess = ref(false)

// Modals State
const showAddColumnModal = ref(false)
const newColumnTitle = ref('')
const newColumnColor = ref('#3b82f6')
const newColumnIcon = ref('📋')

const showExportImportModal = ref(false)
const exportFormat = ref('json')
const importJsonText = ref('')
const importError = ref('')
const importSuccess = ref(false)

// Active column menu dropdown
const activeColMenuId = ref(null)

// Sticky Note Quick Add State
const newStickyTitle = ref('')
const newStickyContent = ref('')
const newStickyColor = ref('yellow')

// Calendar State
const calendarCurrentDate = ref(new Date())

// Color Swatches & Icons
const colorPalette = [
  '#3b82f6', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#06b6d4', '#ef4444', '#64748b'
]
const iconOptions = ['💡', '📝', '⚡', '🎯', '✅', '🎨', '🚀', '📌', '🔍', '⭐', '📦', '🔥']

// Task Sync State
const isSyncingTasks = ref(false)
const syncSuccessMessage = ref('')

async function handleSyncTasks() {
  isSyncingTasks.value = true
  syncSuccessMessage.value = ''
  try {
    const result = await notesStore.syncAssignedProjectTasks()
    if (result.imported > 0) {
      syncSuccessMessage.value = `Imported ${result.imported} new assigned task(s)!`
    } else if (result.updated > 0) {
      syncSuccessMessage.value = `Updated ${result.updated} task(s)`
    } else {
      syncSuccessMessage.value = `All assigned tasks are up to date`
    }
    setTimeout(() => {
      syncSuccessMessage.value = ''
    }, 3500)
  } catch (err) {
    alert('Failed to sync tasks: ' + (err.message || err))
  } finally {
    isSyncingTasks.value = false
  }
}

onMounted(() => {
  notesStore.loadBoard()
})

function closeAllMenus() {
  activeColMenuId.value = null
}

// ==========================================
// COMPUTED FILTERS
// ==========================================
const activeFilterCount = computed(() => {
  let count = 0
  if (searchQuery.value.trim()) count++
  if (selectedPriorityFilter.value !== 'All') count++
  return count
})

function clearFilters() {
  searchQuery.value = ''
  selectedPriorityFilter.value = 'All'
}

function isCardMatchingFilters(card) {
  if (!card) return false

  if (searchQuery.value.trim()) {
    const q = searchQuery.value.toLowerCase().trim()
    const inTitle = card.title?.toLowerCase().includes(q)
    const inDesc = card.description?.toLowerCase().includes(q)
    const inChecklists = card.checklists?.some(c => c.text.toLowerCase().includes(q))
    if (!inTitle && !inDesc && !inChecklists) return false
  }

  if (selectedPriorityFilter.value !== 'All') {
    if (card.priority !== selectedPriorityFilter.value) return false
  }

  return true
}

function getColumnFilteredCards(col) {
  const allCards = notesStore.cardsMap
  return (col.cardIds || [])
    .map(id => allCards[id])
    .filter(card => card && isCardMatchingFilters(card))
}

// Filtered Sticky Notes
const filteredStickyNotes = computed(() => {
  let list = [...notesStore.stickyNotes]

  if (searchQuery.value.trim()) {
    const q = searchQuery.value.toLowerCase().trim()
    list = list.filter(s => 
      s.title?.toLowerCase().includes(q) || 
      s.content?.toLowerCase().includes(q) ||
      s.checklists?.some(c => c.text.toLowerCase().includes(q))
    )
  }

  // Sort pinned notes first
  list.sort((a, b) => {
    if (a.pinned === b.pinned) return new Date(b.createdAt) - new Date(a.createdAt)
    return a.pinned ? -1 : 1
  })

  return list
})

// ==========================================
// INLINE QUICK CARD CREATION (KANBAN)
// ==========================================
function startInlineAdd(colId) {
  activeInlineColId.value = colId
  inlineCardTitle.value = ''
  nextTick(() => {
    const input = document.getElementById(`inline-card-input-${colId}`)
    if (input) input.focus()
  })
}

function cancelInlineAdd() {
  activeInlineColId.value = null
  inlineCardTitle.value = ''
}

function submitInlineAdd(colId) {
  if (!inlineCardTitle.value.trim()) {
    cancelInlineAdd()
    return
  }

  notesStore.addCard(colId, {
    title: inlineCardTitle.value.trim(),
    priority: 'Medium',
    coverColor: '#3b82f6',
    labels: []
  })

  inlineCardTitle.value = ''
  nextTick(() => {
    const input = document.getElementById(`inline-card-input-${colId}`)
    if (input) input.focus()
  })
}

// ==========================================
// COLUMN EDITING & ACTIONS
// ==========================================
function startEditColumn(col) {
  editingColId.value = col.id
  editingColTitle.value = col.title
  activeColMenuId.value = null
  nextTick(() => {
    const el = document.getElementById(`col-title-input-${col.id}`)
    if (el) el.focus()
  })
}

function saveColumnTitle(colId) {
  if (editingColId.value === colId) {
    if (editingColTitle.value.trim()) {
      notesStore.updateColumn(colId, { title: editingColTitle.value.trim() })
    }
    editingColId.value = null
    editingColTitle.value = ''
  }
}

function toggleColMenu(colId) {
  activeColMenuId.value = activeColMenuId.value === colId ? null : colId
}

function handleAddColumn() {
  if (!newColumnTitle.value.trim()) return
  notesStore.addColumn(newColumnTitle.value.trim(), newColumnColor.value, newColumnIcon.value)
  newColumnTitle.value = ''
  showAddColumnModal.value = false
}

function handleDeleteColumn(colId) {
  if (confirm('Are you sure you want to delete this column and all its notes?')) {
    notesStore.deleteColumn(colId)
    activeColMenuId.value = null
  }
}

function sortColumnCards(colId, criteria) {
  const col = notesStore.columns.find(c => c.id === colId)
  if (!col) return

  const cards = col.cardIds.map(id => notesStore.cardsMap[id]).filter(Boolean)
  
  if (criteria === 'due') {
    cards.sort((a, b) => {
      if (!a.dueDate) return 1
      if (!b.dueDate) return -1
      return new Date(a.dueDate) - new Date(b.dueDate)
    })
  } else if (criteria === 'priority') {
    const order = { 'Urgent': 4, 'High': 3, 'Medium': 2, 'Low': 1 }
    cards.sort((a, b) => (order[b.priority] || 0) - (order[a.priority] || 0))
  } else if (criteria === 'title') {
    cards.sort((a, b) => (a.title || '').localeCompare(b.title || ''))
  }

  col.cardIds = cards.map(c => c.id)
  notesStore.saveBoard()
  activeColMenuId.value = null
}

// ==========================================
// DRAG AND DROP HANDLERS (CARDS)
// ==========================================
function onCardDragStart(e, cardId, colId) {
  draggedCardId.value = cardId
  draggedSourceColId.value = colId
  e.dataTransfer.effectAllowed = 'move'
  e.dataTransfer.setData('text/plain', cardId)
  setTimeout(() => {
    if (e.target) e.target.classList.add('is-dragging')
  }, 0)
}

function onCardDragEnd(e) {
  if (e.target) e.target.classList.remove('is-dragging')
  draggedCardId.value = null
  draggedSourceColId.value = null
  dragOverColId.value = null
  dragOverCardId.value = null
  dragOverCalendarDate.value = null
}

function onCardDragOver(e, targetCardId, targetColId) {
  e.preventDefault()
  e.stopPropagation()
  if (!draggedCardId.value || draggedCardId.value === targetCardId) return

  dragOverColId.value = targetColId
  dragOverCardId.value = targetCardId

  const rect = e.currentTarget.getBoundingClientRect()
  const offset = e.clientY - rect.top
  dragOverPosition.value = offset < rect.height / 2 ? 'before' : 'after'
}

function onColumnDragOver(e, colId) {
  e.preventDefault()
  if (!draggedCardId.value) return
  dragOverColId.value = colId
}

function onColumnDrop(e, targetColId) {
  e.preventDefault()
  e.stopPropagation()
  
  if (!draggedCardId.value || !draggedSourceColId.value) return

  const sourceColId = draggedSourceColId.value
  const cardId = draggedCardId.value
  const targetCol = notesStore.columns.find(c => c.id === targetColId)
  if (!targetCol) return

  let targetIndex = null

  if (dragOverCardId.value) {
    const idx = targetCol.cardIds.indexOf(dragOverCardId.value)
    if (idx !== -1) {
      targetIndex = dragOverPosition.value === 'before' ? idx : idx + 1
    }
  }

  notesStore.moveCard(cardId, sourceColId, targetColId, targetIndex)

  draggedCardId.value = null
  draggedSourceColId.value = null
  dragOverColId.value = null
  dragOverCardId.value = null
}

// ==========================================
// DRAG AND DROP HANDLERS (COLUMNS)
// ==========================================
function onColHeaderDragStart(e, index) {
  draggedColIndex.value = index
  e.dataTransfer.effectAllowed = 'move'
}

function onColHeaderDragOver(e, index) {
  e.preventDefault()
  if (draggedColIndex.value === null || draggedColIndex.value === index) return
  dragOverColIndex.value = index
}

function onColHeaderDrop(e, targetIndex) {
  e.preventDefault()
  if (draggedColIndex.value !== null && draggedColIndex.value !== targetIndex) {
    notesStore.reorderColumns(draggedColIndex.value, targetIndex)
  }
  draggedColIndex.value = null
  dragOverColIndex.value = null
}

// ==========================================
// CALENDAR DRAG & DROP RESCHEDULING
// ==========================================
function onCalendarDayDragOver(e, dateStr) {
  e.preventDefault()
  if (!draggedCardId.value) return
  dragOverCalendarDate.value = dateStr
}

function onCalendarDayDrop(e, dateStr) {
  e.preventDefault()
  if (!draggedCardId.value) return
  notesStore.setCardDueDate(draggedCardId.value, dateStr)
  draggedCardId.value = null
  dragOverCalendarDate.value = null
}

// ==========================================
// CARD DETAIL MODAL
// ==========================================
function openCardDetail(card, colId = null) {
  const cloned = JSON.parse(JSON.stringify(card))
  if (cloned.description) {
    cloned.description = cleanCardDescription(cloned.description)
  }
  if (cloned.dueDate && String(cloned.dueDate).includes('T')) {
    cloned.dueDate = String(cloned.dueDate).split('T')[0]
  }
  activeCard.value = cloned
  
  if (colId) {
    activeCardColId.value = colId
  } else {
    const parentCol = notesStore.columns.find(c => c.cardIds.includes(card.id))
    activeCardColId.value = parentCol ? parentCol.id : (notesStore.columns[0]?.id || '')
  }

  modalNewChecklistText.value = ''
  copySuccess.value = false
  showCardModal.value = true
}

function saveCardDetail() {
  if (!activeCard.value) return
  
  notesStore.updateCard(activeCard.value.id, {
    title: activeCard.value.title?.trim() || 'Untitled Note',
    description: activeCard.value.description || '',
    labels: [],
    priority: activeCard.value.priority || 'Medium',
    coverColor: activeCard.value.coverColor || '#3b82f6',
    dueDate: activeCard.value.dueDate || '',
    checklists: activeCard.value.checklists || []
  })

  const currentCol = notesStore.columns.find(c => c.cardIds.includes(activeCard.value.id))
  if (currentCol && currentCol.id !== activeCardColId.value) {
    notesStore.moveCard(activeCard.value.id, currentCol.id, activeCardColId.value)
  }

  showCardModal.value = false
}

function addModalChecklistItem() {
  if (!modalNewChecklistText.value.trim() || !activeCard.value) return
  if (!activeCard.value.checklists) activeCard.value.checklists = []
  activeCard.value.checklists.push({
    id: `chk-${Date.now()}-${Math.random().toString(36).substr(2, 3)}`,
    text: modalNewChecklistText.value.trim(),
    done: false
  })
  modalNewChecklistText.value = ''
}

function removeModalChecklistItem(itemId) {
  if (!activeCard.value || !activeCard.value.checklists) return
  activeCard.value.checklists = activeCard.value.checklists.filter(i => i.id !== itemId)
}

function duplicateActiveCard() {
  if (!activeCard.value) return
  notesStore.duplicateCard(activeCard.value.id)
  showCardModal.value = false
}

function deleteActiveCard() {
  if (!activeCard.value) return
  if (confirm('Are you sure you want to delete this note?')) {
    notesStore.deleteCard(activeCard.value.id)
    showCardModal.value = false
  }
}

function copyNoteToClipboard() {
  if (!activeCard.value) return
  let text = `${activeCard.value.title}\n\n${activeCard.value.description || ''}\n\n`
  if (activeCard.value.checklists && activeCard.value.checklists.length) {
    text += 'Checklists:\n'
    activeCard.value.checklists.forEach(item => {
      text += `[${item.done ? 'x' : ' '}] ${item.text}\n`
    })
  }
  navigator.clipboard.writeText(text)
  copySuccess.value = true
  setTimeout(() => { copySuccess.value = false }, 2000)
}

function quickDeleteCard(cardId) {
  if (confirm('Delete this note?')) {
    notesStore.deleteCard(cardId)
  }
}

function quickDuplicateCard(cardId) {
  notesStore.duplicateCard(cardId)
}

// ==========================================
// STICKY NOTES ACTIONS
// ==========================================
function handleCreateStickyNote() {
  const title = newStickyTitle.value.trim() || 'New Note'
  const content = newStickyContent.value.trim() || ''
  const color = newStickyColor.value || 'yellow'

  notesStore.addStickyNote(title, content, color)
  newStickyTitle.value = ''
  newStickyContent.value = ''
}

function getStickyColorMeta(colorId) {
  return notesStore.stickyColors.find(c => c.id === colorId) || notesStore.stickyColors[0]
}

function convertStickyToKanban(stickyId) {
  const card = notesStore.convertStickyToCard(stickyId)
  if (card) {
    alert(`✓ Converted sticky note into a Kanban card: "${card.title}"`)
  }
}

// ==========================================
// CALENDAR COMPUTATIONS & HELPERS
// ==========================================
const calendarYear = computed(() => calendarCurrentDate.value.getFullYear())
const calendarMonth = computed(() => calendarCurrentDate.value.getMonth())

const calendarMonthLabel = computed(() => {
  return calendarCurrentDate.value.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
})

function prevMonth() {
  calendarCurrentDate.value = new Date(calendarYear.value, calendarMonth.value - 1, 1)
}

function nextMonth() {
  calendarCurrentDate.value = new Date(calendarYear.value, calendarMonth.value + 1, 1)
}

function goToToday() {
  calendarCurrentDate.value = new Date()
}

const calendarDaysGrid = computed(() => {
  const year = calendarYear.value
  const month = calendarMonth.value
  const todayStr = new Date().toISOString().split('T')[0]

  const firstDayIndex = new Date(year, month, 1).getDay()
  const lastDateOfMonth = new Date(year, month + 1, 0).getDate()
  const lastDateOfPrevMonth = new Date(year, month, 0).getDate()

  const days = []

  // 1. Prev month padding days
  for (let i = firstDayIndex - 1; i >= 0; i--) {
    const d = lastDateOfPrevMonth - i
    const dateObj = new Date(year, month - 1, d)
    const dateStr = dateObj.toISOString().split('T')[0]
    days.push({
      dateStr,
      dayNum: d,
      isCurrentMonth: false,
      isToday: dateStr === todayStr,
      cards: notesStore.getCardsForDate(dateStr)
    })
  }

  // 2. Current month days
  for (let d = 1; d <= lastDateOfMonth; d++) {
    const dateObj = new Date(year, month, d)
    const dateStr = dateObj.toISOString().split('T')[0]
    days.push({
      dateStr,
      dayNum: d,
      isCurrentMonth: true,
      isToday: dateStr === todayStr,
      cards: notesStore.getCardsForDate(dateStr)
    })
  }

  // 3. Next month padding days
  const remainingCells = 42 - days.length
  for (let d = 1; d <= remainingCells && days.length < 42; d++) {
    const dateObj = new Date(year, month + 1, d)
    const dateStr = dateObj.toISOString().split('T')[0]
    days.push({
      dateStr,
      dayNum: d,
      isCurrentMonth: false,
      isToday: dateStr === todayStr,
      cards: notesStore.getCardsForDate(dateStr)
    })
  }

  return days
})

function quickAddCardOnDate(dateStr) {
  const title = prompt(`Create a new note for ${dateStr}:`)
  if (title && title.trim()) {
    const targetCol = notesStore.columns[0]
    if (targetCol) {
      notesStore.addCard(targetCol.id, {
        title: title.trim(),
        dueDate: dateStr,
        priority: 'Medium',
        coverColor: '#3b82f6',
        labels: []
      })
    }
  }
}

// Timeline Agenda
const overdueCards = computed(() => notesStore.getOverdueCards())
const upcomingCards = computed(() => notesStore.getUpcomingCards(7))

// ==========================================
// EXPORT / IMPORT
// ==========================================

function downloadExportFile() {
  if (exportFormat.value === 'json') {
    const jsonStr = notesStore.exportNotesJSON()
    const blob = new Blob([jsonStr], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `personal_notes_${new Date().toISOString().split('T')[0]}.json`
    a.click()
  } else {
    const mdStr = notesStore.exportNotesMarkdown()
    const blob = new Blob([mdStr], { type: 'text/markdown' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `personal_notes_${new Date().toISOString().split('T')[0]}.md`
    a.click()
  }
}

function handleImportJSON() {
  importError.value = ''
  importSuccess.value = false
  if (!importJsonText.value.trim()) {
    importError.value = 'Please paste JSON board data.'
    return
  }

  const res = notesStore.importNotesJSON(importJsonText.value.trim())
  if (res.success) {
    importSuccess.value = true
    importJsonText.value = ''
    setTimeout(() => {
      showExportImportModal.value = false
      importSuccess.value = false
    }, 1200)
  } else {
    importError.value = res.error || 'Failed to import JSON data.'
  }
}

// ==========================================
// CARD HELPERS & FORMATTING
// ==========================================
function getCardProgress(card) {
  if (!card.checklists || !card.checklists.length) return null
  const total = card.checklists.length
  const done = card.checklists.filter(i => i.done).length
  return {
    total,
    done,
    pct: Math.round((done / total) * 100),
    isComplete: done === total
  }
}

function getDueDateBadge(dateStr) {
  if (!dateStr) return null
  const target = new Date(dateStr)
  target.setHours(0, 0, 0, 0)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  
  const diffDays = Math.round((target - today) / (1000 * 60 * 60 * 24))

  if (diffDays < 0) {
    return { text: `${Math.abs(diffDays)}d overdue`, class: 'overdue', icon: '⚠️' }
  } else if (diffDays === 0) {
    return { text: 'Due today', class: 'due-today', icon: '⏳' }
  } else if (diffDays <= 2) {
    return { text: `Due in ${diffDays}d`, class: 'due-soon', icon: '⏱️' }
  } else {
    return { 
      text: target.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), 
      class: 'normal', 
      icon: '📅' 
    }
  }
}

function cleanCardDescription(text) {
  if (!text) return ''
  return text
    .replace(/(?:^|\r?\n|\s*)\bTask Status:\s*[^\r\n]+/gi, '')
    .replace(/(?:^|\r?\n|\s*)\bPriority:\s*[A-Za-z0-9_-]+/gi, '')
    .replace(/(?:^|\r?\n|\s*)\bDeadline:\s*[^\r\n]+/gi, '')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
}

function getPriorityClass(p) {
  if (p === 'Urgent') return 'p-urgent'
  if (p === 'High') return 'p-high'
  if (p === 'Medium') return 'p-medium'
  return 'p-low'
}
</script>

<template>
  <DashboardLayout @click="closeAllMenus">
    <div class="creative-notes-board-view">

      <!-- ================= TOP HEADER & HERO ================= -->
      <header class="notes-hero-header">
        <div class="hero-titles">
          <div class="breadcrumbs-row">
            <span class="role-pill">
              <span class="role-dot"></span>
              {{ userRoleName }} Workspace
            </span>
            <span class="sep">/</span>
            <span class="crumb-active">Personal Notes & Ideas Board</span>
            <span class="sep">/</span>
            <span v-if="notesStore.isSyncing" class="sync-status-pill syncing">
              <span class="sync-dot spinning"></span>
              <span>Syncing...</span>
            </span>
            <span v-else class="sync-status-pill synced" title="All notes and changes saved to Supabase backend">
              <span class="sync-dot"></span>
              <span>Supabase Cloud</span>
            </span>
          </div>

          <h1 class="hero-title">
            <span class="hero-icon">🗂️</span> Personal Notes & Creative Board
          </h1>
          <p class="hero-subtitle">
            Trello-style drag & drop Kanban, interactive calendar timeline, and colorful sticky notes wall.
          </p>
        </div>

        <!-- View Switcher & Action Buttons -->
        <div class="hero-actions-container">
          
          <!-- MULTI-VIEW MODE SWITCHER (3 TABS) -->
          <div class="view-mode-toggle-group">
            <button 
              class="view-mode-btn" 
              :class="{ active: currentViewMode === 'kanban' }"
              @click="currentViewMode = 'kanban'"
              title="Kanban Board View"
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="18" rx="1.5"/><rect x="14" y="3" width="7" height="11" rx="1.5"/></svg>
              <span>Kanban Board</span>
            </button>
            <button 
              class="view-mode-btn" 
              :class="{ active: currentViewMode === 'calendar' }"
              @click="currentViewMode = 'calendar'"
              title="Calendar & Timeline View"
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
              <span>Calendar & Timeline</span>
            </button>
            <button 
              class="view-mode-btn" 
              :class="{ active: currentViewMode === 'sticky' }"
              @click="currentViewMode = 'sticky'"
              title="Sticky Notes Wall"
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
              <span>Sticky Wall ({{ notesStore.stickyNotes.length }})</span>
            </button>
          </div>

          <!-- Extra Board Actions -->
          <div class="hero-buttons">
            <button
              class="btn-sync-tasks"
              :disabled="isSyncingTasks"
              @click="handleSyncTasks"
              title="Auto-import and sync assigned project tasks into your Kanban board columns"
            >
              <span v-if="isSyncingTasks" class="btn-spinner-mini"></span>
              <svg v-else viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/>
              </svg>
              <span>{{ isSyncingTasks ? 'Syncing Tasks...' : 'Sync Project Tasks' }}</span>
            </button>
            <span v-if="syncSuccessMessage" class="sync-success-pill">✓ {{ syncSuccessMessage }}</span>

            <button class="btn-secondary" @click="showExportImportModal = true" title="Export & Backup">
              <span>💾 Backup</span>
            </button>
          </div>
        </div>
      </header>

      <!-- ================= QUICK TIP BANNER ================= -->
      <div v-if="showTipBanner" class="quick-tips-banner">
        <div class="tip-content">
          <span class="tip-sparkle">💡</span>
          <span v-if="currentViewMode === 'kanban'">
            <strong>Kanban Mode:</strong> Drag cards between columns to change stages, click checklist items on cards to mark them done, or double-click column headers to rename.
          </span>
          <span v-else-if="currentViewMode === 'calendar'">
            <strong>Calendar Mode:</strong> Drag note cards between calendar dates to reschedule deadlines, or click any day to schedule a new note.
          </span>
          <span v-else>
            <strong>Sticky Wall Mode:</strong> Pin important notes to the top with the pin icon (📌) or click <em>To Card</em> to convert a sticky note into a Kanban task.
          </span>
        </div>
        <button class="btn-dismiss-tip" @click="showTipBanner = false" title="Dismiss tip">✕</button>
      </div>

      <!-- ================= METRICS & FILTER RIBBON ================= -->
      <section class="board-controls-ribbon">
        <!-- Live Stat Counters -->
        <div class="stats-badge-track">
          <div class="stat-badge">
            <span class="stat-icon">📌</span>
            <span class="stat-val">{{ notesStore.totalNotesCount }}</span>
            <span class="stat-lbl">Notes</span>
          </div>

          <div class="stat-badge emerald">
            <span class="stat-icon">✅</span>
            <span class="stat-val">{{ notesStore.completedNotesCount }}</span>
            <span class="stat-lbl">Done</span>
          </div>

          <div v-if="notesStore.urgentNotesCount > 0" class="stat-badge urgent">
            <span class="stat-icon">🔥</span>
            <span class="stat-val">{{ notesStore.urgentNotesCount }}</span>
            <span class="stat-lbl">Urgent</span>
          </div>

          <div class="stat-badge purple">
            <span class="stat-icon">☑️</span>
            <span class="stat-val">{{ notesStore.totalChecklistsCount.done }}/{{ notesStore.totalChecklistsCount.total }}</span>
            <span class="stat-lbl">Checklists ({{ notesStore.totalChecklistsCount.pct }}%)</span>
          </div>

          <div class="stat-badge amber">
            <span class="stat-icon">📝</span>
            <span class="stat-val">{{ notesStore.stickyNotes.length }}</span>
            <span class="stat-lbl">Stickies</span>
          </div>
        </div>

        <!-- Search & Filter Controls -->
        <div class="filters-wrap">
          <!-- Search Box -->
          <div class="search-box">
            <svg viewBox="0 0 24 24" width="14" height="14" class="search-icon"><circle cx="11" cy="11" r="8" stroke="currentColor" stroke-width="2" fill="none"/><path d="M21 21L16.65 16.65" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
            <input 
              v-model="searchQuery" 
              type="text" 
              placeholder="Search notes, checklists, ideas..." 
              class="search-input"
            />
            <button v-if="searchQuery" class="clear-search-btn" @click="searchQuery = ''">×</button>
          </div>


          <!-- Priority Filter -->
          <div v-if="currentViewMode !== 'sticky'" class="priority-filter-select">
            <select v-model="selectedPriorityFilter" class="select-input-sm">
              <option value="All">All Priorities</option>
              <option value="Urgent">🔥 Urgent</option>
              <option value="High">⚡ High</option>
              <option value="Medium">🔹 Medium</option>
              <option value="Low">▫️ Low</option>
            </select>
          </div>

          <button v-if="activeFilterCount > 0" class="btn-clear-filters" @click="clearFilters">
            Clear ({{ activeFilterCount }})
          </button>
        </div>
      </section>

      <!-- ================= VIEW 1: TRELLO KANBAN BOARD ================= -->
      <main v-if="currentViewMode === 'kanban'" class="trello-board-scroller">
        <div class="trello-board-canvas">

          <!-- Kanban Columns -->
          <div 
            v-for="(col, colIndex) in notesStore.columns" 
            :key="col.id"
            class="trello-lane"
            :class="{ 
              'is-drag-over': dragOverColId === col.id,
              'is-col-drag-target': dragOverColIndex === colIndex
            }"
            @dragover="onColumnDragOver($event, col.id)"
            @drop="onColumnDrop($event, col.id)"
          >
            <!-- Column Header -->
            <div 
              class="lane-header"
              draggable="true"
              @dragstart="onColHeaderDragStart($event, colIndex)"
              @dragover="onColHeaderDragOver($event, colIndex)"
              @drop="onColHeaderDrop($event, colIndex)"
            >
              <div class="lane-header-left">
                <span class="lane-accent-bar" :style="{ backgroundColor: col.color || '#3b82f6' }"></span>
                
                <div v-if="editingColId === col.id" class="col-title-edit-wrap">
                  <input 
                    :id="`col-title-input-${col.id}`"
                    v-model="editingColTitle" 
                    type="text" 
                    class="col-title-inline-input"
                    @blur="saveColumnTitle(col.id)"
                    @keydown.enter="saveColumnTitle(col.id)"
                    @keydown.esc="editingColId = null"
                  />
                </div>
                <div 
                  v-else 
                  class="lane-title-group"
                  @dblclick="startEditColumn(col)"
                  title="Double click to rename"
                >
                  <span class="lane-icon">{{ col.icon || '📋' }}</span>
                  <h3 class="lane-title-text">{{ col.title }}</h3>
                </div>

                <span class="lane-counter-badge" :style="{ color: col.color }">
                  {{ getColumnFilteredCards(col).length }}
                </span>
              </div>

              <div class="lane-header-right">
                <button 
                  class="btn-col-action" 
                  @click.stop="toggleColMenu(col.id)"
                  title="Column Options"
                >
                  •••
                </button>

                <div v-if="activeColMenuId === col.id" class="col-dropdown-menu" @click.stop>
                  <div class="menu-item" @click="startInlineAdd(col.id); activeColMenuId = null">
                    <span>➕ Add a Note</span>
                  </div>
                  <div class="menu-item" @click="startEditColumn(col)">
                    <span>✏️ Rename Column</span>
                  </div>
                  <div class="menu-divider"></div>
                  <div class="menu-label">Sort by</div>
                  <div class="menu-item" @click="sortColumnCards(col.id, 'due')">
                    <span>📅 Due Date</span>
                  </div>
                  <div class="menu-item" @click="sortColumnCards(col.id, 'priority')">
                    <span>🔥 Priority</span>
                  </div>
                  <div class="menu-item" @click="sortColumnCards(col.id, 'title')">
                    <span>🔤 Title (A-Z)</span>
                  </div>
                  <div class="menu-divider"></div>
                  <div class="menu-item text-danger" @click="handleDeleteColumn(col.id)">
                    <span>🗑️ Delete Column</span>
                  </div>
                </div>
              </div>
            </div>

            <!-- Cards Stack -->
            <div class="lane-cards-container">
              
              <div 
                v-for="card in getColumnFilteredCards(col)" 
                :key="card.id"
                class="note-card-item"
                :class="{
                  'drag-over-before': dragOverCardId === card.id && dragOverPosition === 'before',
                  'drag-over-after': dragOverCardId === card.id && dragOverPosition === 'after'
                }"
                draggable="true"
                @dragstart="onCardDragStart($event, card.id, col.id)"
                @dragend="onCardDragEnd($event)"
                @dragover="onCardDragOver($event, card.id, col.id)"
                @click="openCardDetail(card, col.id)"
              >
                <!-- Top Stripe -->
                <div 
                  v-if="card.coverColor" 
                  class="card-cover-stripe" 
                  :style="{ backgroundColor: card.coverColor }"
                ></div>

                <div class="card-main-content">
                  <!-- Priority Badge Row -->
                  <div v-if="card.priority" class="card-badges-row">
                    <span class="priority-pill" :class="getPriorityClass(card.priority)">
                      {{ card.priority }}
                    </span>
                  </div>

                  <h4 class="card-title-heading">{{ card.title }}</h4>

                  <p v-if="cleanCardDescription(card.description)" class="card-desc-snippet">
                    {{ cleanCardDescription(card.description) }}
                  </p>

                  <!-- Checklist Preview -->
                  <div v-if="getCardProgress(card)" class="card-checklist-preview" @click.stop>
                    <div class="checklist-top-row">
                      <span class="chk-status-icon">☑️</span>
                      <span class="chk-count-text">
                        {{ getCardProgress(card).done }}/{{ getCardProgress(card).total }}
                      </span>
                      <span class="chk-pct-text">
                        {{ getCardProgress(card).pct }}%
                      </span>
                    </div>

                    <div class="chk-progress-bar">
                      <div 
                        class="chk-progress-fill" 
                        :class="{ complete: getCardProgress(card).isComplete }"
                        :style="{ width: getCardProgress(card).pct + '%' }"
                      ></div>
                    </div>

                    <div class="chk-quick-items">
                      <div 
                        v-for="item in card.checklists.slice(0, 2)" 
                        :key="item.id" 
                        class="chk-quick-item"
                        @click="notesStore.toggleChecklistItem(card.id, item.id)"
                      >
                        <input type="checkbox" :checked="item.done" readonly />
                        <span :class="{ 'is-done': item.done }">{{ item.text }}</span>
                      </div>
                    </div>
                  </div>

                  <!-- Footer -->
                  <div class="card-footer-row">
                    <div v-if="getDueDateBadge(card.dueDate)" class="due-badge" :class="getDueDateBadge(card.dueDate).class">
                      <span class="due-icon">{{ getDueDateBadge(card.dueDate).icon }}</span>
                      <span class="due-text">{{ getDueDateBadge(card.dueDate).text }}</span>
                    </div>

                    <div v-else class="empty-due-spacer"></div>

                    <div class="card-hover-actions" @click.stop>
                      <button class="btn-card-action" @click="quickDuplicateCard(card.id)" title="Duplicate">📋</button>
                      <button class="btn-card-action" @click="quickDeleteCard(card.id)" title="Delete">🗑️</button>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Empty Lane Placeholder -->
              <div v-if="getColumnFilteredCards(col).length === 0 && activeInlineColId !== col.id" class="lane-empty-placeholder">
                <span class="empty-icon">📂</span>
                <p>No notes in this stage</p>
                <button class="btn-empty-add" @click="startInlineAdd(col.id)">+ Add note</button>
              </div>

              <!-- Inline Composer -->
              <div v-if="activeInlineColId === col.id" class="inline-card-composer">
                <textarea 
                  :id="`inline-card-input-${col.id}`"
                  v-model="inlineCardTitle"
                  placeholder="Type note title... (Press Enter to add)"
                  class="inline-composer-textarea"
                  rows="3"
                  @keydown.enter.prevent="submitInlineAdd(col.id)"
                  @keydown.esc="cancelInlineAdd"
                ></textarea>

                <div class="composer-actions">
                  <button class="btn-composer-save" @click="submitInlineAdd(col.id)">Add Note</button>
                  <button class="btn-composer-cancel" @click="cancelInlineAdd">Cancel</button>
                </div>
              </div>

            </div>

            <div v-if="activeInlineColId !== col.id" class="lane-footer">
              <button class="btn-lane-add-card" @click="startInlineAdd(col.id)">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                <span>Add a card</span>
              </button>
            </div>

          </div>

          <!-- Add Another Column Placeholder -->
          <div class="trello-add-lane-card" @click="showAddColumnModal = true">
            <div class="add-lane-content">
              <span class="add-lane-icon">➕</span>
              <span class="add-lane-text">Add another column</span>
            </div>
          </div>

        </div>
      </main>

      <!-- ================= VIEW 2: TIMELINE & CALENDAR VIEW ================= -->
      <main v-else-if="currentViewMode === 'calendar'" class="calendar-timeline-view">
        <div class="calendar-timeline-layout">
          
          <!-- Left: Full Monthly Calendar Grid -->
          <div class="calendar-main-card">
            <!-- Calendar Navigation Header -->
            <div class="calendar-nav-bar">
              <div class="cal-nav-left">
                <button class="cal-nav-btn" @click="prevMonth">‹ Prev</button>
                <button class="cal-today-btn" @click="goToToday">Today</button>
                <button class="cal-nav-btn" @click="nextMonth">Next ›</button>
                <h2 class="cal-month-title">{{ calendarMonthLabel }}</h2>
              </div>

              <div class="cal-nav-right">
                <span class="cal-help-hint">💡 Drag note cards onto dates to reschedule deadlines</span>
              </div>
            </div>

            <!-- Calendar Days Grid -->
            <div class="calendar-grid-wrapper">
              <!-- Weekday Header Names -->
              <div class="calendar-weekdays-row">
                <div v-for="dayName in ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']" :key="dayName" class="weekday-name">
                  {{ dayName }}
                </div>
              </div>

              <!-- Day Cells -->
              <div class="calendar-cells-grid">
                <div 
                  v-for="cell in calendarDaysGrid" 
                  :key="cell.dateStr"
                  class="calendar-day-cell"
                  :class="{
                    'not-current-month': !cell.isCurrentMonth,
                    'is-today-cell': cell.isToday,
                    'is-drag-over-date': dragOverCalendarDate === cell.dateStr
                  }"
                  @dragover="onCalendarDayDragOver($event, cell.dateStr)"
                  @drop="onCalendarDayDrop($event, cell.dateStr)"
                  @click="quickAddCardOnDate(cell.dateStr)"
                >
                  <div class="cell-top-bar">
                    <span class="day-number" :class="{ 'today-badge': cell.isToday }">{{ cell.dayNum }}</span>
                    <button class="btn-cell-add" @click.stop="quickAddCardOnDate(cell.dateStr)" title="Add note on date">+</button>
                  </div>

                  <!-- Cards in this Day Cell -->
                  <div class="cell-cards-list">
                    <div 
                      v-for="c in cell.cards" 
                      :key="c.id"
                      class="cal-card-pill"
                      :style="{ borderLeftColor: c.coverColor || '#3b82f6' }"
                      draggable="true"
                      @dragstart="onCardDragStart($event, c.id, null)"
                      @dragend="onCardDragEnd($event)"
                      @click.stop="openCardDetail(c)"
                      :title="c.title"
                    >
                      <span class="cal-card-title">{{ c.title }}</span>
                      <span v-if="c.priority === 'Urgent'" class="cal-urgent-dot">🔥</span>
                    </div>
                  </div>
                </div>
              </div>

            </div>
          </div>

          <!-- Right: Timeline & Upcoming Agenda Sidebar -->
          <div class="timeline-agenda-sidebar">
            
            <!-- Overdue Tasks -->
            <div class="agenda-card">
              <div class="agenda-header overdue">
                <span class="agenda-icon">⚠️</span>
                <h4>Overdue Deliverables ({{ overdueCards.length }})</h4>
              </div>

              <div v-if="overdueCards.length === 0" class="agenda-empty">
                ✓ No overdue tasks. Great job!
              </div>
              <div v-else class="agenda-items-list">
                <div 
                  v-for="card in overdueCards" 
                  :key="card.id" 
                  class="agenda-item overdue"
                  @click="openCardDetail(card)"
                >
                  <div class="agenda-item-top">
                    <span class="agenda-item-title">{{ card.title }}</span>
                    <span class="agenda-date-tag overdue">{{ card.dueDate }}</span>
                  </div>
                  <span class="agenda-item-desc">{{ cleanCardDescription(card.description) || 'No notes attached' }}</span>
                </div>
              </div>
            </div>

            <!-- Upcoming 7-Day Deliverables -->
            <div class="agenda-card">
              <div class="agenda-header upcoming">
                <span class="agenda-icon">📅</span>
                <h4>Upcoming 7-Day Agenda ({{ upcomingCards.length }})</h4>
              </div>

              <div v-if="upcomingCards.length === 0" class="agenda-empty">
                No notes scheduled in the next 7 days.
              </div>
              <div v-else class="agenda-items-list">
                <div 
                  v-for="card in upcomingCards" 
                  :key="card.id" 
                  class="agenda-item"
                  @click="openCardDetail(card)"
                >
                  <div class="agenda-item-top">
                    <span class="agenda-item-title">{{ card.title }}</span>
                    <span class="agenda-date-tag upcoming">{{ getDueDateBadge(card.dueDate)?.text || card.dueDate }}</span>
                  </div>
                  <span class="agenda-item-desc">{{ cleanCardDescription(card.description) || 'No notes attached' }}</span>
                </div>
              </div>
            </div>

          </div>

        </div>
      </main>

      <!-- ================= VIEW 3: STICKY NOTES WALL ================= -->
      <main v-else-if="currentViewMode === 'sticky'" class="sticky-wall-view">
        <div class="sticky-wall-container">
          
          <!-- Sticky Wall Controls & Quick Composer -->
          <div class="sticky-composer-card">
            <div class="composer-left">
              <span class="sticky-pin-icon">📌</span>
              <input 
                v-model="newStickyTitle" 
                type="text" 
                placeholder="Sticky Title / Quick Idea..." 
                class="sticky-title-input" 
              />
              <input 
                v-model="newStickyContent" 
                type="text" 
                placeholder="Type your notes, ideas, color codes, or brief client feedback..." 
                class="sticky-body-input"
                @keydown.enter="handleCreateStickyNote"
              />
            </div>

            <div class="composer-right">
              <div class="sticky-color-picker">
                <button 
                  v-for="c in notesStore.stickyColors" 
                  :key="c.id"
                  class="swatch-btn-lg"
                  :style="{ backgroundColor: c.bg, borderColor: c.border }"
                  :class="{ active: newStickyColor === c.id }"
                  @click="newStickyColor = c.id"
                  :title="c.name"
                >
                  <span v-if="newStickyColor === c.id">✓</span>
                </button>
              </div>

              <button class="btn-primary" @click="handleCreateStickyNote">
                📌 Post Sticky
              </button>
            </div>
          </div>

          <!-- Sticky Notes Wall Grid -->
          <div class="sticky-notes-grid">
            
            <div 
              v-for="sticky in filteredStickyNotes" 
              :key="sticky.id"
              class="sticky-note-paper"
              :style="{
                backgroundColor: getStickyColorMeta(sticky.color).bg,
                borderColor: getStickyColorMeta(sticky.color).border,
                color: getStickyColorMeta(sticky.color).text,
                transform: `rotate(${sticky.rotation || 0}deg)`
              }"
            >
              <!-- Tape / Pushpin Header Accent -->
              <div class="sticky-paper-tape" :style="{ backgroundColor: getStickyColorMeta(sticky.color).tape }"></div>

              <!-- Top Action Bar -->
              <div class="sticky-top-actions">
                <button 
                  class="btn-pin-toggle" 
                  :class="{ isPinned: sticky.pinned }"
                  @click="notesStore.togglePinStickyNote(sticky.id)"
                  :title="sticky.pinned ? 'Unpin Note' : 'Pin Note to Top'"
                >
                  📌
                </button>

                <div class="sticky-color-swatches-inline">
                  <button 
                    v-for="c in notesStore.stickyColors" 
                    :key="c.id"
                    class="swatch-mini"
                    :style="{ backgroundColor: c.bg }"
                    :class="{ active: sticky.color === c.id }"
                    @click="notesStore.updateStickyNote(sticky.id, { color: c.id })"
                  ></button>
                </div>

                <button class="btn-sticky-close" @click="notesStore.deleteStickyNote(sticky.id)" title="Delete Sticky">
                  ✕
                </button>
              </div>

              <!-- Sticky Note Body (Editable Inline) -->
              <div class="sticky-content-area">
                <input 
                  v-model="sticky.title" 
                  class="sticky-inline-title"
                  :style="{ color: getStickyColorMeta(sticky.color).text }"
                  placeholder="Untitled Note"
                  @blur="notesStore.saveBoard"
                />
                
                <textarea 
                  v-model="sticky.content" 
                  class="sticky-inline-body"
                  :style="{ color: getStickyColorMeta(sticky.color).text }"
                  rows="4"
                  placeholder="Write your note here..."
                  @blur="notesStore.saveBoard"
                ></textarea>
              </div>

              <!-- Sticky Note Footer -->
              <div class="sticky-footer-actions">
                <span class="sticky-date">{{ new Date(sticky.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) }}</span>
                
                <div class="sticky-btns-group">
                  <button class="btn-convert-card" @click="convertStickyToKanban(sticky.id)" title="Convert to Kanban Card">
                    🗂️ To Card
                  </button>
                  <button class="btn-dup-sticky" @click="notesStore.duplicateStickyNote(sticky.id)" title="Duplicate Sticky">
                    📋
                  </button>
                </div>
              </div>
            </div>

            <!-- Empty Sticky Wall State -->
            <div v-if="filteredStickyNotes.length === 0" class="sticky-empty-wall">
              <span class="empty-pin-icon">📝</span>
              <h3>No sticky notes found</h3>
              <p>Type a note in the composer above to post your first colorful sticky note!</p>
            </div>

          </div>

        </div>
      </main>

      <!-- ================= CARD DETAIL MODAL ================= -->
      <div v-if="showCardModal && activeCard" class="modal-backdrop" @click="saveCardDetail">
        <div class="card-detail-modal" @click.stop>
          
          <!-- Modal Cover Banner -->
          <div class="modal-cover-banner" :style="{ backgroundColor: activeCard.coverColor || '#3b82f6' }">
            <div class="cover-palette-picker">
              <span class="palette-lbl">Cover Color:</span>
              <div class="palette-swatches">
                <button 
                  v-for="color in colorPalette" 
                  :key="color"
                  class="swatch-btn"
                  :style="{ backgroundColor: color }"
                  :class="{ active: activeCard.coverColor === color }"
                  @click="activeCard.coverColor = color"
                ></button>
              </div>
            </div>

            <button class="modal-close-btn" @click="saveCardDetail">✕</button>
          </div>

          <!-- Modal Body -->
          <div class="modal-scroll-body">
            
            <div class="modal-title-row">
              <div class="title-input-wrapper">
                <input 
                  v-model="activeCard.title" 
                  type="text" 
                  class="modal-title-input" 
                  placeholder="Note Title..."
                />
                <span class="modal-subtitle-column">
                  in column 
                  <select v-model="activeCardColId" class="modal-col-select">
                    <option v-for="c in notesStore.columns" :key="c.id" :value="c.id">
                      {{ c.icon || '📋' }} {{ c.title }}
                    </option>
                  </select>
                </span>
              </div>
            </div>

            <div class="modal-grid-2col">
              <div class="modal-main-col">
                <div class="modal-section">
                  <div class="section-hdr">
                    <span class="sec-icon">📝</span>
                    <h4>Description & Notes</h4>
                  </div>
                  <textarea 
                    v-model="activeCard.description" 
                    class="modal-desc-textarea" 
                    rows="6" 
                    placeholder="Write detailed notes, creative brief, references, links, or client feedback..."
                  ></textarea>
                </div>

                <!-- Checklists Manager -->
                <div class="modal-section">
                  <div class="section-hdr">
                    <div class="hdr-left">
                      <span class="sec-icon">☑️</span>
                      <h4>Checklist Items</h4>
                    </div>
                    <span v-if="activeCard.checklists && activeCard.checklists.length" class="chk-hdr-progress">
                      {{ activeCard.checklists.filter(i => i.done).length }}/{{ activeCard.checklists.length }} Done
                    </span>
                  </div>

                  <div v-if="activeCard.checklists && activeCard.checklists.length" class="modal-chk-bar-wrap">
                    <div 
                      class="modal-chk-bar-fill" 
                      :style="{ width: `${Math.round((activeCard.checklists.filter(i => i.done).length / activeCard.checklists.length) * 100)}%` }"
                    ></div>
                  </div>

                  <div class="modal-chk-items-list">
                    <div 
                      v-for="item in activeCard.checklists || []" 
                      :key="item.id" 
                      class="modal-chk-item"
                    >
                      <input type="checkbox" v-model="item.done" class="chk-checkbox" />
                      <input 
                        type="text" 
                        v-model="item.text" 
                        class="chk-text-input" 
                        :class="{ 'item-done': item.done }"
                      />
                      <button class="btn-chk-delete" @click="removeModalChecklistItem(item.id)">✕</button>
                    </div>
                  </div>

                  <div class="add-chk-row">
                    <input 
                      v-model="modalNewChecklistText" 
                      type="text" 
                      placeholder="Add an item... (Press Enter)"
                      class="add-chk-input"
                      @keydown.enter="addModalChecklistItem"
                    />
                    <button class="btn-add-chk" @click="addModalChecklistItem">Add Item</button>
                  </div>
                </div>

              </div>

              <!-- Right Column: Meta Options -->
              <div class="modal-side-col">
                <div class="meta-widget">
                  <label class="meta-lbl">Priority Level</label>
                  <div class="priority-options-grid">
                    <button 
                      v-for="p in ['Low', 'Medium', 'High', 'Urgent']" 
                      :key="p"
                      class="priority-opt-btn"
                      :class="[getPriorityClass(p), { active: activeCard.priority === p }]"
                      @click="activeCard.priority = p"
                    >
                      {{ p }}
                    </button>
                  </div>
                </div>

                <div class="meta-widget">
                  <label class="meta-lbl">Due Date</label>
                  <input 
                    v-model="activeCard.dueDate" 
                    type="date" 
                    class="date-picker-input" 
                  />
                </div>

                <div class="meta-widget info-box">
                  <div class="info-row">
                    <span>Created:</span>
                    <strong>{{ new Date(activeCard.createdAt).toLocaleDateString() }}</strong>
                  </div>
                  <div class="info-row">
                    <span>Updated:</span>
                    <strong>{{ new Date(activeCard.updatedAt).toLocaleDateString() }}</strong>
                  </div>
                </div>

              </div>
            </div>

          </div>

          <!-- Modal Footer Actions -->
          <div class="modal-footer-bar">
            <div class="footer-left">
              <button class="btn-modal-action" @click="copyNoteToClipboard">
                <span v-if="copySuccess">✓ Copied to Clipboard</span>
                <span v-else>📋 Copy Text</span>
              </button>
              <button class="btn-modal-action" @click="duplicateActiveCard">
                <span>📑 Duplicate</span>
              </button>
              <button class="btn-modal-action text-danger" @click="deleteActiveCard">
                <span>🗑️ Delete Note</span>
              </button>
            </div>

            <div class="footer-right">
              <button class="btn-primary" @click="saveCardDetail">
                Save & Close
              </button>
            </div>
          </div>

        </div>
      </div>

      <!-- ================= ADD COLUMN MODAL ================= -->
      <div v-if="showAddColumnModal" class="modal-backdrop" @click="showAddColumnModal = false">
        <div class="modal-dialog-sm" @click.stop>
          <div class="modal-dialog-hdr">
            <h3>➕ Add New Column</h3>
            <button class="close-btn" @click="showAddColumnModal = false">✕</button>
          </div>

          <div class="modal-dialog-body">
            <div class="form-group">
              <label>Column Title</label>
              <input 
                v-model="newColumnTitle" 
                type="text" 
                placeholder="e.g. 🎨 Moodboards & Mockups" 
                class="text-input" 
                autofocus
                @keydown.enter="handleAddColumn"
              />
            </div>

            <div class="form-group">
              <label>Header Icon</label>
              <div class="icon-selector-grid">
                <button 
                  v-for="icon in iconOptions" 
                  :key="icon" 
                  class="icon-opt-btn" 
                  :class="{ active: newColumnIcon === icon }"
                  @click="newColumnIcon = icon"
                >
                  {{ icon }}
                </button>
              </div>
            </div>

            <div class="form-group">
              <label>Color Accent</label>
              <div class="palette-swatches">
                <button 
                  v-for="color in colorPalette" 
                  :key="color"
                  class="swatch-btn"
                  :style="{ backgroundColor: color }"
                  :class="{ active: newColumnColor === color }"
                  @click="newColumnColor = color"
                ></button>
              </div>
            </div>
          </div>

          <div class="modal-dialog-footer">
            <button class="btn-secondary" @click="showAddColumnModal = false">Cancel</button>
            <button class="btn-primary" @click="handleAddColumn">Create Column</button>
          </div>
        </div>
      </div>


      <!-- ================= EXPORT / IMPORT MODAL ================= -->
      <div v-if="showExportImportModal" class="modal-backdrop" @click="showExportImportModal = false">
        <div class="modal-dialog-md" @click.stop>
          <div class="modal-dialog-hdr">
            <h3>💾 Export & Backup Notes</h3>
            <button class="close-btn" @click="showExportImportModal = false">✕</button>
          </div>

          <div class="modal-dialog-body">
            <div class="modal-section-block">
              <h4>Export Your Board</h4>
              <p>Download your complete notes, checklists, and column layout as JSON or Markdown.</p>
              
              <div class="export-controls-row">
                <div class="radio-group">
                  <label>
                    <input type="radio" v-model="exportFormat" value="json" /> JSON Backup
                  </label>
                  <label>
                    <input type="radio" v-model="exportFormat" value="md" /> Markdown Summary (.md)
                  </label>
                </div>

                <button class="btn-primary" @click="downloadExportFile">
                  Download {{ exportFormat.toUpperCase() }} File
                </button>
              </div>
            </div>

            <div class="divider-line"></div>

            <div class="modal-section-block">
              <h4>Import Board JSON Backup</h4>
              <p>Paste previously exported JSON board data to restore your notes.</p>
              
              <textarea 
                v-model="importJsonText" 
                class="import-textarea" 
                rows="4" 
                placeholder="Paste valid JSON board backup here..."
              ></textarea>

              <div v-if="importError" class="import-alert error">
                ⚠️ {{ importError }}
              </div>
              <div v-if="importSuccess" class="import-alert success">
                ✓ Board successfully imported and loaded!
              </div>

              <button class="btn-secondary" style="margin-top: 10px;" @click="handleImportJSON">
                Restore Board from JSON
              </button>
            </div>
          </div>
        </div>
      </div>

    </div>
  </DashboardLayout>
</template>

<style scoped>
.creative-notes-board-view {
  min-height: 100vh;
  background-color: #f8fafc;
  display: flex;
  flex-direction: column;
  font-family: 'Quicksand', system-ui, -apple-system, sans-serif;
  color: #0f172a;
}

/* ================= HERO HEADER ================= */
.notes-hero-header {
  padding: 20px 32px 14px;
  background: white;
  border-bottom: 1px solid #e2e8f0;
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 16px;
  flex-wrap: wrap;
}

.breadcrumbs-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}

.role-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #eff6ff;
  color: #0152cc;
  font-size: 11px;
  font-weight: 700;
  padding: 2px 10px;
  border-radius: 12px;
}

.sync-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 12px;
  border: 1px solid transparent;
}
.sync-status-pill.synced {
  background: #f0fdf4;
  color: #15803d;
  border-color: #bbf7d0;
}
.sync-status-pill.syncing {
  background: #eff6ff;
  color: #1d4ed8;
  border-color: #bfdbfe;
}
.sync-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #16a34a;
}
.sync-status-pill.syncing .sync-dot {
  background: #2563eb;
  animation: pulse 1s infinite alternate;
}
@keyframes pulse {
  0% { opacity: 0.3; }
  100% { opacity: 1; }
}

.role-dot {
  width: 6px;
  height: 6px;
  background: #0152cc;
  border-radius: 50%;
}

.sep {
  color: #cbd5e1;
  font-size: 12px;
}

.crumb-active {
  font-size: 12px;
  font-weight: 600;
  color: #64748b;
}

.hero-title {
  font-size: 22px;
  font-weight: 800;
  color: #0f172a;
  margin: 2px 0 4px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.hero-subtitle {
  font-size: 13px;
  color: #64748b;
  margin: 0;
}

.hero-actions-container {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

/* View Mode Switcher */
.view-mode-toggle-group {
  display: flex;
  background: #f1f5f9;
  padding: 3px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  gap: 2px;
}

.view-mode-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: none;
  background: transparent;
  color: #64748b;
  font-size: 12px;
  font-weight: 700;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.15s ease;
  white-space: nowrap;
}

.view-mode-btn:hover {
  color: #0f172a;
}

.view-mode-btn.active {
  background: white;
  color: #0152cc;
  box-shadow: 0 1px 3px rgba(0,0,0,0.08);
}

.hero-buttons {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.btn-sync-tasks {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #eff6ff;
  color: #0152cc;
  border: 1px solid #bfdbfe;
  padding: 7px 13px;
  border-radius: 8px;
  font-weight: 700;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-sync-tasks:hover:not(:disabled) {
  background: #dbeafe;
  border-color: #93c5fd;
  transform: translateY(-1px);
}

.btn-sync-tasks:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.btn-spinner-mini {
  width: 12px;
  height: 12px;
  border: 2px solid rgba(1, 82, 204, 0.3);
  border-top-color: #0152cc;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

.sync-success-pill {
  font-size: 11.5px;
  font-weight: 700;
  color: #15803d;
  background: #f0fdf4;
  border: 1px solid #bbf7d0;
  padding: 4px 10px;
  border-radius: 12px;
  animation: fadeIn 0.2s ease;
}

/* Buttons */
.btn-primary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #0152cc;
  color: white;
  border: none;
  padding: 8px 14px;
  border-radius: 8px;
  font-weight: 700;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.15s ease;
  box-shadow: 0 2px 4px rgba(1, 82, 204, 0.2);
}
.btn-primary:hover {
  background: #0041a8;
  transform: translateY(-1px);
}

.btn-secondary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: white;
  color: #334155;
  border: 1px solid #cbd5e1;
  padding: 7px 12px;
  border-radius: 8px;
  font-weight: 700;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.15s ease;
}
.btn-secondary:hover {
  background: #f1f5f9;
  border-color: #94a3b8;
}

/* Quick Tip Banner */
.quick-tips-banner {
  background: #eff6ff;
  border-bottom: 1px solid #bfdbfe;
  padding: 8px 32px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: #1e40af;
}
.tip-content {
  display: flex;
  align-items: center;
  gap: 8px;
}
.tip-sparkle { font-size: 14px; }
.btn-dismiss-tip {
  background: none;
  border: none;
  font-size: 13px;
  color: #60a5fa;
  cursor: pointer;
  padding: 2px 6px;
}
.btn-dismiss-tip:hover {
  color: #1e40af;
}

/* ================= METRICS & FILTER RIBBON ================= */
.board-controls-ribbon {
  padding: 12px 32px;
  background: #ffffff;
  border-bottom: 1px solid #e2e8f0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.stats-badge-track {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.stat-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  padding: 3px 10px;
  border-radius: 20px;
  font-size: 11px;
  font-weight: 600;
  color: #334155;
}

.stat-badge.emerald {
  background: #ecfdf5;
  border-color: #a7f3d0;
  color: #065f46;
}

.stat-badge.urgent {
  background: #fef2f2;
  border-color: #fecaca;
  color: #991b1b;
}

.stat-badge.purple {
  background: #f5f3ff;
  border-color: #ddd6fe;
  color: #5b21b6;
}

.stat-badge.amber {
  background: #fffbeb;
  border-color: #fde68a;
  color: #92400e;
}

.stat-val { font-weight: 800; }

.filters-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.search-box {
  position: relative;
  width: 260px;
}

.search-icon {
  position: absolute;
  left: 9px;
  top: 50%;
  transform: translateY(-50%);
  color: #94a3b8;
}

.search-input {
  width: 100%;
  padding: 5px 24px 5px 28px;
  font-size: 12px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  outline: none;
  font-family: inherit;
}
.search-input:focus {
  border-color: #0152cc;
}

.clear-search-btn {
  position: absolute;
  right: 6px;
  top: 50%;
  transform: translateY(-50%);
  background: none;
  border: none;
  color: #94a3b8;
  cursor: pointer;
}

.filter-pills-row {
  display: flex;
  align-items: center;
  gap: 6px;
  overflow-x: auto;
}

.filter-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: #f8fafc;
  color: #64748b;
  border: 1px solid #e2e8f0;
  border-radius: 16px;
  padding: 3px 9px;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}

.filter-pill.active {
  background: #0152cc;
  color: white;
  border-color: #0152cc;
}

.pill-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.select-input-sm {
  padding: 4px 8px;
  font-size: 11px;
  font-weight: 600;
  color: #334155;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  background: white;
  outline: none;
  font-family: inherit;
}

.btn-clear-filters {
  background: #fee2e2;
  color: #991b1b;
  border: 1px solid #fecaca;
  padding: 3px 8px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}

/* ================= KANBAN BOARD VIEW ================= */
.trello-board-scroller {
  flex: 1;
  overflow-x: auto;
  overflow-y: hidden;
  padding: 18px 32px 28px;
}

.trello-board-canvas {
  display: inline-flex;
  align-items: flex-start;
  gap: 16px;
  height: calc(100vh - 210px);
  min-height: 500px;
}

.trello-lane {
  width: 300px;
  min-width: 300px;
  background: #ebf0f5;
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  max-height: 100%;
  border: 1px solid #dfe6ed;
}

.trello-lane.is-drag-over {
  background: #e2e8f0;
  border-color: #93c5fd;
  box-shadow: 0 0 0 2px rgba(1, 82, 204, 0.2);
}

.lane-header {
  padding: 10px 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  cursor: grab;
  user-select: none;
  position: relative;
}

.lane-header-left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  overflow: hidden;
}

.lane-accent-bar {
  width: 4px;
  height: 16px;
  border-radius: 2px;
}

.lane-title-group {
  display: flex;
  align-items: center;
  gap: 6px;
  overflow: hidden;
}

.lane-title-text {
  font-size: 13px;
  font-weight: 800;
  color: #1e293b;
  margin: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.col-title-inline-input {
  font-size: 13px;
  font-weight: 800;
  color: #1e293b;
  border: 1px solid #0152cc;
  border-radius: 4px;
  padding: 2px 6px;
  outline: none;
  background: white;
  width: 150px;
}

.lane-counter-badge {
  font-size: 11px;
  font-weight: 800;
  background: white;
  padding: 1px 6px;
  border-radius: 10px;
}

.btn-col-action {
  background: transparent;
  border: none;
  color: #64748b;
  cursor: pointer;
  padding: 2px 5px;
  border-radius: 4px;
  font-weight: 800;
}
.btn-col-action:hover {
  background: rgba(0,0,0,0.06);
}

.col-dropdown-menu {
  position: absolute;
  top: 34px;
  right: 10px;
  background: white;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  box-shadow: 0 8px 20px rgba(0,0,0,0.12);
  z-index: 100;
  width: 160px;
  padding: 6px 0;
}

.menu-item {
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 600;
  color: #334155;
  cursor: pointer;
}
.menu-item:hover { background: #f1f5f9; color: #0152cc; }
.menu-item.text-danger { color: #dc2626; }
.menu-item.text-danger:hover { background: #fee2e2; }
.menu-label { padding: 4px 12px; font-size: 10px; font-weight: 800; text-transform: uppercase; color: #94a3b8; }
.menu-divider { height: 1px; background: #f1f5f9; margin: 4px 0; }

.lane-cards-container {
  flex: 1;
  overflow-y: auto;
  padding: 0 8px 8px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.note-card-item {
  background: white;
  border-radius: 8px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.06);
  cursor: pointer;
  overflow: hidden;
  position: relative;
  border: 1px solid #e2e8f0;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.note-card-item:hover {
  transform: translateY(-2px);
  box-shadow: 0 4px 10px rgba(0,0,0,0.08);
}

.note-card-item.is-dragging {
  opacity: 0.4;
  transform: rotate(2deg);
}

.note-card-item.drag-over-before { border-top: 3px solid #0152cc; }
.note-card-item.drag-over-after { border-bottom: 3px solid #0152cc; }

.card-cover-stripe { height: 5px; width: 100%; }

.card-main-content {
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.card-badges-row {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 6px;
}

.priority-pill {
  font-size: 9px;
  font-weight: 800;
  padding: 1px 5px;
  border-radius: 4px;
  text-transform: uppercase;
}
.p-urgent { background: #fee2e2; color: #dc2626; }
.p-high { background: #fef3c7; color: #d97706; }
.p-medium { background: #e0f2fe; color: #0284c7; }
.p-low { background: #f1f5f9; color: #64748b; }

.card-title-heading {
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
  line-height: 1.35;
}

.card-desc-snippet {
  font-size: 11.5px;
  color: #64748b;
  margin: 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  line-height: 1.4;
}

/* Checklist Preview */
.card-checklist-preview {
  background: #f8fafc;
  border: 1px solid #f1f5f9;
  border-radius: 6px;
  padding: 6px 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.checklist-top-row {
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  font-weight: 700;
  color: #475569;
}
.chk-progress-bar {
  height: 4px;
  background: #e2e8f0;
  border-radius: 2px;
  overflow: hidden;
}
.chk-progress-fill {
  height: 100%;
  background: #0152cc;
}
.chk-progress-fill.complete { background: #10b981; }

.chk-quick-items {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 2px;
}
.chk-quick-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
}
.chk-quick-item span.is-done {
  text-decoration: line-through;
  color: #94a3b8;
}

.card-footer-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 4px;
  padding-top: 4px;
  border-top: 1px solid #f1f5f9;
}

.due-badge {
  font-size: 10px;
  font-weight: 700;
  padding: 1px 5px;
  border-radius: 4px;
}
.due-badge.overdue { background: #fee2e2; color: #dc2626; }
.due-badge.due-today { background: #fef3c7; color: #b45309; }
.due-badge.due-soon { background: #e0f2fe; color: #0369a1; }
.due-badge.normal { background: #f1f5f9; color: #64748b; }

.card-hover-actions {
  display: none;
  gap: 4px;
}
.note-card-item:hover .card-hover-actions { display: flex; }
.btn-card-action {
  background: #f1f5f9;
  border: none;
  border-radius: 4px;
  padding: 1px 4px;
  font-size: 11px;
  cursor: pointer;
}

.lane-empty-placeholder {
  padding: 20px 10px;
  text-align: center;
  color: #94a3b8;
  font-size: 11px;
}
.btn-empty-add {
  margin-top: 6px;
  background: white;
  border: 1px dashed #cbd5e1;
  border-radius: 4px;
  padding: 3px 8px;
  font-size: 11px;
  font-weight: 700;
  color: #0152cc;
  cursor: pointer;
}

.inline-card-composer {
  background: white;
  border-radius: 8px;
  padding: 8px;
  border: 1px solid #93c5fd;
}
.inline-composer-textarea {
  width: 100%;
  border: none;
  outline: none;
  font-size: 12px;
  font-family: inherit;
  resize: none;
}
.composer-actions {
  display: flex;
  gap: 6px;
  margin-top: 6px;
}
.btn-composer-save {
  background: #0152cc;
  color: white;
  border: none;
  padding: 4px 10px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}
.btn-composer-cancel {
  background: none;
  border: none;
  font-size: 11px;
  color: #64748b;
  cursor: pointer;
}

.lane-footer {
  padding: 4px 8px 8px;
}
.btn-lane-add-card {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 6px;
  background: transparent;
  border: none;
  color: #64748b;
  font-size: 12px;
  font-weight: 700;
  padding: 6px 8px;
  border-radius: 6px;
  cursor: pointer;
}
.btn-lane-add-card:hover {
  background: rgba(0,0,0,0.06);
  color: #0f172a;
}

.trello-add-lane-card {
  width: 240px;
  min-width: 240px;
  background: rgba(255,255,255,0.6);
  border: 2px dashed #cbd5e1;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 90px;
  cursor: pointer;
}
.trello-add-lane-card:hover {
  background: white;
  border-color: #0152cc;
}
.add-lane-content {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 700;
  color: #64748b;
}

/* ================= VIEW 2: CALENDAR & TIMELINE VIEW ================= */
.calendar-timeline-view {
  padding: 20px 32px 32px;
  flex: 1;
}

.calendar-timeline-layout {
  display: grid;
  grid-template-columns: 1fr 340px;
  gap: 20px;
  align-items: flex-start;
}

@media (max-width: 1100px) {
  .calendar-timeline-layout { grid-template-columns: 1fr; }
}

.calendar-main-card {
  background: white;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 20px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.04);
}

.calendar-nav-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
  flex-wrap: wrap;
  gap: 10px;
}

.cal-nav-left {
  display: flex;
  align-items: center;
  gap: 8px;
}

.cal-nav-btn {
  background: #f1f5f9;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 5px 10px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.cal-today-btn {
  background: white;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 5px 10px;
  font-size: 12px;
  font-weight: 700;
  color: #0152cc;
  cursor: pointer;
}

.cal-month-title {
  font-size: 18px;
  font-weight: 800;
  color: #0f172a;
  margin: 0 0 0 10px;
}

.cal-help-hint {
  font-size: 12px;
  color: #64748b;
  font-weight: 600;
}

.calendar-grid-wrapper {
  display: flex;
  flex-direction: column;
}

.calendar-weekdays-row {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  text-align: center;
  font-size: 12px;
  font-weight: 800;
  text-transform: uppercase;
  color: #64748b;
  padding: 8px 0;
  border-bottom: 1px solid #e2e8f0;
}

.calendar-cells-grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  grid-auto-rows: minmax(105px, auto);
  border-left: 1px solid #f1f5f9;
  border-top: 1px solid #f1f5f9;
}

.calendar-day-cell {
  border-right: 1px solid #f1f5f9;
  border-bottom: 1px solid #f1f5f9;
  padding: 6px;
  display: flex;
  flex-direction: column;
  background: white;
  cursor: pointer;
  transition: background 0.1s;
}

.calendar-day-cell:hover {
  background: #f8fafc;
}

.calendar-day-cell.not-current-month {
  background: #fafbfc;
  opacity: 0.55;
}

.calendar-day-cell.is-today-cell {
  background: #eff6ff;
}

.calendar-day-cell.is-drag-over-date {
  background: #dbeafe;
  outline: 2px dashed #0152cc;
}

.cell-top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
}

.day-number {
  font-size: 12px;
  font-weight: 700;
  color: #334155;
}

.day-number.today-badge {
  background: #0152cc;
  color: white;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
}

.btn-cell-add {
  display: none;
  background: none;
  border: none;
  font-size: 14px;
  color: #0152cc;
  cursor: pointer;
}
.calendar-day-cell:hover .btn-cell-add {
  display: block;
}

.cell-cards-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
  overflow-y: auto;
  max-height: 80px;
}

.cal-card-pill {
  background: #f8fafc;
  border-left: 3px solid #3b82f6;
  border-radius: 4px;
  padding: 3px 6px;
  font-size: 10.5px;
  font-weight: 700;
  color: #1e293b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  box-shadow: 0 1px 2px rgba(0,0,0,0.03);
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.cal-card-pill:hover {
  background: #eff6ff;
}

/* Agenda Sidebar */
.timeline-agenda-sidebar {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.agenda-card {
  background: white;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 16px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.04);
}

.agenda-header {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 12px;
}
.agenda-header h4 {
  font-size: 13px;
  font-weight: 800;
  margin: 0;
}
.agenda-header.overdue h4 { color: #dc2626; }
.agenda-header.upcoming h4 { color: #0152cc; }

.agenda-empty {
  font-size: 12px;
  color: #94a3b8;
  font-style: italic;
  padding: 6px 0;
}

.agenda-items-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.agenda-item {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 10px;
  cursor: pointer;
  transition: all 0.15s;
}
.agenda-item:hover {
  background: #eff6ff;
  border-color: #93c5fd;
  transform: translateX(2px);
}
.agenda-item.overdue {
  border-left: 4px solid #ef4444;
  background: #fef2f2;
}

.agenda-item-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}

.agenda-item-title {
  font-size: 12px;
  font-weight: 800;
  color: #0f172a;
}

.agenda-date-tag {
  font-size: 10px;
  font-weight: 800;
  padding: 1px 5px;
  border-radius: 4px;
}
.agenda-date-tag.overdue { background: #fee2e2; color: #dc2626; }
.agenda-date-tag.upcoming { background: #dbeafe; color: #0152cc; }

.agenda-item-desc {
  font-size: 11px;
  color: #64748b;
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* ================= VIEW 3: STICKY NOTES WALL ================= */
.sticky-wall-view {
  padding: 20px 32px 32px;
  flex: 1;
}

.sticky-wall-container {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

/* Sticky Quick Composer */
.sticky-composer-card {
  background: white;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 14px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.04);
  flex-wrap: wrap;
}

.composer-left {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1;
}

.sticky-pin-icon { font-size: 18px; }

.sticky-title-input {
  width: 180px;
  padding: 7px 10px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 700;
  outline: none;
  font-family: inherit;
}

.sticky-body-input {
  flex: 1;
  padding: 7px 10px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font-size: 12px;
  outline: none;
  font-family: inherit;
}

.composer-right {
  display: flex;
  align-items: center;
  gap: 12px;
}

.sticky-color-picker {
  display: flex;
  gap: 6px;
}

.swatch-btn-lg {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: 1px solid transparent;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 800;
  transition: transform 0.1s;
}
.swatch-btn-lg:hover { transform: scale(1.15); }
.swatch-btn-lg.active { box-shadow: 0 0 0 2px #0f172a; }

/* Sticky Notes Masonry / Grid */
.sticky-notes-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 20px;
  align-items: start;
}

.sticky-note-paper {
  border-radius: 2px;
  padding: 16px 16px 14px;
  position: relative;
  box-shadow: 0 6px 16px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.05);
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 220px;
  border: 1px solid transparent;
  transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.2s;
}

.sticky-note-paper:hover {
  transform: rotate(0deg) scale(1.02) !important;
  box-shadow: 0 12px 28px rgba(0,0,0,0.14);
  z-index: 10;
}

.sticky-paper-tape {
  position: absolute;
  top: -8px;
  left: 50%;
  transform: translateX(-50%);
  width: 70px;
  height: 16px;
  opacity: 0.75;
  box-shadow: 0 1px 3px rgba(0,0,0,0.1);
}

.sticky-top-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 2px;
}

.btn-pin-toggle {
  background: none;
  border: none;
  font-size: 14px;
  cursor: pointer;
  opacity: 0.6;
  transition: opacity 0.1s;
}
.btn-pin-toggle:hover, .btn-pin-toggle.isPinned {
  opacity: 1;
}

.sticky-color-swatches-inline {
  display: flex;
  gap: 4px;
}

.swatch-mini {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 1px solid rgba(0,0,0,0.15);
  cursor: pointer;
}
.swatch-mini:hover { transform: scale(1.3); }

.btn-sticky-close {
  background: none;
  border: none;
  font-size: 12px;
  cursor: pointer;
  opacity: 0.4;
}
.btn-sticky-close:hover { opacity: 1; color: #dc2626; }

.sticky-content-area {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.sticky-inline-title {
  font-size: 14px;
  font-weight: 800;
  background: transparent;
  border: none;
  outline: none;
  font-family: inherit;
}

.sticky-inline-body {
  width: 100%;
  font-size: 12.5px;
  line-height: 1.45;
  background: transparent;
  border: none;
  outline: none;
  font-family: inherit;
  resize: none;
}

.sticky-footer-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 8px;
  border-top: 1px dashed rgba(0,0,0,0.12);
  font-size: 11px;
}

.sticky-date {
  opacity: 0.7;
  font-weight: 600;
}

.sticky-btns-group {
  display: flex;
  gap: 6px;
}

.btn-convert-card, .btn-dup-sticky {
  background: rgba(255,255,255,0.6);
  border: 1px solid rgba(0,0,0,0.08);
  border-radius: 4px;
  padding: 2px 6px;
  font-size: 10px;
  font-weight: 700;
  cursor: pointer;
}
.btn-convert-card:hover, .btn-dup-sticky:hover {
  background: white;
}

.sticky-empty-wall {
  grid-column: 1 / -1;
  text-align: center;
  padding: 60px 20px;
  color: #94a3b8;
}
.empty-pin-icon { font-size: 36px; margin-bottom: 8px; }

/* ================= MODAL STYLING (SHARED) ================= */
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.6);
  backdrop-filter: blur(4px);
  z-index: 999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.card-detail-modal {
  background: white;
  width: 100%;
  max-width: 740px;
  max-height: 90vh;
  border-radius: 14px;
  overflow: hidden;
  box-shadow: 0 20px 40px rgba(0,0,0,0.25);
  display: flex;
  flex-direction: column;
}

.modal-cover-banner {
  height: 52px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 16px;
}

.cover-palette-picker {
  display: flex;
  align-items: center;
  gap: 8px;
  background: rgba(255,255,255,0.85);
  padding: 4px 10px;
  border-radius: 20px;
}
.palette-lbl { font-size: 11px; font-weight: 700; }
.palette-swatches { display: flex; gap: 6px; }
.swatch-btn {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 2px solid white;
  cursor: pointer;
}
.swatch-btn.active { transform: scale(1.3); }

.modal-close-btn {
  background: rgba(255,255,255,0.85);
  border: none;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  cursor: pointer;
  font-weight: 800;
}

.modal-scroll-body {
  padding: 22px;
  overflow-y: auto;
  flex: 1;
}

.modal-title-input {
  font-size: 18px;
  font-weight: 800;
  color: #0f172a;
  border: 1px solid transparent;
  border-radius: 6px;
  padding: 4px 8px;
  outline: none;
  font-family: inherit;
  width: 100%;
}
.modal-title-input:focus { border-color: #0152cc; background: #f8fafc; }

.modal-subtitle-column {
  font-size: 12px;
  color: #64748b;
  display: flex;
  align-items: center;
  gap: 6px;
  padding-left: 8px;
}

.modal-col-select {
  font-size: 12px;
  font-weight: 700;
  color: #0152cc;
  border: 1px solid #cbd5e1;
  border-radius: 4px;
  padding: 2px 6px;
}

.modal-grid-2col {
  display: grid;
  grid-template-columns: 1fr 240px;
  gap: 20px;
  margin-top: 14px;
}

.section-hdr {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
.section-hdr h4 { font-size: 13px; font-weight: 800; margin: 0; }

.modal-desc-textarea {
  width: 100%;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 10px;
  font-size: 12.5px;
  font-family: inherit;
  outline: none;
}

.modal-chk-bar-wrap {
  height: 5px;
  background: #e2e8f0;
  border-radius: 3px;
  overflow: hidden;
  margin-bottom: 10px;
}
.modal-chk-bar-fill { height: 100%; background: #0152cc; }

.modal-chk-items-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 8px;
}

.modal-chk-item {
  display: flex;
  align-items: center;
  gap: 8px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  padding: 5px 8px;
  border-radius: 6px;
}

.chk-text-input {
  flex: 1;
  border: none;
  background: transparent;
  font-size: 12px;
  outline: none;
  font-family: inherit;
}
.chk-text-input.item-done { text-decoration: line-through; color: #94a3b8; }
.btn-chk-delete { background: none; border: none; color: #94a3b8; cursor: pointer; }

.add-chk-row { display: flex; gap: 6px; }
.add-chk-input {
  flex: 1;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 5px 8px;
  font-size: 12px;
  outline: none;
  font-family: inherit;
}
.btn-add-chk {
  background: #f1f5f9;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 5px 10px;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}

.meta-widget {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 10px;
  margin-bottom: 12px;
}
.meta-lbl {
  display: block;
  font-size: 10.5px;
  font-weight: 800;
  text-transform: uppercase;
  color: #64748b;
  margin-bottom: 6px;
}
.priority-options-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
}
.priority-opt-btn {
  border: 1px solid transparent;
  border-radius: 4px;
  padding: 5px 6px;
  font-size: 10.5px;
  font-weight: 800;
  cursor: pointer;
}
.priority-opt-btn.active { box-shadow: 0 0 0 2px #0f172a; }

.date-picker-input {
  width: 100%;
  padding: 5px 8px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font-size: 12px;
  outline: none;
  font-family: inherit;
}

.info-box { font-size: 11px; color: #64748b; }
.info-row { display: flex; justify-content: space-between; }

.modal-footer-bar {
  background: #f8fafc;
  border-top: 1px solid #e2e8f0;
  padding: 10px 20px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.footer-left { display: flex; gap: 6px; }
.btn-modal-action {
  background: white;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 5px 10px;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}
.btn-modal-action.text-danger { color: #dc2626; border-color: #fecaca; }

/* Small Modals */
.modal-dialog-sm {
  background: white;
  width: 100%;
  max-width: 400px;
  border-radius: 12px;
  overflow: hidden;
}
.modal-dialog-md {
  background: white;
  width: 100%;
  max-width: 560px;
  border-radius: 12px;
  overflow: hidden;
}
.modal-dialog-hdr {
  padding: 14px 18px;
  border-bottom: 1px solid #e2e8f0;
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.modal-dialog-hdr h3 { font-size: 15px; font-weight: 800; margin: 0; }
.modal-dialog-body { padding: 18px; }
.modal-dialog-footer {
  padding: 10px 18px;
  background: #f8fafc;
  border-top: 1px solid #e2e8f0;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.form-group { margin-bottom: 12px; }
.form-group label { display: block; font-size: 11px; font-weight: 700; margin-bottom: 4px; }
.text-input { width: 100%; padding: 7px 10px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 12px; }
.icon-selector-grid { display: flex; gap: 6px; flex-wrap: wrap; }
.icon-opt-btn { width: 32px; height: 32px; border: 1px solid #e2e8f0; border-radius: 6px; background: #f8fafc; font-size: 15px; cursor: pointer; }
.icon-opt-btn.active { border-color: #0152cc; background: #eff6ff; }

.templates-grid { display: flex; flex-direction: column; gap: 10px; }
.template-card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; cursor: pointer; }
.template-card:hover { border-color: #0152cc; background: #eff6ff; }
.template-card h4 { font-size: 13px; font-weight: 800; margin: 0 0 2px; }
.template-card p { font-size: 11px; color: #64748b; margin: 0 0 4px; }
.btn-template-select { font-size: 11px; font-weight: 700; color: #0152cc; }

.export-controls-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.radio-group { display: flex; gap: 12px; font-size: 12px; font-weight: 600; }
.import-textarea { width: 100%; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; font-size: 11px; font-family: monospace; }
.import-alert { margin-top: 6px; padding: 6px 10px; border-radius: 4px; font-size: 11px; font-weight: 600; }
.import-alert.error { background: #fee2e2; color: #dc2626; }
.import-alert.success { background: #ecfdf5; color: #065f46; }
.divider-line { height: 1px; background: #e2e8f0; margin: 16px 0; }
</style>
