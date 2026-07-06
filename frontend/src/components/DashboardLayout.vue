<script setup>
import SidebarNav from './SidebarNav.vue'
</script>

<template>
  <div class="dashboard-layout">
    <SidebarNav />
    <main class="dashboard-main">
      <slot />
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
  padding: 32px;
}
</style>