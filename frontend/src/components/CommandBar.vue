<script setup>
import { ref, onMounted, onBeforeUnmount, watch, nextTick, computed } from 'vue'
import { useRouter } from 'vue-router'
import { supabase } from '../lib/supabase'
import { useAuthStore } from '../stores/auth'

const router = useRouter()
const authStore = useAuthStore()

const isOpen = ref(false)
const searchQuery = ref('')
const selectedIndex = ref(0)
const inputRef = ref(null)

const projects = ref([])
const users = ref([])
const loading = ref(false)

// Static routes/pages for navigation based on roles
const staticPages = [
  { label: 'Go to Dashboard', description: 'View system widgets and stats', route: '/admin/dashboard', icon: 'dashboard', roles: ['Admin', 'Creative Lead', 'Designer', 'Account Service', 'Service'] },
  { label: 'Go to Projects', description: 'Manage and review creative projects', route: '/admin/projects', icon: 'projects', roles: ['Admin', 'Creative Lead', 'Designer', 'Account Service', 'Service'] },
  { label: 'Go to Creative Assets', description: 'Browse and approve creative assets', route: '/admin/assets', icon: 'assets', roles: ['Admin', 'Creative Lead', 'Designer', 'Account Service', 'Service'] },
  { label: 'Go to Personal Notes', description: 'Open personal Kanban scratchpad and sticky wall', route: '/notes', icon: 'notes', roles: ['Admin', 'Creative Lead', 'Designer', 'Account Service', 'Service'] },
  { label: 'Go to User Management', description: 'Manage users, roles, and profiles', route: '/admin/users', icon: 'users', roles: ['Admin'] },
  { label: 'Go to Audit Logs', description: 'View database operations audit trail', route: '/admin/audit-logs', icon: 'audit', roles: ['Admin'] },
  { label: 'Go to Settings', description: 'Configure notification alerts and workspace preferences', route: '/admin/settings', icon: 'settings', roles: ['Admin', 'Creative Lead', 'Designer'] },
]

// Actions mapped to buttons or routes
const quickActions = [
  { label: 'Upload New Asset', description: 'Upload creative assets to an active project', action: 'upload_asset', icon: 'upload', roles: ['Admin', 'Creative Lead', 'Designer'] },
  { label: 'Create New Project', description: 'Initiate a new project structure', action: 'create_project', icon: 'plus', roles: ['Admin', 'Creative Lead'] },
  { label: 'Add New User', description: 'Create a new user account', action: 'add_user', icon: 'user_plus', roles: ['Admin'] },
]

// Icons map (SVG path tags)
const icons = {
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="2" fill="none"/><rect x="14" y="3" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="2" fill="none"/><rect x="14" y="14" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="2" fill="none"/><rect x="3" y="14" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="2" fill="none"/>',
  projects: '<path d="M22 19C22 20.1 21.1 21 20 21H4C2.9 21 2 20.1 2 19V5C2 3.9 2.9 3 4 3H9L11 5H20C21.1 5 22 5.9 22 7V19Z" stroke="currentColor" stroke-width="2" fill="none"/>',
  assets: '<circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="2" fill="none"/><circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="2" fill="none"/>',
  notes: '<rect x="3" y="3" width="18" height="18" rx="2" stroke="currentColor" stroke-width="2" fill="none"/><line x1="7" y1="8" x2="17" y2="8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="7" y1="12" x2="17" y2="12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="7" y1="16" x2="13" y2="16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  users: '<path d="M17 21V19C17 17.9 16.1 17 15 17H5C3.9 17 3 17.9 3 19V21" stroke="currentColor" stroke-width="2" fill="none"/><circle cx="9" cy="7" r="4" stroke="currentColor" stroke-width="2" fill="none"/>',
  audit: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" stroke="currentColor" stroke-width="2" fill="none"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8" stroke="currentColor" stroke-width="2" fill="none"/>',
  settings: '<circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="2" fill="none"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" stroke="currentColor" stroke-width="2" fill="none"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="5" y1="12" x2="19" y2="12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  user_plus: '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" stroke="currentColor" stroke-width="2" fill="none"/><circle cx="8.5" cy="7" r="4" stroke="currentColor" stroke-width="2" fill="none"/><line x1="20" y1="8" x2="20" y2="14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="17" y1="11" x2="23" y2="11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
}

const userRole = ref('User')

// Fetch User role on mount and state change
async function loadUserRole() {
  if (!authStore.user?.id) return
  const { data, error } = await supabase
    .from('users')
    .select('role')
    .eq('user_id', authStore.user.id)
    .single()
  if (!error && data) {
    userRole.value = data.role
  }
}

// Global window event listener for Ctrl+K / Cmd+K
function handleGlobalKeydown(e) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    isOpen.value = !isOpen.value
  }
  if (e.key === 'Escape' && isOpen.value) {
    isOpen.value = false
  }
}

// Watch isOpen and focus input
watch(isOpen, async (newVal) => {
  if (newVal) {
    searchQuery.value = ''
    selectedIndex.value = 0
    await loadUserRole()
    await fetchSearchResults()
    nextTick(() => {
      if (inputRef.value) inputRef.value.focus()
    })
  }
})

// Search query watcher
watch(searchQuery, () => {
  selectedIndex.value = 0
  fetchSearchResults()
})

// Query Projects and Users from database matching search query
async function fetchSearchResults() {
  if (!isOpen.value) return
  loading.value = true
  try {
    const q = searchQuery.value.trim()
    
    // Fetch Projects
    let projectQuery = supabase.from('projects').select('project_id, project_name, client_name')
    if (q) {
      projectQuery = projectQuery.or(`project_name.ilike.%${q}%,client_name.ilike.%${q}%`)
    }
    const { data: projData } = await projectQuery.limit(5)
    projects.value = projData || []

    // Fetch Users (Admins only get user results to navigate to, or if query is not empty)
    if (userRole.value === 'Admin' || q) {
      let userQuery = supabase.from('users').select('user_id, name, role')
      if (q) {
        userQuery = userQuery.ilike('name', `%${q}%`)
      }
      const { data: userData } = await userQuery.limit(5)
      users.value = userData || []
    } else {
      users.value = []
    }
  } catch (err) {
    console.error('CommandBar search error:', err)
  } finally {
    loading.value = false
  }
}

// Computed filtered lists according to role permissions
const filteredPages = computed(() => {
  return staticPages.filter(p => p.roles.includes(userRole.value) && 
    (!searchQuery.value || p.label.toLowerCase().includes(searchQuery.value.toLowerCase()) || p.description.toLowerCase().includes(searchQuery.value.toLowerCase())))
})

const filteredActions = computed(() => {
  return quickActions.filter(a => a.roles.includes(userRole.value) && 
    (!searchQuery.value || a.label.toLowerCase().includes(searchQuery.value.toLowerCase()) || a.description.toLowerCase().includes(searchQuery.value.toLowerCase())))
})

// Unified results list for arrow key navigation
const allResults = computed(() => {
  const list = []
  
  // 1. Pages
  filteredPages.value.forEach(p => {
    let resolvedRoute = p.route
    if (p.label === 'Go to Dashboard') {
      resolvedRoute = userRole.value === 'Creative Lead' ? '/creativelead/dashboard' : (userRole.value === 'Designer' ? '/designer/dashboard' : (userRole.value === 'Account Service' || userRole.value === 'Service' ? '/service/dashboard' : '/admin/dashboard'))
    } else if (p.label === 'Go to Projects') {
      resolvedRoute = userRole.value === 'Creative Lead' ? '/creativelead/projects' : (userRole.value === 'Designer' ? '/designer/projects' : (userRole.value === 'Account Service' || userRole.value === 'Service' ? '/service/approval-projects' : '/admin/projects'))
    } else if (p.label === 'Go to Creative Assets') {
      resolvedRoute = userRole.value === 'Creative Lead' ? '/creativelead/assets' : (userRole.value === 'Designer' ? '/designer/assets' : (userRole.value === 'Account Service' || userRole.value === 'Service' ? '/service/approval-projects' : '/admin/assets'))
    } else if (p.label === 'Go to Personal Notes') {
      resolvedRoute = userRole.value === 'Creative Lead' ? '/creativelead/notes' : (userRole.value === 'Designer' ? '/designer/notes' : (userRole.value === 'Account Service' || userRole.value === 'Service' ? '/service/notes' : '/admin/notes'))
    } else if (p.label === 'Go to Settings') {
      resolvedRoute = userRole.value === 'Creative Lead' ? '/creativelead/settings' : (userRole.value === 'Designer' ? '/designer/settings' : '/admin/settings')
    }
    list.push({ type: 'page', ...p, route: resolvedRoute })
  })

  // 2. Actions
  filteredActions.value.forEach(a => {
    list.push({ type: 'action', ...a })
  })

  // 3. Projects
  projects.value.forEach(p => {
    list.push({
      type: 'project',
      label: p.project_name,
      description: `Client: ${p.client_name || 'N/A'}`,
      route: userRole.value === 'Creative Lead'
        ? `/creativelead/projects/${p.project_id}`
        : (userRole.value === 'Designer' 
          ? `/designer/projects?projectId=${p.project_id}` 
          : (userRole.value === 'Account Service' || userRole.value === 'Service' 
            ? `/service/approval-projects?projectId=${p.project_id}` 
            : `/admin/projects?projectId=${p.project_id}`)),
      icon: 'projects'
    })
  })

  // 4. Users
  users.value.forEach(u => {
    list.push({
      type: 'user',
      label: u.name,
      description: `Role: ${u.role}`,
      route: `/admin/users`, // Admins can jump to users dashboard
      icon: 'users'
    })
  })

  return list
})

// Arrow navigation index movements
function moveCursor(direction) {
  const total = allResults.value.length
  if (total === 0) return
  selectedIndex.value = (selectedIndex.value + direction + total) % total
  
  // Ensure the selected item is scrolled into view
  nextTick(() => {
    const selectedEl = document.querySelector('.cmd-item.selected')
    if (selectedEl) {
      selectedEl.scrollIntoView({ block: 'nearest' })
    }
  })
}

// Trigger item on click or Enter key
function triggerActiveItem() {
  const item = allResults.value[selectedIndex.value]
  if (!item) return
  
  if (item.type === 'page' || item.type === 'project' || item.type === 'user') {
    isOpen.value = false
    router.push(item.route)
  } else if (item.type === 'action') {
    isOpen.value = false
    handleActionTrigger(item.action)
  }
}

function handleItemClick(index) {
  selectedIndex.value = index
  triggerActiveItem()
}

// Action Dispatcher
function handleActionTrigger(actionName) {
  if (actionName === 'upload_asset') {
    // Navigate to asset view and open modal if available or just go to assets upload
    const routeName = userRole.value === 'Designer' ? '/designer/assets' : (userRole.value === 'Creative Lead' ? '/creativelead/assets' : '/admin/assets')
    router.push(routeName).then(() => {
      // Small delay to let page mount, then look for upload button
      setTimeout(() => {
        const uploadBtn = document.querySelector('.btn-primary')
        if (uploadBtn) uploadBtn.click()
      }, 300)
    })
  } else if (actionName === 'create_project') {
    const routeName = userRole.value === 'Creative Lead' ? '/creativelead/projects' : '/admin/projects'
    router.push(routeName).then(() => {
      setTimeout(() => {
        const createBtn = document.querySelector('.btn-secondary') || document.querySelector('.btn-primary')
        if (createBtn) createBtn.click()
      }, 300)
    })
  } else if (actionName === 'add_user') {
    router.push('/admin/users').then(() => {
      setTimeout(() => {
        const addUserBtn = document.querySelector('.btn-primary')
        if (addUserBtn) addUserBtn.click()
      }, 300)
    })
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleGlobalKeydown)
  loadUserRole()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleGlobalKeydown)
})
</script>

<template>
  <transition name="cmd-fade">
    <div v-if="isOpen" class="cmd-backdrop" @click="isOpen = false">
      <div class="cmd-dialog" @click.stop>
        <!-- Search Input -->
        <div class="cmd-input-wrapper">
          <svg class="cmd-search-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="11" cy="11" r="8"/>
            <line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input 
            id="globalCommandBarSearch"
            name="globalCommandBarSearch"
            ref="inputRef"
            v-model="searchQuery" 
            placeholder="Search projects, users, pages or type actions..." 
            class="cmd-input"
            @keydown.down.prevent="moveCursor(1)"
            @keydown.up.prevent="moveCursor(-1)"
            @keydown.enter="triggerActiveItem"
          />
          <kbd class="cmd-badge">ESC</kbd>
        </div>

        <!-- Results List -->
        <div class="cmd-results" v-if="allResults.length > 0">
          <!-- Render Unified Results -->
          <div 
            v-for="(item, index) in allResults" 
            :key="index"
            class="cmd-item"
            :class="{ selected: index === selectedIndex }"
            @click="handleItemClick(index)"
            @mouseenter="selectedIndex = index"
          >
            <div class="cmd-item-left">
              <div class="cmd-item-icon" v-html="icons[item.icon] || icons.dashboard"></div>
              <div class="cmd-item-details">
                <span class="cmd-item-label">{{ item.label }}</span>
                <span class="cmd-item-desc">{{ item.description }}</span>
              </div>
            </div>
            <div class="cmd-item-right">
              <span class="cmd-type-tag" :class="item.type">{{ item.type }}</span>
              <kbd class="cmd-enter-kbd" v-if="index === selectedIndex">↵</kbd>
            </div>
          </div>
        </div>

        <!-- Empty State -->
        <div class="cmd-empty" v-else>
          <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <p class="empty-title">No results found</p>
          <p class="empty-desc">No matching projects, users, or pages for "{{ searchQuery }}".</p>
        </div>

        <!-- Footer Help -->
        <div class="cmd-footer">
          <div class="cmd-help-item"><kbd>↑↓</kbd> <span>to navigate</span></div>
          <div class="cmd-help-item"><kbd>↵</kbd> <span>to select</span></div>
          <div class="cmd-help-item"><kbd>esc</kbd> <span>to close</span></div>
        </div>
      </div>
    </div>
  </transition>
</template>

<style scoped>
/* ── Backdrop blur and transitions ── */
.cmd-backdrop {
  position: fixed;
  inset: 0;
  background-color: rgba(15, 23, 42, 0.4);
  backdrop-filter: blur(8px);
  z-index: 99999;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding-top: 15vh;
  transition: all 0.25s ease;
}

/* ── spotlight style Dialog box ── */
.cmd-dialog {
  width: 100%;
  max-width: 640px;
  background: rgba(255, 255, 255, 0.9);
  backdrop-filter: blur(20px);
  border: 1px solid rgba(255, 255, 255, 0.6);
  border-radius: 16px;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.15), 0 0 0 1px rgba(0, 0, 0, 0.05);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  color: #1e293b;
}

/* ── Dark Mode styling if document root has .dark ── */
:deep(.dark) .cmd-dialog {
  background: rgba(30, 41, 59, 0.9);
  border-color: rgba(255, 255, 255, 0.1);
  color: #f1f5f9;
}

/* ── Input bar ── */
.cmd-input-wrapper {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 20px;
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
}

:deep(.dark) .cmd-input-wrapper {
  border-bottom-color: rgba(255, 255, 255, 0.06);
}

.cmd-search-icon {
  color: #64748b;
  flex-shrink: 0;
}

.cmd-input {
  flex: 1;
  border: none;
  background: transparent;
  font-size: 15px;
  font-weight: 500;
  outline: none;
  font-family: inherit;
  color: inherit;
  width: 100%;
}

.cmd-input::placeholder {
  color: #94a3b8;
}

.cmd-badge {
  padding: 4px 8px;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 700;
  color: #64748b;
  font-family: monospace;
}

:deep(.dark) .cmd-badge {
  background: #334155;
  border-color: #475569;
  color: #94a3b8;
}

/* ── Results items ── */
.cmd-results {
  max-height: 380px;
  overflow-y: auto;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.cmd-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 14px;
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.cmd-item:hover, .cmd-item.selected {
  background: #eff6ff;
  color: #0152cc;
}

:deep(.dark) .cmd-item:hover, :deep(.dark) .cmd-item.selected {
  background: rgba(1, 82, 204, 0.15);
  color: #3b82f6;
}

.cmd-item-left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.cmd-item-icon {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: #f1f5f9;
  color: #475569;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

:deep(.dark) .cmd-item-icon {
  background: #334155;
  color: #cbd5e1;
}

.cmd-item:hover .cmd-item-icon, .cmd-item.selected .cmd-item-icon {
  background: #fff;
  color: #0152cc;
}

:deep(.dark) .cmd-item:hover .cmd-item-icon, :deep(.dark) .cmd-item.selected .cmd-item-icon {
  background: #1e293b;
  color: #3b82f6;
}

.cmd-item-icon :deep(svg) {
  width: 16px;
  height: 16px;
}

.cmd-item-details {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.cmd-item-label {
  font-size: 13px;
  font-weight: 600;
}

.cmd-item-desc {
  font-size: 11px;
  color: #64748b;
}

:deep(.dark) .cmd-item-desc {
  color: #94a3b8;
}

.cmd-item:hover .cmd-item-desc, .cmd-item.selected .cmd-item-desc {
  color: #3b82f6;
}

.cmd-item-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.cmd-type-tag {
  font-size: 9px;
  font-weight: 700;
  text-transform: uppercase;
  padding: 2px 6px;
  border-radius: 4px;
  background: #f1f5f9;
  color: #475569;
}

:deep(.dark) .cmd-type-tag {
  background: #334155;
  color: #cbd5e1;
}

.cmd-type-tag.page {
  background: #ecfeff;
  color: #0891b2;
}

.cmd-type-tag.action {
  background: #fef2f2;
  color: #dc2626;
}

.cmd-type-tag.project {
  background: #f0fdf4;
  color: #16a34a;
}

.cmd-type-tag.user {
  background: #faf5ff;
  color: #7c3aed;
}

.cmd-enter-kbd {
  font-size: 11px;
  color: #94a3b8;
}

/* ── Empty State ── */
.cmd-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 40px 20px;
  text-align: center;
  color: #94a3b8;
}

.empty-title {
  font-size: 14px;
  font-weight: 700;
  color: #475569;
  margin: 12px 0 4px;
}

:deep(.dark) .empty-title {
  color: #cbd5e1;
}

.empty-desc {
  font-size: 12px;
}

/* ── Help Footer ── */
.cmd-footer {
  display: flex;
  gap: 16px;
  padding: 12px 20px;
  border-top: 1px solid rgba(0, 0, 0, 0.06);
  font-size: 11px;
  color: #64748b;
  background: rgba(248, 250, 252, 0.5);
}

:deep(.dark) .cmd-footer {
  border-top-color: rgba(255, 255, 255, 0.06);
  background: rgba(15, 23, 42, 0.3);
  color: #94a3b8;
}

.cmd-help-item {
  display: flex;
  align-items: center;
  gap: 6px;
}

.cmd-help-item kbd {
  padding: 2px 4px;
  background: #fff;
  border: 1px solid #cbd5e1;
  border-radius: 4px;
  font-family: monospace;
  font-size: 9px;
  font-weight: 700;
  box-shadow: 0 1px 0 rgba(0,0,0,0.05);
}

:deep(.dark) .cmd-help-item kbd {
  background: #1e293b;
  border-color: #475569;
  color: #cbd5e1;
  box-shadow: none;
}

/* Transition Animations */
.cmd-fade-enter-active, .cmd-fade-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.cmd-fade-enter-from, .cmd-fade-leave-to {
  opacity: 0;
}

.cmd-fade-enter-from .cmd-dialog, .cmd-fade-leave-to .cmd-dialog {
  transform: scale(0.95) translateY(10px);
}
</style>
