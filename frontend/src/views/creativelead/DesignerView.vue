<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import DashboardLayout from '../../components/DashboardLayout.vue'
import Breadcrumbs from '../../components/common/Breadcrumbs.vue'
import { supabase } from '../../lib/supabase'

// State
const loading = ref(true)
const designers = ref([])
const activeAssignments = ref({})
const searchQuery = ref('')
const statusFilter = ref('All')
const viewMode = ref('grid') // 'grid' | 'table'

// Modal states
const showModal = ref(false)
const isEditing = ref(false)
const editingUser = ref(null)
const modalLoading = ref(false)
const form = ref({
  name: '',
  email: '',
  password: '',
  phone_number: '',
  role: 'Designer',
  active: true,
})
const avatarFile = ref(null)
const avatarPreview = ref(null)

// Computed Stats
const stats = computed(() => {
  const total = designers.value.length
  const available = designers.value.filter(d => d.workloadStatus === 'Available').length
  const active = designers.value.filter(d => d.workloadStatus === 'Active').length
  const busy = designers.value.filter(d => d.workloadStatus === 'Busy').length
  const inactive = designers.value.filter(d => !d.active).length
  return { total, available, active, busy, inactive }
})

// Filtered Designers
const filteredDesigners = computed(() => {
  let list = designers.value

  // Status Filter
  if (statusFilter.value === 'Available') {
    list = list.filter(d => d.workloadStatus === 'Available' && d.active)
  } else if (statusFilter.value === 'Active') {
    list = list.filter(d => d.workloadStatus === 'Active' && d.active)
  } else if (statusFilter.value === 'Busy') {
    list = list.filter(d => d.workloadStatus === 'Busy' && d.active)
  } else if (statusFilter.value === 'Inactive') {
    list = list.filter(d => !d.active)
  }

  // Search Query
  if (searchQuery.value.trim()) {
    const q = searchQuery.value.toLowerCase()
    list = list.filter(d => 
      d.name.toLowerCase().includes(q) ||
      d.email.toLowerCase().includes(q) ||
      (d.phone_number && d.phone_number.toLowerCase().includes(q))
    )
  }

  return list
})

function getInitials(name) {
  if (!name) return 'D'
  return name.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase()
}

function getWorkloadBadge(status) {
  if (status === 'Available') return { label: 'Available', class: 'available', text: '0 Active Tasks' }
  if (status === 'Active') return { label: 'Active', class: 'active', text: 'In Progress' }
  if (status === 'Busy') return { label: 'Heavy Load', class: 'busy', text: 'High Workload' }
  return { label: 'Inactive', class: 'inactive', text: 'Account Disabled' }
}

// Fetch Designers and their assigned tasks
async function fetchDesigners() {
  loading.value = true
  try {
    // 1. Fetch Users with role 'Designer'
    const { data: usersData, error: usersError } = await supabase
      .from('users')
      .select('*')
      .eq('role', 'Designer')
      .order('created_at', { ascending: false })

    if (usersError) throw usersError

    // 2. Fetch Task Assignments with Task and Project Details
    const { data: assignData, error: assignError } = await supabase
      .from('task_assignments')
      .select(`
        designer_id,
        task_id,
        project_tasks!task_assignments_task_id_fkey(
          task_id,
          task_name,
          status,
          due_date,
          project_id,
          projects!project_tasks_project_id_fkey(project_name)
        )
      `)

    const workloadMap = {}
    if (!assignError && assignData) {
      assignData.forEach(item => {
        const dId = item.designer_id
        if (!workloadMap[dId]) workloadMap[dId] = []
        if (item.project_tasks) {
          workloadMap[dId].push({
            taskId: item.project_tasks.task_id,
            taskName: item.project_tasks.task_name,
            status: item.project_tasks.status,
            dueDate: item.project_tasks.due_date,
            projectName: item.project_tasks.projects?.project_name || 'Project'
          })
        }
      })
    }
    activeAssignments.value = workloadMap

    // 3. Map Designers with Workload Data
    designers.value = (usersData || []).map(u => {
      const assigned = workloadMap[u.user_id] || []
      const activeTasks = assigned.filter(t => t.status !== 'Completed')
      const activeCount = activeTasks.length

      let workloadStatus = 'Available'
      if (!u.active) {
        workloadStatus = 'Inactive'
      } else if (activeCount === 0) {
        workloadStatus = 'Available'
      } else if (activeCount <= 2) {
        workloadStatus = 'Active'
      } else {
        workloadStatus = 'Busy'
      }

      return {
        id: u.user_id || u.id,
        user_id: u.user_id || u.id,
        name: u.name || 'Designer',
        email: u.email || '',
        phone_number: u.phone_number || '',
        role: u.role || 'Designer',
        active: u.active !== false,
        avatar_url: u.avatar_url || null,
        created_at: u.created_at,
        tasks: assigned,
        activeTasks,
        activeCount,
        workloadStatus,
        raw: u
      }
    })

  } catch (err) {
    console.error('Error loading designers:', err)
  } finally {
    loading.value = false
  }
}

// Modal Actions
function openAddModal() {
  isEditing.value = false
  editingUser.value = null
  form.value = {
    name: '',
    email: '',
    password: '',
    phone_number: '',
    role: 'Designer',
    active: true
  }
  avatarFile.value = null
  avatarPreview.value = null
  showModal.value = true
}

function openEditModal(designer) {
  isEditing.value = true
  editingUser.value = designer
  form.value = {
    name: designer.name,
    email: designer.email,
    password: '',
    phone_number: designer.phone_number,
    role: 'Designer',
    active: designer.active
  }
  avatarFile.value = null
  avatarPreview.value = designer.avatar_url || null
  showModal.value = true
}

function handleAvatarChange(e) {
  const file = e.target.files && e.target.files[0]
  if (!file) return
  avatarFile.value = file
  try {
    avatarPreview.value = URL.createObjectURL(file)
  } catch (err) {
    avatarPreview.value = null
  }
}

async function uploadAvatar(file, folderPath = 'user-avatars') {
  if (!file) return null
  try {
    const timestamp = Date.now()
    const filename = `${folderPath}/${timestamp}-${file.name}`
    const { data, error: uploadErr } = await supabase.storage
      .from('avatars')
      .upload(filename, file, {
        contentType: file.type || 'application/octet-stream',
        upsert: true,
      })
    if (uploadErr) {
      console.error('Avatar upload error:', uploadErr)
      return null
    }
    const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(data.path)
    return urlData.publicUrl || null
  } catch (err) {
    console.error('uploadAvatar err', err)
    return null
  }
}

async function saveDesigner() {
  if (!form.value.name.trim() || !form.value.email.trim()) {
    alert('Please enter designer name and email.')
    return
  }

  modalLoading.value = true
  try {
    let avatarUrl = editingUser.value?.avatar_url || null

    if (avatarFile.value) {
      const uploaded = await uploadAvatar(avatarFile.value, 'designer-avatars')
      if (uploaded) avatarUrl = uploaded
    }

    if (isEditing.value && editingUser.value) {
      // Update Designer
      const userId = editingUser.value.user_id || editingUser.value.id
      const payload = {
        name: form.value.name,
        email: form.value.email,
        phone_number: form.value.phone_number,
        active: form.value.active,
        avatar_url: avatarUrl,
        updated_at: new Date().toISOString()
      }

      const { error: updateErr } = await supabase
        .from('users')
        .update(payload)
        .eq('user_id', userId)

      if (updateErr) throw updateErr

    } else {
      // Create New Designer
      if (!form.value.password) {
        alert('Please provide an initial password for the designer.')
        modalLoading.value = false
        return
      }

      const { data: authData, error: authError } = await supabase.auth.signUp({
        email: form.value.email,
        password: form.value.password,
        options: {
          data: {
            display_name: form.value.name,
            phone: form.value.phone_number
          }
        }
      })

      if (authError) throw authError
      const newUserId = authData?.user?.id
      if (!newUserId) throw new Error('Could not create auth credentials.')

      const profilePayload = {
        user_id: newUserId,
        name: form.value.name,
        email: form.value.email,
        role: 'Designer',
        active: form.value.active,
        phone_number: form.value.phone_number,
        avatar_url: avatarUrl
      }

      const { error: insertErr } = await supabase
        .from('users')
        .upsert(profilePayload, { onConflict: 'user_id' })

      if (insertErr) throw insertErr
    }

    showModal.value = false
    await fetchDesigners()
  } catch (err) {
    alert('Failed to save designer: ' + (err.message || err))
  } finally {
    modalLoading.value = false
  }
}

async function deleteDesigner(designer) {
  const ok = confirm(`Are you sure you want to remove designer "${designer.name}"? This action cannot be undone.`)
  if (!ok) return

  try {
    const userId = designer.user_id || designer.id
    
    // Remove task assignments first
    await supabase.from('task_assignments').delete().eq('designer_id', userId)
    
    // Delete user from users table
    const { error } = await supabase.from('users').delete().eq('user_id', userId)
    if (error) throw error

    await fetchDesigners()
  } catch (err) {
    alert('Failed to delete designer: ' + (err.message || err))
  }
}

// ===== ASSIGN TASK DIRECTLY TO DESIGNER =====
const projectsList = ref([])
const showAssignTaskModal = ref(false)
const targetDesigner = ref(null)
const assignTaskForm = ref({
  project_id: '',
  task_name: '',
  priority: 'Medium',
  due_date: '',
  description: ''
})
const assignTaskLoading = ref(false)

async function fetchProjectsList() {
  try {
    const { data, error } = await supabase
      .from('projects')
      .select('project_id, project_name')
      .order('created_at', { ascending: false })
    if (error) throw error
    projectsList.value = data || []
  } catch (err) {
    console.error('fetchProjectsList error:', err)
  }
}

function openAssignTaskModal(designer) {
  targetDesigner.value = designer
  assignTaskForm.value = {
    project_id: projectsList.value[0]?.project_id || '',
    task_name: '',
    priority: 'Medium',
    due_date: '',
    description: ''
  }
  showAssignTaskModal.value = true
}

async function submitTaskAssignment() {
  if (!assignTaskForm.value.task_name.trim() || !assignTaskForm.value.project_id || !targetDesigner.value) {
    alert('Please enter a task name and select a project.')
    return
  }

  assignTaskLoading.value = true
  try {
    const designerId = targetDesigner.value.user_id || targetDesigner.value.id

    // 1. Create project task
    const { data: newTask, error: taskError } = await supabase
      .from('project_tasks')
      .insert({
        project_id: assignTaskForm.value.project_id,
        task_name: assignTaskForm.value.task_name.trim(),
        priority: assignTaskForm.value.priority,
        due_date: assignTaskForm.value.due_date || null,
        description: assignTaskForm.value.description || null,
        status: 'Pending'
      })
      .select()
      .single()

    if (taskError) throw taskError

    // 2. Assign to designer
    const { error: assignError } = await supabase
      .from('task_assignments')
      .insert({
        task_id: newTask.task_id,
        designer_id: designerId
      })

    if (assignError) throw assignError

    showAssignTaskModal.value = false
    targetDesigner.value = null
    await fetchDesigners()
  } catch (err) {
    console.error('submitTaskAssignment error:', err)
    alert('Failed to assign task: ' + (err.message || err))
  } finally {
    assignTaskLoading.value = false
  }
}

// ===== VIEW FULL WORKLOAD MODAL =====
const showWorkloadModal = ref(false)
const workloadDesigner = ref(null)

function openWorkloadModal(designer) {
  workloadDesigner.value = designer
  showWorkloadModal.value = true
}

// Realtime subscriptions
let realtimeSub = null

onMounted(() => {
  fetchDesigners()
  fetchProjectsList()

  realtimeSub = supabase
    .channel('creative-designers-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'users' }, () => fetchDesigners())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'task_assignments' }, () => fetchDesigners())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'project_tasks' }, () => fetchDesigners())
    .subscribe()
})

onBeforeUnmount(() => {
  if (realtimeSub) {
    supabase.removeChannel(realtimeSub)
  }
})
</script>

<template>
  <DashboardLayout>
    <div class="designers-page">

      <!-- Breadcrumbs Navigation -->
      <Breadcrumbs :items="[{ label: 'Creative Lead', to: '/creativelead/dashboard' }, { label: 'Designer Management' }]" />

      <!-- Header Section -->
      <div class="page-top-header">
        <div class="header-titles">
          <div class="role-chip">
            <span class="role-dot"></span>
            <span>Creative Team Management</span>
          </div>
          <h1 class="main-title">Designers & Talent Directory</h1>
          <p class="subtitle">
            Manage your creative team, view active task workloads, and assign deliverables with ease.
          </p>
        </div>

        <div class="header-actions">
          <button class="btn-primary" @click="openAddModal">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
            <span>Add Designer</span>
          </button>
        </div>
      </div>

      <!-- KPI Metrics Overview Grid -->
      <div class="metrics-grid">
        <div class="metric-card" @click="statusFilter = 'All'" :class="{ active: statusFilter === 'All' }">
          <div class="metric-icon-wrap blue">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
          </div>
          <div class="metric-info">
            <span class="metric-label">Total Designers</span>
            <div class="metric-value-row">
              <span class="metric-number">{{ stats.total }}</span>
              <span class="metric-sub">in creative team</span>
            </div>
          </div>
        </div>

        <div class="metric-card" @click="statusFilter = 'Available'" :class="{ active: statusFilter === 'Available' }">
          <div class="metric-icon-wrap emerald">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
          </div>
          <div class="metric-info">
            <span class="metric-label">Available Now</span>
            <div class="metric-value-row">
              <span class="metric-number">{{ stats.available }}</span>
              <span class="metric-sub">ready for tasks</span>
            </div>
          </div>
        </div>

        <div class="metric-card" @click="statusFilter = 'Active'" :class="{ active: statusFilter === 'Active' }">
          <div class="metric-icon-wrap cyan">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          </div>
          <div class="metric-info">
            <span class="metric-label">Active on Tasks</span>
            <div class="metric-value-row">
              <span class="metric-number">{{ stats.active }}</span>
              <span class="metric-sub">1–2 tasks</span>
            </div>
          </div>
        </div>

        <div class="metric-card" @click="statusFilter = 'Busy'" :class="{ active: statusFilter === 'Busy' }">
          <div class="metric-icon-wrap amber">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>
          </div>
          <div class="metric-info">
            <span class="metric-label">Heavy Workload</span>
            <div class="metric-value-row">
              <span class="metric-number">{{ stats.busy }}</span>
              <span class="metric-sub">3+ tasks</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Controls & Filter Toolbar -->
      <div class="toolbar-card">
        <div class="search-box-wrap">
          <svg viewBox="0 0 24 24" width="14" height="14" class="search-icon"><circle cx="11" cy="11" r="8" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M21 21L16.65 16.65" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
          <input 
            v-model="searchQuery" 
            type="text" 
            placeholder="Search designers by name, email, or phone..." 
            class="search-input"
          />
        </div>

        <div class="toolbar-right-group">
          <!-- Filter Pills -->
          <div class="status-pills-list">
            <button 
              v-for="st in ['All', 'Available', 'Active', 'Busy', 'Inactive']" 
              :key="st"
              class="filter-pill-btn"
              :class="{ active: statusFilter === st }"
              @click="statusFilter = st"
            >
              {{ st }}
            </button>
          </div>

          <!-- View Switcher (Grid vs Table) -->
          <div class="view-segmented-control">
            <button 
              class="view-btn" 
              :class="{ active: viewMode === 'grid' }"
              @click="viewMode = 'grid'"
              title="Grid View"
            >
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
              <span>Grid</span>
            </button>
            <button 
              class="view-btn" 
              :class="{ active: viewMode === 'table' }"
              @click="viewMode = 'table'"
              title="Table View"
            >
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
              <span>Table</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Loading State -->
      <div v-if="loading" class="loading-state">
        <div class="spinner"></div>
        <p>Loading designers directory...</p>
      </div>

      <!-- Empty State -->
      <div v-else-if="filteredDesigners.length === 0" class="empty-state-card">
        <div class="empty-icon">🎨</div>
        <h3>No designers found</h3>
        <p>Try refining your search terms or onboard a new creative designer to the team.</p>
        <button class="btn-primary" @click="openAddModal">
          + Add First Designer
        </button>
      </div>

      <!-- 1. GRID VIEW -->
      <div v-else-if="viewMode === 'grid'" class="designers-grid">
        <div 
          v-for="designer in filteredDesigners" 
          :key="designer.id" 
          class="designer-card"
          :class="{ 'is-inactive': !designer.active }"
        >
          <!-- Card Top Bar -->
          <div class="card-top-row">
            <!-- Profile Avatar -->
            <div class="designer-avatar-large">
              <img v-if="designer.avatar_url" :src="designer.avatar_url" :alt="designer.name" class="avatar-photo" />
              <span v-else class="avatar-text">{{ getInitials(designer.name) }}</span>
              <span class="online-dot" :class="designer.active ? 'active' : 'inactive'"></span>
            </div>

            <!-- Status Badge -->
            <div class="card-status-wrap">
              <span class="workload-badge" :class="getWorkloadBadge(designer.workloadStatus).class">
                {{ getWorkloadBadge(designer.workloadStatus).label }}
              </span>
            </div>
          </div>

          <!-- Designer Core Details -->
          <div class="card-identity-section">
            <h3 class="designer-full-name">{{ designer.name }}</h3>
            <span class="designer-role-tag">Creative Designer</span>
          </div>

          <!-- Contact Details -->
          <div class="card-contact-box">
            <div class="contact-line">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
              <span class="contact-text">{{ designer.email }}</span>
            </div>
            <div v-if="designer.phone_number" class="contact-line">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
              <span class="contact-text">{{ designer.phone_number }}</span>
            </div>
          </div>

          <!-- Workload & Active Tasks Section -->
          <div class="card-workload-section">
            <div class="workload-header-line">
              <span class="workload-lbl">Current Tasks</span>
              <span class="workload-task-count">{{ designer.activeCount }} active</span>
            </div>

            <!-- Task Pills List -->
            <div v-if="designer.activeTasks.length === 0" class="no-tasks-hint">
              ✨ No active tasks assigned (Available)
            </div>
            <div v-else class="active-tasks-chips">
              <div 
                v-for="t in designer.activeTasks.slice(0, 2)" 
                :key="t.taskId"
                class="task-chip-item"
              >
                <span class="chip-task-name">{{ t.taskName }}</span>
                <span class="chip-proj-sub">{{ t.projectName }}</span>
              </div>
              <span v-if="designer.activeTasks.length > 2" class="more-tasks-pill">
                +{{ designer.activeTasks.length - 2 }} more
              </span>
            </div>
          </div>

          <!-- Card Actions Footer -->
          <div class="card-footer-actions">
            <button class="btn-card-action assign" @click="openAssignTaskModal(designer)" title="Assign a project deliverable to this designer">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
              <span>Assign</span>
            </button>
            <button class="btn-card-action workload" @click="openWorkloadModal(designer)" title="View all assigned tasks & workload details">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="7" y1="8" x2="17" y2="8"/><line x1="7" y1="12" x2="17" y2="12"/></svg>
              <span>Tasks ({{ designer.tasks.length }})</span>
            </button>
            <button class="btn-card-action edit" @click="openEditModal(designer)" title="Edit Designer">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              <span>Edit</span>
            </button>
            <button class="btn-card-action delete" @click="deleteDesigner(designer)" title="Delete Designer">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            </button>
          </div>
        </div>
      </div>

      <!-- 2. TABLE VIEW -->
      <div v-else class="table-card-container">
        <table class="designers-table">
          <thead>
            <tr>
              <th>Designer</th>
              <th>Contact</th>
              <th>Workload Status</th>
              <th>Active Tasks</th>
              <th>Status</th>
              <th style="text-align: right;">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="designer in filteredDesigners" :key="designer.id">
              <td>
                <div class="table-user-cell">
                  <div class="table-avatar-circle">
                    <img v-if="designer.avatar_url" :src="designer.avatar_url" :alt="designer.name" class="avatar-photo" />
                    <span v-else>{{ getInitials(designer.name) }}</span>
                  </div>
                  <div class="table-user-meta">
                    <span class="user-main-name">{{ designer.name }}</span>
                    <span class="user-sub-role">Creative Designer</span>
                  </div>
                </div>
              </td>
              <td>
                <div class="table-contact-cell">
                  <span>{{ designer.email }}</span>
                  <span v-if="designer.phone_number" class="phone-sub">{{ designer.phone_number }}</span>
                </div>
              </td>
              <td>
                <span class="workload-badge" :class="getWorkloadBadge(designer.workloadStatus).class">
                  {{ getWorkloadBadge(designer.workloadStatus).label }}
                </span>
              </td>
              <td>
                <div class="table-tasks-cell">
                  <span class="task-count-bubble">{{ designer.activeCount }} Tasks</span>
                  <span v-if="designer.activeTasks.length > 0" class="task-names-preview">
                    {{ designer.activeTasks.map(t => t.taskName).slice(0, 2).join(', ') }}
                    <span v-if="designer.activeTasks.length > 2">...</span>
                  </span>
                </div>
              </td>
              <td>
                <span class="status-indicator-pill" :class="designer.active ? 'active' : 'inactive'">
                  {{ designer.active ? 'Active' : 'Inactive' }}
                </span>
              </td>
              <td>
                <div class="table-actions-row">
                  <button class="table-action-btn assign" @click="openAssignTaskModal(designer)" title="Assign Task">
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                  </button>
                  <button class="table-action-btn workload" @click="openWorkloadModal(designer)" title="View Tasks">
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="7" y1="8" x2="17" y2="8"/></svg>
                  </button>
                  <button class="table-action-btn edit" @click="openEditModal(designer)" title="Edit">
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                  </button>
                  <button class="table-action-btn delete" @click="deleteDesigner(designer)" title="Delete">
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- ================= ADD / EDIT DESIGNER MODAL ================= -->
      <div v-if="showModal" class="modal-overlay" @click.self="showModal = false">
        <div class="modal-card">
          <!-- Modal Header -->
          <div class="modal-header">
            <div class="modal-header-titles">
              <h3>{{ isEditing ? 'Edit Designer' : 'Onboard New Designer' }}</h3>
              <p>{{ isEditing ? 'Update profile information and availability status' : 'Create an account for a new creative team member' }}</p>
            </div>
            <button class="modal-close" @click="showModal = false">✕</button>
          </div>

          <!-- Modal Body Form -->
          <div class="modal-body-content">
            <!-- Avatar Upload Area -->
            <div class="modal-avatar-section">
              <div class="modal-avatar-preview-box" @click="$refs.avatarInput.click()">
                <img v-if="avatarPreview" :src="avatarPreview" alt="Avatar Preview" class="modal-avatar-img" />
                <span v-else class="modal-avatar-initials">{{ getInitials(form.name) || '🎨' }}</span>
                <div class="avatar-hover-lens">📷</div>
              </div>
              <input ref="avatarInput" type="file" accept="image/*" @change="handleAvatarChange" style="display: none;" />
              <div class="avatar-upload-meta">
                <span class="upload-title">Profile Photo</span>
                <span class="upload-desc">Click to select JPG, PNG or WEBP</span>
              </div>
            </div>

            <!-- Form Fields -->
            <div class="modal-form-fields">
              <div class="form-row-2">
                <div class="form-group">
                  <label>Full Name <span class="req">*</span></label>
                  <input v-model="form.name" type="text" placeholder="e.g. Sarah Jenkins" class="form-input" />
                </div>
                <div class="form-group">
                  <label>Email Address <span class="req">*</span></label>
                  <input v-model="form.email" type="email" placeholder="e.g. sarah@company.com" class="form-input" />
                </div>
              </div>

              <div class="form-row-2">
                <div v-if="!isEditing" class="form-group">
                  <label>Initial Password <span class="req">*</span></label>
                  <input v-model="form.password" type="password" placeholder="Create temporary password" class="form-input" />
                </div>
                <div class="form-group">
                  <label>Phone Number</label>
                  <input v-model="form.phone_number" type="text" placeholder="+1 (555) 000-0000" class="form-input" />
                </div>
              </div>

              <!-- Status Toggle -->
              <div class="form-group">
                <label>Account Status</label>
                <div class="status-toggle-wrapper">
                  <button 
                    type="button" 
                    class="toggle-status-btn" 
                    :class="{ active: form.active === true }"
                    @click="form.active = true"
                  >
                    <span class="status-dot green"></span>
                    Active (Can assign tasks)
                  </button>
                  <button 
                    type="button" 
                    class="toggle-status-btn" 
                    :class="{ active: form.active === false }"
                    @click="form.active = false"
                  >
                    <span class="status-dot gray"></span>
                    Inactive (Paused)
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Modal Footer Actions -->
          <div class="modal-footer">
            <button type="button" class="btn-cancel" @click="showModal = false">Cancel</button>
            <button 
              type="button" 
              class="btn-primary" 
              :disabled="modalLoading"
              @click="saveDesigner"
            >
              {{ modalLoading ? 'Saving...' : (isEditing ? 'Save Changes' : 'Create Designer') }}
            </button>
          </div>
        </div>
      </div>

      <!-- ================= ASSIGN TASK MODAL ================= -->
      <div v-if="showAssignTaskModal" class="modal-overlay" @click.self="showAssignTaskModal = false">
        <div class="modal-card">
          <div class="modal-header">
            <div class="modal-header-titles">
              <span class="role-chip" style="margin-bottom:4px;display:inline-block;">Quick Task Assignment</span>
              <h3>Assign Task to {{ targetDesigner?.name }}</h3>
              <p>Allocate a project deliverable or creative task to this designer.</p>
            </div>
            <button class="modal-close" @click="showAssignTaskModal = false">✕</button>
          </div>

          <form @submit.prevent="submitTaskAssignment" class="modal-body">
            <div class="modal-form-fields">
              <div class="form-group">
                <label>Target Project <span class="req">*</span></label>
                <select v-model="assignTaskForm.project_id" class="form-input" required>
                  <option value="" disabled>-- Select Active Project --</option>
                  <option v-for="p in projectsList" :key="p.project_id" :value="p.project_id">
                    {{ p.project_name }}
                  </option>
                </select>
              </div>

              <div class="form-group">
                <label>Task Deliverable Name <span class="req">*</span></label>
                <input
                  v-model="assignTaskForm.task_name"
                  type="text"
                  placeholder="e.g. Design 3 Homepage Banner Concepts"
                  class="form-input"
                  required
                />
              </div>

              <div class="form-row-2">
                <div class="form-group">
                  <label>Priority</label>
                  <select v-model="assignTaskForm.priority" class="form-input">
                    <option value="Low">Low Priority</option>
                    <option value="Medium">Medium Priority</option>
                    <option value="High">High Priority</option>
                    <option value="Urgent">🔥 Urgent Priority</option>
                  </select>
                </div>
                <div class="form-group">
                  <label>Due Date</label>
                  <input
                    v-model="assignTaskForm.due_date"
                    type="date"
                    class="form-input"
                  />
                </div>
              </div>

              <div class="form-group">
                <label>Task Description / Creative Brief</label>
                <textarea
                  v-model="assignTaskForm.description"
                  rows="3"
                  placeholder="Detailed requirements, dimensions, reference links..."
                  class="form-input"
                ></textarea>
              </div>
            </div>

            <div class="modal-footer">
              <button type="button" class="btn-cancel" @click="showAssignTaskModal = false">Cancel</button>
              <button
                type="submit"
                class="btn-primary"
                :disabled="assignTaskLoading || !assignTaskForm.task_name || !assignTaskForm.project_id"
              >
                {{ assignTaskLoading ? 'Assigning Task...' : 'Assign Deliverable' }}
              </button>
            </div>
          </form>
        </div>
      </div>

      <!-- ================= DESIGNER WORKLOAD MODAL ================= -->
      <div v-if="showWorkloadModal && workloadDesigner" class="modal-overlay" @click.self="showWorkloadModal = false">
        <div class="modal-card workload-modal-card">
          <div class="modal-header">
            <div class="modal-header-titles">
              <span class="role-chip" style="margin-bottom:4px;display:inline-block;">Workload Details</span>
              <h3>{{ workloadDesigner.name }}'s Deliverables</h3>
              <p>{{ workloadDesigner.email }} · {{ workloadDesigner.activeCount }} Active Tasks</p>
            </div>
            <button class="modal-close" @click="showWorkloadModal = false">✕</button>
          </div>

          <div class="modal-body workload-modal-body">
            <!-- Workload Stats Row -->
            <div class="workload-stats-row">
              <div class="workload-stat-chip">
                <span class="stat-chip-lbl">Total Tasks</span>
                <span class="stat-chip-val">{{ workloadDesigner.tasks.length }}</span>
              </div>
              <div class="workload-stat-chip active">
                <span class="stat-chip-lbl">In Progress</span>
                <span class="stat-chip-val">{{ workloadDesigner.activeCount }}</span>
              </div>
              <div class="workload-stat-chip completed">
                <span class="stat-chip-lbl">Completed</span>
                <span class="stat-chip-val">{{ workloadDesigner.tasks.filter(t => t.status === 'Completed').length }}</span>
              </div>
              <div class="workload-stat-chip">
                <span class="stat-chip-lbl">Workload Status</span>
                <span class="stat-chip-val" :class="getWorkloadBadge(workloadDesigner.workloadStatus).class">{{ workloadDesigner.workloadStatus }}</span>
              </div>
            </div>

            <!-- Task List -->
            <div class="workload-tasks-list">
              <h4 class="workload-list-title">Assigned Deliverables</h4>
              <div v-if="workloadDesigner.tasks.length === 0" class="workload-empty-state">
                ✨ No deliverables assigned to this designer yet.
              </div>
              <div v-else class="workload-task-items">
                <div
                  v-for="t in workloadDesigner.tasks"
                  :key="t.taskId"
                  class="workload-task-item"
                  :class="{ completed: t.status === 'Completed' }"
                >
                  <div class="workload-task-left">
                    <span class="workload-task-title">{{ t.taskName }}</span>
                    <span class="workload-task-proj">📁 {{ t.projectName }}</span>
                  </div>
                  <div class="workload-task-right">
                    <span v-if="t.dueDate" class="workload-task-due">📅 {{ t.dueDate }}</span>
                    <span class="workload-task-status-pill" :class="t.status.toLowerCase().replace(/\s+/g, '-')">
                      {{ t.status }}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="modal-footer">
            <button
              type="button"
              class="btn-primary"
              @click="openAssignTaskModal(workloadDesigner); showWorkloadModal = false;"
            >
              + Assign Another Task
            </button>
            <button type="button" class="btn-cancel" @click="showWorkloadModal = false">Close</button>
          </div>
        </div>
      </div>

    </div>
  </DashboardLayout>
</template>

<style scoped>
.designers-page {
  padding: 32px 40px 64px;
  background-color: #fafbfc;
  min-height: 100vh;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

/* Header */
.page-top-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
  flex-wrap: wrap;
  gap: 16px;
}
.header-titles {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.role-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  background: rgba(1, 82, 204, 0.05);
  color: #0152cc;
  font-size: 11px;
  font-weight: 700;
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid rgba(1, 82, 204, 0.15);
  width: fit-content;
}
.role-dot {
  width: 7px;
  height: 7px;
  background: #0152cc;
  border-radius: 50%;
  box-shadow: 0 0 0 rgba(1, 82, 204, 0.4);
  animation: pulseRing 2s infinite;
}

@keyframes pulseRing {
  0% { box-shadow: 0 0 0 0 rgba(1, 82, 204, 0.5); }
  70% { box-shadow: 0 0 0 7px rgba(1, 82, 204, 0); }
  100% { box-shadow: 0 0 0 0 rgba(1, 82, 204, 0); }
}
.main-title {
  font-size: 24px;
  font-weight: 800;
  color: #0f172a;
  margin: 2px 0 0;
  letter-spacing: -0.3px;
}
.subtitle {
  font-size: 13px;
  color: #64748b;
  margin: 0;
}
.btn-primary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 9px 16px;
  border-radius: 8px;
  border: none;
  background: #0152cc;
  color: white;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
  font-family: inherit;
  box-shadow: 0 1px 2px rgba(1, 82, 204, 0.2);
}
.btn-primary:hover {
  background: #0143a8;
}

/* Metrics Grid */
.metrics-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin-bottom: 24px;
}
@media (max-width: 1050px) {
  .metrics-grid { grid-template-columns: repeat(2, 1fr); }
}
@media (max-width: 600px) {
  .metrics-grid { grid-template-columns: 1fr; }
}

.metric-card {
  background: white;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  padding: 16px 20px;
  display: flex;
  align-items: center;
  gap: 14px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.01);
  cursor: pointer;
  transition: all 0.15s ease;
}
.metric-card:hover {
  border-color: #cbd5e1;
  transform: translateY(-1px);
}
.metric-card.active {
  border-color: #93c5fd;
  background: #f8fafc;
}
.metric-icon-wrap {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.metric-icon-wrap.blue { background: #eff6ff; color: #0152cc; }
.metric-icon-wrap.emerald { background: #ecfdf5; color: #059669; }
.metric-icon-wrap.cyan { background: #e0f2fe; color: #0284c7; }
.metric-icon-wrap.amber { background: #fef3c7; color: #d97706; }

.metric-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.metric-label {
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.3px;
}
.metric-value-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.metric-number {
  font-size: 22px;
  font-weight: 800;
  color: #0f172a;
}
.metric-sub {
  font-size: 11px;
  color: #94a3b8;
}

/* Toolbar */
.toolbar-card {
  background: white;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  padding: 12px 18px;
  margin-bottom: 24px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}
.search-box-wrap {
  position: relative;
  width: 320px;
}
.search-icon {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: #94a3b8;
}
.search-input {
  width: 100%;
  padding: 8px 12px 8px 34px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  font-size: 12px;
  outline: none;
  font-family: inherit;
  box-sizing: border-box;
}
.search-input:focus { border-color: #0152cc; }

.toolbar-right-group {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.status-pills-list {
  display: flex;
  gap: 4px;
}
.filter-pill-btn {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  padding: 5px 10px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.15s ease;
}
.filter-pill-btn:hover { background: #f1f5f9; }
.filter-pill-btn.active {
  background: #eff6ff;
  border-color: #93c5fd;
  color: #0152cc;
}

.view-segmented-control {
  display: flex;
  background: #f1f5f9;
  padding: 2px;
  border-radius: 6px;
}
.view-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: transparent;
  border: none;
  padding: 5px 10px;
  font-size: 11px;
  font-weight: 700;
  color: #64748b;
  border-radius: 4px;
  cursor: pointer;
  font-family: inherit;
}
.view-btn.active {
  background: white;
  color: #0f172a;
  box-shadow: 0 1px 2px rgba(0,0,0,0.06);
}

/* Loading & Empty */
.loading-state, .empty-state-card {
  text-align: center;
  padding: 80px 20px;
  color: #64748b;
}
.spinner {
  width: 36px;
  height: 36px;
  border: 3px solid #e2e8f0;
  border-top-color: #0152cc;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  margin: 0 auto 12px;
}
@keyframes spin { to { transform: rotate(360deg); } }

.empty-icon { font-size: 40px; margin-bottom: 8px; }
.empty-state-card h3 { font-size: 16px; font-weight: 700; color: #1e293b; margin: 0 0 4px; }
.empty-state-card p { font-size: 13px; color: #94a3b8; max-width: 380px; margin: 0 auto 18px; }

/* ================= 1. DESIGNERS GRID VIEW ================= */
.designers-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 20px;
}

.designer-card {
  background: white;
  border: 1px solid #edf0f4;
  border-radius: 14px;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.01);
  transition: all 0.2s ease;
}
.designer-card:hover {
  transform: translateY(-2px);
  border-color: #cbd5e1;
  box-shadow: 0 6px 16px -2px rgba(0,0,0,0.05);
}
.designer-card.is-inactive {
  opacity: 0.7;
}

.card-top-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.designer-avatar-large {
  position: relative;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: #0152cc;
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  font-weight: 800;
  border: 2px solid white;
  box-shadow: 0 2px 6px rgba(0,0,0,0.08);
}
.avatar-photo {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  object-fit: cover;
}
.avatar-text { line-height: 1; }

.online-dot {
  position: absolute;
  bottom: 0;
  right: 0;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 2px solid white;
}
.online-dot.active { background: #10b981; }
.online-dot.inactive { background: #94a3b8; }

.workload-badge {
  font-size: 10px;
  font-weight: 800;
  padding: 3px 8px;
  border-radius: 6px;
}
.workload-badge.available { background: #dcfce7; color: #15803d; }
.workload-badge.active { background: #e0f2fe; color: #0369a1; }
.workload-badge.busy { background: #fef3c7; color: #b45309; }
.workload-badge.inactive { background: #f1f5f9; color: #64748b; }

.card-identity-section {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.designer-full-name {
  font-size: 16px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}
.designer-role-tag {
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
}

.card-contact-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  background: #f8fafc;
  border: 1px solid #edf0f4;
  border-radius: 8px;
}
.contact-line {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: #475569;
}
.contact-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-workload-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1;
}
.workload-header-line {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
}
.workload-lbl {
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
  font-size: 10px;
}
.workload-task-count {
  font-weight: 700;
  color: #0152cc;
}

.no-tasks-hint {
  font-size: 11px;
  color: #10b981;
  font-weight: 600;
  background: #f0fdf4;
  padding: 6px 10px;
  border-radius: 6px;
}
.active-tasks-chips {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.task-chip-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: #f8fafc;
  border: 1px solid #eef2f6;
  padding: 4px 8px;
  border-radius: 6px;
  font-size: 11px;
}
.chip-task-name {
  font-weight: 700;
  color: #334155;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.chip-proj-sub {
  font-size: 10px;
  color: #94a3b8;
}
.more-tasks-pill {
  font-size: 10px;
  color: #64748b;
  font-weight: 600;
}

.card-footer-actions {
  display: flex;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid #f1f5f9;
}
.btn-card-action {
  flex: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 6px 12px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.15s ease;
}
.btn-card-action.edit {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  color: #334155;
}
.btn-card-action.edit:hover {
  background: #eff6ff;
  border-color: #93c5fd;
  color: #0152cc;
}
.btn-card-action.delete {
  background: white;
  border: 1px solid #fee2e2;
  color: #dc2626;
}
.btn-card-action.delete:hover {
  background: #fee2e2;
}

/* ================= 2. TABLE VIEW ================= */
.table-card-container {
  background: white;
  border: 1px solid #edf0f4;
  border-radius: 14px;
  overflow: hidden;
  box-shadow: 0 1px 3px rgba(0,0,0,0.01);
}
.designers-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}
.designers-table th {
  text-align: left;
  padding: 12px 16px;
  background: #f8fafc;
  color: #64748b;
  font-weight: 700;
  font-size: 11px;
  border-bottom: 1px solid #edf0f4;
}
.designers-table td {
  padding: 14px 16px;
  border-bottom: 1px solid #f1f5f9;
  vertical-align: middle;
}
.designers-table tr:hover { background: #fafbfc; }

.table-user-cell {
  display: flex;
  align-items: center;
  gap: 12px;
}
.table-avatar-circle {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: #0152cc;
  color: white;
  font-size: 12px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
}
.table-user-meta {
  display: flex;
  flex-direction: column;
}
.user-main-name {
  font-weight: 700;
  color: #0f172a;
}
.user-sub-role {
  font-size: 11px;
  color: #64748b;
}

.table-contact-cell {
  display: flex;
  flex-direction: column;
  color: #334155;
}
.phone-sub { font-size: 11px; color: #94a3b8; }

.table-tasks-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.task-count-bubble { font-weight: 700; color: #0152cc; }
.task-names-preview { font-size: 11px; color: #64748b; }

.status-indicator-pill {
  font-size: 10px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 4px;
}
.status-indicator-pill.active { background: #dcfce7; color: #15803d; }
.status-indicator-pill.inactive { background: #f1f5f9; color: #64748b; }

.table-actions-row {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}
.table-action-btn {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: 1px solid #e2e8f0;
  background: white;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #64748b;
  cursor: pointer;
  transition: all 0.15s ease;
}
.table-action-btn.edit:hover { background: #eff6ff; color: #0152cc; border-color: #93c5fd; }
.table-action-btn.delete:hover { background: #fee2e2; color: #dc2626; border-color: #fca5a5; }

/* ================= MODAL STYLING ================= */
.modal-overlay {
  position: fixed;
  top: 0; left: 0; right: 0; bottom: 0;
  background: rgba(15, 23, 42, 0.4);
  backdrop-filter: blur(3px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 16px;
}
.modal-card {
  background: white;
  border-radius: 14px;
  width: 520px;
  max-width: 95%;
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04);
  overflow: hidden;
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 18px 22px;
  border-bottom: 1px solid #edf0f4;
}
.modal-header-titles h3 {
  font-size: 16px;
  font-weight: 800;
  color: #0f172a;
  margin: 0 0 2px;
}
.modal-header-titles p {
  font-size: 12px;
  color: #64748b;
  margin: 0;
}
.modal-close {
  background: none;
  border: none;
  font-size: 16px;
  color: #94a3b8;
  cursor: pointer;
}

.modal-body-content {
  padding: 22px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.modal-avatar-section {
  display: flex;
  align-items: center;
  gap: 14px;
}
.modal-avatar-preview-box {
  position: relative;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: #0152cc;
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  font-weight: 700;
  cursor: pointer;
  overflow: hidden;
  border: 2px dashed #cbd5e1;
}
.modal-avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.avatar-hover-lens {
  position: absolute;
  top: 0; bottom: 0; left: 0; right: 0;
  background: rgba(0,0,0,0.4);
  color: white;
  font-size: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.15s ease;
}
.modal-avatar-preview-box:hover .avatar-hover-lens {
  opacity: 1;
}
.avatar-upload-meta {
  display: flex;
  flex-direction: column;
}
.upload-title {
  font-size: 12px;
  font-weight: 700;
  color: #1e293b;
}
.upload-desc {
  font-size: 11px;
  color: #94a3b8;
}

.modal-form-fields {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.form-row-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
@media (max-width: 480px) {
  .form-row-2 { grid-template-columns: 1fr; }
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.form-group label {
  font-size: 11px;
  font-weight: 700;
  color: #475569;
  text-transform: uppercase;
  letter-spacing: 0.3px;
}
.req { color: #dc2626; }
.form-input {
  width: 100%;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  font-size: 13px;
  outline: none;
  font-family: inherit;
  box-sizing: border-box;
}
.form-input:focus { border-color: #0152cc; }

.status-toggle-wrapper {
  display: flex;
  gap: 10px;
}
.toggle-status-btn {
  flex: 1;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  font-size: 12px;
  font-weight: 600;
  color: #475569;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.15s ease;
}
.toggle-status-btn.active {
  background: #eff6ff;
  border-color: #93c5fd;
  color: #0152cc;
}
.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
.status-dot.green { background: #10b981; }
.status-dot.gray { background: #94a3b8; }

.modal-footer {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 10px;
  padding: 16px 22px;
  border-top: 1px solid #edf0f4;
  background: #f8fafc;
}
.btn-cancel {
  padding: 8px 16px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: white;
  font-size: 13px;
  font-weight: 700;
  color: #64748b;
  cursor: pointer;
  font-family: inherit;
}

/* Action Buttons Extensions */
.btn-card-action.assign {
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  color: #0152cc;
}
.btn-card-action.assign:hover {
  background: #dbeafe;
  border-color: #93c5fd;
}

.btn-card-action.workload {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  color: #475569;
}
.btn-card-action.workload:hover {
  background: #f1f5f9;
  color: #0f172a;
}

.table-action-btn.assign:hover { background: #eff6ff; color: #0152cc; border-color: #93c5fd; }
.table-action-btn.workload:hover { background: #f1f5f9; color: #0f172a; border-color: #cbd5e1; }

/* Workload Modal */
.workload-modal-card {
  max-width: 580px;
}

.workload-modal-body {
  padding: 20px 24px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.workload-stats-row {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
}

.workload-stat-chip {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 4px;
}

.workload-stat-chip.active {
  background: #eff6ff;
  border-color: #bfdbfe;
}
.workload-stat-chip.active .stat-chip-val {
  color: #0152cc;
}

.workload-stat-chip.completed {
  background: #f0fdf4;
  border-color: #bbf7d0;
}
.workload-stat-chip.completed .stat-chip-val {
  color: #15803d;
}

.stat-chip-lbl {
  font-size: 10px;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
}

.stat-chip-val {
  font-size: 16px;
  font-weight: 800;
  color: #0f172a;
}

.workload-tasks-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.workload-list-title {
  font-size: 13px;
  font-weight: 800;
  color: #1e293b;
  margin: 0 0 4px;
}

.workload-empty-state {
  padding: 24px;
  text-align: center;
  background: #f8fafc;
  border: 1px dashed #cbd5e1;
  border-radius: 10px;
  font-size: 12.5px;
  color: #64748b;
}

.workload-task-items {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 260px;
  overflow-y: auto;
  padding-right: 4px;
}

.workload-task-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 14px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  transition: all 0.15s ease;
}

.workload-task-item:hover {
  background: #ffffff;
  border-color: #cbd5e1;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.03);
}

.workload-task-item.completed {
  opacity: 0.75;
  background: #fcfdfd;
}

.workload-task-left {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.workload-task-title {
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
}

.workload-task-proj {
  font-size: 11px;
  color: #64748b;
}

.workload-task-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.workload-task-due {
  font-size: 11px;
  color: #94a3b8;
}

.workload-task-status-pill {
  font-size: 10.5px;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 6px;
  text-transform: capitalize;
}

.workload-task-status-pill.in-progress {
  background: #eff6ff;
  color: #1d4ed8;
}

.workload-task-status-pill.completed {
  background: #f0fdf4;
  color: #15803d;
}

.workload-task-status-pill.pending {
  background: #fefce8;
  color: #a16207;
}
</style>