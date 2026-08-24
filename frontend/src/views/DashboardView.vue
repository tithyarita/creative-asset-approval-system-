<script setup>
import { ref, computed, onMounted } from 'vue'
import DashboardLayout from '../components/DashboardLayout.vue'
import StatsWidget from '../components/dashboard/StatsWidget.vue'
import TasksWidget from '../components/dashboard/TasksWidget.vue'
import ApprovalsWidget from '../components/dashboard/ApprovalsWidget.vue'
import AvailabilityWidget from '../components/dashboard/AvailabilityWidget.vue'
import ProjectsWidget from '../components/dashboard/ProjectsWidget.vue'
import ActivityWidget from '../components/dashboard/ActivityWidget.vue'

import { supabase } from '../lib/supabase'
import { useAuthStore } from '../stores/auth'

const authStore = useAuthStore()
const userProfile = ref(null)
const loading = ref(true)

async function fetchUserProfile() {
  if (!authStore.user?.id) return
  loading.value = true
  try {
    const { data, error } = await supabase
      .from('users')
      .select('name, role')
      .eq('user_id', authStore.user.id)
      .single()

    if (error) throw error
    userProfile.value = data
  } catch (err) {
    console.error('Error loading dashboard profile:', err)
  } finally {
    loading.value = false
  }
}

const userName = computed(() => userProfile.value?.name || authStore.user?.email?.split('@')[0] || 'User')
const userRole = computed(() => userProfile.value?.role || 'Designer')
const showSidebar = computed(() => ['Admin', 'Creative Lead'].includes(userRole.value))

onMounted(() => {
  fetchUserProfile()
})
</script>

<template>
  <DashboardLayout>
    <div class="dashboard-wrapper">
      <div v-if="loading" class="dashboard-loading-overlay">
        <div class="spinner"></div>
        <p>Aligning workspace...</p>
      </div>

      <template v-else>
        <!-- Header -->
        <header class="dashboard-header">
          <div class="header-titles">
            <span class="role-badge">{{ userRole }} Dashboard</span>
            <h1 class="main-title">Welcome back, {{ userName }}</h1>
            <p class="subtitle">Here is the latest overview of creative operations and assets.</p>
          </div>
          <div class="header-actions">
            <!-- Global Keyboard Shortcut Hint -->
            <div class="kbd-hint">
              <span>Press</span>
              <kbd>Ctrl</kbd> + <kbd>K</kbd>
              <span>for quick search & actions</span>
            </div>
          </div>
        </header>

        <!-- Stats Metric Grid (Only for Admin & Creative Lead) -->
        <StatsWidget v-if="userRole === 'Admin' || userRole === 'Creative Lead'" />

        <!-- Split Grid Workspace Layout -->
        <div class="workspace-layout" :class="{ 'full-width-layout': !showSidebar }">
          <!-- Left Column (Primary Tasks & Content) -->
          <div class="main-column">
            <!-- Designer Tasks Checklist -->
            <TasksWidget v-if="userRole === 'Designer'" />

            <!-- Approvals Review Panel -->
            <ApprovalsWidget v-if="userRole !== 'Designer'" />

            <!-- Projects Overview -->
            <ProjectsWidget class="margin-top" />
          </div>

          <!-- Right Column (Sidebar Activity / Details) -->
          <div v-if="showSidebar" class="side-column">
            <!-- Designer Workload Availability Chart (Leads & Admins only) -->
            <AvailabilityWidget v-if="userRole === 'Admin' || userRole === 'Creative Lead'" class="margin-bottom" />

            <!-- Recent activity logs -->
            <ActivityWidget />
          </div>
        </div>
      </template>
    </div>
  </DashboardLayout>
</template>

<style scoped>
.dashboard-wrapper {
  padding: 32px 40px;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  color: #1e293b;
}

.dashboard-loading-overlay {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 60vh;
  gap: 16px;
  color: #64748b;
  font-size: 14px;
  font-weight: 600;
}

.spinner {
  width: 40px;
  height: 40px;
  border: 3px solid rgba(1, 82, 204, 0.1);
  border-radius: 50%;
  border-top-color: #0152cc;
  animation: spin 1s ease-in-out infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.dashboard-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 28px;
}

.role-badge {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  color: #0152cc;
  background: #eff6ff;
  padding: 4px 10px;
  border-radius: 99px;
  display: inline-block;
  margin-bottom: 8px;
}

.main-title {
  font-size: 26px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.5px;
}

.subtitle {
  font-size: 13px;
  color: #64748b;
  margin: 4px 0 0;
}

.kbd-hint {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: #64748b;
  background: #fff;
  border: 1px solid #e2e8f0;
  padding: 6px 12px;
  border-radius: 8px;
}

.kbd-hint kbd {
  padding: 2px 5px;
  background: #f1f5f9;
  border: 1px solid #cbd5e1;
  border-radius: 4px;
  font-family: monospace;
  font-weight: 700;
  font-size: 10px;
}

/* Split Column Grid */
.workspace-layout {
  display: grid;
  grid-template-columns: 1.6fr 1fr;
  gap: 24px;
  align-items: start;
}

.workspace-layout.full-width-layout {
  grid-template-columns: 1fr;
}

.main-column {
  display: flex;
  flex-direction: column;
}

.side-column {
  display: flex;
  flex-direction: column;
}

.margin-top {
  margin-top: 24px;
}

.margin-bottom {
  margin-bottom: 24px;
}

/* Responsive constraints */
@media (max-width: 1024px) {
  .workspace-layout {
    grid-template-columns: 1fr;
  }
  .dashboard-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
  }
}

:deep(.dark) .main-title {
  color: #f1f5f9;
}

:deep(.dark) .kbd-hint {
  background: #1e293b;
  border-color: #334155;
  color: #cbd5e1;
}

:deep(.dark) .kbd-hint kbd {
  background: #334155;
  border-color: #475569;
}
</style>
