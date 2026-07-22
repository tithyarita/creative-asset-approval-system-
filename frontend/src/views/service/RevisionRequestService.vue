<script setup>
import { ref, computed } from 'vue'
import DashboardLayout from '../../components/DashboardLayout.vue'

const stats = [
  { label: 'Open revisions', value: '28', tone: 'warning' },
  { label: 'Awaiting approval', value: '12', tone: 'info' },
  { label: 'Client approved', value: '9', tone: 'positive' },
  { label: 'Overdue', value: '3', tone: 'danger' },
]

const requests = [
  {
    id: '#REV-104',
    title: 'Hero Illustration Revision',
    project: 'Global Rebranding 2024',
    client: 'NextTech Solutions',
    status: 'Revision Requested',
    priority: 'Urgent',
    dueDate: 'Oct 27, 2023',
    requestedBy: 'Client Feedback',
    summary: 'Color saturation adjustment and update texture details to match the new brand palette.',
    instructions: [
      'Shift background gradients from #0d0a6c to a more vibrant electric blue/cyan.',
      'Introduce subtle neon purple accents in peripheral nodes.',
      'Scale the SVG logo component by precisely 15%.',
      'Maintain current export settings (PNG @3x, SVG).',
    ],
    timeline: [
      { label: 'Client Feedback Submitted', date: 'Oct 24, 2023 • 1:16 PM', tone: 'info' },
      { label: 'Revision Request Created', date: 'Oct 24, 2023 • 1:20 PM', tone: 'warning' },
      { label: 'Creative Lead Acceptance', date: 'Oct 24, 2023 • 1:40 PM', tone: 'neutral' },
      { label: 'Designer Assigned', date: 'Oct 24, 2023 • 1:58 PM', tone: 'positive' },
      { label: 'Returned to Account Service', date: 'Oct 25, 2023 • 10:15 AM', tone: 'neutral' },
    ],
    attachments: [
      { name: 'brandboard.png', size: '2.4 MB' },
      { name: 'feedback_report.pdf', size: '625 KB' },
      { name: 'brand_guidelines.pdf', size: '12 MB' },
    ],
  },
  {
    id: '#REV-092',
    title: 'Landing Page Layout Update',
    project: 'Aura Brand Guidelines',
    client: 'Aura Group',
    status: 'Awaiting Approval',
    priority: 'Medium',
    dueDate: 'Oct 29, 2023',
  },
  {
    id: '#REV-089',
    title: 'Product Photo Crop Review',
    project: 'DevPortal Overhaul',
    client: 'CloudScale Inc',
    status: 'Client Approved',
    priority: 'Low',
    dueDate: 'Oct 31, 2023',
  },
  {
    id: '#REV-077',
    title: 'Document Template Notes',
    project: 'Annual Report 2023',
    client: 'Lumino Ventures',
    status: 'Revision Requested',
    priority: 'High',
    dueDate: 'Oct 28, 2023',
  },
]

const selectedRequest = ref(requests[0])
const searchQuery = ref('')
const statusFilter = ref('all')

const filteredRequests = computed(() => {
  return requests.filter(request => {
    const matchesSearch = [request.id, request.title, request.project, request.client]
      .join(' ')
      .toLowerCase()
      .includes(searchQuery.value.toLowerCase())

    const matchesStatus = statusFilter.value === 'all' || request.status === statusFilter.value
    return matchesSearch && matchesStatus
  })
})

function selectRequest(request) {
  selectedRequest.value = request
}
</script>

<template>
  <DashboardLayout>
    <section class="revision-page">
      <header class="revision-header">
        <div>
          <p class="eyebrow">Revision Requests</p>
          <h1>Manage revision feedback and client handoffs.</h1>
        </div>
        <button class="primary-btn">Create Revision</button>
      </header>

      <div class="stats-grid">
        <article v-for="stat in stats" :key="stat.label" class="stat-card">
          <div class="stat-label-row">
            <span class="stat-label">{{ stat.label }}</span>
            <span class="stat-badge" :class="stat.tone">{{ stat.value }}</span>
          </div>
        </article>
      </div>

      <div class="revision-layout">
        <aside class="request-panel">
          <div class="panel-header">
            <div>
              <h2>Open requests</h2>
              <p>Track the newest revision items assigned to your team.</p>
            </div>
          </div>

          <div class="search-panel">
            <input
              v-model="searchQuery"
              type="text"
              placeholder="Search revisions, project, client..."
            />
            <select v-model="statusFilter">
              <option value="all">All statuses</option>
              <option value="Revision Requested">Revision Requested</option>
              <option value="Awaiting Approval">Awaiting Approval</option>
              <option value="Client Approved">Client Approved</option>
            </select>
          </div>

          <ul class="request-list">
            <li
              v-for="request in filteredRequests"
              :key="request.id"
              :class="['request-item', { active: request.id === selectedRequest.value?.id }]"
              @click="selectRequest(request)"
            >
              <div>
                <span class="request-id">{{ request.id }}</span>
                <h3>{{ request.title }}</h3>
                <p>{{ request.project }} • {{ request.client }}</p>
              </div>
              <div class="request-meta">
                <span class="status-pill" :class="request.status.replace(/\s+/g, '-').toLowerCase()">{{ request.status }}</span>
                <span class="request-date">Due {{ request.dueDate }}</span>
              </div>
            </li>
          </ul>
        </aside>

        <main class="request-detail">
          <div class="detail-card">
            <div class="detail-header-row">
              <div>
                <p class="eyebrow">Selected revision</p>
                <h2>{{ selectedRequest.value?.id }}: {{ selectedRequest.value?.title }}</h2>
                <p class="detail-subtitle">{{ selectedRequest.value?.project }} • {{ selectedRequest.value?.client }}</p>
              </div>
              <div class="detail-actions">
                <span :class="['status-pill', selectedRequest.value?.status?.replace(/\s+/g, '-').toLowerCase()]">{{ selectedRequest.value?.status }}</span>
                <button class="secondary-btn">Submit Revision</button>
              </div>
            </div>

            <div class="review-summary">
              <div class="summary-card">
                <h3>Client Feedback Summary</h3>
                <p>{{ selectedRequest.value?.summary }}</p>
              </div>
            </div>

            <div class="instruction-card">
              <div class="instruction-header">
                <div>
                  <h3>Revision Instructions</h3>
                  <span class="instruction-meta">Due Date • {{ selectedRequest.value?.dueDate }}</span>
                </div>
                <span class="priority-pill">{{ selectedRequest.value?.priority }}</span>
              </div>
              <p class="instruction-copy">Revision summary</p>
              <ul class="instruction-list">
                <li v-for="(item, index) in (selectedRequest.value?.instructions || [])" :key="index">{{ item }}</li>
              </ul>
            </div>

            <div class="attachments-card">
              <div class="attachments-header">
                <h3>Reference Attachments</h3>
                <button class="link-btn">+ Add Files</button>
              </div>
              <ul class="attachments-list">
                <li v-for="(file, index) in (selectedRequest.value?.attachments || [])" :key="file?.name || index" class="attachment-item">
                  <div class="attachment-icon"></div>
                  <div>
                    <strong>{{ file.name }}</strong>
                    <span>{{ file.size }}</span>
                  </div>
                </li>
              </ul>
            </div>
          </div>
        </main>

        <aside class="timeline-panel">
          <div class="timeline-card">
            <div class="timeline-header">
              <h3>Revision timeline</h3>
              <p>Recent status updates and client activity.</p>
            </div>
            <div class="timeline-list">
              <div v-for="(item, index) in (selectedRequest.value?.timeline || [])" :key="item?.label || index" class="timeline-item">
                <span class="timeline-dot" :class="item.tone"></span>
                <div>
                  <strong>{{ item.label }}</strong>
                  <p>{{ item.date }}</p>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </section>
  </DashboardLayout>
</template>

<style scoped>
.revision-page {
  max-width: 1320px;
  margin: 0 auto;
  display: grid;
  gap: 24px;
}

.revision-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 24px;
  padding: 26px 32px;
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 20px;
}

.revision-header h1 {
  margin: 0;
  font-size: 28px;
  color: #111827;
}

.primary-btn,
.secondary-btn,
.link-btn {
  border: none;
  border-radius: 12px;
  cursor: pointer;
  font-weight: 700;
}

.primary-btn {
  background: #0f62fe;
  color: #ffffff;
  padding: 14px 22px;
}

.secondary-btn {
  background: #eef2f6;
  color: #334155;
  padding: 10px 16px;
}

.link-btn {
  background: transparent;
  color: #0f62fe;
  padding: 0;
}

.eyebrow {
  margin: 0 0 10px;
  color: #4b5563;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}

.stat-card {
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 20px;
  padding: 22px 24px;
}

.stat-label-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.stat-label {
  color: #64748b;
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
}

.stat-badge {
  padding: 6px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
}

.stat-badge.warning { background: #fffbeb; color: #b45309; }
.stat-badge.info { background: #eff6ff; color: #0f62fe; }
.stat-badge.positive { background: #ecfdf5; color: #027a48; }
.stat-badge.danger { background: #fef2f2; color: #b91c1c; }

.revision-layout {
  display: grid;
  grid-template-columns: 0.95fr 1.4fr 0.7fr;
  gap: 24px;
}

.request-panel,
.request-detail,
.timeline-panel {
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 20px;
  padding: 24px;
}

.panel-header h2 {
  margin: 0 0 6px;
  font-size: 20px;
  color: #0f172a;
}

.panel-header p {
  margin: 0;
  color: #64748b;
  font-size: 13px;
}

.search-panel {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 12px;
  margin: 20px 0 18px;
}

.search-panel input,
.search-panel select {
  width: 100%;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 12px 14px;
  font-size: 13px;
  color: #334155;
}

.request-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 12px;
}

.request-item {
  display: flex;
  justify-content: space-between;
  gap: 14px;
  padding: 18px 20px;
  border-radius: 16px;
  background: #f8fafc;
  cursor: pointer;
  transition: background 0.18s ease;
}

.request-item:hover,
.request-item.active {
  background: #eef4ff;
}

.request-item h3 {
  margin: 6px 0 2px;
  font-size: 15px;
  color: #111827;
}

.request-item p {
  margin: 0;
  color: #64748b;
  font-size: 12px;
}

.request-id {
  display: inline-block;
  margin-bottom: 6px;
  color: #0f62fe;
  font-size: 11px;
  font-weight: 700;
}

.request-meta {
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: flex-end;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  padding: 8px 12px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
}

.status-pill.revision-requested { background: #fff1f2; color: #b91c1c; }
.status-pill.awaiting-approval { background: #f0f9ff; color: #0f62fe; }
.status-pill.client-approved { background: #ecfdf5; color: #027a48; }

.request-date {
  color: #94a3b8;
  font-size: 11px;
}

.detail-card {
  display: grid;
  gap: 20px;
}

.detail-header-row {
  display: flex;
  justify-content: space-between;
  gap: 24px;
  align-items: flex-start;
}

.detail-header-row h2 {
  margin: 0 0 6px;
  font-size: 24px;
}

.detail-subtitle {
  margin: 0;
  color: #64748b;
  font-size: 13px;
}

.review-summary,
.instruction-card,
.attachments-card {
  background: #f8fafc;
  border: 1px solid #e3e8ef;
  border-radius: 18px;
  padding: 22px;
}

.summary-card h3,
.instruction-card h3,
.attachments-header h3,
.timeline-header h3 {
  margin: 0 0 10px;
  font-size: 16px;
  color: #0f172a;
}

.summary-card p,
.instruction-card p,
.timeline-header p {
  margin: 0;
  color: #64748b;
  font-size: 13px;
}

.instruction-header {
  display: flex;
  justify-content: space-between;
  gap: 14px;
  align-items: flex-start;
  margin-bottom: 16px;
}

.instruction-meta {
  display: block;
  color: #64748b;
  font-size: 12px;
  margin-top: 4px;
}

.priority-pill {
  display: inline-flex;
  align-items: center;
  padding: 8px 12px;
  border-radius: 999px;
  background: #fff1f2;
  color: #b91c1c;
  font-size: 11px;
  font-weight: 700;
}

.instruction-list {
  margin: 0;
  padding-left: 20px;
  color: #334155;
  font-size: 14px;
  line-height: 1.8;
}

.attachments-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.attachments-list {
  list-style: none;
  margin: 16px 0 0;
  padding: 0;
  display: grid;
  gap: 12px;
}

.attachment-item {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 14px;
  align-items: center;
  padding: 14px 16px;
  border-radius: 16px;
  background: #ffffff;
  border: 1px solid #e8eef7;
}

.attachment-icon {
  width: 44px;
  height: 44px;
  border-radius: 14px;
  background: #eef4ff;
}

.timeline-card {
  display: grid;
  gap: 18px;
}

.timeline-header p {
  margin-top: 6px;
}

.timeline-list {
  display: grid;
  gap: 16px;
}

.timeline-item {
  display: flex;
  gap: 14px;
}

.timeline-dot {
  width: 12px;
  height: 12px;
  border-radius: 999px;
  margin-top: 6px;
}

.timeline-dot.info { background: #0f62fe; }
.timeline-dot.warning { background: #f59e0b; }
.timeline-dot.neutral { background: #64748b; }
.timeline-dot.positive { background: #10b981; }

.timeline-item strong {
  display: block;
  font-size: 14px;
  color: #111827;
}

.timeline-item p {
  margin: 4px 0 0;
  color: #64748b;
  font-size: 12px;
}

@media (max-width: 1200px) {
  .revision-layout {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 768px) {
  .revision-header,
  .revision-page {
    padding: 0;
  }

  .revision-header {
    flex-direction: column;
    padding: 22px;
  }

  .search-panel {
    grid-template-columns: 1fr;
  }

  .detail-header-row {
    flex-direction: column;
  }
}
</style>
