<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import SidebarNav from './SidebarNav.vue'
import CreativeLeadSidebarNav from './CreativeLeadSidebarNav.vue'
import ServiceSidebarNav from './ServiceSidebarNav.vue'
import DesignerSidebarNav from './DesignerSidebarNav.vue'
import TopNav from './TopNav.vue'
import CommandBar from './CommandBar.vue'
import GlobalScratchpadDrawer from './common/GlobalScratchpadDrawer.vue'

const route = useRoute()
const authStore = useAuthStore()

const currentRole = computed(() => {
  const path = route.path.toLowerCase()
  if (path.startsWith('/designer')) return 'Designer'
  if (path.startsWith('/creativelead')) return 'Creative Lead'
  if (path.startsWith('/service')) return 'Account Service'
  if (path.startsWith('/admin')) return 'Admin'

  // Fallback for shared routes (/profile, /notifications, /notes) based on authenticated user's role
  const role = authStore.userRole || authStore.user?.user_metadata?.role
  if (role === 'Designer') return 'Designer'
  if (role === 'Creative Lead') return 'Creative Lead'
  if (role === 'Account Service' || role === 'Service') return 'Account Service'
  return 'Admin'
})
</script>

<template>
  <div class="dashboard-layout">
    <DesignerSidebarNav v-if="currentRole === 'Designer'" />
    <CreativeLeadSidebarNav v-else-if="currentRole === 'Creative Lead'" />
    <ServiceSidebarNav v-else-if="currentRole === 'Account Service'" />
    <SidebarNav v-else />
    <main class="dashboard-main">
      <TopNav />
      <div class="dashboard-content">
        <slot />
      </div>
    </main>
    <CommandBar />
    <GlobalScratchpadDrawer />
  </div>
</template>

<style scoped>
.dashboard-layout {
  display: flex;
  min-height: 100vh;
  background: #f9fafb;
}

.dashboard-main {
  flex: 1;
  min-width: 0;
  width: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  display: flex;
  flex-direction: column;
}

.dashboard-content {
  padding: 0;
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
}
</style>