<script setup>
import { ref, onMounted } from 'vue'
import { supabase } from '../../lib/supabase'

const designers = ref([])
const loading = ref(false)
const freeCount = ref(0)
const totalCount = ref(0)

async function fetchTeamAvailability() {
  loading.value = true
  try {
    // 1. Fetch active designers
    const { data: designerList, error: dError } = await supabase
      .from('users')
      .select('user_id, name, avatar_url')
      .eq('role', 'Designer')
      .eq('active', true)

    if (dError) throw dError

    totalCount.value = designerList?.length || 0

    if (totalCount.value === 0) {
      designers.value = []
      freeCount.value = 0
      return
    }

    // 2. Fetch task assignments for these designers
    const designerIds = designerList.map(d => d.user_id)
    const { data: assignments, error: aError } = await supabase
      .from('task_assignments')
      .select('designer_id, project_tasks(status)')
      .in('designer_id', designerIds)

    if (aError) throw aError

    // Group task assignments by designer and count active (non-completed) tasks
    const activeTasksCountMap = {}
    designerIds.forEach(id => {
      activeTasksCountMap[id] = 0
    })

    if (assignments) {
      assignments.forEach(a => {
        const taskStatus = a.project_tasks?.status
        if (taskStatus && taskStatus !== 'Completed') {
          activeTasksCountMap[a.designer_id]++
        }
      })
    }

    // Map designer statuses
    let free = 0
    designers.value = designerList.map(d => {
      const activeTasks = activeTasksCountMap[d.user_id] || 0
      const isAvailable = activeTasks === 0
      if (isAvailable) free++
      return {
        id: d.user_id,
        name: d.name,
        avatar_url: d.avatar_url,
        activeTasks,
        isAvailable,
        initials: d.name.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase(),
      }
    })
    freeCount.value = free

  } catch (err) {
    console.error('Error fetching team availability:', err)
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  fetchTeamAvailability()
})
</script>

<template>
  <div class="content-card availability-widget">
    <div class="card-header-inline">
      <div>
        <h3 class="card-title-text">Team Availability</h3>
        <p class="card-subtitle-text">Real-time workload and allocation stats.</p>
      </div>
      <div class="availability-ratio" v-if="totalCount > 0">
        <span class="ratio-numbers">{{ freeCount }}/{{ totalCount }}</span>
        <span class="ratio-label">Free Now</span>
      </div>
    </div>

    <div v-if="loading" class="widget-loading">Loading team status...</div>

    <div v-else-if="totalCount === 0" class="empty-state">
      <svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M17 21V19C17 17.9 16.1 17 15 17H5C3.9 17 3 17.9 3 19V21"/><circle cx="9" cy="7" r="4"/></svg>
      <p>No active designers registered in the system.</p>
    </div>

    <div v-else class="designers-list">
      <div v-for="d in designers" :key="d.id" class="designer-status-row">
        <div class="designer-profile">
          <div class="designer-avatar-wrap">
            <img v-if="d.avatar_url" :src="d.avatar_url" class="avatar" alt="avatar" />
            <div v-else class="avatar-fallback">{{ d.initials }}</div>
            <span class="availability-indicator" :class="{ available: d.isAvailable }"></span>
          </div>
          <div class="designer-details">
            <span class="designer-name">{{ d.name }}</span>
            <span class="designer-role">Designer</span>
          </div>
        </div>
        
        <div class="workload-info">
          <span class="workload-tasks" :class="{ busy: d.activeTasks > 0 }">
            {{ d.activeTasks === 0 ? 'Available' : `${d.activeTasks} Active Tasks` }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.availability-widget {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  padding: 24px;
}

.card-header-inline {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 20px;
}

.card-title-text {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}

.card-subtitle-text {
  font-size: 11px;
  color: #64748b;
  margin: 2px 0 0;
}

.availability-ratio {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}

.ratio-numbers {
  font-size: 16px;
  font-weight: 700;
  color: #111827;
}

.ratio-label {
  font-size: 10px;
  font-weight: 600;
  color: #16a34a;
}

.widget-loading {
  font-size: 13px;
  color: #64748b;
  padding: 20px 0;
  text-align: center;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px 20px;
  color: #94a3b8;
  gap: 12px;
  font-size: 13px;
}

.designers-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.designer-status-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 14px;
  border: 1px solid #f8fafc;
  border-radius: 8px;
  background: #fafbfc;
}

.designer-profile {
  display: flex;
  align-items: center;
  gap: 12px;
}

.designer-avatar-wrap {
  position: relative;
  width: 36px;
  height: 36px;
}

.avatar {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  object-fit: cover;
}

.avatar-fallback {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: #f1f5f9;
  color: #475569;
  font-size: 12px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
}

.availability-indicator {
  position: absolute;
  bottom: 0;
  right: 0;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #e2e8f0;
  border: 2px solid #fff;
}

.availability-indicator.available {
  background: #22c55e;
}

.designer-details {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.designer-name {
  font-size: 13px;
  font-weight: 600;
  color: #1e293b;
}

.designer-role {
  font-size: 10px;
  color: #64748b;
}

.workload-info {
  font-size: 11px;
}

.workload-tasks {
  font-weight: 700;
  color: #16a34a;
}

.workload-tasks.busy {
  color: #d97706;
}

:deep(.dark) .availability-widget {
  background: #1e293b;
  border-color: #334155;
}

:deep(.dark) .card-title-text {
  color: #f1f5f9;
}

:deep(.dark) .ratio-numbers {
  color: #f1f5f9;
}

:deep(.dark) .designer-status-row {
  background: #1e293b;
  border-color: #334155;
}

:deep(.dark) .designer-name {
  color: #cbd5e1;
}

:deep(.dark) .avatar-fallback {
  background: #334155;
  color: #cbd5e1;
}
</style>
