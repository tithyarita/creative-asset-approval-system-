<script setup>
import { useRoute } from 'vue-router'
import SidebarNav from './SidebarNav.vue'
import CreativeLeadSidebarNav from './CreativeLeadSidebarNav.vue'
import ServiceSidebarNav from './ServiceSidebarNav.vue'
import TopNav from './TopNav.vue'

const route = useRoute()
const isCreativeLeadRoute = route.path.toLowerCase().startsWith('/creativelead')
const isServiceRoute = route.path.toLowerCase().startsWith('/service')
</script>

<template>
  <div class="dashboard-layout">
    <CreativeLeadSidebarNav v-if="isCreativeLeadRoute" />
    <ServiceSidebarNav v-else-if="isServiceRoute" />
    <SidebarNav v-else />
    <main class="dashboard-main">
      <TopNav />
      <div class="dashboard-content">
        <slot />
      </div>
    </main>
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
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}

.dashboard-content {
  padding: 32px;
}
</style>