<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { supabase } from '../lib/supabase'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()

const pendingCount = ref(0)
let assetChannel = null

async function fetchCounts() {
  if (!authStore.user?.id) return
  try {
    const { data: projs } = await supabase
      .from('projects')
      .select('project_id')
      .eq('creative_lead_id', authStore.user.id)

    if (projs && projs.length > 0) {
      const pIds = projs.map(p => p.project_id)
      const { count } = await supabase
        .from('assets')
        .select('asset_id', { count: 'exact', head: true })
        .in('project_id', pIds)
        .in('status', ['Pending', 'Draft'])

      pendingCount.value = count || 0
    } else {
      pendingCount.value = 0
    }
  } catch (err) {
    console.warn('CreativeLead badge error', err)
  }
}

onMounted(() => {
  fetchCounts()
  assetChannel = supabase
    .channel('lead-sidebar-assets-badge')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'assets' }, () => {
      fetchCounts()
    })
    .subscribe()
})

onBeforeUnmount(() => {
  if (assetChannel) supabase.removeChannel(assetChannel)
})

const mainNavItems = [
  {
    label: 'Dashboard',
    icon: 'dashboard',
    route: '/creativelead/dashboard',
  },
  {
    label: 'Designers & Workload',
    icon: 'users',
    route: '/creativelead/designers',
  },
  {
    label: 'Project Management',
    icon: 'projects',
    route: '/creativelead/projects',
  },
  {
    label: 'Creative Assets',
    icon: 'assets',
    route: '/creativelead/assets',
  },
  {
    label: 'Personal Notes',
    icon: 'notes',
    route: '/creativelead/notes',
  },
]

const footerNavItems = [
  {
    label: 'Settings',
    icon: 'settings',
    route: '/creativelead/settings',
  }
]

function getIconSvg(name) {
  const icons = {
    dashboard: '<rect x="3" y="3" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="2" fill="none"/><rect x="14" y="3" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="2" fill="none"/><rect x="14" y="14" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="2" fill="none"/><rect x="3" y="14" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="2" fill="none"/>',
    users: '<path d="M17 21V19C17 17.9 16.1 17 15 17H5C3.9 17 3 17.9 3 19V21" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/><circle cx="9" cy="7" r="4" stroke="currentColor" stroke-width="2" fill="none"/><path d="M23 21V19C23 17.9 22.1 17 21 17" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/><circle cx="19" cy="5" r="3" stroke="currentColor" stroke-width="2" fill="none"/>',
    roles: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" stroke="currentColor" stroke-width="2" fill="none"/><circle cx="9" cy="7" r="4" stroke="currentColor" stroke-width="2" fill="none"/><path d="M22 21v-2a4 4 0 0 0-3-3.87" stroke="currentColor" stroke-width="2" fill="none"/><path d="M16 3.13a4 4 0 0 1 0 7.75" stroke="currentColor" stroke-width="2" fill="none"/>',
    projects: '<path d="M22 19C22 20.1 21.1 21 20 21H4C2.9 21 2 20.1 2 19V5C2 3.9 2.9 3 4 3H9L11 5H20C21.1 5 22 5.9 22 7V19Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
    assets: '<circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="2" fill="none"/><path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z" stroke="currentColor" stroke-width="2" fill="none"/>',
    notes: '<rect x="3" y="3" width="18" height="18" rx="2" stroke="currentColor" stroke-width="2" fill="none"/><line x1="7" y1="8" x2="17" y2="8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="7" y1="12" x2="17" y2="12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="7" y1="16" x2="13" y2="16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    approval: '<path d="M9 11l3 3L22 4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/>',
    audit: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" stroke="currentColor" stroke-width="2" fill="none"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8" stroke="currentColor" stroke-width="2" fill="none"/>',
    settings: '<circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="2" fill="none"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" stroke="currentColor" stroke-width="2" fill="none"/>',
  }
  return icons[name] || ''
}

async function handleLogout() {
  await authStore.logout()
  router.push('/login')
}
</script>

<template>
  <aside class="sidebar">
    <div class="sidebar-header">
      <router-link to="/" class="sidebar-logo">
        <span class="brand-title">AssetFlow</span>
        <span class="brand-subtitle">Enterprise Creative</span>
      </router-link>
    </div>

    <nav class="sidebar-nav">
      <router-link
        v-for="item in mainNavItems"
        :key="item.label"
        :to="item.route"
        class="nav-item"
        :class="{ active: route.path.startsWith(item.route) }"
      >
        <span class="nav-icon" v-html="getIconSvg(item.icon)"></span>
        <span class="nav-label">{{ item.label }}</span>
        <span v-if="item.label === 'Creative Assets' && pendingCount > 0" class="nav-badge" title="Pending reviews">{{ pendingCount }}</span>
      </router-link>
    </nav>

    <div class="sidebar-footer">
      <router-link
        v-for="item in footerNavItems"
        :key="item.label"
        :to="item.route"
        class="nav-item"
        :class="{ active: route.path.startsWith(item.route) }"
      >
        <span class="nav-icon" v-html="getIconSvg(item.icon)"></span>
        <span class="nav-label">{{ item.label }}</span>
      </router-link>

      <button class="logout-btn" @click="handleLogout">
        <span class="nav-icon">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>
          </svg>
        </span>
        <span class="nav-label">Logout</span>
      </button>
    </div>
  </aside>
</template>

<style scoped>
.sidebar {
  width: 250px;
  min-width: 250px;
  height: 100vh;
  background: #fdfdfd;
  color: #5c6470;
  display: flex;
  flex-direction: column;
  position: sticky;
  top: 0;
  border-right: 1px solid #f0f1f3;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif; 
}

.sidebar-header {
  padding: 32px 24px 24px;
}

.sidebar-logo {
  display: flex;
  flex-direction: column;
  text-decoration: none;
}

.brand-title {
  font-size: 21px;
  font-weight: 700;
  color: #0152cc;
  letter-spacing: -0.5px;
}

.brand-subtitle {
  font-size: 11px;
  font-weight: 500;
  color: #a0a5b0;
  margin-top: 2px;
}

.sidebar-nav {
  flex: 1;
  padding: 8px 0;
  display: flex;
  flex-direction: column;
}

.sidebar-footer {
  padding: 16px 0 24px;
  border-top: 1px solid #f4f5f7;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 24px;
  color: #5c6470;
  text-decoration: none;
  font-size: 13px;
  font-weight: 600;
  position: relative;
  transition: color 0.15s ease, background-color 0.15s ease;
}

.nav-item:hover {
  color: #0152cc;
  background-color: #f5f7fa;
}

.nav-item.active {
  color: #0152cc;
  background-color: #f0f4fc;
}

.nav-item.active::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 3px;
  background-color: #0152cc;
}

.nav-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  color: inherit;
  flex-shrink: 0;
}

.logout-btn {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 24px;
  background: transparent;
  border: none;
  color: #e14343;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
  font-family: inherit;
  transition: background-color 0.15s ease;
}

.logout-btn:hover {
  background-color: #fff1f1;
}

.nav-badge {
  margin-left: auto;
  font-size: 11px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 999px;
  background-color: #0152cc;
  color: #ffffff;
  min-width: 18px;
  text-align: center;
  line-height: 1.2;
}
</style>