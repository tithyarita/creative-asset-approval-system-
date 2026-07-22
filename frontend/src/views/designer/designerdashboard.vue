<script setup>
import { ref, computed, onMounted } from 'vue'
import DesignerSidebarNav from '../../components/DesignerSidebarNav.vue'
import TopNav from '../../components/TopNav.vue'
import { supabase } from '../../lib/supabase.js'
import { useAuthStore } from '../../stores/auth'

const authStore = useAuthStore()

const projects = ref([])
const pendingAssets = ref([])
const recentActivity = ref([])
const loading = ref(true)

const metrics = computed(() => [
  { title: 'Assigned Projects', value: projects.value.length.toString(), change: '', isPositive: true, icon: 'projects' },
  { title: 'Pending Tasks', value: pendingTasksCount.value.toString(), change: '', isPositive: false, icon: 'pending' },
  { title: 'Assets Uploaded', value: totalAssetsCount.value.toString(), change: '', isPositive: true, icon: 'approved' },
  { title: 'Comments', value: commentsCount.value.toString(), change: '', isPositive: true, icon: 'comments' },
])

const pendingTasksCount = computed(() => {
  let count = 0
  for (const p of projects.value) {
    if (p.tasks) {
      count += p.tasks.filter(t => t.status === 'Pending' || t.status === 'In Progress').length
    }
  }
  return count
})

const totalAssetsCount = computed(() => {
  let count = 0
  for (const p of projects.value) {
    count += (p.assetsCount || 0)
  }
  return count
})

const commentsCount = ref(0)

async function fetchData() {
  loading.value = true
  try {
    const userId = authStore.user?.id
    if (!userId) return

    // Get project IDs where designer is assigned
    let projectIds = []
    const { data: assignedTasks, error: assignError } = await supabase
      .from('task_assignments')
      .select('project_tasks!task_assignments_task_id_fkey(project_id)')
      .eq('designer_id', userId)
    if (!assignError) {
      projectIds = [...new Set((assignedTasks || [])
        .map(a => a.project_tasks?.project_id)
        .filter(Boolean))]
    }

    if (projectIds.length === 0) {
      loading.value = false
      return
    }

    // Fetch projects
    const { data: projectsData } = await supabase
      .from('projects')
      .select('*')
      .in('project_id', projectIds)
      .order('created_at', { ascending: false })

    // Fetch tasks with due dates for these projects
    const { data: tasksData } = await supabase
      .from('project_tasks')
      .select('*, task_assignments!inner(*)')
      .in('project_id', projectIds)
      .eq('task_assignments.designer_id', userId)

    // Fetch earliest due date from all project_tasks for these projects
    const { data: allTasks } = await supabase
      .from('project_tasks')
      .select('project_id, due_date')
      .in('project_id', projectIds)
      .not('due_date', 'is', null)

    // Build due date map
    const dueDateMap = {}
    if (allTasks) {
      for (const task of allTasks) {
        const pid = task.project_id
        if (!dueDateMap[pid] || task.due_date < dueDateMap[pid]) {
          dueDateMap[pid] = task.due_date
        }
      }
    }

    // Fetch asset counts per project
    const { data: assetsData } = await supabase
      .from('assets')
      .select('project_id, asset_id')
      .in('project_id', projectIds)

    const assetCountMap = {}
    if (assetsData) {
      for (const a of assetsData) {
        assetCountMap[a.project_id] = (assetCountMap[a.project_id] || 0) + 1
      }
    }

    // Fetch comments count
    const { data: commentsData } = await supabase
      .from('comments')
      .select('comment_id')
      .in('project_id', projectIds)
    commentsCount.value = commentsData?.length || 0

    // Build projects with tasks
    const tasksByProject = {}
    if (tasksData) {
      for (const task of tasksData) {
        if (!tasksByProject[task.project_id]) tasksByProject[task.project_id] = []
        tasksByProject[task.project_id].push(task)
      }
    }

    projects.value = (projectsData || []).map(p => {
      const pid = p.project_id
      const earliestTaskDue = dueDateMap[pid]
      return {
        id: pid,
        name: p.project_name || '',
        client: p.client_name || '',
        status: p.status || 'Planning',
        dueDate: earliestTaskDue ? formatDate(earliestTaskDue) : (p.end_date ? formatDate(p.end_date) : 'No Due Date'),
        tasks: tasksByProject[pid] || [],
        assetsCount: assetCountMap[pid] || 0,
      }
    })

    // Build pending assets list
    const pendingList = []
    if (assetsData) {
      const { data: assets } = await supabase
        .from('assets')
        .select('*, users!assets_uploaded_by_fkey(name), projects!inner(project_name)')
        .in('project_id', projectIds)
        .in('status', ['Pending', 'Revision'])
        .order('created_at', { ascending: false })
        .limit(5)
      
      if (assets) {
        for (const a of assets) {
          pendingList.push({
            name: a.asset_name,
            project: a.projects?.project_name || 'Unknown',
            owner: a.users?.name || 'Unknown',
            size: a.file_size ? formatFileSize(a.file_size) : 'N/A',
            submitted: timeAgo(a.created_at),
            status: a.status,
          })
        }
      }
    }
    pendingAssets.value = pendingList

    // Build recent activity
    const activity = []
    const { data: recentComments } = await supabase
      .from('comments')
      .select('*, users!comments_comment_by_fkey(name), projects(project_name)')
      .in('project_id', projectIds)
      .order('created_at', { ascending: false })
      .limit(5)

    if (recentComments) {
      for (const c of recentComments) {
        activity.push({
          title: `Comment by ${c.users?.name || 'Unknown'}`,
          detail: `${c.projects?.project_name || 'Project'} • ${timeAgo(c.created_at)}`,
        })
      }
    }
    recentActivity.value = activity

  } catch (err) {
    console.error('fetchData error', err)
  } finally {
    loading.value = false
  }
}

function formatDate(dateStr) {
  if (!dateStr) return 'No Due Date'
  const d = new Date(dateStr)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function formatFileSize(bytes) {
  if (!bytes) return 'N/A'
  const sizes = ['Bytes', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(1024))
  return (bytes / Math.pow(1024, i)).toFixed(1) + ' ' + sizes[i]
}

function getStatusClass(status) {
  const map = {
    'Pending': 'pending',
    'In Progress': 'progress',
    'Completed': 'completed',
  }
  return map[status] || 'pending'
}

function timeAgo(dateStr) {
  if (!dateStr) return ''
  const now = new Date()
  const date = new Date(dateStr)
  const seconds = Math.floor((now - date) / 1000)
  
  if (seconds < 60) return 'just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.floor(hours / 24)
  return `${days} d ago`
}

onMounted(() => {
  fetchData()
})
</script>

<template>
  <div class="dashboard-layout">
    <DesignerSidebarNav />
    <main class="dashboard-main">
      <TopNav />
      <div class="dashboard-content">
        <div class="dashboard-container">
          <div class="dashboard-header">
            <div>
              <h1 class="main-title">Designer Dashboard</h1>
              <p class="sub-title">Overview of your assigned projects and tasks.</p>
            </div>
          </div>

          <div v-if="loading" class="loading-state">Loading dashboard data...</div>

          <template v-else>
            <div class="metrics-grid">
              <div v-for="card in metrics" :key="card.title" class="metric-card">
                <div class="metric-top">
                  <span class="metric-title">{{ card.title }}</span>
                </div>
                <div class="metric-value">{{ card.value }}</div>
              </div>
            </div>

            <div class="workspace-layout">
              <div class="main-column">
                <!-- Projects with Due Dates -->
                <div class="content-card">
                  <div class="card-header-inline">
                    <h3 class="card-title-text">My Projects & Due Dates</h3>
                  </div>
                  <div v-if="projects.length === 0" class="empty-state">No projects assigned yet.</div>
                  <div v-else class="project-due-list">
                    <div v-for="proj in projects" :key="proj.id" class="project-due-item">
                      <div class="project-due-info">
                        <span class="project-due-name">{{ proj.name }}</span>
                        <span class="project-due-client">{{ proj.client }}</span>
                      </div>
                      <div class="project-due-right">
                        <span class="pill-badge-status" :class="getStatusClass(proj.status)">{{ proj.status }}</span>
                        <span class="project-due-date">{{ proj.dueDate }}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div class="content-card pending-table-card">
                  <div class="card-header-inline">
                    <h3 class="card-title-text">Pending Approvals</h3>
                  </div>
                  <div v-if="pendingAssets.length === 0" class="empty-state">No pending assets.</div>
                  <div v-else class="responsive-table-wrapper">
                    <table class="approvals-table">
                      <thead>
                        <tr>
                          <th>Asset</th>
                          <th>Project</th>
                          <th>Owner</th>
                          <th>Size</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr v-for="item in pendingAssets" :key="item.name" class="pending-row">
                          <td>
                            <div class="approval-asset-cell">
                              <div class="item-thumb-sm file-thumb-placeholder">
                                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#94a3b8" stroke-width="1.5"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>
                              </div>
                              <div class="approval-asset-meta">
                                <span class="filename-text-sm">{{ item.name }}</span>
                                <span class="project-text">{{ item.submitted }}</span>
                              </div>
                            </div>
                          </td>
                          <td class="size-cell">{{ item.project }}</td>
                          <td>
                            <div class="uploader-cell">
                              <div class="uploader-avatar">{{ item.owner.slice(0,2).toUpperCase() }}</div>
                              <div class="uploader-info">
                                <span class="uploader-name">{{ item.owner }}</span>
                                <span class="uploader-role">Designer</span>
                              </div>
                            </div>
                          </td>
                          <td class="size-cell">{{ item.size }}</td>
                          <td>
                            <span class="status-badge-sm" :class="item.status.toLowerCase()">{{ item.status }}</span>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div class="side-column">
                <div class="content-card">
                  <div class="card-header-inline">
                    <h3 class="card-title-text">Recent Activity</h3>
                  </div>
                  <div v-if="recentActivity.length === 0" class="empty-state">No recent activity.</div>
                  <div v-else class="activity-list">
                    <div v-for="item in recentActivity" :key="item.title" class="activity-item">
                      <div class="activity-dot"></div>
                      <div>
                        <h3>{{ item.title }}</h3>
                        <p>{{ item.detail }}</p>
                      </div>
                    </div>
                  </div>
                </div>

                <div class="content-card">
                  <div class="card-header-inline"><h3 class="card-title-text">This Week</h3></div>
                  <div class="focus-list">
                    <div class="focus-pill"><strong>{{ pendingTasksCount }}</strong><span>tasks pending</span></div>
                    <div class="focus-pill"><strong>{{ projects.length }}</strong><span>active projects</span></div>
                  </div>
                </div>
              </div>
            </div>
          </template>
        </div>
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

.dashboard-container {
  padding: 32px 40px;
  background-color: #fafbfc;
  min-height: 100vh;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

.dashboard-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 28px;
}

.main-title {
  font-size: 24px;
  font-weight: 700;
  color: #111827;
  margin: 0;
}

.sub-title {
  font-size: 13px;
  color: #64748b;
  margin: 4px 0 0 0;
}

.loading-state, .empty-state {
  text-align: center;
  padding: 40px;
  color: #94a3b8;
  font-size: 14px;
}

.metrics-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 24px; }
.metric-card { background: #ffffff; border: 1px solid #edf0f4; border-radius: 12px; padding: 20px 24px; }
.metric-top { display: flex; justify-content: space-between; align-items: center; }
.metric-title { font-size: 11px; font-weight: 600; text-transform: uppercase; color: #94a3b8; letter-spacing: 0.3px; }
.metric-value { font-size: 26px; font-weight: 700; color: #0f172a; margin-top: 10px; }

.workspace-layout { display: grid; grid-template-columns: 1.6fr 1fr; gap: 24px; }
.main-column, .side-column { display: flex; flex-direction: column; gap: 24px; }
.content-card { background: #ffffff; border: 1px solid #edf0f4; border-radius: 12px; padding: 24px; }
.card-header-inline { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; }
.card-title-text { font-size: 15px; font-weight: 700; color: #0f172a; margin: 0; }

/* Project Due Date List */
.project-due-list { display: flex; flex-direction: column; gap: 8px; }
.project-due-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 14px;
  background: #f8fafc;
  border-radius: 8px;
  gap: 12px;
}
.project-due-info { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; }
.project-due-name { font-size: 13px; font-weight: 600; color: #334155; }
.project-due-client { font-size: 11px; color: #94a3b8; }
.project-due-right { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }
.project-due-date { font-size: 12px; font-weight: 600; color: #64748b; white-space: nowrap; }

.pill-badge-status { font-size: 11px; font-weight: 600; padding: 4px 10px; border-radius: 12px; }
.pill-badge-status.pending { background-color: #f1f5f9; color: #6b7280; }
.pill-badge-status.progress { background-color: #eff6ff; color: #3b82f6; }
.pill-badge-status.completed { background-color: #f0fdf4; color: #10b981; }

.pending-table-card { overflow: hidden; }
.responsive-table-wrapper { overflow-x: auto; }
.approvals-table { width: 100%; border-collapse: collapse; }
.approvals-table th, .approvals-table td { padding: 12px 8px; text-align: left; border-bottom: 1px solid #f3f4f6; font-size: 13px; }
.approvals-table th { color: #9ca3af; font-weight: 600; }
.pending-row:hover { background: #f9fafb; }
.approval-asset-cell, .uploader-cell { display: flex; align-items: center; gap: 10px; }
.item-thumb-sm { width: 38px; height: 38px; border-radius: 10px; display: flex; align-items: center; justify-content: center; background: #f3f4f6; }
.approval-asset-meta, .uploader-info { display: flex; flex-direction: column; }
.filename-text-sm { color: #111827; font-weight: 600; }
.project-text, .uploader-role { font-size: 12px; color: #9ca3af; }
.uploader-avatar { width: 34px; height: 34px; border-radius: 50%; background: #e0e7ff; color: #4338ca; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 700; }
.uploader-name { color: #111827; font-weight: 600; }
.size-cell { color: #374151; }
.status-badge-sm { display: inline-block; padding: 6px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; }
.status-badge-sm.pending { background: #fef3c7; color: #b45309; }
.status-badge-sm.revision { background: #fee2e2; color: #b91c1c; }

.activity-list, .focus-list { display: flex; flex-direction: column; gap: 12px; }
.activity-item { display: flex; gap: 10px; align-items: flex-start; }
.activity-dot { width: 10px; height: 10px; border-radius: 50%; background: linear-gradient(135deg, #4f46e5, #22c55e); margin-top: 6px; }
.activity-item h3 { margin: 0 0 4px; font-size: 14px; color: #111827; }
.activity-item p { margin: 0; font-size: 13px; color: #6b7280; }
.focus-pill { display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; border-radius: 12px; background: #f8fafc; color: #111827; }
.focus-pill strong { font-size: 18px; }
.focus-pill span { color: #6b7280; font-size: 13px; }

@media (max-width: 1100px) {
  .metrics-grid { grid-template-columns: repeat(2, 1fr); }
  .workspace-layout { grid-template-columns: 1fr; }
}

@media (max-width: 700px) {
  .dashboard-header { flex-direction: column; align-items: flex-start; }
  .metrics-grid { grid-template-columns: 1fr; }
}
</style>