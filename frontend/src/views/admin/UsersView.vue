<script setup>
import { ref, computed, onMounted } from 'vue'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { supabase } from '../../lib/supabase'

const users = ref([])

const searchQuery = ref('')
const roleFilter = ref('all')
const selectedUsers = ref([])
const showInviteModal = ref(false)
const isEditing = ref(false)
const editingUser = ref(null)
const form = ref({ name: '', email: '', role: 'User', phone_number: '' })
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
    // map rows to UI model and capture DB id field
    users.value = (data || []).map(r => {
      const idField = Object.keys(r).find(k => /(^id$|users?_id$|user_id$|_id$)/i.test(k)) || 'id'
      const dbId = r[idField]

      // determine last seen timestamp (prefer last_sign_in_at)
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

      // compute active/inactive: inactive if no sign-in for 7+ days
      let status = r.status
      if (!status) {
        if (lastSeen) {
          const lastDate = new Date(lastSeen)
          const diffDays = (Date.now() - lastDate.getTime()) / (1000 * 60 * 60 * 24)
          status = diffDays >= 7 ? 'Inactive' : 'Active'
        } else {
          status = 'Inactive'
        }
      }

      return {
        id: dbId,
        dbIdField: idField,
        dbIdValue: dbId,
        name: r.name || r.full_name || '',
        email: r.email || '',
        phone_number: r.phone_number || '',
        role: r.role || 'User',
        status,
        projects: r.project_count || 0,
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
  form.value = { name: '', email: '', role: 'User', phone_number: '' }
  avatarFile.value = null
  avatarPreview.value = null
  showInviteModal.value = true
}

function openEditModal(user) {
  isEditing.value = true
  editingUser.value = user
  form.value = { name: user.name, email: user.email, role: user.role || 'User', phone_number: user.phone_number || '' }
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

async function uploadAvatar(file, keyPrefix = 'users') {
  if (!file) return null
  try {
    const timestamp = Date.now()
    const filename = `${keyPrefix}/${timestamp}-${file.name}`
    const { data, error: uploadErr } = await supabase.storage.from('avatars').upload(filename, file)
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

async function createUser() {
  try {
    // let the database generate the primary/user id (do not send user_id when FK exists)
    const payload = {
      name: form.value.name,
      email: form.value.email,
      role: form.value.role,
      phone_number: form.value.phone_number,
    }

    // upload avatar file first if provided
    if (avatarFile.value) {
      const publicUrl = await uploadAvatar(avatarFile.value, 'user-avatars')
      if (publicUrl) payload.avatar_url = publicUrl
    }

    const { data, error } = await supabase.from('users').insert(payload).select().single()
    if (error) throw error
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
    const ok = confirm(`Delete user ${user.name || user.email}? This cannot be undone.`)
    if (!ok) return
    const field = user.dbIdField || 'id'
    const value = user.dbIdValue || user.id
    const { error } = await supabase.from('users').delete().eq(field, value)
    if (error) throw error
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
})
function getRoleStyle(role) {
  const map = { 
    Admin: { bg: '#eef2ff', text: '#4f46e5' }, 
    'Creative Lead': { bg: '#f3e8ff', text: '#a855f7' }, 
    Designer: { bg: '#f3f4f6', text: '#4b5563' },
    'Client Reviewer': { bg: '#ffedd5', text: '#ea580c' }
  }
  return map[role] || { bg: '#f3f4f6', text: '#4b5563' }
}

const statsCards = [
  { label: 'Total Users', value: '1,284', icon: 'users', bg: '#eff6ff', color: '#3b82f6' },
  { label: 'Active Now', value: '342', icon: 'active', bg: '#f0fdf4', color: '#22c55e' },
  { label: 'Pending Invite', value: '12', icon: 'invite', bg: '#fff7ed', color: '#f97316' },
  { label: 'Admin Roles', value: '15', icon: 'admin', bg: '#fef2f2', color: '#ef4444' },
]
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
                  <span class="status-dot" :class="user.status.toLowerCase()"></span>
                  {{ user.status }}
                </span>
              </td>
              <td class="time-cell">{{ user.lastActive }}</td>
              <td>
                <div class="action-btns">
                  <button class="action-btn view" title="View">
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
            <button class="nav-btn">&lt;</button>
            <button class="num-btn active">1</button>
            <button class="num-btn">2</button>
            <button class="num-btn">3</button>
            <button class="nav-btn">&gt;</button>
          </div>
        </div>
      </div>

      <!-- Add / Edit Modal -->
      <div v-if="showInviteModal" class="modal-backdrop">
        <div class="modal">
          <h3>{{ isEditing ? 'Edit User' : 'Add User' }}</h3>
          <div class="modal-body">
            <label>Name</label>
            <input v-model="form.name" type="text" />
            <label>Email</label>
            <input v-model="form.email" type="email" />
            <label>Phone</label>
            <input v-model="form.phone_number" type="text" />
            <label>Role</label>
            <select v-model="form.role">
              <option>Admin</option>
              <option>Creative Lead</option>
              <option>Designer</option>
              <option>Client Reviewer</option>
              <option>User</option>
            </select>
            <label>Avatar</label>
            <div style="display:flex;align-items:center;gap:8px;margin-top:6px">
              <div v-if="avatarPreview" style="width:48px;height:48px;border-radius:8px;overflow:hidden">
                <img :src="avatarPreview" alt="preview" style="width:100%;height:100%;object-fit:cover" />
              </div>
              <input type="file" accept="image/*" @change="handleAvatarChange" />
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn" @click="showInviteModal = false">Cancel</button>
            <button class="btn primary" @click="isEditing ? updateUser() : createUser()">{{ isEditing ? 'Save' : 'Create' }}</button>
          </div>
        </div>
      </div>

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
              <span class="arrow">&gt;</span>
            </div>
            <div class="action-item">
              <span class="item-title">Security Audit</span>
              <span class="arrow">&gt;</span>
            </div>
            <div class="action-item">
              <span class="item-title">Export Data</span>
              <span class="arrow">&gt;</span>
            </div>
          </div>
          <p class="audit-meta">Last audit completed 4 hours ago.</p>
        </div>
      </div>
    </div>
  </DashboardLayout>
</template>

<style scoped>
.page { max-width: 1200px; font-family: system-ui, -apple-system, sans-serif; background-color: #fafafa; padding: 20px; }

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
}
</style>