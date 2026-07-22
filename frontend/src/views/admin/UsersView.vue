<script setup>
import { ref, computed, onMounted } from 'vue'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { supabase } from '../../lib/supabase'
import { useAdminStore } from '../../stores/admin'

const adminStore = useAdminStore()

const users = ref([])

const searchQuery = ref('')
const roleFilter = ref('all')
const selectedUsers = ref([])
const showInviteModal = ref(false)
const showUserDetailsModal = ref(false)
const selectedUserDetail = ref(null)
const isEditing = ref(false)
const editingUser = ref(null)
const form = ref({ name: '', email: '', password: '', role: 'User', active: true, phone_number: '' })
const avatarFile = ref(null)
const avatarPreview = ref(null)

const filteredUsers = computed(() => {
  return users.value.filter(user => {
    const matchesSearch = user.name.toLowerCase().includes(searchQuery.value.toLowerCase()) ||
      user.email.toLowerCase().includes(searchQuery.value.toLowerCase())
    const matchesRole = roleFilter.value === 'all' || user.role === roleFilter.value
    return matchesSearch && matchesRole
  })
})

// --- Supabase integration ---
async function fetchUsers() {
  try {
    const { data, error } = await supabase.from('users').select('*').order('created_at', { ascending: false })
    if (error) throw error
    
    // Fetch all projects to count how many each user is handling
    const { data: projects } = await supabase.from('projects').select('manager_lead_name, designer_name')
    const projectCounts = {}
    if (projects) {
      for (const p of projects) {
        if (p.manager_lead_name) {
          projectCounts[p.manager_lead_name] = (projectCounts[p.manager_lead_name] || 0) + 1
        }
        if (p.designer_name) {
          projectCounts[p.designer_name] = (projectCounts[p.designer_name] || 0) + 1
        }
      }
    }

    // map rows to UI model and capture DB id field
    users.value = (data || []).map(r => {
      const idField = Object.keys(r).find(k => /(^id$|users?_id$|user_id$|_id$)/i.test(k)) || 'id'
      const dbId = r[idField]

      const lastSeen = r.last_sign_in_at || r.updated_at || r.created_at || null

      // compute human-friendly lastActive string
      const formatLastActive = (ts) => {
        if (!ts) return 'Never'
        const d = new Date(ts)
        const diffMs = Date.now() - d.getTime()
        const days = Math.floor(diffMs / (1000 * 60 * 60 * 24))
        if (days <= 0) return 'Today'
        if (days === 1) return '1 day ago'
        if (days < 7) return `${days} days ago`
        return d.toLocaleDateString()
      }

      const isActive = r.active !== false
      const userName = r.name || r.full_name || ''
      const userProjectCount = projectCounts[userName] || 0

      return {
        id: dbId,
        user_id: r.user_id || null,
        dbIdField: idField,
        dbIdValue: dbId,
        name: userName,
        email: r.email || '',
        phone_number: r.phone_number || '',
        role: r.role || 'User',
        active: isActive,
        projects: userProjectCount,
        lastActive: formatLastActive(lastSeen),
        avatar_url: r.avatar_url || r.avatar || null,
        raw: r,
      }
    })
  } catch (err) {
    console.error('fetchUsers error', err)
    alert('Failed to load users: ' + (err.message || err))
  }
}

function openAddModal() {
  isEditing.value = false
  editingUser.value = null
  form.value = { name: '', email: '', password: '', role: 'User', active: true, phone_number: '' }
  avatarFile.value = null
  avatarPreview.value = null
  showInviteModal.value = true
}

function openUserDetails(user) {
  selectedUserDetail.value = user
  showUserDetailsModal.value = true
}

function closeUserDetailsModal() {
  showUserDetailsModal.value = false
  selectedUserDetail.value = null
}

function openEditModal(user) {
  isEditing.value = true
  editingUser.value = user
  form.value = { name: user.name, email: user.email, password: '', role: user.role || 'User', active: user.active !== false, phone_number: user.phone_number || '' }
  avatarFile.value = null
  avatarPreview.value = user.avatar_url || user.raw?.avatar_url || null
  showInviteModal.value = true
}

function handleAvatarChange(e) {
  const f = e.target.files && e.target.files[0]
  if (!f) return
  avatarFile.value = f
  try {
    avatarPreview.value = URL.createObjectURL(f)
  } catch (e) {
    avatarPreview.value = null
  }
}

async function uploadAvatar(file, folderPath = 'user-avatars') {
  if (!file) return null
  try {
    const timestamp = Date.now()
    const filename = `${folderPath}/${timestamp}-${file.name}`
    const { data, error: uploadErr } = await supabase.storage.from('avatars').upload(filename, file, {
      contentType: file.type || 'application/octet-stream',
      upsert: true,
    })
    if (uploadErr) {
      console.error('avatar upload error', uploadErr)
      return null
    }
    const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(data.path)
    return urlData.publicUrl || null
  } catch (err) {
    console.error('uploadAvatar err', err)
    return null
  }
}

function getInitials(name) {
  if (!name) return ''
  return name.split(' ').map(n => n[0]).slice(0,2).join('').toUpperCase()
}

function formatDate(value) {
  if (!value) return 'N/A'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return 'N/A'
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

async function createUser() {
  try {
    if (!form.value.password) {
      throw new Error('Please set an initial password for the new user.')
    }

    const payload = {
      name: form.value.name,
      email: form.value.email,
      role: form.value.role,
      active: form.value.active,
      phone_number: form.value.phone_number,
    }

    let avatarUrl = null
    if (avatarFile.value) {
      avatarUrl = await uploadAvatar(avatarFile.value, 'user-avatars')
      if (avatarUrl) payload.avatar_url = avatarUrl
    }

    const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
      email: form.value.email,
      password: form.value.password,
      options: {
        data: {
          display_name: form.value.name,
          phone: form.value.phone_number,
        },
      },
    })
    if (signUpError) throw signUpError

    const userId = signUpData?.user?.id
    if (!userId) {
      throw new Error('Unable to create auth user.')
    }

    const profilePayload = {
      user_id: userId,
      name: form.value.name,
      email: form.value.email,
      role: form.value.role,
      active: form.value.active,
      phone_number: form.value.phone_number,
      avatar_url: avatarUrl,
    }
    const { error: profileError } = await supabase
      .from('users')
      .upsert(profilePayload, { onConflict: 'user_id' })
    if (profileError) throw profileError

    showInviteModal.value = false
    await fetchUsers()
  } catch (err) {
    console.error('createUser error', err)
    alert('Failed to create user: ' + (err.message || err))
  }
}

async function updateUser() {
  try {
    if (!editingUser.value) return
    
    const field = editingUser.value.dbIdField || 'id'
    const value = editingUser.value.dbIdValue || editingUser.value.id
    const payload = {
      name: form.value.name,
      email: form.value.email,
      role: form.value.role,
      active: form.value.active,
      phone_number: form.value.phone_number,
      updated_at: new Date().toISOString(),
    }
    // upload avatar if changed
    if (avatarFile.value) {
      const prefix = editingUser.value && (editingUser.value.dbIdValue || editingUser.value.id) || 'user'
      const publicUrl = await uploadAvatar(avatarFile.value, `user-${prefix}`)
      if (publicUrl) payload.avatar_url = publicUrl
    }
    const { data, error } = await supabase.from('users').update(payload).eq(field, value).select().single()
    if (error) throw error
    showInviteModal.value = false
    editingUser.value = null
    await fetchUsers()
  } catch (err) {
    console.error('updateUser error', err)
    alert('Failed to update user: ' + (err.message || err))
  }
}

async function deleteUser(user) {
  try {
    const ok = confirm(`Confirm delete of user ${user.name || user.email}. This action is permanent.`)
    if (!ok) return
    const userId = user.user_id || user.dbIdValue || user.id
    if (!userId) throw new Error('Unable to determine user record to delete.')
    
    // Delete related records first to avoid foreign key issues
    // Delete comments made by this user
    await supabase.from('comments').delete().eq('comment_by', userId)
    
    // Find assets uploaded by this user and delete their versions and comments
    const { data: userAssets } = await supabase
      .from('assets')
      .select('asset_id')
      .eq('uploaded_by', userId)
    
    if (userAssets && userAssets.length > 0) {
      const assetIds = userAssets.map(a => a.asset_id)
      await supabase.from('comments').delete().in('asset_id', assetIds)
      await supabase.from('asset_versions').delete().in('asset_id', assetIds)
      await supabase.from('assets').delete().in('asset_id', assetIds)
    }
    
    // Set approved_by to null for assets approved by this user
    await supabase.from('assets').update({ approved_by: null }).eq('approved_by', userId)
    
    // Delete from auth.users via RPC (cascade will remove from public.users automatically)
    const { error: authError } = await supabase.rpc('delete_auth_user', {
      target_user_id: userId
    })
    if (authError) throw authError
    
    // remove from local UI
    selectedUsers.value = selectedUsers.value.filter(id => id !== user.id)
    await fetchUsers()
  } catch (err) {
    console.error('deleteUser error', err)
    alert('Failed to delete user: ' + (err.message || err))
  }
}

onMounted(() => {
  fetchUsers()
  adminStore.fetchStats()
})
function getRoleStyle(role) {
  const map = { 
    Admin: { bg: '#eef2ff', text: '#4f46e5' }, 
    'Creative Lead': { bg: '#f3e8ff', text: '#a855f7' }, 
    Designer: { bg: '#f3f4f6', text: '#4b5563' },
    'Account Service': { bg: '#e0f2fe', text: '#0369a1' },
    'Client Reviewer': { bg: '#ffedd5', text: '#ea580c' }
  }
  return map[role] || { bg: '#f3f4f6', text: '#4b5563' }
}

const statsCards = computed(() => [
  { label: 'Total Users', value: adminStore.stats.activeUsers.toLocaleString(), icon: 'users', bg: '#eef2ff', color: '#4f46e5' },
  { label: 'Active Now', value: adminStore.stats.activeNow.toLocaleString(), icon: 'active', bg: '#f0fdf4', color: '#22c55e' },
  { label: 'Pending Invite', value: '12', icon: 'invite', bg: '#fff7ed', color: '#f97316' },
  { label: 'Admin Roles', value: adminStore.stats.adminUsers.toLocaleString(), icon: 'admin', bg: '#fef2f2', color: '#ef4444' },
])
</script>

<template>
  <DashboardLayout>
    <div class="page">
      <div class="page-header">
        <div>
          <h1 class="page-title">User Management</h1>
          <p class="page-subtitle">Manage team members, roles, and platform permissions.</p>
        </div>
        <div class="header-actions">
          <select v-model="roleFilter" class="filter-select">
            <option value="all">All Roles</option>
            <option value="Admin">Admin</option>
            <option value="Creative Lead">Creative Lead</option>
            <option value="Designer">Designer</option>
            <option value="Account Service">Account Service</option>
          </select>
          <button class="primary-btn" @click="openAddModal()">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M14 14.25c0 .414-.336.75-.75.75H11v2.5c0 .414-.336.75-.75.75h-.5c-.414 0-.75-.336-.75-.75V15H6.75c-.414 0-.75-.336-.75-.75v-.5c0-.414.336-.75.75-.75H9v-2.5c0-.414.336-.75.75-.75h.5c.414 0 .75.336.75.75V13h2.5c.414 0 .75.336.75.75v.5zM12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2z"/></svg>
            Add User
          </button>
        </div>
      </div>

      <div class="toolbar-row">
        <div class="search-wrapper">
          <svg viewBox="0 0 24 24" width="16" height="16" class="search-icon">
            <circle cx="11" cy="11" r="8" stroke="#9ca3af" stroke-width="1.5" fill="none"/>
            <path d="M21 21L16.65 16.65" stroke="#9ca3af" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          <input v-model="searchQuery" type="text" placeholder="Search for users, emails, or roles..." class="search-input" />
        </div>
      </div>

      <div class="stats-row">
        <div v-for="card in statsCards" :key="card.label" class="stat-card">
          <div class="stat-icon" :style="{ background: card.bg, color: card.color }">
            <div class="dot-placeholder" :style="{ background: card.color }"></div>
          </div>
          <div class="stat-info">
            <span class="stat-label">{{ card.label }}</span>
            <span class="stat-value">{{ card.value }}</span>
          </div>
        </div>
      </div>

      <div class="table-container">
        <table class="users-table">
          <thead>
            <tr>
              <th>User</th>
              <th>Email</th>
              <th>Role</th>
              <th>Status</th>
              <th>Last Login</th>
              <th class="actions-col">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="user in filteredUsers" :key="user.id">
              <td>
                <div class="user-cell">
                  <div class="user-avatar">
                    <img v-if="user.avatar_url" :src="user.avatar_url" alt="avatar" style="width:32px;height:32px;border-radius:50%;object-fit:cover" />
                    <span v-else>{{ getInitials(user.name) }}</span>
                  </div>
                  <span class="user-name">{{ user.name }}</span>
                </div>
              </td>
              <td class="user-email-cell">{{ user.email }}</td>
              <td>
                <span class="role-badge" :style="{ background: getRoleStyle(user.role).bg, color: getRoleStyle(user.role).text }">
                  {{ user.role.toUpperCase() }}
                </span>
              </td>
              <td>
                <span class="status-cell">
                  <span class="status-dot" :class="(user.active ? 'active' : 'inactive')"></span>
                  {{ user.active ? 'Active' : 'Inactive' }}
                </span>
              </td>
              <td class="time-cell">{{ user.lastActive }}</td>
              <td>
                <div class="action-btns">
                  <button class="action-btn view" title="View Details" @click.prevent="openUserDetails(user)">
                    <svg viewBox="0 0 24 24" width="15" height="15"><path d="M1 12S4 4 12 4S23 12 23 12S20 20 12 20S1 12 1 12Z" stroke="currentColor" stroke-width="1.5" fill="none"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.5" fill="none"/></svg>
                  </button>
                  <button class="action-btn edit" title="Edit" @click.prevent="openEditModal(user)">
                    <svg viewBox="0 0 24 24" width="15" height="15"><path d="M11 4H4C3.46957 4 2.96086 4.21071 2.58579 4.58579C2.21071 4.96086 2 5.46957 2 6V20C2 20.5304 2.21071 21.0391 2.58579 21.4142C2.96086 21.7893 3.46957 22 4 22H18C18.5304 22 19.0391 21.7893 19.4142 21.4142C19.7893 21.0391 20 20.5304 20 20V13" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M18.5 2.5C18.8978 2.10217 19.4374 1.87868 20 1.87868C20.5626 1.87868 21.1022 2.10217 21.5 2.5C21.8978 2.89782 22.1213 3.43739 22.1213 4C22.1213 4.56261 21.8978 5.10217 21.5 5.5L12 15L8 16L9 12L18.5 2.5Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>
                  </button>
                  <button class="action-btn delete" title="Delete" @click.prevent="deleteUser(user)">
                    <svg viewBox="0 0 24 24" width="15" height="15"><path d="M3 6H21" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M19 6V20C19 21 18 22 17 22H7C6 22 5 21 5 20V6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M8 6V4C8 3 9 2 10 2H14C15 2 16 3 16 4V6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
        <div class="pagination-footer">
          <span>Showing 1-4 of 1,284 users</span>
          <div class="pagination-buttons">
            <button class="nav-btn"><</button>
            <button class="num-btn active">1</button>
            <button class="num-btn">2</button>
            <button class="num-btn">3</button>
            <button class="nav-btn">></button>
          </div>
        </div>
      </div>

      <div v-if="showUserDetailsModal && selectedUserDetail" class="modal-overlay" @click.self="closeUserDetailsModal()">
        <div class="modal-card">
          <div class="modal-header">
            <div class="modal-header-left">
              <div class="modal-icon">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5">
                  <path d="M1 12S4 4 12 4S23 12 23 12S20 20 12 20S1 12 1 12Z"/>
                  <circle cx="12" cy="12" r="3"/>
                </svg>
              </div>
              <div>
                <h3 class="modal-title">User Details</h3>
                <p class="modal-subtitle">Complete profile information for {{ selectedUserDetail.name || selectedUserDetail.email }}</p>
              </div>
            </div>
            <button class="modal-close-btn" @click="closeUserDetailsModal()">
              <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6L6 18"/><path d="M6 6L18 18"/></svg>
            </button>
          </div>

          <div class="modal-body">
            <div class="avatar-section">
              <div class="avatar-circle">
                <img v-if="selectedUserDetail.avatar_url" :src="selectedUserDetail.avatar_url" alt="avatar" />
                <span v-else class="avatar-placeholder">{{ getInitials(selectedUserDetail.name || selectedUserDetail.email) || '?' }}</span>
              </div>
              <div class="avatar-info">
                <span class="avatar-label">{{ selectedUserDetail.name || 'Unnamed User' }}</span>
                <span class="avatar-hint">{{ selectedUserDetail.email || 'No email provided' }}</span>
              </div>
            </div>

            <div class="form-grid">
              <div class="form-field">
                <label class="field-label">Full Name</label>
                <div class="field-info-text">{{ selectedUserDetail.name || 'N/A' }}</div>
              </div>
              <div class="form-field">
                <label class="field-label">Email Address</label>
                <div class="field-info-text">{{ selectedUserDetail.email || 'N/A' }}</div>
              </div>
              <div class="form-field">
                <label class="field-label">Role</label>
                <div class="field-info-text">{{ selectedUserDetail.role || 'User' }}</div>
              </div>
              <div class="form-field">
                <label class="field-label">Phone Number</label>
                <div class="field-info-text">{{ selectedUserDetail.phone_number || 'N/A' }}</div>
              </div>
              <div class="form-field">
                <label class="field-label">Status</label>
                <div class="field-info-text">{{ selectedUserDetail.active === false ? 'Inactive' : 'Active' }}</div>
              </div>
              <div class="form-field">
                <label class="field-label">Projects Handling</label>
                <div class="field-info-text" style="display:flex;align-items:center;gap:8px;">
                  <span style="font-weight:700;font-size:16px;color:#0152cc;">{{ selectedUserDetail.projects ?? 0 }}</span>
                  <span style="font-size:12px;color:#94a3b8;">{{ selectedUserDetail.projects === 1 ? 'project' : 'projects' }}</span>
                </div>
              </div>
              <div class="form-field">
                <label class="field-label">Last Login</label>
                <div class="field-info-text">{{ selectedUserDetail.lastActive || 'N/A' }}</div>
              </div>
              <div class="form-field">
                <label class="field-label">Member Since</label>
                <div class="field-info-text">{{ formatDate(selectedUserDetail.raw?.created_at) }}</div>
              </div>
              <!-- <div class="form-field">
                <label class="field-label">User ID</label>
                <div class="field-info-text">{{ selectedUserDetail.user_id || selectedUserDetail.dbIdValue || selectedUserDetail.id || 'N/A' }}</div>
              </div> -->
              <div class="form-field">
                <label class="field-label">Last Updated</label>
                <div class="field-info-text">{{ formatDate(selectedUserDetail.raw?.updated_at) }}</div>
              </div>
            </div>
          </div>

          <div class="modal-footer">
            <button class="btn-cancel" @click="closeUserDetailsModal()">Close</button>
            <button class="btn-save" @click="closeUserDetailsModal(); openEditModal(selectedUserDetail)">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4C3.46957 4 2.96086 4.21071 2.58579 4.58579C2.21071 4.96086 2 5.46957 2 6V20C2 20.5304 2.21071 21.0391 2.58579 21.4142C2.96086 21.7893 3.46957 22 4 22H18C18.5304 22 19.0391 21.7893 19.4142 21.4142C19.7893 21.0391 20 20.5304 20 20V13" stroke-linecap="round" stroke-linejoin="round"/><path d="M18.5 2.5C18.8978 2.10217 19.4374 1.87868 20 1.87868C20.5626 1.87868 21.1022 2.10217 21.5 2.5C21.8978 2.89782 22.1213 3.43739 22.1213 4C22.1213 4.56261 21.8978 5.10217 21.5 5.5L12 15L8 16L9 12L18.5 2.5Z" stroke-linecap="round" stroke-linejoin="round"/></svg>
              Edit User
            </button>
          </div>
        </div>
      </div>

      <!-- === REDESIGNED ADD/EDIT USER MODAL === -->
      <div v-if="showInviteModal" class="modal-overlay" @click.self="showInviteModal = false">
        <div class="modal-card">
          <!-- Modal Header with gradient -->
          <div class="modal-header">
            <div class="modal-header-left">
              <div class="modal-icon">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5">
                  <path v-if="isEditing" d="M11 4H4C3.46957 4 2.96086 4.21071 2.58579 4.58579C2.21071 4.96086 2 5.46957 2 6V20C2 20.5304 2.21071 21.0391 2.58579 21.4142C2.96086 21.7893 3.46957 22 4 22H18C18.5304 22 19.0391 21.7893 19.4142 21.4142C19.7893 21.0391 20 20.5304 20 20V13" stroke-linecap="round" stroke-linejoin="round"/>
                  <path v-if="isEditing" d="M18.5 2.5C18.8978 2.10217 19.4374 1.87868 20 1.87868C20.5626 1.87868 21.1022 2.10217 21.5 2.5C21.8978 2.89782 22.1213 3.43739 22.1213 4C22.1213 4.56261 21.8978 5.10217 21.5 5.5L12 15L8 16L9 12L18.5 2.5Z" stroke-linecap="round" stroke-linejoin="round"/>
                  <path v-if="!isEditing" d="M14 14.25c0 .414-.336.75-.75.75H11v2.5c0 .414-.336.75-.75.75h-.5c-.414 0-.75-.336-.75-.75V15H6.75c-.414 0-.75-.336-.75-.75v-.5c0-.414.336-.75.75-.75H9v-2.5c0-.414.336-.75.75-.75h.5c.414 0 .75.336.75.75V13h2.5c.414 0 .75.336.75.75v.5z"/>
                  <circle v-if="!isEditing" cx="12" cy="12" r="10"/>
                </svg>
              </div>
              <div>
                <h3 class="modal-title">{{ isEditing ? 'Edit User' : 'Add User' }}</h3>
                <p class="modal-subtitle">{{ isEditing ? 'Update user information and permissions' : 'Create a new user account' }}</p>
              </div>
            </div>
            <button class="modal-close-btn" @click="showInviteModal = false">
              <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6L6 18"/><path d="M6 6L18 18"/></svg>
            </button>
          </div>

          <!-- Modal Body -->
          <div class="modal-body">
            <!-- Avatar Upload Section -->
            <div class="avatar-section">
              <div class="avatar-circle" @click="$refs.avatarInput.click()">
                <img v-if="avatarPreview" :src="avatarPreview" alt="avatar" />
                <span v-else class="avatar-placeholder">{{ getInitials(form.name) || '?' }}</span>
                <div class="avatar-overlay">
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="white" stroke-width="1.5"><path d="M21 15V19C21 20.1 20.1 21 19 21H5C3.9 21 3 20.1 3 19V15"/><path d="M17 8L12 3L7 8"/><path d="M12 3V15"/></svg>
                </div>
              </div>
              <input ref="avatarInput" type="file" accept="image/*" @change="handleAvatarChange" style="display:none" />
              <div class="avatar-info">
                <span class="avatar-label">{{ isEditing ? 'Change avatar' : 'Upload avatar' }}</span>
                <span class="avatar-hint">JPG, PNG or GIF. 1MB max.</span>
              </div>
            </div>

            <!-- Form Grid -->
            <div class="form-grid">
              <!-- Full Name -->
              <div class="form-field">
                <label class="field-label">
                  <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="1.5" fill="none"><path d="M20 21V19C20 16.8 18.2 15 16 15H8C5.8 15 4 16.8 4 19V21"/><circle cx="12" cy="7" r="4"/></svg>
                  Full Name
                </label>
                <div class="field-input-wrapper">
                  <input v-model="form.name" type="text" placeholder="Enter full name" class="field-input" />
                </div>
              </div>

              <!-- Email -->
              <div class="form-field">
                <label class="field-label">
                  <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="1.5" fill="none"><path d="M4 4H20C21.1 4 22 4.9 22 6V18C22 19.1 21.1 20 20 20H4C2.9 20 2 19.1 2 18V6C2 4.9 2.9 4 4 4Z"/><path d="M22 6L12 13L2 6"/></svg>
                  Email Address
                </label>
                <div class="field-input-wrapper">
                  <input v-model="form.email" type="email" placeholder="Enter email address" class="field-input" />
                </div>
              </div>

              <!-- Password -->
              <div class="form-field" v-if="!isEditing">
                <label class="field-label">
                  <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="1.5" fill="none"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7C8 5.343 9.343 4 11 4H13C14.657 4 16 5.343 16 7V11"/></svg>
                  Initial Password
                </label>
                <div class="field-input-wrapper">
                  <input v-model="form.password" type="password" placeholder="Set initial password" class="field-input" />
                </div>
              </div>

              <!-- Phone -->
              <div class="form-field">
                <label class="field-label">
                  <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="1.5" fill="none"><path d="M22 16.92V19C22 20.1 21.1 21 20 21C10.6 21 3 13.4 3 4C3 2.9 3.9 2 5 2H7.08C7.6 2 8.04 2.33 8.16 2.82L8.88 5.7C8.99 6.18 8.82 6.68 8.46 6.98L6.93 8.51C8.2 11.06 10.94 13.8 13.49 15.07L15.02 13.54C15.32 13.18 15.82 13.01 16.3 13.12L19.18 13.84C19.67 13.96 20 14.4 20 14.92Z"/></svg>
                  Phone Number
                </label>
                <div class="field-input-wrapper">
                  <input v-model="form.phone_number" type="text" placeholder="Enter phone number" class="field-input" />
                </div>
              </div>

              <!-- Role -->
              <div class="form-field">
                <label class="field-label">
                  <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="1.5" fill="none"><path d="M12 12C14.2 12 16 10.2 16 8C16 5.8 14.2 4 12 4C9.8 4 8 5.8 8 8C8 10.2 9.8 12 12 12Z"/><path d="M20 21C20 18.2 16.4 16 12 16C7.6 16 4 18.2 4 21"/></svg>
                  Role
                </label>
                <div class="field-input-wrapper">
                  <select v-model="form.role" class="field-select">
                    <option value="Admin">Admin</option>
                    <option value="Creative Lead">Creative Lead</option>
                    <option value="Designer">Designer</option>
                    <option value="Account Service">Account Service</option>
                  </select>
                  <svg class="select-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#9ca3af" stroke-width="2"><path d="M6 9L12 15L18 9"/></svg>
                </div>
              </div>

              <!-- Status -->
              <div class="form-field">
                <label class="field-label">
                  <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="1.5" fill="none"><circle cx="12" cy="12" r="10"/><path d="M12 6V12L16 14"/></svg>
                  Status
                </label>
                <div class="status-toggle-group">
                  <button class="status-btn" :class="{ active: form.active === true }" @click="form.active = true">
                    <span class="status-indicator active-dot"></span>
                    Active
                  </button>
                  <button class="status-btn" :class="{ active: form.active === false }" @click="form.active = false">
                    <span class="status-indicator inactive-dot"></span>
                    Inactive
                  </button>
                </div>
              </div>

              <!-- Created Date (edit mode only) -->
              <div v-if="isEditing" class="form-field">
                <label class="field-label">
                  <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="1.5" fill="none"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2V6"/><path d="M8 2V6"/><path d="M3 10H21"/></svg>
                  Member Since
                </label>
                <div class="field-info-text">
                  {{ editingUser?.raw?.created_at ? new Date(editingUser.raw.created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : 'N/A' }}
                </div>
              </div>
            </div>
          </div>

          <!-- Modal Footer -->
          <div class="modal-footer">
            <button class="btn-cancel" @click="showInviteModal = false">
              Cancel
            </button>
            <button class="btn-save" @click="isEditing ? updateUser() : createUser()">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21H5C3.9 21 3 20.1 3 19V5C3 3.9 3.9 3 5 3H16L21 8V19C21 20.1 20.1 21 19 21Z"/><path d="M7 3V8H15V3"/><path d="M7 13H17V21H7V13Z"/></svg>
              {{ isEditing ? 'Save Changes' : 'Create User' }}
            </button>
          </div>
        </div>
      </div>
      <!-- === END MODAL === -->

      <div class="bottom-row">
        <div class="access-trends-card">
          <div class="card-header">
            <h2>User Access Trends</h2>
          </div>
          <div class="trend-chart">
            <div class="trend-bar" style="height: 35%;"></div>
            <div class="trend-bar" style="height: 55%;"></div>
            <div class="trend-bar" style="height: 45%;"></div>
            <div class="trend-bar" style="height: 65%;"></div>
            <div class="trend-bar" style="height: 60%;"></div>
            <div class="trend-bar" style="height: 85%;"></div>
            <div class="trend-bar active" style="height: 95%;"></div>
          </div>
          <div class="trend-labels">
            <span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span>
          </div>
        </div>

        <div class="quick-actions-card">
          <div class="card-header">
            <h2>Quick Actions</h2>
          </div>
          <div class="quick-actions-list">
            <div class="action-item">
              <span class="item-title">Bulk Invite</span>
              <span class="arrow">></span>
            </div>
            <div class="action-item">
              <span class="item-title">Security Audit</span>
              <span class="arrow">></span>
            </div>
            <div class="action-item">
              <span class="item-title">Export Data</span>
              <span class="arrow">></span>
            </div>
          </div>
          <p class="audit-meta">Last audit completed 4 hours ago.</p>
        </div>
      </div>
    </div>
  </DashboardLayout>
</template>

<style scoped>
.page { max-width: 1200px; font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif; background-color: #fafafa; padding: 20px; }

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
}
.page-title { font-size: 24px; font-weight: 600; color: #111827; margin: 0; }
.page-subtitle { font-size: 13px; color: #6b7280; margin: 4px 0 0; }
.header-actions { display: flex; gap: 12px; }

.primary-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 10px 16px;
  border-radius: 8px;
  border: none;
  background: #0561f3;
  color: white;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
}
.filter-select {
  padding: 10px 14px;
  border-radius: 8px;
  border: 1px solid #e5e7eb;
  background: white;
  color: #374151;
  font-size: 13px;
  outline: none;
  cursor: pointer;
}

.toolbar-row { margin-bottom: 24px; }
.search-wrapper { position: relative; width: 100%; max-width: 400px; }
.search-icon { position: absolute; left: 12px; top: 50%; transform: translateY(-50%); color: #9ca3af; }
.search-input {
  width: 100%;
  padding: 10px 12px 10px 38px;
  border-radius: 8px;
  border: 1px solid #e5e7eb;
  font-size: 13px;
  outline: none;
}

.stats-row {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin-bottom: 24px;
}
.stat-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px;
  border-radius: 12px;
  background: white;
  border: 1px solid #f3f4f6;
}
.stat-icon {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
}
.dot-placeholder { width: 8px; height: 8px; border-radius: 50%; }
.stat-info { display: flex; flex-direction: column; }
.stat-label { color: #6b7280; font-size: 12px; }
.stat-value { font-size: 18px; font-weight: 600; color: #111827; }

.table-container {
  background: white;
  border: 1px solid #f3f4f6;
  border-radius: 12px;
  overflow: hidden;
  margin-bottom: 24px;
}
.users-table { width: 100%; border-collapse: collapse; text-align: left; }
.users-table th, .users-table td { padding: 14px 20px; border-bottom: 1px solid #f3f4f6; font-size: 13px; }
.users-table th { color: #9ca3af; font-weight: 500; background: #fafafa; }
.user-cell { display: flex; align-items: center; gap: 10px; }
.user-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: #e2e8f0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 600;
  color: #475569;
}
.user-name { font-weight: 500; color: #111827; }
.user-email-cell { color: #6b7280; }
.role-badge { display: inline-block; padding: 4px 8px; border-radius: 6px; font-size: 10px; font-weight: 600; }
.status-cell { display: inline-flex; align-items: center; gap: 6px; }
.status-dot { width: 6px; height: 6px; border-radius: 50%; background: #9ca3af; }
.status-dot.active { background: #22c55e; }
.status-dot.inactive { background: #9ca3af; }
.time-cell { color: #6b7280; }
.action-btns { display: flex; gap: 4px; }
.action-btn {
  width: 30px; height: 30px; border-radius: 6px; border: none; display: flex; align-items: center;
  justify-content: center; cursor: pointer; transition: all 0.15s; background: transparent; color: #9ca3af;
}
.action-btn.view:hover { background: #f0fdf4; color: #22c55e; }
.action-btn.edit:hover { background: #eff6ff; color: #3b82f6; }
.action-btn.delete:hover { background: #fef2f2; color: #ef4444; }

.pagination-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 20px;
  font-size: 12px;
  color: #6b7280;
}
.pagination-buttons { display: flex; gap: 4px; }
.nav-btn, .num-btn {
  border: 1px solid #e5e7eb;
  background: white;
  padding: 4px 10px;
  border-radius: 6px;
  cursor: pointer;
  color: #374151;
}
.num-btn.active { background: #0561f3; color: white; border-color: #0561f3; }

/* =============================================
   REDESIGNED MODAL STYLES
   ============================================= */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  animation: fadeIn 0.2s ease;
}

@keyframes fadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes slideUp {
  from { opacity: 0; transform: translateY(20px) scale(0.97); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

.modal-card {
  background: white;
  border-radius: 16px;
  width: 560px;
  max-width: 95vw;
  max-height: 90vh;
  overflow-y: auto;
  box-shadow: 0 25px 60px rgba(0, 0, 0, 0.2);
  animation: slideUp 0.3s ease;
}

/* Header */
.modal-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: 24px 28px 0;
}

.modal-header-left {
  display: flex;
  align-items: flex-start;
  gap: 14px;
}

.modal-icon {
  width: 42px;
  height: 42px;
  border-radius: 12px;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
  flex-shrink: 0;
}

.modal-title {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  color: #111827;
  line-height: 1.3;
}

.modal-subtitle {
  margin: 3px 0 0;
  font-size: 13px;
  color: #9ca3af;
}

.modal-close-btn {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  border: none;
  background: #f3f4f6;
  color: #6b7280;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s;
  flex-shrink: 0;
}

.modal-close-btn:hover {
  background: #e5e7eb;
  color: #111827;
}

/* Body */
.modal-body {
  padding: 24px 28px;
}

/* Avatar Section */
.avatar-section {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 24px;
  padding-bottom: 24px;
  border-bottom: 1px solid #f3f4f6;
}

.avatar-circle {
  width: 64px;
  height: 64px;
  border-radius: 50%;
  position: relative;
  cursor: pointer;
  overflow: hidden;
  flex-shrink: 0;
}

.avatar-circle img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.avatar-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  font-size: 20px;
  font-weight: 700;
}

.avatar-overlay {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.2s;
}

.avatar-circle:hover .avatar-overlay {
  opacity: 1;
}

.avatar-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.avatar-label {
  font-size: 13px;
  font-weight: 600;
  color: #374151;
  cursor: pointer;
}

.avatar-hint {
  font-size: 11px;
  color: #9ca3af;
}

/* Form Grid */
.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 18px;
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.form-field:has(.status-toggle-group) {
  grid-column: span 1;
}

.field-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: #374151;
}

.field-label svg {
  color: #9ca3af;
}

.field-input-wrapper {
  position: relative;
}

.field-input {
  width: 100%;
  padding: 10px 12px;
  border: 1.5px solid #e5e7eb;
  border-radius: 8px;
  font-size: 13px;
  color: #111827;
  background: #f9fafb;
  outline: none;
  transition: all 0.2s;
  box-sizing: border-box;
}

.field-input:focus {
  border-color: #667eea;
  background: white;
  box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
}

.field-input::placeholder {
  color: #b0b8c4;
}

.field-select {
  width: 100%;
  padding: 10px 36px 10px 12px;
  border: 1.5px solid #e5e7eb;
  border-radius: 8px;
  font-size: 13px;
  color: #111827;
  background: #f9fafb;
  outline: none;
  transition: all 0.2s;
  appearance: none;
  cursor: pointer;
  box-sizing: border-box;
}

.field-select:focus {
  border-color: #667eea;
  background: white;
  box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
}

.select-chevron {
  position: absolute;
  right: 12px;
  top: 50%;
  transform: translateY(-50%);
  pointer-events: none;
}

/* Status Toggle */
.status-toggle-group {
  display: flex;
  gap: 8px;
}

.status-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 10px 12px;
  border: 1.5px solid #e5e7eb;
  border-radius: 8px;
  background: #f9fafb;
  font-size: 13px;
  font-weight: 500;
  color: #6b7280;
  cursor: pointer;
  transition: all 0.2s;
}

.status-btn.active {
  border-color: #667eea;
  background: #eef2ff;
  color: #4f46e5;
  font-weight: 600;
}

.status-indicator {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.active-dot {
  background: #22c55e;
}

.inactive-dot {
  background: #9ca3af;
}

.status-btn.active .active-dot {
  box-shadow: 0 0 0 2px rgba(34, 197, 94, 0.3);
}

.field-info-text {
  padding: 10px 12px;
  border-radius: 8px;
  background: #f9fafb;
  font-size: 13px;
  color: #6b7280;
  border: 1px solid #f3f4f6;
}

/* Footer */
.modal-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  padding: 16px 28px 24px;
}

.btn-cancel {
  padding: 10px 20px;
  border-radius: 8px;
  border: 1.5px solid #e5e7eb;
  background: white;
  font-size: 13px;
  font-weight: 500;
  color: #6b7280;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-cancel:hover {
  background: #f9fafb;
  border-color: #d1d5db;
}

.btn-save {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 10px 20px;
  border-radius: 8px;
  border: none;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}

.btn-save:hover {
  box-shadow: 0 4px 15px rgba(102, 126, 234, 0.35);
  transform: translateY(-1px);
}

.bottom-row { display: grid; grid-template-columns: 2fr 1fr; gap: 16px; }
.access-trends-card, .quick-actions-card { background: white; border: 1px solid #f3f4f6; border-radius: 12px; padding: 20px; }
.card-header h2 { font-size: 14px; font-weight: 600; color: #111827; margin: 0; }
.trend-chart { display: flex; align-items: flex-end; gap: 16px; height: 140px; margin-top: 20px; }
.trend-bar { flex: 1; background: #dbeafe; border-radius: 4px 4px 0 0; }
.trend-bar.active { background: #0561f3; }
.trend-labels { display: flex; justify-content: space-between; margin-top: 12px; color: #9ca3af; font-size: 11px; text-align: center; }
.trend-labels span { flex: 1; }

.quick-actions-list { display: flex; flex-direction: column; gap: 8px; margin-top: 16px; }
.action-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 14px;
  border-radius: 8px;
  border: 1px solid #e5e7eb;
  background: #fafafa;
  cursor: pointer;
}
.item-title { font-size: 13px; font-weight: 500; color: #374151; }
.arrow { color: #9ca3af; font-size: 12px; }
.audit-meta { margin-top: 12px; font-size: 11px; color: #9ca3af; }

@media (max-width: 768px) {
  .stats-row, .bottom-row { grid-template-columns: 1fr; }
  .page-header { flex-direction: column; align-items: flex-start; gap: 12px; }
  .form-grid { grid-template-columns: 1fr; }
  .modal-card { width: 100%; max-width: 100vw; border-radius: 12px; margin: 12px; }
}
</style>