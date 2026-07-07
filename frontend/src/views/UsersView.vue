<script setup>
import { computed, onMounted, ref } from 'vue'
import { supabase } from '../lib/supabase'

const users = ref([])
const loading = ref(false)
const searchQuery = ref('')
const errorMessage = ref('')

const filteredUsers = computed(() => {
  const query = searchQuery.value.trim().toLowerCase()
  if (!query) return users.value

  return users.value.filter(user => {
    return [user.name, user.email, user.role]
      .filter(Boolean)
      .some(value => String(value).toLowerCase().includes(query))
  })
})

async function fetchUsers() {
  loading.value = true
  errorMessage.value = ''
  try {
    const { data, error } = await supabase
      .from('users')
      .select('user_id, name, email, phone_number, role, active, avatar_url, created_at, last_sign_in_at, updated_at')
      .order('created_at', { ascending: true })

    if (error) throw error

    users.value = (data || []).map(user => ({
      id: user.user_id,
      name: user.name || user.email?.split('@')[0] || 'User',
      email: user.email || '',
      phone_number: user.phone_number || '',
      role: user.role || 'User',
      active: user.active !== false,
      avatar_url: user.avatar_url || null,
      lastSeen: user.last_sign_in_at || user.updated_at || user.created_at || null,
    }))
  } catch (error) {
    console.error('fetchUsers error', error)
    errorMessage.value = error?.message || 'Unable to load users from Supabase.'
  } finally {
    loading.value = false
  }
}

function getInitials(name) {
  if (!name) return ''
  return name.split(' ').map(part => part[0]).slice(0, 2).join('').toUpperCase()
}

function formatLastSeen(value) {
  if (!value) return 'Never'
  const date = new Date(value)
  const diffDays = Math.floor((Date.now() - date.getTime()) / (1000 * 60 * 60 * 24))
  if (diffDays <= 0) return 'Today'
  if (diffDays === 1) return '1 day ago'
  if (diffDays < 7) return `${diffDays} days ago`
  return date.toLocaleDateString()
}

onMounted(fetchUsers)
</script>

<template>
  <div class="users-page">
    <section class="users-hero">
      <div>
        <p class="eyebrow">Supabase Users</p>
        <h1>People stored in your public.users table</h1>
        <p class="subtitle">This page reads the linked profile rows from Supabase and shows who is active in the system.</p>
      </div>
      <div class="hero-metric">
        <span class="metric-number">{{ filteredUsers.length }}</span>
        <span class="metric-label">Visible users</span>
      </div>
    </section>

    <section class="users-panel">
      <div class="panel-toolbar">
        <input v-model="searchQuery" class="search-input" type="text" placeholder="Search users, emails, or roles" />
        <span class="panel-meta" v-if="!loading">{{ users.length }} total</span>
        <span class="panel-meta" v-else>Loading...</span>
      </div>

      <div v-if="errorMessage" class="error-state">{{ errorMessage }}</div>

      <div v-if="loading" class="empty-state">Loading users from Supabase...</div>
      <div v-else-if="!errorMessage && filteredUsers.length === 0" class="empty-state">No users found.</div>

      <div v-else class="users-grid">
        <article v-for="user in filteredUsers" :key="user.id" class="user-card">
          <div class="user-card-top">
            <div class="avatar">
              <img v-if="user.avatar_url" :src="user.avatar_url" alt="avatar" />
              <span v-else>{{ getInitials(user.name) }}</span>
            </div>
            <div>
              <h3>{{ user.name }}</h3>
              <p>{{ user.email }}</p>
            </div>
          </div>

          <div class="user-card-body">
            <div>
              <span class="label">Role</span>
              <strong>{{ user.role }}</strong>
            </div>
            <div>
              <span class="label">Status</span>
              <strong :class="user.active ? 'active' : 'inactive'">{{ user.active ? 'Active' : 'Inactive' }}</strong>
            </div>
            <div>
              <span class="label">Last seen</span>
              <strong>{{ formatLastSeen(user.lastSeen) }}</strong>
            </div>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped>
.users-page {
  max-width: 1200px;
  margin: 0 auto;
  padding: 32px 24px 64px;
}

.users-hero {
  display: flex;
  justify-content: space-between;
  gap: 24px;
  align-items: end;
  margin-bottom: 24px;
}

.eyebrow {
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.18em;
  color: #6366f1;
  font-weight: 700;
  margin-bottom: 10px;
}

.users-hero h1 {
  font-size: 34px;
  line-height: 1.1;
  color: #111827;
  margin-bottom: 10px;
}

.subtitle {
  max-width: 720px;
  color: #6b7280;
  font-size: 15px;
  line-height: 1.7;
}

.hero-metric {
  min-width: 170px;
  padding: 18px 20px;
  border-radius: 20px;
  background: linear-gradient(135deg, #eef2ff 0%, #f5f3ff 100%);
  border: 1px solid #e0e7ff;
  text-align: center;
}

.metric-number {
  display: block;
  font-size: 30px;
  font-weight: 800;
  color: #4338ca;
}

.metric-label {
  font-size: 13px;
  color: #6b7280;
}

.users-panel {
  background: white;
  border: 1px solid #e5e7eb;
  border-radius: 24px;
  padding: 20px;
  box-shadow: 0 18px 50px rgba(15, 23, 42, 0.06);
}

.panel-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  margin-bottom: 20px;
}

.search-input {
  width: 100%;
  max-width: 420px;
  padding: 12px 14px;
  border-radius: 14px;
  border: 1px solid #e5e7eb;
  outline: none;
  font-size: 14px;
  background: #f9fafb;
}

.search-input:focus {
  border-color: #6366f1;
  background: white;
  box-shadow: 0 0 0 4px rgba(99, 102, 241, 0.08);
}

.panel-meta {
  font-size: 13px;
  color: #6b7280;
  white-space: nowrap;
}

.empty-state {
  padding: 40px 16px;
  text-align: center;
  color: #6b7280;
}

.error-state {
  margin-bottom: 16px;
  padding: 14px 16px;
  border-radius: 14px;
  background: #fef2f2;
  border: 1px solid #fecaca;
  color: #b91c1c;
  font-size: 14px;
  line-height: 1.5;
}

.users-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.user-card {
  border: 1px solid #eef2f7;
  border-radius: 20px;
  padding: 18px;
  background: linear-gradient(180deg, #ffffff 0%, #fbfbff 100%);
}

.user-card-top {
  display: flex;
  gap: 14px;
  align-items: center;
  margin-bottom: 16px;
}

.avatar {
  width: 52px;
  height: 52px;
  border-radius: 16px;
  background: #eef2ff;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  color: #4338ca;
  font-weight: 800;
}

.avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.user-card-top h3 {
  font-size: 16px;
  color: #111827;
  margin-bottom: 4px;
}

.user-card-top p {
  font-size: 13px;
  color: #6b7280;
  word-break: break-word;
}

.user-card-body {
  display: grid;
  gap: 12px;
}

.label {
  display: block;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.12em;
  color: #9ca3af;
  margin-bottom: 4px;
}

.user-card-body strong {
  color: #111827;
  font-size: 14px;
}

.user-card-body strong.active {
  color: #16a34a;
}

.user-card-body strong.inactive {
  color: #9ca3af;
}

@media (max-width: 1024px) {
  .users-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .users-hero {
    align-items: start;
    flex-direction: column;
  }
}

@media (max-width: 640px) {
  .users-page {
    padding: 24px 16px 48px;
  }

  .users-grid {
    grid-template-columns: 1fr;
  }

  .panel-toolbar {
    flex-direction: column;
    align-items: stretch;
  }

  .search-input {
    max-width: none;
  }
}
</style>