<script setup>
import { ref, computed } from 'vue'
import DashboardLayout from '../../components/DashboardLayout.vue'

// Mock state representing your precise view layer images data
const assets = ref([
  {
    id: 1,
    title: 'Hero_Banner_v...',
    version: 'v4.2',
    status: 'Approved',
    statusClass: 'approved',
    author: 'Sarah J.',
    date: 'Oct 24, 2023',
    size: '2.4 MB',
    thumbnail: 'https://images.unsplash.com/photo-1541462608141-ad4979e408c9?w=400&auto=format&fit=crop&q=60'
  },
  {
    id: 2,
    title: 'Skyline_Vector_...',
    version: 'v1.0',
    status: 'Pending',
    statusClass: 'pending',
    author: 'Mike R.',
    date: 'Oct 25, 2023',
    size: '15.8 MB',
    thumbnail: 'https://images.unsplash.com/photo-1518005020951-eccb494ad742?w=400&auto=format&fit=crop&q=60'
  },
  {
    id: 3,
    title: 'Outdoor_Lifesty...',
    version: 'v2.1',
    status: 'Revision',
    statusClass: 'revision',
    author: 'Sarah J.',
    date: 'Oct 23, 2023',
    size: '8.2 MB',
    thumbnail: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=400&auto=format&fit=crop&q=60'
  },
  {
    id: 4,
    title: 'Social_Pack_v2....',
    version: 'v1.2',
    status: 'Approved',
    statusClass: 'approved',
    author: 'Liam T.',
    date: 'Oct 22, 2023',
    size: '45.0 MB',
    thumbnail: 'https://images.unsplash.com/photo-1626785774573-4b799315345d?w=400&auto=format&fit=crop&q=60'
  },
  {
    id: 5,
    title: 'Internal_Office_...',
    version: 'v1.0',
    status: 'Pending',
    statusClass: 'pending',
    author: 'Sarah J.',
    date: 'Oct 26, 2023',
    size: '4.1 MB',
    thumbnail: 'https://images.unsplash.com/photo-1497366216548-37526070297c?w=400&auto=format&fit=crop&q=60'
  },
  {
    id: 6,
    title: 'Abstract_3D_Re...',
    version: 'v3.5',
    status: 'Approved',
    statusClass: 'approved',
    author: 'Liam T.',
    date: 'Oct 20, 2023',
    size: '112.5 MB',
    thumbnail: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400&auto=format&fit=crop&q=60'
  },
  {
    id: 7,
    title: 'Brand_Palette_F...',
    version: 'v2.0',
    status: 'Revision',
    statusClass: 'revision',
    author: 'Mike R.',
    date: 'Oct 27, 2023',
    size: '1.2 MB',
    thumbnail: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400&auto=format&fit=crop&q=60'
  },
  {
    id: 8,
    title: 'Packaging_Moc...',
    version: 'v1.1',
    status: 'Approved',
    statusClass: 'approved',
    author: 'Liam T.',
    date: 'Oct 28, 2023',
    size: '6.7 MB',
    thumbnail: 'https://images.unsplash.com/photo-1589939705384-5185137a7f0f?w=400&auto=format&fit=crop&q=60'
  }
])

const isGridView = ref(true)
const searchQuery = ref('')
const showUploadModal = ref(false)

const filteredAssets = computed(() => {
  if (!searchQuery.value) return assets.value
  return assets.value.filter(a => a.title.toLowerCase().includes(searchQuery.value.toLowerCase()))
})
</script>

<template>
  <DashboardLayout>
    <div class="creative-assets-workspace">
      
      <div class="action-top-bar">
        <div class="breadcrumb-area">
          <h1 class="workspace-title">Creative Assets</h1>
          <div class="path-links">
            <span class="root-link">All Assets</span>
            <span class="divider">›</span>
            <span class="active-path">Summer Campaign 2024</span>
          </div>
        </div>

        <div class="controls-cluster">
          <div class="view-toggle-buttons">
            <button class="toggle-btn" :class="{ active: isGridView }" @click="isGridView = true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
            </button>
            <button class="toggle-btn" :class="{ active: !isGridView }" @click="isGridView = false">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
            </button>
          </div>

          <div class="dropdown-sort-selector">
            <span>Recently Added</span>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M6 9l6 6 6-6"/></svg>
          </div>

          <button class="btn-primary-upload" @click="showUploadModal = true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg>
            Upload Asset
          </button>
        </div>
      </div>

      <div :class="['assets-display-structure', isGridView ? 'grid-format' : 'list-format']">
        <div v-for="asset in filteredAssets" :key="asset.id" class="asset-item-card">
          
          <div class="preview-thumbnail-wrapper">
            <img :src="asset.thumbnail" :alt="asset.title" class="thumbnail-img" />
            <span class="status-badge-indicator" :class="asset.statusClass">
              <span class="dot"></span>{{ asset.status }}
            </span>
          </div>

          <div class="asset-meta-details">
            <div class="title-version-row">
              <h3 class="asset-title-text">{{ asset.title }}</h3>
              <span class="version-tag">{{ asset.version }}</span>
            </div>

            <div class="attribution-row">
              <div class="attr-block">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                <span>Uploaded by {{ asset.author }}</span>
              </div>
              <div class="attr-block">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                <span>{{ asset.date }}</span>
              </div>
            </div>

            <div class="asset-footer-metrics">
              <button class="btn-history-link">View History</button>
              <span class="file-size-indicator">{{ asset.size }}</span>
            </div>
          </div>

        </div>
      </div>

      <div class="pagination-footer-wrapper">
        <span class="range-count-label">Showing <strong>1-8</strong> of <strong>42</strong> assets</span>
        <div class="pagination-buttons-row">
          <button class="nav-arrow disabled">‹</button>
          <button class="page-num active">1</button>
          <button class="page-num">2</button>
          <button class="page-num">3</button>
          <span class="ellipsis">...</span>
          <button class="page-num">6</button>
          <button class="nav-arrow">›</button>
        </div>
      </div>

      <div class="floating-action-trigger" @click="showUploadModal = true">
        <span>+</span>
      </div>

    </div>
  </DashboardLayout>
</template>

<style scoped>
.creative-assets-workspace {
  padding: 32px 40px;
  background-color: #fafbfc;
  min-height: 100vh;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  position: relative;
}

.action-top-bar {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 28px;
}

.workspace-title {
  font-size: 24px;
  font-weight: 700;
  color: #111827;
  margin: 0 0 6px 0;
}

.path-links {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 500;
}

.root-link { color: #0152cc; cursor: pointer; }
.divider { color: #94a3b8; }
.active-path { color: #64748b; }

.controls-cluster {
  display: flex;
  align-items: center;
  gap: 12px;
}

.view-toggle-buttons {
  display: flex;
  background-color: #f1f5f9;
  border-radius: 6px;
  padding: 2px;
}

.toggle-btn {
  background: transparent;
  border: none;
  padding: 6px 10px;
  border-radius: 4px;
  color: #64748b;
  cursor: pointer;
  display: flex;
  align-items: center;
}

.toggle-btn.active {
  background-color: #ffffff;
  color: #0152cc;
  box-shadow: 0 1px 2px rgba(0,0,0,0.05);
}

.dropdown-sort-selector {
  display: flex;
  align-items: center;
  gap: 8px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  padding: 8px 14px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 600;
  color: #475569;
  cursor: pointer;
}

.btn-primary-upload {
  display: flex;
  align-items: center;
  gap: 8px;
  background-color: #0152cc;
  color: #ffffff;
  border: none;
  padding: 8px 16px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

/* Structural asset presentation formatting maps grids layouts */
.assets-display-structure.grid-format {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 20px;
}

@media (max-width: 1280px) {
  .assets-display-structure.grid-format { grid-template-columns: repeat(3, 1fr); }
}
@media (max-width: 900px) {
  .assets-display-structure.grid-format { grid-template-columns: repeat(2, 1fr); }
}

.asset-item-card {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.preview-thumbnail-wrapper {
  position: relative;
  width: 100%;
  height: 150px;
  background-color: #f8fafc;
}

.thumbnail-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.status-badge-indicator {
  position: absolute;
  top: 12px;
  left: 12px;
  font-size: 11px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 20px;
  display: flex;
  align-items: center;
  gap: 6px;
}

.status-badge-indicator.approved { background-color: #f0fdf4; color: #166534; }
.status-badge-indicator.pending { background-color: #fffbeb; color: #92400e; }
.status-badge-indicator.revision { background-color: #fef2f2; color: #991b1b; }

.status-badge-indicator .dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  display: inline-block;
}
.status-badge-indicator.approved .dot { background-color: #10b981; }
.status-badge-indicator.pending .dot { background-color: #f59e0b; }
.status-badge-indicator.revision .dot { background-color: #ef4444; }

.asset-meta-details {
  padding: 16px;
  display: flex;
  flex-direction: column;
  flex-grow: 1;
}

.title-version-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.asset-title-text {
  font-size: 14px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.version-tag {
  font-size: 11px;
  font-weight: 600;
  color: #94a3b8;
  background-color: #f8fafc;
  padding: 2px 6px;
  border-radius: 4px;
}

.attribution-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 16px;
  border-bottom: 1px solid #f8fafc;
  padding-bottom: 12px;
}

.attr-block {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #64748b;
}

.asset-footer-metrics {
  margin-top: auto;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.btn-history-link {
  background: transparent;
  border: none;
  font-size: 12px;
  font-weight: 600;
  color: #0152cc;
  cursor: pointer;
  padding: 0;
}

.file-size-indicator {
  font-size: 11px;
  color: #94a3b8;
  font-weight: 500;
}

/* Pagination Control Strip Formatting Blocks Styles */
.pagination-footer-wrapper {
  margin-top: 32px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.range-count-label {
  font-size: 13px;
  color: #64748b;
}

.pagination-buttons-row {
  display: flex;
  align-items: center;
  gap: 4px;
}

.page-num, .nav-arrow {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 600;
  color: #334155;
  cursor: pointer;
}

.page-num.active {
  background-color: #0152cc;
  color: #ffffff;
  border-color: #0152cc;
}

.nav-arrow.disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.ellipsis {
  color: #94a3b8;
  padding: 0 4px;
  font-size: 13px;
}

/* Floating Action Circle button layout adjustments properties */
.floating-action-trigger {
  position: fixed;
  bottom: 32px;
  right: 40px;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background-color: #0152cc;
  color: #ffffff;
  font-size: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(1, 82, 204, 0.3);
  z-index: 90;
}
</style>