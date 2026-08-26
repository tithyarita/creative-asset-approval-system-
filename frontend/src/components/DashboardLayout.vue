<script setup>
import { useRoute } from 'vue-router'
import SidebarNav from './SidebarNav.vue'
import CreativeLeadSidebarNav from './CreativeLeadSidebarNav.vue'
import ServiceSidebarNav from './ServiceSidebarNav.vue'
import DesignerSidebarNav from './DesignerSidebarNav.vue'
import TopNav from './TopNav.vue'
import CommandBar from './CommandBar.vue'
import GlobalScratchpadDrawer from './common/GlobalScratchpadDrawer.vue'

const route = useRoute()
const isDesignerRoute = route.path.toLowerCase().startsWith('/designer')
const isCreativeLeadRoute = route.path.toLowerCase().startsWith('/creativelead')
const isServiceRoute = route.path.toLowerCase().startsWith('/service')
</script>

<template>
  <div class="dashboard-layout">
    <DesignerSidebarNav v-if="isDesignerRoute" />
    <CreativeLeadSidebarNav v-else-if="isCreativeLeadRoute" />
    <ServiceSidebarNav v-else-if="isServiceRoute" />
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
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}

.dashboard-content {
  padding: 0;
}
</style>