<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { supabase } from '../../lib/supabase.js'
import { useAuthStore } from '../../stores/auth.js'
import { resolveProjectStatus } from '../../utils/projectStatus.js'
import { notifyTelegramAssetApproved, notifyTelegramRevisionRequested, notifyTelegramProjectCompleted, notifyTelegramCommentAdded } from '../../services/telegramService'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

// State
const assets = ref([])
const projects = ref([])
const loading = ref(false)
const isRefreshing = ref(false)

// Filters & Controls
const selectedProjectId = ref('')
const searchQuery = ref('')
const selectedStatusFilter = ref('All') // 'All' | 'Pending' | 'Revision' | 'Approved' | 'Draft'
const selectedTypeFilter = ref('all') // 'all' | 'image' | 'video' | 'document' | 'archive'
const sortOption = ref('newest') // 'newest' | 'oldest' | 'name-asc' | 'name-desc' | 'size-desc' | 'size-asc'
const isGridView = ref(true)

// Detail / History modal
const showDetailModal = ref(false)
const viewingAsset = ref(null)
const assetVersions = ref([])
const versionsLoading = ref(false)

// Comment modal
const showCommentModal = ref(false)
const commentingAsset = ref(null)
const newComment = ref('')
const commentLoading = ref(false)
const assetComments = ref([])
const commentsLoading = ref(false)

// Realtime
let assetsSubscription = null

// Filter Tabs with Counts
const statusTabs = computed(() => {
  const all = assets.value || []
  return [
    { label: 'All Assets', value: 'All', count: all.length },
    { label: 'Pending Review', value: 'Pending', count: all.filter(a => ['Pending', 'Draft'].includes(a.status)).length, dotColor: '#f59e0b' },
    { label: 'Needs Revision', value: 'Revision', count: all.filter(a => a.status === 'Revision').length, dotColor: '#ef4444' },
    { label: 'Approved', value: 'Approved', count: all.filter(a => a.status === 'Approved').length, dotColor: '#10b981' },
  ]
})

// Filtered & Sorted Assets
const filteredAssets = computed(() => {
  let result = [...assets.value]

  // 1. Project filter
  if (selectedProjectId.value) {
    result = result.filter(a => a.project_id === selectedProjectId.value)
  }

  // 2. Status Tab filter
  if (selectedStatusFilter.value !== 'All') {
    if (selectedStatusFilter.value === 'Pending') {
      result = result.filter(a => ['Pending', 'Draft'].includes(a.status))
    } else {
      result = result.filter(a => a.status === selectedStatusFilter.value)
    }
  }

  // 3. File Type filter
  if (selectedTypeFilter.value !== 'all') {
    if (selectedTypeFilter.value === 'image') {
      result = result.filter(a => isImage(a.file_type))
    } else if (selectedTypeFilter.value === 'video') {
      result = result.filter(a => a.file_type && a.file_type.startsWith('video/'))
    } else if (selectedTypeFilter.value === 'document') {
      result = result.filter(a => a.file_type && (a.file_type.includes('pdf') || a.file_type.includes('word') || a.file_type.includes('document') || a.file_type.includes('text')))
    } else if (selectedTypeFilter.value === 'archive') {
      result = result.filter(a => a.file_type && (a.file_type.includes('zip') || a.file_type.includes('rar') || a.file_type.includes('tar') || a.file_type.includes('7z')))
    }
  }

  // 4. Search query
  if (searchQuery.value.trim()) {
    const q = searchQuery.value.toLowerCase().trim()
    result = result.filter(a =>
      (a.asset_name && a.asset_name.toLowerCase().includes(q)) ||
      (a.file_name && a.file_name.toLowerCase().includes(q)) ||
      (a.status && a.status.toLowerCase().includes(q)) ||
      (a.project_name && a.project_name.toLowerCase().includes(q)) ||
      (a.author && a.author.toLowerCase().includes(q))
    )
  }

  // 5. Sort
  result.sort((a, b) => {
    if (sortOption.value === 'newest') {
      return new Date(b.created_at || b.raw?.created_at || 0) - new Date(a.created_at || a.raw?.created_at || 0)
    }
    if (sortOption.value === 'oldest') {
      return new Date(a.created_at || a.raw?.created_at || 0) - new Date(b.created_at || b.raw?.created_at || 0)
    }
    if (sortOption.value === 'name-asc') {
      return (a.asset_name || '').localeCompare(b.asset_name || '')
    }
    if (sortOption.value === 'name-desc') {
      return (b.asset_name || '').localeCompare(a.asset_name || '')
    }
    if (sortOption.value === 'size-desc') {
      return (b.file_size || 0) - (a.file_size || 0)
    }
    if (sortOption.value === 'size-asc') {
      return (a.file_size || 0) - (b.file_size || 0)
    }
    return 0
  })

  return result
})

// Active Filters Count
const activeFilterCount = computed(() => {
  let count = 0
  if (searchQuery.value.trim()) count++
  if (selectedProjectId.value) count++
  if (selectedStatusFilter.value !== 'All') count++
  if (selectedTypeFilter.value !== 'all') count++
  return count
})

function clearAllFilters() {
  searchQuery.value = ''
  selectedProjectId.value = ''
  selectedStatusFilter.value = 'All'
  selectedTypeFilter.value = 'all'
}

// Helpers
function getStatusClass(status) {
  const map = {
    'Approved': 'status-approved',
    'Pending': 'status-pending',
    'Revision': 'status-revision',
    'Draft': 'status-draft',
    'In Progress': 'status-progress',
  }
  return map[status] || 'status-pending'
}

function getStatusDotColor(status) {
  const map = {
    'Approved': '#10b981',
    'Pending': '#f59e0b',
    'Revision': '#ef4444',
    'Draft': '#94a3b8',
    'In Progress': '#0284c7',
  }
  return map[status] || '#f59e0b'
}

function formatDate(dateStr) {
  if (!dateStr) return 'N/A'
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function formatDateTime(dateStr) {
  if (!dateStr) return 'N/A'
  return new Date(dateStr).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatFileSize(bytes) {
  if (!bytes) return '—'
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

function getFileIcon(fileType) {
  if (!fileType) return '📄'
  if (fileType.startsWith('image/')) return '🖼️'
  if (fileType.startsWith('video/')) return '🎬'
  if (fileType.startsWith('audio/')) return '🎵'
  if (fileType.includes('pdf')) return '📕'
  if (fileType.includes('zip') || fileType.includes('rar') || fileType.includes('7z') || fileType.includes('tar')) return '📦'
  if (fileType.includes('word') || fileType.includes('document')) return '📝'
  return '📄'
}

function isImage(fileType) {
  return fileType && fileType.startsWith('image/')
}

function getPublicUrl(storagePath) {
  if (!storagePath) return ''
  if (storagePath.startsWith('http://') || storagePath.startsWith('https://')) return storagePath
  const { data } = supabase.storage.from('assets').getPublicUrl(storagePath)
  return data?.publicUrl || storagePath
}

function openFileInNewTab(url) {
  if (!url) return
  window.open(getPublicUrl(url), '_blank')
}

function getInitials(name) {
  if (!name || name === 'Unknown') return '?'
  return name
    .split(' ')
    .map(n => n[0])
    .join('')
    .toUpperCase()
    .substring(0, 2)
}

function goToAssetDetail(asset) {
  router.push({ name: 'creativelead-asset-detail', params: { assetId: asset.asset_id } })
}

// Data Fetching
async function fetchProjects() {
  try {
    const userId = authStore.user?.id
    let query = supabase
      .from('projects')
      .select('project_id, project_name, client_name')
      .order('project_name', { ascending: true })

    if (userId) {
      query = query.eq('creative_lead_id', userId)
    }

    const { data, error } = await query
    if (error) throw error
    projects.value = data || []
  } catch (err) {
    console.error('fetchProjects error', err)
  }
}

async function fetchAssets() {
  loading.value = true
  try {
    const userId = authStore.user?.id

    let projectIds = []
    if (userId) {
      const { data: assignedProjects, error: projError } = await supabase
        .from('projects')
        .select('project_id')
        .eq('creative_lead_id', userId)
      if (projError) throw projError
      projectIds = (assignedProjects || []).map(p => p.project_id)
    }

    if (projectIds.length === 0) {
      assets.value = []
      loading.value = false
      return
    }

    let query = supabase
      .from('assets')
      .select(`
        asset_id,
        project_id,
        asset_name,
        file_path,
        cover_url,
        file_name,
        file_type,
        file_size,
        current_version,
        status,
        created_at,
        updated_at,
        uploaded_by,
        approved_by,
        users!assets_uploaded_by_fkey ( name, email ),
        approved_by_user:users!assets_approved_by_fkey ( name ),
        projects!inner ( project_name, client_name, status )
      `)
      .in('project_id', projectIds)
      .order('created_at', { ascending: false })

    if (selectedProjectId.value) {
      query = query.eq('project_id', selectedProjectId.value)
    }

    const { data, error } = await query
    if (error) throw error

    assets.value = (data || []).map(a => ({
      asset_id: a.asset_id,
      project_id: a.project_id,
      asset_name: a.asset_name || a.file_name || 'Untitled Asset',
      file_path: a.file_path,
      cover_url: a.cover_url || null,
      file_name: a.file_name,
      file_type: a.file_type,
      file_size: a.file_size,
      current_version: a.current_version || 1,
      status: a.status || 'Pending',
      author: a.users?.name || a.users?.email || 'Unknown Designer',
      project_name: a.projects?.project_name || 'General Project',
      client_name: a.projects?.client_name || '',
      project_status: a.projects?.status || null,
      approved_by: a.approved_by,
      approved_by_name: a.approved_by_user?.name || null,
      date: formatDate(a.created_at),
      created_at: a.created_at,
      raw: a,
    }))
  } catch (err) {
    console.error('fetchAssets error', err)
    assets.value = []
  } finally {
    loading.value = false
  }
}

async function refreshAll() {
  isRefreshing.value = true
  await Promise.all([fetchProjects(), fetchAssets()])
  setTimeout(() => {
    isRefreshing.value = false
  }, 400)
}

// Detail Modal
async function openDetailModal(asset) {
  viewingAsset.value = asset
  showDetailModal.value = true
  versionsLoading.value = true
  try {
    const { data, error } = await supabase
      .from('asset_versions')
      .select('*, users!asset_versions_uploaded_by_fkey(name)')
      .eq('asset_id', asset.asset_id)
      .order('version_number', { ascending: false })
    if (error) throw error
    assetVersions.value = (data || []).map(v => ({
      ...v,
      author: v.users?.name || 'Unknown',
    }))
  } catch (err) {
    console.error('fetchVersions error', err)
  } finally {
    versionsLoading.value = false
  }
  await fetchComments(asset.asset_id)
}

function closeDetailModal() {
  showDetailModal.value = false
  viewingAsset.value = null
  assetVersions.value = []
  assetComments.value = []
}

// Comments
async function fetchComments(assetId) {
  commentsLoading.value = true
  try {
    const { data, error } = await supabase
      .from('comments')
      .select('*, users!comments_comment_by_fkey(name)')
      .eq('asset_id', assetId)
      .order('created_at', { ascending: true })
    if (error) throw error
    assetComments.value = (data || []).map(c => ({
      ...c,
      author: c.users?.name || 'Unknown',
    }))
  } catch (err) {
    console.error('fetchComments error', err)
  } finally {
    commentsLoading.value = false
  }
}

function openCommentModal(asset, e) {
  if (e) e.stopPropagation()
  if (asset?.project_status === 'Completed') return
  commentingAsset.value = asset
  newComment.value = ''
  showCommentModal.value = true
}

async function submitComment() {
  const targetAsset = commentingAsset.value || viewingAsset.value
  if (!newComment.value.trim() || !targetAsset) return
  if (targetAsset.project_status === 'Completed') return
  commentLoading.value = true
  try {
    const userId = authStore.user?.id
    if (!userId) throw new Error('User not authenticated')

    const currentAssetId = targetAsset.asset_id

    const { data, error } = await supabase
      .from('comments')
      .insert({
        asset_id: currentAssetId,
        project_id: targetAsset.project_id,
        comment_by: userId,
        comment: newComment.value.trim(),
      })
      .select('*, users!comments_comment_by_fkey(name)')
      .single()
    if (error) throw error

    // Dispatch notification to Account Service, Designer, and Lead
    notifyTelegramCommentAdded({
      assetId: currentAssetId,
      projectId: targetAsset.project_id,
      commentBy: userId,
      commenterName: data?.users?.name || authStore.userName,
      commentText: newComment.value.trim(),
    }).catch(e => console.warn('notifyTelegramCommentAdded error:', e))

    showCommentModal.value = false
    commentingAsset.value = null
    newComment.value = ''

    if (viewingAsset.value && viewingAsset.value.asset_id === currentAssetId) {
      await fetchComments(currentAssetId)
    }
  } catch (err) {
    console.error('submitComment error', err)
    alert('Failed to submit comment: ' + (err.message || err))
  } finally {
    commentLoading.value = false
  }
}

async function deleteComment(commentId) {
  const targetAsset = commentingAsset.value || viewingAsset.value
  if (targetAsset?.project_status === 'Completed') return
  try {
    const { error } = await supabase
      .from('comments')
      .delete()
      .eq('comment_id', commentId)
    if (error) throw error
    assetComments.value = assetComments.value.filter(c => c.comment_id !== commentId)
  } catch (err) {
    console.error('deleteComment error', err)
    alert('Failed to delete comment: ' + (err.message || err))
  }
}

function formatAssetStatusLabel(status) {
  const map = {
    'Pending': 'Waiting for Feedback',
    'Draft': 'Waiting for Feedback',
    'Revision': 'Needs Revision',
    'Approved': 'Approved',
    'In Progress': 'In Progress'
  }
  return map[status] || status || 'Waiting for Feedback'
}

// Project Status Synchronization
function getDerivedProjectStatusFromAssets(assetsList, existingProjectStatus = null, startDate = null) {
  if (existingProjectStatus === 'Completed') return 'Completed'
  if (!assetsList || assetsList.length === 0) {
    return resolveProjectStatus(existingProjectStatus || 'Pending', startDate)
  }
  const statuses = assetsList.map(a => a.status)
  const allApproved = statuses.every(s => s === 'Approved')
  const anyRevision = statuses.some(s => s === 'Revision')
  const anyPending = statuses.some(s => s === 'Pending' || s === 'Draft')

  if (allApproved) return 'Approved'
  if (anyRevision || anyPending) return 'In Progress'
  return 'In Progress'
}

async function syncProjectStatus(projectId) {
  if (!projectId) return
  try {
    const { data: assetsData, error } = await supabase
      .from('assets')
      .select('status')
      .eq('project_id', projectId)
    if (error) throw error

    const { data: currentProj } = await supabase
      .from('projects')
      .select('status, completed_date, start_date')
      .eq('project_id', projectId)
      .single()

    const derivedStatus = getDerivedProjectStatusFromAssets(assetsData || [], currentProj?.status, currentProj?.start_date)
    const updatePayload = { status: derivedStatus }
    if (derivedStatus === 'Completed' && !currentProj?.completed_date) {
      updatePayload.completed_date = new Date().toISOString()
    }
    await supabase.from('projects').update(updatePayload).eq('project_id', projectId)

    // Notify Account Service and team if project reached Completed or Approved
    if ((derivedStatus === 'Completed' || derivedStatus === 'Approved') && currentProj?.status !== derivedStatus) {
      notifyTelegramProjectCompleted({
        projectId,
        projectName: currentProj?.project_name,
        clientName: currentProj?.client_name,
      }).catch(e => console.warn('notifyTelegramProjectCompleted error:', e))
    }
  } catch (err) {
    console.error('syncProjectStatus error', err)
  }
}

// Status Updates
async function updateStatus(asset, newStatus, e) {
  if (e) e.stopPropagation()
  if (asset?.project_status === 'Completed') {
    alert('This deliverable belongs to a completed project and cannot be modified.')
    return
  }
  try {
    const userId = authStore.user?.id
    const updateData = { status: newStatus }
    if (newStatus === 'Approved' && userId) {
      updateData.approved_by = userId
    } else if (newStatus !== 'Approved') {
      updateData.approved_by = null
    }

    const { error } = await supabase
      .from('assets')
      .update(updateData)
      .eq('asset_id', asset.asset_id)
    if (error) throw error

    asset.status = newStatus
    if (viewingAsset.value && viewingAsset.value.asset_id === asset.asset_id) {
      viewingAsset.value.status = newStatus
      if (newStatus === 'Approved' && userId) {
        const { data: userProfile } = await supabase
          .from('users')
          .select('name')
          .eq('user_id', userId)
          .single()
        viewingAsset.value.approved_by = userId
      } else {
        viewingAsset.value.approved_by = null
        viewingAsset.value.approved_by_name = null
      }
    }

    if (newStatus === 'Approved') {
      notifyTelegramAssetApproved({
        assetId: asset.asset_id,
        assetName: asset.asset_name,
        projectId: asset.project_id,
        approverId: userId,
        approverName: authStore.userName || authStore.user?.email,
      }).catch(e => console.warn('Telegram approval notification error:', e))
    } else if (newStatus === 'Revision') {
      notifyTelegramRevisionRequested({
        assetId: asset.asset_id,
        assetName: asset.asset_name,
        projectId: asset.project_id,
        requesterId: userId,
        requesterName: authStore.userName || authStore.user?.email,
      }).catch(e => console.warn('Telegram revision notification error:', e))
    }

    await syncProjectStatus(asset.project_id)

    // Sync matching project_tasks status
    try {
      const taskStatusToSet = newStatus === 'Approved' ? 'Approved' : (newStatus === 'Revision' ? 'Revise' : 'Submitted')
      const { data: matchedTasks } = await supabase
        .from('project_tasks')
        .select('task_id, task_name')
        .eq('project_id', asset.project_id)

      if (matchedTasks && matchedTasks.length > 0) {
        const target = matchedTasks.find(t =>
          (t.task_name && asset.asset_name && t.task_name.toLowerCase().trim() === asset.asset_name.toLowerCase().trim()) ||
          (t.task_name && asset.asset_name && t.task_name.toLowerCase().includes(asset.asset_name.toLowerCase())) ||
          (t.task_name && asset.asset_name && asset.asset_name.toLowerCase().includes(t.task_name.toLowerCase()))
        ) || (matchedTasks.length === 1 ? matchedTasks[0] : null)

        if (target) {
          const { error: taskErr } = await supabase
            .from('project_tasks')
            .update({ status: taskStatusToSet })
            .eq('task_id', target.task_id)

          if (taskErr && taskErr.message?.includes('check constraint')) {
            const fallback = (taskStatusToSet === 'Approved' || taskStatusToSet === 'Submitted') ? 'Completed' : 'In Progress'
            await supabase.from('project_tasks').update({ status: fallback }).eq('task_id', target.task_id)
          }
        }
      }
    } catch (taskSyncErr) {
      console.warn('Sync project_tasks warning in CreativeLeadView:', taskSyncErr)
    }

    await fetchAssets()
  } catch (err) {
    console.error('updateStatus error', err)
    alert('Failed to update status: ' + (err.message || err))
  }
}

// Auto open detail modal if assetId in route query
watch(
  () => route.query.assetId,
  (newAssetId) => {
    if (newAssetId && assets.value.length > 0) {
      const asset = assets.value.find(a => a.asset_id === newAssetId)
      if (asset) {
        openDetailModal(asset)
      }
    }
  },
  { immediate: true }
)

onMounted(() => {
  fetchProjects()
  fetchAssets()

  assetsSubscription = supabase
    .channel('creative-lead-assets-channel')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'assets' },
      () => {
        fetchAssets()
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'projects' },
      () => {
        fetchProjects()
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'comments' },
      () => {
        if (viewingAsset.value?.asset_id) {
          fetchComments(viewingAsset.value.asset_id)
        }
      }
    )
    .subscribe()
})

onBeforeUnmount(() => {
  if (assetsSubscription) {
    supabase.removeChannel(assetsSubscription)
  }
})
</script>

<template>
  <DashboardLayout>
    <div class="creative-assets-container">
      <!-- 1. Header / Hero Section -->
      <div class="hero-header-card">
        <div class="hero-text-wrap">
          <div class="hero-badge">
            <span class="pulse-dot"></span>
            Creative Lead Workspace
          </div>
          <div class="hero-title-row">
            <h1 class="hero-main-title">Creative Assets</h1>
            <span class="assets-count-chip">{{ filteredAssets.length }} assets</span>
          </div>
          <p class="hero-subtitle">
            Review, inspect, annotate, and approve design deliverables across your assigned projects.
          </p>
        </div>

        <div class="hero-actions">
          <!-- Project Filter Dropdown in Hero -->
          <div class="hero-project-select-wrap">
            <svg viewBox="0 0 24 24" width="15" height="15" class="select-icon" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M22 19C22 20.1 21.1 21 20 21H4C2.9 21 2 20.1 2 19V5C2 3.9 2.9 3 4 3H9L11 5H20C21.1 5 22 5.9 22 7V19Z" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
            <select v-model="selectedProjectId" @change="fetchAssets" class="hero-project-select">
              <option value="">All Assigned Projects</option>
              <option v-for="p in projects" :key="p.project_id" :value="p.project_id">
                {{ p.project_name }}
              </option>
            </select>
          </div>

          <button
            class="btn-action-refresh"
            :class="{ spinning: isRefreshing }"
            @click="refreshAll"
            title="Refresh Assets"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M23 4v6h-6M1 20v-6h6"/>
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
            </svg>
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <!-- 2. Controls & Filter Bar -->
      <div class="controls-card">
        <!-- Left: Search & Status Tabs -->
        <div class="controls-left">
          <!-- Live Search Bar -->
          <div class="search-field-wrapper">
            <svg viewBox="0 0 24 24" width="16" height="16" class="search-input-icon">
              <circle cx="11" cy="11" r="8" stroke="currentColor" stroke-width="2" fill="none"/>
              <path d="M21 21L16.65 16.65" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            </svg>
            <input
              v-model="searchQuery"
              type="text"
              placeholder="Search assets, files, designers, or projects..."
              class="search-input-element"
            />
            <button
              v-if="searchQuery"
              class="search-clear-btn"
              @click="searchQuery = ''"
              title="Clear search"
            >
              ✕
            </button>
          </div>

          <!-- Status Filter Tabs -->
          <div class="status-tab-group">
            <button
              v-for="tab in statusTabs"
              :key="tab.value"
              class="status-tab-btn"
              :class="{ active: selectedStatusFilter === tab.value }"
              @click="selectedStatusFilter = tab.value"
            >
              <span v-if="tab.dotColor" class="status-tab-dot" :style="{ backgroundColor: tab.dotColor }"></span>
              <span>{{ tab.label }}</span>
              <span class="tab-count-badge">{{ tab.count }}</span>
            </button>
          </div>
        </div>

        <!-- Right: Type Filter, Sort, View Toggle -->
        <div class="controls-right">
          <!-- File Type Filter -->
          <div class="type-filter-group">
            <select v-model="selectedTypeFilter" class="type-select">
              <option value="all">All File Types</option>
              <option value="image">🖼️ Images</option>
              <option value="video">🎬 Videos</option>
              <option value="document">📄 Documents</option>
              <option value="archive">📦 Archives</option>
            </select>
          </div>

          <!-- Sort Dropdown -->
          <div class="sort-selector-wrapper">
            <span class="sort-label">Sort:</span>
            <select v-model="sortOption" class="sort-select">
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="name-asc">Name (A → Z)</option>
              <option value="name-desc">Name (Z → A)</option>
              <option value="size-desc">File Size (Largest)</option>
              <option value="size-asc">File Size (Smallest)</option>
            </select>
          </div>

          <!-- View Mode Toggle -->
          <div class="view-mode-toggle">
            <button
              class="view-mode-btn"
              :class="{ active: isGridView }"
              @click="isGridView = true"
              title="Gallery Grid View"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="3" width="7" height="7" rx="1.5"/>
                <rect x="14" y="3" width="7" height="7" rx="1.5"/>
                <rect x="14" y="14" width="7" height="7" rx="1.5"/>
                <rect x="3" y="14" width="7" height="7" rx="1.5"/>
              </svg>
            </button>
            <button
              class="view-mode-btn"
              :class="{ active: !isGridView }"
              @click="isGridView = false"
              title="List / Table View"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="8" y1="6" x2="21" y2="6"/>
                <line x1="8" y1="12" x2="21" y2="12"/>
                <line x1="8" y1="18" x2="21" y2="18"/>
                <line x1="3" y1="6" x2="3.01" y2="6"/>
                <line x1="3" y1="12" x2="3.01" y2="12"/>
                <line x1="3" y1="18" x2="3.01" y2="18"/>
              </svg>
            </button>
          </div>
        </div>
      </div>

      <!-- Active Filter Banner (if any) -->
      <div v-if="activeFilterCount > 0" class="active-filter-banner">
        <div class="active-filter-text">
          Showing <strong>{{ filteredAssets.length }}</strong> of {{ assets.length }} creative assets
          <span v-if="selectedProjectId"> • Project: <strong>{{ projects.find(p => p.project_id === selectedProjectId)?.project_name || 'Selected' }}</strong></span>
          <span v-if="selectedStatusFilter !== 'All'"> • Status: <strong>{{ selectedStatusFilter }}</strong></span>
          <span v-if="selectedTypeFilter !== 'all'"> • Type: <strong>{{ selectedTypeFilter }}</strong></span>
          <span v-if="searchQuery"> • Query: "<strong>{{ searchQuery }}</strong>"</span>
        </div>
        <button class="btn-clear-all-filters" @click="clearAllFilters">
          Clear Filters ✕
        </button>
      </div>

      <!-- 3. Main Assets Content Area -->
      <!-- Loading Skeleton -->
      <div v-if="loading && assets.length === 0" class="skeleton-gallery-grid">
        <div v-for="i in 8" :key="i" class="skeleton-asset-card">
          <div class="skeleton-media-preview"></div>
          <div class="skeleton-body">
            <div class="skeleton-line skeleton-title"></div>
            <div class="skeleton-line skeleton-meta"></div>
            <div class="skeleton-line skeleton-actions"></div>
          </div>
        </div>
      </div>

      <!-- Empty State -->
      <div v-else-if="filteredAssets.length === 0" class="empty-state-card">
        <div class="empty-icon-circle">
          <svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="#94a3b8" stroke-width="1.5">
            <path d="M4 7.5L12 3L20 7.5V16.5L12 21L4 16.5V7.5Z"/>
            <path d="M12 21V12"/>
            <path d="M20 7.5L12 12L4 7.5"/>
          </svg>
        </div>
        <h3 class="empty-title">No creative assets found</h3>
        <p class="empty-subtext">
          {{ searchQuery ? `No assets match your search "${searchQuery}". Try a different keyword or reset filters.` : (selectedProjectId ? 'No assets uploaded to this project yet.' : 'There are currently no assets awaiting review in your assigned projects.') }}
        </p>
        <div v-if="activeFilterCount > 0" class="empty-actions">
          <button class="btn-reset-filters" @click="clearAllFilters">
            Reset Filters
          </button>
        </div>
      </div>

      <!-- VIEW 1: Modern Grid Gallery Cards -->
      <div v-else-if="isGridView" class="assets-gallery-grid">
        <div
          v-for="asset in filteredAssets"
          :key="asset.asset_id"
          class="asset-gallery-card"
          @click="goToAssetDetail(asset)"
        >
          <!-- Media Preview Container -->
          <div class="card-media-wrap">
            <!-- Image / Cover -->
            <img
              v-if="asset.cover_url"
              :src="getPublicUrl(asset.cover_url)"
              :alt="asset.asset_name"
              class="card-preview-media"
              loading="lazy"
            />
            <img
              v-else-if="isImage(asset.file_type)"
              :src="getPublicUrl(asset.file_path)"
              :alt="asset.asset_name"
              class="card-preview-media"
              loading="lazy"
            />
            <!-- Fallback Document / Video / Audio / Archive Icon View -->
            <div v-else class="card-media-fallback">
              <span class="fallback-icon">{{ getFileIcon(asset.file_type) }}</span>
              <span class="fallback-ext">{{ asset.file_type?.split('/').pop()?.toUpperCase() || 'FILE' }}</span>
            </div>

            <!-- Floating Top Badges -->
            <div class="card-top-badges">
              <span class="status-pill" :class="getStatusClass(asset.status)">
                <span class="status-dot" :style="{ backgroundColor: getStatusDotColor(asset.status) }"></span>
                {{ formatAssetStatusLabel(asset.status) }}
              </span>
              <span class="version-chip">v{{ asset.current_version }}</span>
            </div>

            <!-- Hover Overlay -->
            <div class="card-media-hover-overlay">
              <button class="btn-inspect-overlay" @click.stop="goToAssetDetail(asset)">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                  <circle cx="12" cy="12" r="3"/>
                </svg>
                <span>Inspect Asset</span>
              </button>
            </div>
          </div>

          <!-- Card Content Body -->
          <div class="card-info-body">
            <!-- Project Association Chip -->
            <div class="card-project-tag" :title="asset.project_name">
              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M22 19C22 20.1 21.1 21 20 21H4C2.9 21 2 20.1 2 19V5C2 3.9 2.9 3 4 3H9L11 5H20C21.1 5 22 5.9 22 7V19Z" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
              <span>{{ asset.project_name }}</span>
            </div>

            <!-- Title -->
            <h3 class="card-asset-title" :title="asset.asset_name">
              {{ asset.asset_name }}
            </h3>

            <!-- Attribution & Size -->
            <div class="card-attribution-row">
              <div class="author-chip" :title="'Uploaded by ' + asset.author">
                <div class="author-avatar">{{ getInitials(asset.author) }}</div>
                <span class="author-name">{{ asset.author }}</span>
              </div>
              <span class="file-size-badge">{{ formatFileSize(asset.file_size) }}</span>
            </div>
          </div>


        </div>
      </div>

      <!-- VIEW 2: Modern High-Density Table / List View -->
      <div v-else class="table-view-card">
        <div class="table-scroll-wrapper">
          <table class="assets-data-table">
            <thead>
              <tr>
                <th>Asset & Preview</th>
                <th>Project</th>
                <th>Uploaded By</th>
                <th>Version</th>
                <th>File Size</th>
                <th>Date</th>
                <th>Status</th>
                <th class="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="asset in filteredAssets"
                :key="asset.asset_id"
                class="table-row-clickable"
                @click="goToAssetDetail(asset)"
              >
                <!-- Thumbnail & Asset Name -->
                <td class="td-asset-main">
                  <div class="tbl-asset-preview-block">
                    <div class="tbl-thumb-wrap">
                      <img
                        v-if="asset.cover_url || isImage(asset.file_type)"
                        :src="getPublicUrl(asset.cover_url || asset.file_path)"
                        :alt="asset.asset_name"
                        class="tbl-thumb-img"
                      />
                      <span v-else class="tbl-thumb-icon">{{ getFileIcon(asset.file_type) }}</span>
                    </div>
                    <div class="tbl-title-meta">
                      <span class="tbl-asset-name">{{ asset.asset_name }}</span>
                      <span class="tbl-file-name">{{ asset.file_name }}</span>
                    </div>
                  </div>
                </td>

                <!-- Project -->
                <td>
                  <span class="tbl-project-badge">{{ asset.project_name }}</span>
                </td>

                <!-- Author -->
                <td>
                  <div class="tbl-author-cell">
                    <div class="author-avatar-sm">{{ getInitials(asset.author) }}</div>
                    <span>{{ asset.author }}</span>
                  </div>
                </td>

                <!-- Version -->
                <td>
                  <span class="version-chip">v{{ asset.current_version }}</span>
                </td>

                <!-- Size -->
                <td class="td-size">{{ formatFileSize(asset.file_size) }}</td>

                <!-- Date -->
                <td class="td-date">{{ asset.date }}</td>

                <!-- Status -->
                <td>
                  <span class="status-pill" :class="getStatusClass(asset.status)">
                    <span class="status-dot" :style="{ backgroundColor: getStatusDotColor(asset.status) }"></span>
                    {{ formatAssetStatusLabel(asset.status) }}
                  </span>
                </td>

                <!-- Actions -->
                <td class="text-right" @click.stop>
                  <div class="tbl-actions-wrap">

                    <button
                      v-if="asset.project_status !== 'Completed'"
                      class="tbl-icon-btn"
                      title="Comment"
                      @click="openCommentModal(asset, $event)"
                    >
                      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                      </svg>
                    </button>
                    <button class="tbl-open-btn" @click="goToAssetDetail(asset)">
                      <span>Inspect</span>
                      <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5">
                        <path d="M5 12h14M12 5l7 7-7 7"/>
                      </svg>
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- ====== COMMENT / FEEDBACK MODAL ====== -->
      <Teleport to="body">
        <Transition name="modal-fade">
          <div v-if="showCommentModal && commentingAsset" class="modal-overlay" @click.self="showCommentModal = false">
            <div class="modal-card">
              <div class="modal-header">
                <div class="header-icon-badge comment-badge-icon">
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                  </svg>
                </div>
                <div class="header-titles">
                  <h2 class="modal-title">Creative Lead Feedback</h2>
                  <p class="modal-subtitle">Leave actionable feedback or direction for the design team.</p>
                </div>
                <button class="modal-close-btn" @click="showCommentModal = false">✕</button>
              </div>

              <div class="modal-body-form">
                <div class="asset-target-banner">
                  <span class="target-label">Asset:</span>
                  <span class="target-name">{{ commentingAsset.asset_name }}</span>
                  <span class="version-chip">v{{ commentingAsset.current_version }}</span>
                </div>

                <div class="form-group">
                  <label class="form-label">Review Comment / Direction <span class="req">*</span></label>
                  <textarea
                    v-model="newComment"
                    rows="4"
                    placeholder="Specify design changes, color tweaks, typography adjustments, or general approval notes..."
                    class="form-textarea"
                    autofocus
                  ></textarea>
                </div>

                <div class="modal-footer">
                  <button type="button" class="btn-secondary" @click="showCommentModal = false">Cancel</button>
                  <button
                    type="button"
                    class="btn-primary"
                    :disabled="commentLoading || !newComment.trim()"
                    @click="submitComment"
                  >
                    <span v-if="commentLoading" class="spinner-sm"></span>
                    <span v-else>Post Comment</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </Transition>
      </Teleport>

      <!-- ====== QUICK DETAIL / VERSION HISTORY MODAL ====== -->
      <Teleport to="body">
        <Transition name="modal-fade">
          <div v-if="showDetailModal && viewingAsset" class="modal-overlay" @click.self="closeDetailModal">
            <div class="modal-card detail-modal-card">
              <div class="modal-header">
                <div class="header-icon-badge">
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M4 7.5L12 3L20 7.5V16.5L12 21L4 16.5V7.5Z"/>
                    <path d="M12 21V12"/>
                    <path d="M20 7.5L12 12L4 7.5"/>
                  </svg>
                </div>
                <div class="header-titles">
                  <h2 class="modal-title">{{ viewingAsset.asset_name }}</h2>
                  <p class="modal-subtitle">Project: {{ viewingAsset.project_name }} · Version {{ viewingAsset.current_version }}</p>
                </div>
                <button class="modal-close-btn" @click="closeDetailModal">✕</button>
              </div>

              <div class="detail-modal-body">
                <!-- Left: Preview & Actions -->
                <div class="detail-left-pane">
                  <div class="detail-preview-frame">
                    <img
                      v-if="viewingAsset.cover_url || isImage(viewingAsset.file_type)"
                      :src="getPublicUrl(viewingAsset.cover_url || viewingAsset.file_path)"
                      :alt="viewingAsset.asset_name"
                      class="detail-preview-img"
                      @click="openFileInNewTab(viewingAsset.file_path)"
                    />
                    <div v-else class="detail-fallback-frame">
                      <span class="detail-fallback-icon">{{ getFileIcon(viewingAsset.file_type) }}</span>
                      <span class="detail-fallback-name">{{ viewingAsset.file_name }}</span>
                    </div>
                  </div>

                  <!-- Quick Review Actions Bar inside Modal -->
                  <div class="detail-action-bar">
                    <template v-if="viewingAsset.project_status !== 'Completed'">
                      <button
                        class="btn-detail-act btn-detail-approve"
                        :class="{ active: viewingAsset.status === 'Approved' }"
                        @click="updateStatus(viewingAsset, 'Approved')"
                      >
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5">
                          <polyline points="20 6 9 17 4 12"/>
                        </svg>
                        <span>{{ viewingAsset.status === 'Approved' ? 'Approved' : 'Approve Asset' }}</span>
                      </button>
                      <button
                        class="btn-detail-act btn-detail-revise"
                        :class="{ active: viewingAsset.status === 'Revision' }"
                        @click="updateStatus(viewingAsset, 'Revision')"
                      >
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                          <path d="M1 4v6h6M23 20v-6h-6"/>
                          <path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 0 1 3.51 15"/>
                        </svg>
                        <span>Request Revision</span>
                      </button>
                    </template>
                    <div v-else class="locked-asset-notice">
                      🔒 Deliverable Signed Off (Project Completed)
                    </div>
                    <button class="btn-detail-act btn-detail-open" @click="openFileInNewTab(viewingAsset.file_path)">
                      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                        <polyline points="15 3 21 3 21 9"/>
                        <line x1="10" y1="14" x2="21" y2="3"/>
                      </svg>
                      <span>Open File</span>
                    </button>
                  </div>
                </div>

                <!-- Right: Metadata, Discussions, Versions -->
                <div class="detail-right-pane">
                  <!-- Metadata Grid -->
                  <div class="detail-meta-grid">
                    <div class="meta-item">
                      <span class="meta-k">Status</span>
                      <span class="status-pill" :class="getStatusClass(viewingAsset.status)">
                        <span class="status-dot" :style="{ backgroundColor: getStatusDotColor(viewingAsset.status) }"></span>
                        {{ formatAssetStatusLabel(viewingAsset.status) }}
                      </span>
                    </div>
                    <div class="meta-item">
                      <span class="meta-k">Uploaded By</span>
                      <span class="meta-v">{{ viewingAsset.author }}</span>
                    </div>
                    <div class="meta-item">
                      <span class="meta-k">File Size</span>
                      <span class="meta-v">{{ formatFileSize(viewingAsset.file_size) }}</span>
                    </div>
                    <div class="meta-item">
                      <span class="meta-k">Created</span>
                      <span class="meta-v">{{ viewingAsset.date }}</span>
                    </div>
                  </div>

                  <!-- Comments Feed -->
                  <div class="detail-comments-box">
                    <div class="box-sub-header">
                      <span class="sub-header-title">Review Discussion ({{ assetComments.length }})</span>
                    </div>

                    <div v-if="commentsLoading" class="feed-state-text">Loading comments...</div>
                    <div v-else-if="assetComments.length === 0" class="feed-state-text">No comments on this asset yet.</div>
                    <div v-else class="comments-scroll-stack">
                      <div v-for="c in assetComments" :key="c.comment_id" class="comment-bubble">
                        <div class="bubble-header">
                          <span class="bubble-author">{{ c.author }}</span>
                          <span class="bubble-time">{{ formatDateTime(c.created_at) }}</span>
                          <button
                            v-if="authStore.user?.id === c.comment_by"
                            class="bubble-del-btn"
                            @click="deleteComment(c.comment_id)"
                            title="Delete"
                          >
                            ✕
                          </button>
                        </div>
                        <p class="bubble-body">{{ c.comment }}</p>
                      </div>
                    </div>

                    <!-- Quick inline comment composer -->
                    <div v-if="viewingAsset.project_status !== 'Completed'" class="inline-comment-composer">
                      <input
                        v-model="newComment"
                        type="text"
                        placeholder="Write a feedback note..."
                        class="inline-input"
                        @keyup.enter="submitComment"
                      />
                      <button
                        class="inline-send-btn"
                        :disabled="!newComment.trim() || commentLoading"
                        @click="submitComment"
                      >
                        Send
                      </button>
                    </div>
                    <div v-else class="locked-asset-inline-notice">
                      🔒 Comments and modifications are disabled because this project is completed.
                    </div>
                  </div>

                  <!-- Versions Stack -->
                  <div class="detail-versions-box">
                    <div class="box-sub-header">
                      <span class="sub-header-title">Version History</span>
                    </div>
                    <div v-if="versionsLoading" class="feed-state-text">Loading version records...</div>
                    <div v-else-if="assetVersions.length === 0" class="feed-state-text">No previous versions.</div>
                    <div v-else class="versions-list-stack">
                      <div v-for="ver in assetVersions" :key="ver.version_id" class="version-row">
                        <span class="version-badge-pill">v{{ ver.version_number }}</span>
                        <div class="version-info">
                          <a :href="getPublicUrl(ver.file_path)" target="_blank" class="version-link">
                            {{ ver.file_name }}
                          </a>
                          <span class="version-submeta">
                            {{ formatFileSize(ver.file_size) }} · {{ ver.author }} · {{ formatDate(ver.created_at) }}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Transition>
      </Teleport>

    </div>
  </DashboardLayout>
</template>

<style scoped>
/* Main Container */
.creative-assets-container {
  padding: 32px 40px;
  background-color: #f8fafc;
  min-height: 100vh;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  color: #0f172a;
}

/* 1. Hero Header Card */
.hero-header-card {
  background: #ffffff;
  border-radius: 18px;
  padding: 28px 32px;
  border: 1px solid #eef2f6;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02), 0 6px 16px rgba(15, 23, 42, 0.02);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 24px;
  margin-bottom: 24px;
}

.hero-badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: #eff6ff;
  color: #0152cc;
  padding: 4px 12px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.3px;
  text-transform: uppercase;
  margin-bottom: 8px;
}

.pulse-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background-color: #0152cc;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.25);
  animation: pulseAnimation 2s infinite;
}

@keyframes pulseAnimation {
  0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(1, 82, 204, 0.5); }
  70% { transform: scale(1); box-shadow: 0 0 0 6px rgba(1, 82, 204, 0); }
  100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(1, 82, 204, 0); }
}

.hero-title-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.hero-main-title {
  font-size: 26px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.5px;
}

.assets-count-chip {
  font-size: 12px;
  font-weight: 700;
  padding: 3px 10px;
  border-radius: 999px;
  background: #f1f5f9;
  color: #475569;
}

.hero-subtitle {
  font-size: 13.5px;
  color: #64748b;
  margin: 6px 0 0;
  max-width: 620px;
  line-height: 1.5;
}

.hero-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
}

.hero-project-select-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.select-icon {
  position: absolute;
  left: 12px;
  color: #0152cc;
  pointer-events: none;
}

.hero-project-select {
  padding: 10px 16px 10px 36px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  color: #1e293b;
  font-size: 13px;
  font-weight: 600;
  outline: none;
  cursor: pointer;
  transition: all 0.18s;
  min-width: 200px;
}

.hero-project-select:focus {
  border-color: #0152cc;
  background: #ffffff;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.1);
}

.btn-action-refresh {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #475569;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.18s ease;
}

.btn-action-refresh:hover {
  background: #f1f5f9;
  color: #0f172a;
  border-color: #cbd5e1;
}

.btn-action-refresh.spinning svg {
  animation: spin 0.6s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

/* 2. Controls & Filter Bar */
.controls-card {
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 16px;
  padding: 14px 20px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 20px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.015);
}

.controls-left {
  display: flex;
  align-items: center;
  gap: 14px;
  flex: 1;
  flex-wrap: wrap;
}

.search-field-wrapper {
  position: relative;
  width: 100%;
  max-width: 320px;
}

.search-input-icon {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: #94a3b8;
  pointer-events: none;
}

.search-input-element {
  width: 100%;
  padding: 9px 34px 9px 36px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  color: #0f172a;
  font-size: 13px;
  font-family: inherit;
  outline: none;
  box-sizing: border-box;
  transition: all 0.18s ease;
}

.search-input-element:focus {
  background: #ffffff;
  border-color: #0152cc;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.1);
}

.search-clear-btn {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  background: none;
  border: none;
  color: #94a3b8;
  cursor: pointer;
  font-size: 12px;
  padding: 2px;
}

.search-clear-btn:hover {
  color: #ef4444;
}

.status-tab-group {
  display: flex;
  align-items: center;
  gap: 4px;
  background: #f1f5f9;
  padding: 4px;
  border-radius: 10px;
}

.status-tab-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: #64748b;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}

.status-tab-btn:hover {
  color: #0f172a;
}

.status-tab-btn.active {
  background: #ffffff;
  color: #0152cc;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

.status-tab-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.tab-count-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(100, 116, 139, 0.12);
  color: inherit;
}

.controls-right {
  display: flex;
  align-items: center;
  gap: 12px;
}

.type-select,
.sort-select {
  padding: 7px 12px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #334155;
  font-size: 12.5px;
  font-weight: 600;
  outline: none;
  cursor: pointer;
}

.type-select:focus,
.sort-select:focus {
  border-color: #0152cc;
}

.sort-selector-wrapper {
  display: flex;
  align-items: center;
  gap: 6px;
}

.sort-label {
  font-size: 12px;
  font-weight: 600;
  color: #64748b;
}

.view-mode-toggle {
  display: flex;
  align-items: center;
  gap: 2px;
  background: #f1f5f9;
  padding: 3px;
  border-radius: 8px;
}

.view-mode-btn {
  width: 32px;
  height: 32px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: #64748b;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s;
}

.view-mode-btn:hover {
  color: #0f172a;
}

.view-mode-btn.active {
  background: #ffffff;
  color: #0152cc;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
}

/* Active Filter Banner */
.active-filter-banner {
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  border-radius: 12px;
  padding: 10px 18px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
  font-size: 13px;
  color: #1e40af;
}

.btn-clear-all-filters {
  background: none;
  border: none;
  color: #0152cc;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  padding: 4px 8px;
  border-radius: 6px;
}

.btn-clear-all-filters:hover {
  background: #dbeafe;
}

/* Skeletons & Empty State */
.skeleton-gallery-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 20px;
}

.skeleton-asset-card {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 16px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.skeleton-media-preview {
  height: 180px;
  background: linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%);
  background-size: 200% 100%;
  animation: shimmer 1.5s infinite;
}

.skeleton-body {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.skeleton-line {
  background: linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%);
  background-size: 200% 100%;
  animation: shimmer 1.5s infinite;
  border-radius: 4px;
}

.skeleton-title { width: 70%; height: 18px; }
.skeleton-meta { width: 45%; height: 14px; }
.skeleton-actions { width: 100%; height: 30px; }

@keyframes shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}

.empty-state-card {
  background: #ffffff;
  border: 1px dashed #cbd5e1;
  border-radius: 18px;
  padding: 60px 24px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.empty-icon-circle {
  width: 72px;
  height: 72px;
  border-radius: 20px;
  background: #f1f5f9;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 8px;
}

.empty-title {
  font-size: 18px;
  font-weight: 700;
  color: #1e293b;
  margin: 0;
}

.empty-subtext {
  font-size: 13.5px;
  color: #64748b;
  max-width: 420px;
  margin: 0;
}

.btn-reset-filters {
  padding: 9px 18px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #0152cc;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-reset-filters:hover {
  background: #eff6ff;
  border-color: #bfdbfe;
}

/* 3. Grid View: Asset Cards */
.assets-gallery-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 20px;
}

.asset-gallery-card {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 16px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.015);
  cursor: pointer;
  transition: all 0.22s cubic-bezier(0.16, 1, 0.3, 1);
  position: relative;
}

.asset-gallery-card:hover {
  transform: translateY(-4px);
  border-color: #cbd5e1;
  box-shadow: 0 12px 28px rgba(15, 23, 42, 0.07);
}

.card-media-wrap {
  position: relative;
  width: 100%;
  height: 180px;
  background: #f1f5f9;
  overflow: hidden;
}

.card-preview-media {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.3s ease;
}

.asset-gallery-card:hover .card-preview-media {
  transform: scale(1.04);
}

.card-media-fallback {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
}

.fallback-icon {
  font-size: 38px;
}

.fallback-ext {
  font-size: 11px;
  font-weight: 700;
  color: #64748b;
  letter-spacing: 0.5px;
}

.card-top-badges {
  position: absolute;
  top: 10px;
  left: 10px;
  right: 10px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  z-index: 2;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.status-pending { background: rgba(254, 243, 199, 0.92); color: #92400e; }
.status-revision { background: rgba(254, 226, 226, 0.92); color: #991b1b; }
.status-approved { background: rgba(209, 250, 229, 0.92); color: #065f46; }
.status-draft { background: rgba(241, 245, 249, 0.92); color: #475569; }
.status-progress { background: rgba(224, 242, 254, 0.92); color: #0284c7; }

.version-chip {
  font-size: 11px;
  font-weight: 800;
  padding: 2px 7px;
  border-radius: 6px;
  background: rgba(15, 23, 42, 0.75);
  color: #ffffff;
  backdrop-filter: blur(6px);
}

.card-media-hover-overlay {
  position: absolute;
  inset: 0;
  background: rgba(15, 23, 42, 0.35);
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.2s ease;
  z-index: 3;
}

.asset-gallery-card:hover .card-media-hover-overlay {
  opacity: 1;
}

.btn-inspect-overlay {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: 8px;
  border: none;
  background: #ffffff;
  color: #0152cc;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  transform: translateY(4px);
  transition: all 0.2s;
}

.asset-gallery-card:hover .btn-inspect-overlay {
  transform: translateY(0);
}

.btn-inspect-overlay:hover {
  background: #0152cc;
  color: #ffffff;
}

/* Card Body */
.card-info-body {
  padding: 14px 16px 16px;
}

.card-project-tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-weight: 600;
  color: #0152cc;
  background: #eff6ff;
  padding: 2px 8px;
  border-radius: 5px;
  margin-bottom: 8px;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-asset-title {
  font-size: 14.5px;
  font-weight: 700;
  color: #0f172a;
  margin: 0 0 8px;
  line-height: 1.35;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color 0.15s;
}

.asset-gallery-card:hover .card-asset-title {
  color: #0152cc;
}

.card-attribution-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11.5px;
  color: #64748b;
}

.author-chip {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.author-avatar {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #e0e7ff;
  color: #4338ca;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 9px;
  font-weight: 700;
  flex-shrink: 0;
}

.author-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}

.file-size-badge {
  font-size: 10.5px;
  font-weight: 600;
  color: #94a3b8;
}

/* Card Action Bar */
.card-action-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 14px 12px;
  border-top: 1px solid #f1f5f9;
  background: #fafbfc;
}

.btn-card-detail {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 12px;
  border-radius: 6px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #334155;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}
.btn-card-detail:hover {
  background: #f1f5f9;
  border-color: #94a3b8;
  color: #0f172a;
}

.quick-review-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.btn-review-act {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 9px;
  border-radius: 6px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s;
}

.approve-act {
  color: #059669;
}
.approve-act:hover,
.approve-act.active {
  background: #ecfdf5;
  border-color: #a7f3d0;
  color: #047857;
}

.revise-act {
  color: #d97706;
}
.revise-act:hover,
.revise-act.active {
  background: #fffbeb;
  border-color: #fde68a;
  color: #b45309;
}

.secondary-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.icon-action-btn {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s;
}

.icon-action-btn:hover {
  background: #f1f5f9;
  color: #0152cc;
  border-color: #cbd5e1;
}

/* 4. List / Table View */
.table-view-card {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 18px;
  overflow: hidden;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.015);
}

.table-scroll-wrapper {
  overflow-x: auto;
}

.assets-data-table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
  font-size: 13px;
}

.assets-data-table th {
  padding: 14px 18px;
  background: #f8fafc;
  color: #64748b;
  font-size: 11.5px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.4px;
  border-bottom: 1px solid #edf0f4;
}

.assets-data-table td {
  padding: 14px 18px;
  border-bottom: 1px solid #f1f5f9;
  vertical-align: middle;
}

.table-row-clickable {
  cursor: pointer;
  transition: background-color 0.15s;
}

.table-row-clickable:hover {
  background-color: #f8fafc;
}

.tbl-asset-preview-block {
  display: flex;
  align-items: center;
  gap: 12px;
}

.tbl-thumb-wrap {
  width: 44px;
  height: 44px;
  border-radius: 8px;
  background: #f1f5f9;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.tbl-thumb-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.tbl-thumb-icon {
  font-size: 18px;
}

.tbl-title-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.tbl-asset-name {
  font-weight: 700;
  color: #0f172a;
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tbl-file-name {
  font-size: 11.5px;
  color: #94a3b8;
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tbl-project-badge {
  font-size: 11.5px;
  font-weight: 600;
  color: #0152cc;
  background: #eff6ff;
  padding: 3px 8px;
  border-radius: 6px;
}

.tbl-author-cell {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 500;
  color: #334155;
  font-size: 12.5px;
}

.author-avatar-sm {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: #e0e7ff;
  color: #4338ca;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 9px;
  font-weight: 700;
}

.td-size,
.td-date {
  font-size: 12px;
  color: #64748b;
}

.text-right {
  text-align: right;
}

.tbl-actions-wrap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.tbl-icon-btn {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s;
}

.tbl-icon-btn:hover {
  background: #eff6ff;
  color: #0152cc;
  border-color: #bfdbfe;
}

.approve-tbl-btn:hover,
.approve-tbl-btn.active {
  background: #ecfdf5;
  color: #059669;
  border-color: #a7f3d0;
}

.revise-tbl-btn:hover,
.revise-tbl-btn.active {
  background: #fffbeb;
  color: #d97706;
  border-color: #fde68a;
}

.tbl-open-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 10px;
  border-radius: 6px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #0152cc;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s;
}

.tbl-open-btn:hover {
  background: #0152cc;
  color: #ffffff;
  border-color: #0152cc;
}

/* Modals */
.modal-fade-enter-active,
.modal-fade-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.modal-fade-enter-from,
.modal-fade-leave-to {
  opacity: 0;
  transform: scale(0.98);
}

.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.6);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 16px;
  overflow-y: auto;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

.modal-card {
  background: #ffffff;
  border-radius: 20px;
  width: 100%;
  max-width: 580px;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25);
  overflow: hidden;
}

.detail-modal-card {
  max-width: 960px;
  max-height: 88vh;
}

.modal-header {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 20px 26px;
  background: linear-gradient(180deg, #f8fafc 0%, #ffffff 100%);
  border-bottom: 1px solid #eef2f6;
}

.header-icon-badge {
  width: 42px;
  height: 42px;
  border-radius: 12px;
  background: #eff6ff;
  color: #0152cc;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.comment-badge-icon {
  background: #fef3c7;
  color: #d97706;
}

.header-titles {
  flex: 1;
  min-width: 0;
}

.modal-title {
  font-size: 17px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}

.modal-subtitle {
  font-size: 12px;
  color: #64748b;
  margin: 2px 0 0;
}

.modal-close-btn {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s;
}

.modal-close-btn:hover {
  background: #f1f5f9;
  color: #0f172a;
}

.modal-body-form {
  padding: 22px 26px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.asset-target-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  font-size: 12.5px;
}

.target-label {
  color: #64748b;
  font-weight: 600;
}

.target-name {
  font-weight: 700;
  color: #0f172a;
  flex: 1;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.form-label {
  font-size: 12px;
  font-weight: 600;
  color: #334155;
}

.req {
  color: #ef4444;
}

.form-textarea {
  width: 100%;
  padding: 10px 14px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #fcfdfe;
  font-size: 13.5px;
  font-family: inherit;
  outline: none;
  resize: vertical;
  min-height: 90px;
  box-sizing: border-box;
}

.form-textarea:focus {
  border-color: #0152cc;
  background: #ffffff;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.1);
}

.modal-footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding-top: 10px;
  border-top: 1px solid #f1f5f9;
}

.btn-secondary {
  padding: 9px 18px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #475569;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-secondary:hover {
  background: #f8fafc;
  color: #0f172a;
}

.btn-primary {
  padding: 9px 20px;
  border-radius: 8px;
  border: none;
  background: #0152cc;
  color: #ffffff;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-primary:hover:not(:disabled) {
  background: #0143a8;
}

.btn-primary:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.spinner-sm {
  width: 14px;
  height: 14px;
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-top-color: #ffffff;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}

/* Detail Modal 2-Pane Body */
.detail-modal-body {
  display: grid;
  grid-template-columns: 1.1fr 1fr;
  gap: 20px;
  padding: 22px 26px;
  overflow-y: auto;
  flex: 1;
}

.detail-left-pane {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.detail-preview-frame {
  width: 100%;
  min-height: 280px;
  max-height: 380px;
  background: #0f172a;
  border-radius: 12px;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}

.detail-preview-img {
  width: 100%;
  height: 100%;
  max-height: 380px;
  object-fit: contain;
  cursor: zoom-in;
}

.detail-fallback-frame {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  color: #ffffff;
}

.detail-fallback-icon {
  font-size: 54px;
}

.detail-fallback-name {
  font-size: 13px;
  color: #cbd5e1;
}

.detail-action-bar {
  display: flex;
  gap: 10px;
}

.btn-detail-act {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 10px 14px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-detail-approve {
  background: #ecfdf5;
  color: #047857;
  border-color: #a7f3d0;
}
.btn-detail-approve:hover,
.btn-detail-approve.active {
  background: #10b981;
  color: #ffffff;
  border-color: #10b981;
}

.btn-detail-revise {
  background: #fffbeb;
  color: #b45309;
  border-color: #fde68a;
}
.btn-detail-revise:hover,
.btn-detail-revise.active {
  background: #f59e0b;
  color: #ffffff;
  border-color: #f59e0b;
}

.btn-detail-open {
  background: #ffffff;
  color: #475569;
}
.btn-detail-open:hover {
  background: #f1f5f9;
  color: #0f172a;
}

.detail-right-pane {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.detail-meta-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  padding: 14px;
  background: #f8fafc;
  border-radius: 12px;
}

.meta-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.meta-k {
  font-size: 10.5px;
  font-weight: 700;
  color: #94a3b8;
  text-transform: uppercase;
}

.meta-v {
  font-size: 12.5px;
  font-weight: 600;
  color: #1e293b;
}

.detail-comments-box,
.detail-versions-box {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.box-sub-header {
  font-size: 12px;
  font-weight: 700;
  color: #475569;
  text-transform: uppercase;
  letter-spacing: 0.4px;
}

.feed-state-text {
  font-size: 12px;
  color: #94a3b8;
  padding: 10px 0;
  text-align: center;
}

.comments-scroll-stack {
  max-height: 160px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.comment-bubble {
  background: #f8fafc;
  border-radius: 8px;
  padding: 8px 12px;
  font-size: 12px;
}

.bubble-header {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 2px;
}

.bubble-author {
  font-weight: 700;
  color: #0f172a;
}

.bubble-time {
  font-size: 10.5px;
  color: #94a3b8;
  margin-left: auto;
}

.bubble-del-btn {
  background: none;
  border: none;
  color: #ef4444;
  cursor: pointer;
  font-size: 11px;
}

.bubble-body {
  margin: 0;
  color: #334155;
  line-height: 1.4;
}

.inline-comment-composer {
  display: flex;
  gap: 8px;
  margin-top: 4px;
}

.inline-input {
  flex: 1;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  font-size: 12.5px;
  outline: none;
}

.inline-input:focus {
  border-color: #0152cc;
}

.inline-send-btn {
  padding: 8px 14px;
  border-radius: 8px;
  border: none;
  background: #0152cc;
  color: #ffffff;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.inline-send-btn:disabled {
  opacity: 0.6;
}

.versions-list-stack {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 140px;
  overflow-y: auto;
}

.version-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px;
  background: #f8fafc;
  border-radius: 6px;
}

.version-badge-pill {
  font-size: 10.5px;
  font-weight: 800;
  padding: 2px 6px;
  background: #e2e8f0;
  color: #334155;
  border-radius: 4px;
}

.version-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.version-link {
  font-size: 12px;
  font-weight: 600;
  color: #0152cc;
  text-decoration: none;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.version-link:hover {
  text-decoration: underline;
}

.version-submeta {
  font-size: 10.5px;
  color: #94a3b8;
}

/* Responsive */
@media (max-width: 1440px) {
  .assets-gallery-grid {
    grid-template-columns: repeat(3, 1fr);
  }
}

@media (max-width: 1100px) {
  .assets-gallery-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  .detail-modal-body {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 768px) {
  .creative-assets-container {
    padding: 20px 16px;
  }
  .assets-gallery-grid {
    grid-template-columns: 1fr;
  }
  .hero-header-card {
    flex-direction: column;
    align-items: flex-start;
  }
  .hero-actions {
    width: 100%;
    flex-direction: column;
    align-items: stretch;
  }
  .controls-card {
    flex-direction: column;
    align-items: stretch;
  }
  .controls-left, .controls-right {
    flex-direction: column;
    align-items: stretch;
  }
  .search-field-wrapper {
    max-width: 100%;
  }
}

.locked-asset-notice {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  background: #f1f5f9;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
  color: #475569;
}

.locked-asset-inline-notice {
  font-size: 12px;
  font-weight: 500;
  color: #64748b;
  background: #f8fafc;
  border: 1px dashed #cbd5e1;
  border-radius: 6px;
  padding: 8px 12px;
  text-align: center;
}
</style>