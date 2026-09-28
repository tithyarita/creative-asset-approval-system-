import { defineStore } from 'pinia'
import { ref, computed, watch } from 'vue'
import { useAuthStore } from './auth'
import { supabase } from '../lib/supabase'

// Cleans up ISO timestamp artifacts like '2026-08-29T00:00:00+00:00' to clean readable dates
export function formatDateOnly(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  if (!isNaN(d.getTime())) {
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  }
  return String(dateStr).split('T')[0]
}

export function cleanCardDescription(text) {
  if (!text) return ''
  return text
    .replace(/(?:^|\r?\n|\s*)\bTask Status:\s*[^\r\n]+/gi, '')
    .replace(/(?:^|\r?\n|\s*)\bPriority:\s*[A-Za-z0-9_-]+/gi, '')
    .replace(/(?:^|\r?\n|\s*)\bDeadline:\s*[^\r\n]+/gi, '')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
}

export function sanitizeCards(cards) {
  if (!cards) return false
  let changed = false
  Object.values(cards).forEach(card => {
    if (!card) return
    if (card.description) {
      const cleaned = cleanCardDescription(card.description)
      if (cleaned !== card.description) {
        card.description = cleaned
        changed = true
      }
    }
    if (card.dueDate && String(card.dueDate).includes('T')) {
      card.dueDate = String(card.dueDate).split('T')[0]
      changed = true
    }
  })
  return changed
}

export const usePersonalNotesStore = defineStore('personalNotes', () => {
  const authStore = useAuthStore()

  // Predefined default labels
  const defaultLabels = []

  // Sticky Note Colors Palette
  const stickyColors = [
    { id: 'yellow', name: 'Canary Yellow', bg: '#fef08a', text: '#713f12', border: '#fde047', tape: '#facc15' },
    { id: 'pink', name: 'Pastel Rose', bg: '#fbcfe8', text: '#831843', border: '#f9a8d4', tape: '#f472b6' },
    { id: 'green', name: 'Mint Green', bg: '#bbf7d0', text: '#14532d', border: '#86efac', tape: '#4ade80' },
    { id: 'blue', name: 'Soft Sky', bg: '#bae6fd', text: '#0c4a6e', border: '#7dd3fc', tape: '#38bdf8' },
    { id: 'purple', name: 'Lavender', bg: '#ddd6fe', text: '#4c1d95', border: '#c4b5fd', tape: '#a78bfa' },
    { id: 'orange', name: 'Warm Peach', bg: '#fed7aa', text: '#7c2d12', border: '#fdba74', tape: '#fb923c' },
  ]

  // Default initial board template (Minimalist 3-Stage Canvas)
  const defaultBoardTemplate = () => ({
    columns: [
      {
        id: 'col-todo',
        title: '📌 To Do',
        color: '#3b82f6',
        bg: '#eff6ff',
        icon: '📌',
        cardIds: []
      },
      {
        id: 'col-progress',
        title: '⚡ In Progress',
        color: '#f59e0b',
        bg: '#fffbeb',
        icon: '⚡',
        cardIds: []
      },
      {
        id: 'col-done',
        title: '✅ Done',
        color: '#10b981',
        bg: '#f0fdf4',
        icon: '✅',
        cardIds: []
      }
    ],
    cards: {},
    stickyNotes: [],
    customLabels: []
  })

  // State
  const board = ref(null)
  const isLoaded = ref(false)
  const isSyncing = ref(false)
  const lastSyncedAt = ref(null)
  const scratchpadMemo = ref('')
  let syncTimeout = null

  // Current active user ID for storage key
  const currentUserId = computed(() => {
    return authStore.user?.id || 'guest_user'
  })

  const storageKey = computed(() => {
    return `assetflow_personal_notes_${currentUserId.value}`
  })

  const scratchpadKey = computed(() => {
    return `assetflow_scratchpad_memo_${currentUserId.value}`
  })

  // Helper to obtain current authenticated user ID reliably
  async function getValidUserId() {
    if (authStore.user?.id) return authStore.user.id
    try {
      const { data } = await supabase.auth.getUser()
      return data?.user?.id || null
    } catch {
      return null
    }
  }

  // Helper to detect if stored data is the previous 5-stage default demo board
  function isOldDefaultBoard(b) {
    if (!b || !b.columns) return false
    const colIds = b.columns.map(c => c.id)
    return colIds.includes('col-ideas') && colIds.includes('col-review')
  }

  // Initialize and load from localStorage + Supabase (user_personal_notes)
  async function loadBoard() {
    const activeUid = currentUserId.value

    // 1. Fast initial render from local cache
    try {
      const saved = localStorage.getItem(`assetflow_personal_notes_${activeUid}`)
      if (saved) {
        board.value = JSON.parse(saved)
        if (isOldDefaultBoard(board.value)) {
          board.value = defaultBoardTemplate()
          localStorage.setItem(`assetflow_personal_notes_${activeUid}`, JSON.stringify(board.value))
        } else {
          board.value.customLabels = []
          if (board.value.cards) {
            Object.values(board.value.cards).forEach(c => {
              if (c) c.labels = []
            })
            const changed = sanitizeCards(board.value.cards)
            if (changed) {
              localStorage.setItem(`assetflow_personal_notes_${activeUid}`, JSON.stringify(board.value))
            }
          }
          if (!board.value.stickyNotes) {
            board.value.stickyNotes = []
          }
        }
      } else {
        board.value = defaultBoardTemplate()
        localStorage.setItem(`assetflow_personal_notes_${activeUid}`, JSON.stringify(board.value))
      }

      const savedMemo = localStorage.getItem(`assetflow_scratchpad_memo_${activeUid}`)
      scratchpadMemo.value = savedMemo || '📝 Quick scratchpad for brainstorming, links, color codes, and daily creative thoughts...'
    } catch (err) {
      console.error('Failed to load local personal notes:', err)
      board.value = defaultBoardTemplate()
    } finally {
      isLoaded.value = true
    }

    // 2. Fetch latest saved personal notes from Supabase user_personal_notes
    const userId = await getValidUserId()
    if (userId) {
      try {
        isSyncing.value = true

        const { data, error } = await supabase
          .from('user_personal_notes')
          .select('board_data, scratchpad_memo, updated_at')
          .eq('user_id', userId)
          .maybeSingle()

        if (error) {
          console.warn('Supabase user_personal_notes fetch notice:', error.message)
        } else if (data && data.board_data) {
          // Successfully loaded from Supabase
          if (isOldDefaultBoard(data.board_data)) {
            board.value = defaultBoardTemplate()
            await syncToSupabase()
          } else {
            board.value = data.board_data
            board.value.customLabels = []
            if (board.value.cards) {
              Object.values(board.value.cards).forEach(c => {
                if (c) c.labels = []
              })
              const changed = sanitizeCards(board.value.cards)
              if (changed) {
                await syncToSupabase()
              }
            }
          }
          if (data.scratchpad_memo !== undefined && data.scratchpad_memo !== null) {
            scratchpadMemo.value = data.scratchpad_memo
          }
          lastSyncedAt.value = data.updated_at || new Date().toISOString()
          localStorage.setItem(`assetflow_personal_notes_${userId}`, JSON.stringify(board.value))
          localStorage.setItem(`assetflow_scratchpad_memo_${userId}`, scratchpadMemo.value)
        } else {
          // User is authenticated but has no board record on Supabase yet: save initial template
          await syncToSupabase()
        }
      } catch (cloudErr) {
        console.warn('Could not sync user_personal_notes with Supabase:', cloudErr)
      } finally {
        isSyncing.value = false
      }
    }
  }

  // Sync to Supabase Backend (user_personal_notes)
  async function syncToSupabase() {
    const userId = await getValidUserId()
    if (!userId || !board.value) return

    try {
      isSyncing.value = true

      const payload = {
        user_id: userId,
        board_data: JSON.parse(JSON.stringify(board.value)),
        scratchpad_memo: scratchpadMemo.value || '',
        updated_at: new Date().toISOString()
      }

      const { error } = await supabase
        .from('user_personal_notes')
        .upsert(payload, { onConflict: 'user_id' })

      if (error) {
        console.warn('Error saving to user_personal_notes in Supabase:', error.message)
      } else {
        lastSyncedAt.value = new Date().toISOString()
      }
    } catch (err) {
      console.warn('Supabase sync notice:', err)
    } finally {
      isSyncing.value = false
    }
  }

  // Persist to localStorage + Debounced Sync to Supabase
  function saveBoard() {
    if (!board.value) return
    const activeUid = currentUserId.value
    try {
      localStorage.setItem(`assetflow_personal_notes_${activeUid}`, JSON.stringify(board.value))
      
      // Sync to Supabase
      if (syncTimeout) clearTimeout(syncTimeout)
      syncTimeout = setTimeout(() => {
        syncToSupabase()
      }, 400)
    } catch (err) {
      console.error('Failed to save personal notes board:', err)
    }
  }

  function saveScratchpadMemo(text) {
    scratchpadMemo.value = text
    const activeUid = currentUserId.value
    try {
      localStorage.setItem(`assetflow_scratchpad_memo_${activeUid}`, text)
      if (syncTimeout) clearTimeout(syncTimeout)
      syncTimeout = setTimeout(() => {
        syncToSupabase()
      }, 400)
    } catch (err) {
      console.error('Failed to save scratchpad memo:', err)
    }
  }

  let notesRealtimeChannel = null

  function setupRealtimeNotes(userId) {
    if (notesRealtimeChannel) {
      supabase.removeChannel(notesRealtimeChannel)
      notesRealtimeChannel = null
    }
    if (!userId || userId === 'guest_user') return

    notesRealtimeChannel = supabase
      .channel(`personal-notes-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_personal_notes', filter: `user_id=eq.${userId}` },
        (payload) => {
          if (payload.new && payload.new.board_data && !isSyncing.value) {
            board.value = payload.new.board_data
            if (payload.new.scratchpad_memo !== undefined) {
              scratchpadMemo.value = payload.new.scratchpad_memo
            }
            lastSyncedAt.value = payload.new.updated_at || new Date().toISOString()
            localStorage.setItem(`assetflow_personal_notes_${userId}`, JSON.stringify(board.value))
            localStorage.setItem(`assetflow_scratchpad_memo_${userId}`, scratchpadMemo.value)
          }
        }
      )
      .subscribe()
  }

  // Watch for auth state changes to reload personal notes on login/logout
  watch(
    () => authStore.user?.id,
    (newUid, oldUid) => {
      if (newUid !== oldUid) {
        loadBoard()
        setupRealtimeNotes(newUid)
      }
    },
    { immediate: true }
  )

  // Listen directly to Supabase Auth events
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
      if (session?.user?.id) {
        loadBoard()
        setupRealtimeNotes(session.user.id)
      }
    }
  })

  // ==========================================
  // COMPUTED GETTERS & STATS
  // ==========================================
  const columns = computed(() => board.value?.columns || [])
  const cardsMap = computed(() => board.value?.cards || {})
  const allCardsList = computed(() => Object.values(cardsMap.value))
  const customLabels = computed(() => board.value?.customLabels || defaultLabels)
  const stickyNotes = computed(() => board.value?.stickyNotes || [])

  const totalNotesCount = computed(() => allCardsList.value.length)
  
  const completedNotesCount = computed(() => {
    const doneCol = columns.value.find(c => c.id === 'col-done' || c.title.toLowerCase().includes('done'))
    if (!doneCol) return 0
    return doneCol.cardIds.length
  })

  const urgentNotesCount = computed(() => {
    return allCardsList.value.filter(c => c.priority === 'Urgent').length
  })

  const totalChecklistsCount = computed(() => {
    let total = 0
    let done = 0
    allCardsList.value.forEach(card => {
      if (card.checklists && card.checklists.length) {
        total += card.checklists.length
        done += card.checklists.filter(i => i.done).length
      }
    })
    return { total, done, pct: total > 0 ? Math.round((done / total) * 100) : 0 }
  })

  // ==========================================
  // COLUMN ACTIONS
  // ==========================================
  function addColumn(title = 'New Column', color = '#64748b', icon = '📋') {
    if (!board.value) return
    const id = `col-${Date.now()}`
    board.value.columns.push({
      id,
      title: title.trim() || 'Untitled Column',
      color,
      bg: '#f8fafc',
      icon,
      cardIds: []
    })
    saveBoard()
    return id
  }

  function updateColumn(columnId, updates) {
    if (!board.value) return
    const col = board.value.columns.find(c => c.id === columnId)
    if (col) {
      Object.assign(col, updates)
      saveBoard()
    }
  }

  function deleteColumn(columnId) {
    if (!board.value) return
    const colIndex = board.value.columns.findIndex(c => c.id === columnId)
    if (colIndex === -1) return

    const col = board.value.columns[colIndex]
    // Clean up cards in this column
    col.cardIds.forEach(cid => {
      delete board.value.cards[cid]
    })

    board.value.columns.splice(colIndex, 1)
    saveBoard()
  }

  function reorderColumns(fromIndex, toIndex) {
    if (!board.value) return
    if (fromIndex < 0 || fromIndex >= board.value.columns.length) return
    if (toIndex < 0 || toIndex >= board.value.columns.length) return

    const [moved] = board.value.columns.splice(fromIndex, 1)
    board.value.columns.splice(toIndex, 0, moved)
    saveBoard()
  }

  // ==========================================
  // CARD ACTIONS
  // ==========================================
  function addCard(columnId, cardData = {}) {
    if (!board.value) return
    const col = board.value.columns.find(c => c.id === columnId)
    if (!col) return

    const id = `card-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`
    const cleanDue = cardData.dueDate ? String(cardData.dueDate).split('T')[0] : ''
    const newCard = {
      id,
      title: cardData.title?.trim() || 'New Note',
      description: cleanCardDescription(cardData.description || ''),
      labels: cardData.labels || [],
      priority: cardData.priority || 'Medium',
      coverColor: cardData.coverColor || '#3b82f6',
      dueDate: cleanDue,
      checklists: cardData.checklists || [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }

    board.value.cards[id] = newCard
    // Insert at beginning of column
    col.cardIds.unshift(id)
    saveBoard()
    return newCard
  }

  function updateCard(cardId, updates) {
    if (!board.value || !board.value.cards[cardId]) return
    const cleanUpdates = { ...updates }
    if (cleanUpdates.description) {
      cleanUpdates.description = cleanCardDescription(cleanUpdates.description)
    }
    if (cleanUpdates.dueDate && String(cleanUpdates.dueDate).includes('T')) {
      cleanUpdates.dueDate = String(cleanUpdates.dueDate).split('T')[0]
    }
    board.value.cards[cardId] = {
      ...board.value.cards[cardId],
      ...cleanUpdates,
      updatedAt: new Date().toISOString()
    }
    saveBoard()
  }

  function deleteCard(cardId) {
    if (!board.value || !board.value.cards[cardId]) return
    // Remove from column
    board.value.columns.forEach(col => {
      col.cardIds = col.cardIds.filter(id => id !== cardId)
    })
    delete board.value.cards[cardId]
    saveBoard()
  }

  function duplicateCard(cardId) {
    if (!board.value || !board.value.cards[cardId]) return
    const orig = board.value.cards[cardId]
    const newId = `card-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`
    
    // Deep clone card
    const cloned = JSON.parse(JSON.stringify(orig))
    cloned.id = newId
    cloned.title = `${orig.title} (Copy)`
    cloned.createdAt = new Date().toISOString()
    cloned.updatedAt = new Date().toISOString()

    board.value.cards[newId] = cloned

    // Place immediately after original card in its column
    for (const col of board.value.columns) {
      const idx = col.cardIds.indexOf(cardId)
      if (idx !== -1) {
        col.cardIds.splice(idx + 1, 0, newId)
        break
      }
    }
    saveBoard()
    return cloned
  }

  function setCardDueDate(cardId, newDateStr) {
    if (!board.value || !board.value.cards[cardId]) return
    board.value.cards[cardId].dueDate = newDateStr ? String(newDateStr).split('T')[0] : ''
    board.value.cards[cardId].updatedAt = new Date().toISOString()
    saveBoard()
  }

  // ==========================================
  // DRAG AND DROP & MOVE ACTIONS
  // ==========================================
  function moveCard(cardId, sourceColId, targetColId, targetIndex = null) {
    if (!board.value) return
    const sourceCol = board.value.columns.find(c => c.id === sourceColId)
    const targetCol = board.value.columns.find(c => c.id === targetColId)
    if (!sourceCol || !targetCol) return

    // Remove from source column
    const sourceIdx = sourceCol.cardIds.indexOf(cardId)
    if (sourceIdx !== -1) {
      sourceCol.cardIds.splice(sourceIdx, 1)
    }

    // Insert into target column
    if (targetIndex !== null && targetIndex >= 0 && targetIndex <= targetCol.cardIds.length) {
      targetCol.cardIds.splice(targetIndex, 0, cardId)
    } else {
      targetCol.cardIds.push(cardId)
    }

    // Update timestamp
    if (board.value.cards[cardId]) {
      board.value.cards[cardId].updatedAt = new Date().toISOString()
    }

    saveBoard()
  }

  function reorderCardInColumn(columnId, fromIndex, toIndex) {
    if (!board.value) return
    const col = board.value.columns.find(c => c.id === columnId)
    if (!col) return
    if (fromIndex < 0 || fromIndex >= col.cardIds.length) return
    if (toIndex < 0 || toIndex >= col.cardIds.length) return

    const [movedId] = col.cardIds.splice(fromIndex, 1)
    col.cardIds.splice(toIndex, 0, movedId)
    saveBoard()
  }

  // ==========================================
  // CHECKLIST ACTIONS
  // ==========================================
  function toggleChecklistItem(cardId, itemId) {
    if (!board.value || !board.value.cards[cardId]) return
    const card = board.value.cards[cardId]
    if (!card.checklists) return
    const item = card.checklists.find(i => i.id === itemId)
    if (item) {
      item.done = !item.done
      card.updatedAt = new Date().toISOString()
      saveBoard()
    }
  }

  function addChecklistItem(cardId, text) {
    if (!board.value || !board.value.cards[cardId] || !text?.trim()) return
    const card = board.value.cards[cardId]
    if (!card.checklists) card.checklists = []
    card.checklists.push({
      id: `chk-${Date.now()}-${Math.random().toString(36).substr(2, 3)}`,
      text: text.trim(),
      done: false
    })
    card.updatedAt = new Date().toISOString()
    saveBoard()
  }

  function removeChecklistItem(cardId, itemId) {
    if (!board.value || !board.value.cards[cardId]) return
    const card = board.value.cards[cardId]
    if (!card.checklists) return
    card.checklists = card.checklists.filter(i => i.id !== itemId)
    card.updatedAt = new Date().toISOString()
    saveBoard()
  }

  // ==========================================
  // STICKY NOTES ACTIONS
  // ==========================================
  function addStickyNote(title = '', content = '', color = 'yellow') {
    if (!board.value) return
    if (!board.value.stickyNotes) board.value.stickyNotes = []

    const randomRot = (Math.random() * 4 - 2).toFixed(1) // -2deg to +2deg
    const newSticky = {
      id: `sticky-${Date.now()}-${Math.random().toString(36).substr(2, 3)}`,
      title: title.trim() || 'New Quick Note',
      content: content || '',
      color: color || 'yellow',
      pinned: false,
      rotation: parseFloat(randomRot),
      checklists: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }

    board.value.stickyNotes.unshift(newSticky)
    saveBoard()
    return newSticky
  }

  function updateStickyNote(id, updates) {
    if (!board.value || !board.value.stickyNotes) return
    const sticky = board.value.stickyNotes.find(s => s.id === id)
    if (sticky) {
      Object.assign(sticky, updates, { updatedAt: new Date().toISOString() })
      saveBoard()
    }
  }

  function deleteStickyNote(id) {
    if (!board.value || !board.value.stickyNotes) return
    board.value.stickyNotes = board.value.stickyNotes.filter(s => s.id !== id)
    saveBoard()
  }

  function togglePinStickyNote(id) {
    if (!board.value || !board.value.stickyNotes) return
    const sticky = board.value.stickyNotes.find(s => s.id === id)
    if (sticky) {
      sticky.pinned = !sticky.pinned
      saveBoard()
    }
  }

  function duplicateStickyNote(id) {
    if (!board.value || !board.value.stickyNotes) return
    const orig = board.value.stickyNotes.find(s => s.id === id)
    if (!orig) return

    const cloned = JSON.parse(JSON.stringify(orig))
    cloned.id = `sticky-${Date.now()}-${Math.random().toString(36).substr(2, 3)}`
    cloned.title = `${orig.title} (Copy)`
    cloned.createdAt = new Date().toISOString()
    cloned.updatedAt = new Date().toISOString()
    cloned.rotation = (Math.random() * 4 - 2).toFixed(1)

    const idx = board.value.stickyNotes.findIndex(s => s.id === id)
    board.value.stickyNotes.splice(idx + 1, 0, cloned)
    saveBoard()
    return cloned
  }

  function convertStickyToCard(stickyId, targetColId = null) {
    if (!board.value || !board.value.stickyNotes) return
    const sticky = board.value.stickyNotes.find(s => s.id === stickyId)
    if (!sticky) return

    const targetCol = targetColId 
      ? board.value.columns.find(c => c.id === targetColId)
      : board.value.columns[0]

    if (!targetCol) return

    const card = addCard(targetCol.id, {
      title: sticky.title,
      description: sticky.content,
      labels: ['Quick Idea'],
      priority: 'Medium',
      checklists: sticky.checklists || []
    })

    // Remove sticky after converting
    deleteStickyNote(stickyId)
    return card
  }

  // ==========================================
  // CALENDAR & TIMELINE QUERY HELPERS
  // ==========================================
  function getCardsForDate(dateStr) {
    if (!dateStr) return []
    return allCardsList.value.filter(c => c.dueDate === dateStr)
  }

  function getOverdueCards() {
    const today = new Date().toISOString().split('T')[0]
    const doneCol = columns.value.find(c => c.id === 'col-done' || c.title.toLowerCase().includes('done'))
    const doneIds = doneCol ? doneCol.cardIds : []

    return allCardsList.value.filter(c => {
      return c.dueDate && c.dueDate < today && !doneIds.includes(c.id)
    })
  }

  function getUpcomingCards(days = 7) {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const future = new Date(today.getTime() + days * 86400000)

    const todayStr = today.toISOString().split('T')[0]
    const futureStr = future.toISOString().split('T')[0]

    return allCardsList.value.filter(c => {
      return c.dueDate && c.dueDate >= todayStr && c.dueDate <= futureStr
    })
  }

  // Preset Board Templates
  const presetTemplates = [
    {
      id: 'template-production',
      name: 'Creative Production Pipeline',
      description: 'Standard 3-stage agile creative workflow',
      icon: '🎨',
      columns: [
        { id: 'col-todo', title: '📌 To Do', color: '#3b82f6', bg: '#eff6ff', icon: '📌', cardIds: [] },
        { id: 'col-progress', title: '⚡ In Progress', color: '#f59e0b', bg: '#fffbeb', icon: '⚡', cardIds: [] },
        { id: 'col-done', title: '✅ Done', color: '#10b981', bg: '#f0fdf4', icon: '✅', cardIds: [] }
      ]
    },
    {
      id: 'template-eisenhower',
      name: 'Priority Matrix (Eisenhower)',
      description: 'Organize by urgency and importance',
      icon: '🎯',
      columns: [
        { id: 'col-urgent-imp', title: '🔥 Urgent & Important', color: '#ef4444', bg: '#fef2f2', icon: '🔥', cardIds: [] },
        { id: 'col-noturgent-imp', title: '📅 Schedule / Strategic', color: '#3b82f6', bg: '#eff6ff', icon: '📅', cardIds: [] },
        { id: 'col-urgent-notimp', title: '⚡ Quick Tasks', color: '#f59e0b', bg: '#fffbeb', icon: '⚡', cardIds: [] },
        { id: 'col-done', title: '✅ Completed', color: '#10b981', bg: '#f0fdf4', icon: '✅', cardIds: [] }
      ]
    }
  ]

  function applyTemplate(templateId) {
    const tpl = presetTemplates.find(t => t.id === templateId)
    if (!tpl || !board.value) return

    board.value.columns = JSON.parse(JSON.stringify(tpl.columns))
    saveBoard()
  }

  // Markdown & JSON Export / Import
  function exportNotesJSON() {
    return JSON.stringify(board.value, null, 2)
  }

  function exportNotesMarkdown() {
    if (!board.value) return ''
    let md = `# 📋 Personal Notes & Scratchpad\n*Exported on ${new Date().toLocaleString()}*\n\n`

    board.value.columns.forEach(col => {
      md += `## ${col.icon || '📋'} ${col.title}\n\n`
      if (!col.cardIds || !col.cardIds.length) {
        md += `*No notes in this column*\n\n`
      } else {
        col.cardIds.forEach(id => {
          const card = board.value.cards[id]
          if (card) {
            md += `### ${card.title}\n`
            if (card.priority) md += `- **Priority:** ${card.priority}\n`
            if (card.dueDate) md += `- **Due Date:** ${card.dueDate}\n`
            if (card.labels && card.labels.length) md += `- **Labels:** ${card.labels.join(', ')}\n`
            if (card.description) md += `\n${card.description}\n\n`
            if (card.checklists && card.checklists.length) {
              md += `**Checklist:**\n`
              card.checklists.forEach(item => {
                md += `- [${item.done ? 'x' : ' '}] ${item.text}\n`
              })
              md += `\n`
            }
            md += `---\n\n`
          }
        })
      }
    })

    if (board.value.stickyNotes && board.value.stickyNotes.length) {
      md += `## 📝 Sticky Notes Wall (${board.value.stickyNotes.length})\n\n`
      board.value.stickyNotes.forEach(s => {
        md += `### ${s.title}\n${s.content}\n\n`
      })
    }

    return md
  }

  function importNotesJSON(jsonString) {
    try {
      const parsed = JSON.parse(jsonString)
      if (parsed && Array.isArray(parsed.columns) && typeof parsed.cards === 'object') {
        board.value = parsed
        if (!board.value.stickyNotes) board.value.stickyNotes = []
        saveBoard()
        return { success: true }
      }
      return { success: false, error: 'Invalid board JSON structure' }
    } catch (err) {
      return { success: false, error: err.message || 'JSON parse error' }
    }
  }

  function clearDoneCards() {
    if (!board.value) return
    const doneCol = board.value.columns.find(c => c.id === 'col-done' || c.title.toLowerCase().includes('done'))
    if (doneCol) {
      doneCol.cardIds.forEach(cid => {
        delete board.value.cards[cid]
      })
      doneCol.cardIds = []
      saveBoard()
    }
  }

  // Sync assigned project tasks into the Kanban board
  async function syncAssignedProjectTasks() {
    const userId = await getValidUserId()
    if (!userId || !board.value) return { imported: 0, updated: 0 }

    try {
      isSyncing.value = true

      // Fetch task assignments for the current user
      const { data: assignments, error: assignError } = await supabase
        .from('task_assignments')
        .select('task_id, project_tasks(*, projects(project_name, end_date))')
        .eq('designer_id', userId)

      if (assignError) throw assignError
      if (!assignments || assignments.length === 0) return { imported: 0, updated: 0 }

      let importedCount = 0
      let updatedCount = 0

      // Ensure standard 3 columns exist
      let todoCol = board.value.columns.find(c => c.id === 'col-todo' || c.title.toLowerCase().includes('to do'))
      let progressCol = board.value.columns.find(c => c.id === 'col-progress' || c.title.toLowerCase().includes('progress'))
      let doneCol = board.value.columns.find(c => c.id === 'col-done' || c.title.toLowerCase().includes('done'))

      if (!todoCol && board.value.columns.length > 0) todoCol = board.value.columns[0]
      if (!progressCol) progressCol = todoCol
      if (!doneCol) doneCol = board.value.columns[board.value.columns.length - 1]

      const existingCards = Object.values(board.value.cards || {})

      for (const item of assignments) {
        const t = item.project_tasks
        if (!t) continue

        const taskTitle = t.task_name
        const projectName = t.projects?.project_name || 'Project'
        const taskId = t.task_id

        // Determine destination column based on task status
        let targetCol = todoCol
        if (t.status === 'In Progress' || t.status === 'Submitted') {
          targetCol = progressCol
        } else if (t.status === 'Completed' || t.status === 'Approved') {
          targetCol = doneCol
        } else if (t.status === 'Revise' || t.status === 'Revision' || t.status === 'Pending') {
          targetCol = todoCol
        }

        // Check if card with this taskId or title already exists
        const existingCard = existingCards.find(c => c.taskId === taskId || c.title === taskTitle)
        const rawDue = t.deadline || t.due_date || t.projects?.end_date || ''
        const cleanDue = rawDue ? String(rawDue).split('T')[0] : ''
        const formattedDeadline = rawDue ? formatDateOnly(rawDue) : ''

        if (existingCard) {
          // Update card metadata
          existingCard.dueDate = cleanDue || existingCard.dueDate
          existingCard.priority = t.priority || existingCard.priority
          existingCard.taskId = taskId
          if (existingCard.description) {
            existingCard.description = cleanCardDescription(existingCard.description)
          }
          updatedCount++
        } else if (targetCol) {
          // Create new card
          const newCardId = `card-task-${taskId}-${Date.now()}`
          const newCard = {
            id: newCardId,
            taskId: taskId,
            title: taskTitle,
            description: `Project: ${projectName}${t.description ? '\n' + t.description : ''}`,
            priority: t.priority || 'Medium',
            coverColor: t.status === 'In Progress' ? '#f59e0b' : (t.status === 'Completed' ? '#10b981' : '#3b82f6'),
            dueDate: cleanDue,
            checklists: [],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          }

          board.value.cards[newCardId] = newCard
          targetCol.cardIds.unshift(newCardId)
          importedCount++
        }
      }

      saveBoard()
      return { imported: importedCount, updated: updatedCount }
    } catch (err) {
      console.error('syncAssignedProjectTasks error:', err)
      throw err
    } finally {
      isSyncing.value = false
    }
  }

  return {
    board,
    isLoaded,
    isSyncing,
    lastSyncedAt,
    columns,
    cardsMap,
    allCardsList,
    customLabels,
    defaultLabels,
    stickyNotes,
    stickyColors,
    scratchpadMemo,
    totalNotesCount,
    completedNotesCount,
    urgentNotesCount,
    totalChecklistsCount,
    loadBoard,
    saveBoard,
    saveScratchpadMemo,
    syncToSupabase,
    syncAssignedProjectTasks,
    addColumn,
    updateColumn,
    deleteColumn,
    reorderColumns,
    addCard,
    updateCard,
    deleteCard,
    duplicateCard,
    moveCard,
    reorderCardInColumn,
    setCardDueDate,
    toggleChecklistItem,
    addChecklistItem,
    removeChecklistItem,
    addStickyNote,
    updateStickyNote,
    deleteStickyNote,
    togglePinStickyNote,
    duplicateStickyNote,
    convertStickyToCard,
    getCardsForDate,
    getOverdueCards,
    getUpcomingCards,
    presetTemplates,
    applyTemplate,
    exportNotesJSON,
    exportNotesMarkdown,
    importNotesJSON,
    clearDoneCards
  }
})
