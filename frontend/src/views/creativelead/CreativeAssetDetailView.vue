<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../stores/auth'
import { resolveProjectStatus } from '../../utils/projectStatus'
import { notifyTelegramAssetApproved, notifyTelegramRevisionRequested, notifyTelegramCommentAdded } from '../../services/telegramService'
import { deleteAssetStorage, deleteStorageFiles } from '../../utils/storageCleanup'
import AssetAnnotator from '../../components/AssetAnnotator.vue'
import VersionComparer from '../../components/VersionComparer.vue'
import Breadcrumbs from '../../components/common/Breadcrumbs.vue'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const isAdmin = computed(() => route.path.startsWith('/admin') || authStore.userRole === 'Admin')

const breadcrumbs = computed(() => {
  if (!asset.value) return []
  if (isAdmin.value) {
    return [
      { label: 'Admin', to: '/admin/dashboard' },
      { label: 'Creative Assets', to: '/admin/assets' },
      { label: asset.value.project_name || 'Project', to: `/admin/projects?projectId=${asset.value.project_id}` },
      { label: asset.value.asset_name || 'Asset' }
    ]
  }
  return [
    { label: 'Creative Lead', to: '/creativelead/dashboard' },
    { label: 'Creative Assets', to: '/creativelead/assets' },
    { label: asset.value.project_name || 'Project', to: `/creativelead/projects/${asset.value.project_id}` },
    { label: asset.value.asset_name || 'Asset' }
  ]
})

const showCompareModal = ref(false)
const asset = ref(null)
const loading = ref(true)
const assetVersions = ref([])
const selectedVersion = ref(null)

const previewAsset = computed(() => {
  if (!asset.value) return null
  if (selectedVersion.value) {
    return {
      ...asset.value,
      file_name: selectedVersion.value.file_name,
      file_path: selectedVersion.value.file_path,
      file_type: selectedVersion.value.file_type,
      file_size: selectedVersion.value.file_size,
      current_version: selectedVersion.value.version_number,
    }
  }
  return asset.value
})

const isProjectCompleted = computed(() => {
  return asset.value?.project_status === 'Completed'
})

const computedVersions = computed(() => {
  if (assetVersions.value.length > 0) {
    return assetVersions.value
  }
  if (asset.value) {
    return [{
      version_id: 'current',
      version_number: asset.value.current_version || 1,
      file_name: asset.value.file_name,
      file_path: asset.value.file_path,
      file_type: asset.value.file_type,
      file_size: asset.value.file_size,
      author: asset.value.author || 'Unknown',
      created_at: asset.value.created_at || new Date().toISOString(),
      isActive: true,
      isApproved: asset.value.status === 'Approved'
    }]
  }
  return []
})
const versionsLoading = ref(false)
const assetComments = ref([])
const commentsLoading = ref(false)

// Version Approval Modal
const showApproveModal = ref(false)
const versionToApprove = ref(null)
const approveSubmitting = ref(false)

// Version Revision Modal
const showRevisionModal = ref(false)
const versionToRevise = ref(null)
const revisionFeedback = ref('')
const revisionSubmitting = ref(false)
const presetRevisionTags = [
  'Fix Typos / Copy',
  'Color / Palette Adjustment',
  'Layout / Alignment',
  'Logo / Branding Update',
  'Re-export / Higher Resolution'
]

function openRevisionModal(ver = null) {
  if (isAdmin.value || isProjectCompleted.value) return
  if (ver) {
    versionToRevise.value = ver
  } else if (selectedVersion.value) {
    versionToRevise.value = selectedVersion.value
  } else {
    const curVerNum = Number(asset.value?.current_version) || 1
    const activeVer = computedVersions.value.find(v => Number(v.version_number) === curVerNum) || computedVersions.value[0]
    versionToRevise.value = activeVer || asset.value
  }
  revisionFeedback.value = ''
  showRevisionModal.value = true
}

function addPresetTag(tag) {
  if (!revisionFeedback.value.trim()) {
    revisionFeedback.value = `[${tag}]: `
  } else {
    revisionFeedback.value = revisionFeedback.value.trim() + `\n[${tag}]: `
  }
}

function getVersionStatusInfo(ver) {
  if (!asset.value || !ver) return { label: 'Unknown', class: 'pending', icon: '⏳', code: 'pending' }
  const vNum = Number(ver.version_number) || 1
  const curVerNum = Number(asset.value.current_version) || 1
  const assetStatus = asset.value.status

  if (vNum === curVerNum) {
    if (assetStatus === 'Approved') {
      return { label: 'Approved Final', class: 'approved', icon: '✓', code: 'approved' }
    }
    if (assetStatus === 'Revision') {
      return { label: 'Needs Revision', class: 'revision', icon: '⚠️', code: 'revision' }
    }
    if (assetStatus === 'In Progress') {
      return { label: 'In Progress', class: 'in-progress', icon: '⚡', code: 'in-progress' }
    }
    return { label: 'Waiting for Feedback', class: 'pending', icon: '⏳', code: 'pending' }
  }

  if (vNum < curVerNum) {
    return { label: 'Previous (Revised)', class: 'superseded', icon: '↺', code: 'superseded' }
  }

  return { label: 'In Review (Newer)', class: 'pending', icon: '⏳', code: 'pending' }
}

// Comment modal
const showCommentModal = ref(false)
const newComment = ref('')
const commentLoading = ref(false)

// Version upload modal
const showVersionModal = ref(false)
const versionUploadLoading = ref(false)
const versionFile = ref(null)

// Delete confirmation
const showDeleteConfirm = ref(false)
const deleteLoading = ref(false)

function getStatusClass(status) {
  const map = {
    'Approved': 'approved',
    'Pending': 'pending',
    'Revision': 'revision',
    'Draft': 'pending',
  }
  return map[status] || 'pending'
}

function formatDate(dateStr) {
  if (!dateStr) return 'N/A'
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric'
  })
}

function formatDateTime(dateStr) {
  if (!dateStr) return 'N/A'
  return new Date(dateStr).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  })
}

function formatFileSize(bytes) {
  if (!bytes) return 'N/A'
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

function handleHorizontalWheel(e) {
  const container = e.currentTarget
  if (container && container.scrollWidth > container.clientWidth) {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      container.scrollLeft += e.deltaY
    }
  }
}

function getFileIcon(fileType) {
  if (!fileType) return '📄'
  if (fileType.startsWith('image/')) return '🖼️'
  if (fileType.startsWith('video/')) return '🎬'
  if (fileType.startsWith('audio/')) return '🎵'
  if (fileType.includes('pdf')) return '📕'
  if (fileType.includes('zip') || fileType.includes('rar')) return '📦'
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
  window.open(getPublicUrl(url), '_blank')
}

function goBack() {
  if (isAdmin.value) {
    router.push({ name: 'admin-assets' })
  } else {
    router.push({ name: 'creativelead-assets' })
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

// Derive project status from assets table statuses
function getDerivedProjectStatusFromAssets(assets, existingStatus = null, startDate = null) {
  if (existingStatus === 'Completed') return 'Completed'
  if (!assets || assets.length === 0) {
    return resolveProjectStatus(existingStatus || 'Pending', startDate)
  }
  
  const statuses = assets.map(a => a.status)
  const allApproved = statuses.every(s => s === 'Approved')
  const anyRevision = statuses.some(s => s === 'Revision')
  const anyPending = statuses.some(s => s === 'Pending' || s === 'Draft')
  
  if (allApproved) return 'Approved'
  if (anyRevision) return 'In Progress'
  if (anyPending) return 'In Progress'
  return 'In Progress'
}

// Sync project status in the database based on all assets in the project
async function syncProjectStatus(projectId) {
  if (!projectId) return
  try {
    const { data: assets, error } = await supabase
      .from('assets')
      .select('status')
      .eq('project_id', projectId)
    if (error) throw error
    
    const { data: curProj } = await supabase
      .from('projects')
      .select('status, completed_date, start_date')
      .eq('project_id', projectId)
      .single()

    const derivedStatus = getDerivedProjectStatusFromAssets(assets || [], curProj?.status, curProj?.start_date)
    const updatePayload = { status: derivedStatus }
    if (derivedStatus === 'Completed' && !curProj?.completed_date) {
      updatePayload.completed_date = new Date().toISOString()
    }
    
    await supabase
      .from('projects')
      .update(updatePayload)
      .eq('project_id', projectId)
  } catch (err) {
    console.error('syncProjectStatus error', err)
  }
}

async function fetchAsset() {
  const assetId = route.params.assetId
  if (!assetId) {
    goBack()
    return
  }

  loading.value = true
  try {
    const { data, error } = await supabase
      .from('assets')
      .select('*, users!assets_uploaded_by_fkey(name), projects!assets_project_id_fkey(project_name, status), approvedBy:users!assets_approved_by_fkey(name)')
      .eq('asset_id', assetId)
      .single()

    if (error) throw error
    if (!data) {
      goBack()
      return
    }

    asset.value = {
      asset_id: data.asset_id,
      asset_name: data.asset_name,
      project_id: data.project_id,
      project_name: data.projects?.project_name || 'Unknown Project',
      project_status: data.projects?.status || null,
      uploaded_by: data.uploaded_by,
      file_name: data.file_name,
      file_path: data.file_path,
      file_type: data.file_type,
      file_size: data.file_size,
      current_version: data.current_version || 1,
      status: data.status || 'Pending',
      author: data.users?.name || 'Unknown',
      approved_by: data.approved_by || null,
      approved_by_name: data.approvedBy?.name || null,
      date: formatDate(data.created_at),
      created_at: data.created_at,
      cover_url: data.cover_url || null,
      raw: data,
    }

    // Fetch versions
    await fetchVersions(assetId)
    // Fetch comments
    await fetchComments(assetId)
  } catch (err) {
    console.error('fetchAsset error', err)
    goBack()
  } finally {
    loading.value = false
  }
}

async function fetchVersions(assetId) {
  versionsLoading.value = true
  try {
    let { data, error } = await supabase
      .from('asset_versions')
      .select('*, users!asset_versions_uploaded_by_fkey(name)')
      .eq('asset_id', assetId)
      .order('created_at', { ascending: true })
    if (error) throw error

    let rawList = data || []

    // If no versions exist in asset_versions table yet, backfill v1 from current asset
    if (rawList.length === 0 && asset.value) {
      try {
        const { data: inserted, error: insErr } = await supabase.from('asset_versions').insert({
          asset_id: assetId,
          version_number: 1,
          uploaded_by: asset.value.uploaded_by,
          file_name: asset.value.file_name,
          file_path: asset.value.file_path,
          file_type: asset.value.file_type,
          file_size: asset.value.file_size,
        }).select('*, users!asset_versions_uploaded_by_fkey(name)')
        if (!insErr && inserted && inserted.length > 0) {
          rawList = inserted
        }
      } catch (backfillErr) {
        console.warn('Auto backfill version notice:', backfillErr)
      }
    }

    // CHECK FOR AND RESOLVE DUPLICATES IN DATABASE
    if (rawList.length > 1) {
      // 1. Detect and remove identical duplicate records (same file_path and same version_number)
      const seenKey = new Set()
      const toDeleteIds = []
      const dedupedRaw = []

      for (const item of rawList) {
        const key = `${item.version_number}-${item.file_path}`
        if (seenKey.has(key)) {
          toDeleteIds.push(item.version_id)
        } else {
          seenKey.add(key)
          dedupedRaw.push(item)
        }
      }

      if (toDeleteIds.length > 0) {
        // Collect duplicate version file paths to delete from storage
        supabase
          .from('asset_versions')
          .select('file_path')
          .in('version_id', toDeleteIds)
          .then(({ data: toDelFiles }) => {
            if (toDelFiles && toDelFiles.length > 0) {
              const paths = toDelFiles.map(f => f.file_path).filter(Boolean)
              if (paths.length > 0) deleteStorageFiles('assets', paths)
            }
          })
          .catch(e => console.warn('Clean duplicate version storage files error:', e))

        supabase.from('asset_versions').delete().in('version_id', toDeleteIds)
          .then(() => {})
          .catch(e => console.warn('Clean duplicate records notice:', e))
        rawList = dedupedRaw
      }

      // 2. Check if multiple rows still share the same version_number (e.g. two rows both labeled v2)
      const numCount = {}
      for (const item of rawList) {
        const num = Number(item.version_number) || 1
        numCount[num] = (numCount[num] || 0) + 1
      }
      const hasDupNum = Object.values(numCount).some(c => c > 1)
      if (hasDupNum) {
        // Re-sequence chronologically: 1, 2, 3...
        rawList.sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0))
        for (let i = 0; i < rawList.length; i++) {
          const expectedNum = i + 1
          if (Number(rawList[i].version_number) !== expectedNum) {
            const rowId = rawList[i].version_id
            rawList[i].version_number = expectedNum
            supabase.from('asset_versions')
              .update({ version_number: expectedNum })
              .eq('version_id', rowId)
              .then(() => {})
              .catch(err => console.warn('Resequence version notice:', err))
          }
        }
      }
    }

    // Check audit_logs if v1 is missing and current_version >= 2
    if (rawList.length === 1 && Number(rawList[0].version_number) >= 2) {
      try {
        const { data: auditLogs } = await supabase
          .from('audit_logs')
          .select('*')
          .eq('table_name', 'assets')
          .eq('record_id', assetId)
          .order('created_at', { ascending: true })

        if (auditLogs && auditLogs.length > 0) {
          for (const log of auditLogs) {
            const old = log.old_data
            if (old && old.file_path && !rawList.some(r => r.file_path === old.file_path)) {
              const oldNum = Number(old.current_version) || 1
              if (!rawList.some(r => Number(r.version_number) === oldNum)) {
                const { data: restored } = await supabase
                  .from('asset_versions')
                  .insert({
                    asset_id: assetId,
                    version_number: oldNum,
                    uploaded_by: old.uploaded_by || log.changed_by,
                    file_name: old.file_name,
                    file_path: old.file_path,
                    file_type: old.file_type,
                    file_size: old.file_size,
                  })
                  .select('*, users!asset_versions_uploaded_by_fkey(name)')
                if (restored && restored[0]) {
                  rawList.push(restored[0])
                }
              }
            }
          }
        }
      } catch (logErr) {
        console.warn('Audit logs check notice:', logErr)
      }
    }

    // Map rows with active and approved indicators
    let list = rawList.map(v => {
      const vNum = Number(v.version_number) || 1
      const activeNum = Number(selectedVersion.value?.version_number || asset.value?.current_version)
      const curAssetNum = Number(asset.value?.current_version)
      return {
        ...v,
        version_number: vNum,
        author: v.users?.name || 'Unknown',
        isActive: vNum === activeNum,
        isApproved: asset.value?.status === 'Approved' && vNum === curAssetNum,
      }
    })

    // If current asset version is not yet in list, include it
    const curVerNum = Number(asset.value?.current_version) || 1
    if (asset.value && !list.some(v => Number(v.version_number) === curVerNum)) {
      list.push({
        version_id: `curr-${curVerNum}`,
        asset_id: assetId,
        version_number: curVerNum,
        file_name: asset.value.file_name,
        file_path: asset.value.file_path,
        file_type: asset.value.file_type,
        file_size: asset.value.file_size,
        author: asset.value.author || 'Unknown',
        created_at: asset.value.created_at || new Date().toISOString(),
        isActive: curVerNum === Number(selectedVersion.value?.version_number || asset.value?.current_version),
        isApproved: asset.value?.status === 'Approved',
      })
    }

    // Deduplicate strictly by version_number (unique entry per version number)
    const uniqueMap = new Map()
    for (const v of list) {
      if (!uniqueMap.has(v.version_number)) {
        uniqueMap.set(v.version_number, v)
      }
    }
    const finalVersions = Array.from(uniqueMap.values())
    finalVersions.sort((a, b) => b.version_number - a.version_number)

    assetVersions.value = finalVersions

    // Keep selectedVersion in sync with updated list
    if (selectedVersion.value) {
      const match = finalVersions.find(v => Number(v.version_number) === Number(selectedVersion.value.version_number))
      selectedVersion.value = match || null
    }
  } catch (err) {
    console.error('fetchVersions error', err)
  } finally {
    versionsLoading.value = false
  }
}

function isVersionSelected(ver) {
  if (selectedVersion.value) {
    return ver.version_number === selectedVersion.value.version_number
  }
  return ver.version_number === asset.value?.current_version
}

function selectVersion(ver) {
  if (selectedVersion.value?.version_number === ver.version_number) {
    selectedVersion.value = null
  } else {
    selectedVersion.value = ver
  }
}

function openApproveModal(ver = null) {
  if (isAdmin.value || isProjectCompleted.value) return
  if (ver) {
    versionToApprove.value = ver
  } else if (selectedVersion.value) {
    versionToApprove.value = selectedVersion.value
  } else {
    const activeVer = computedVersions.value.find(v => v.isActive) || computedVersions.value[0]
    versionToApprove.value = activeVer || asset.value
  }
  showApproveModal.value = true
}

async function confirmApproveVersion() {
  if (isAdmin.value || isProjectCompleted.value || !asset.value || !versionToApprove.value) return
  approveSubmitting.value = true
  try {
    const target = versionToApprove.value
    const userId = authStore.user?.id

    // 1. Update assets table with the approved version data
    const updatePayload = {
      status: 'Approved',
      approved_by: userId || null,
      file_name: target.file_name,
      file_path: target.file_path,
      file_type: target.file_type,
      file_size: target.file_size,
      current_version: Number(target.version_number),
    }

    const { error: assetErr } = await supabase
      .from('assets')
      .update(updatePayload)
      .eq('asset_id', asset.value.asset_id)
    if (assetErr) throw assetErr

    // 2. Ensure target version exists in asset_versions table
    const { data: existingApproved } = await supabase
      .from('asset_versions')
      .select('version_id')
      .eq('asset_id', asset.value.asset_id)
      .eq('version_number', Number(target.version_number))

    if (!existingApproved || existingApproved.length === 0) {
      await supabase.from('asset_versions').insert({
        asset_id: asset.value.asset_id,
        version_number: Number(target.version_number),
        uploaded_by: target.uploaded_by || asset.value.uploaded_by || userId,
        file_name: target.file_name,
        file_path: target.file_path,
        file_type: target.file_type,
        file_size: target.file_size,
      })
    }

    // Keep ALL versions intact (v1, v2, v3...) - do not delete other versions

    // 3. Dispatch Telegram Notification
    notifyTelegramAssetApproved({
      assetId: asset.value.asset_id,
      assetName: asset.value.asset_name,
      projectId: asset.value.project_id,
      approverId: userId,
      approverName: authStore.userName || authStore.user?.email,
      version: Number(target.version_number),
    }).catch(e => console.warn('Telegram approval notification error:', e))

    // 4. Synchronize Project Status & Tasks
    await syncProjectStatus(asset.value.project_id)
    try {
      const { data: matchedTasks } = await supabase
        .from('project_tasks')
        .select('task_id, task_name')
        .eq('project_id', asset.value.project_id)

      if (matchedTasks && matchedTasks.length > 0) {
        const tTarget = matchedTasks.find(t =>
          (t.task_name && asset.value.asset_name && t.task_name.toLowerCase().trim() === asset.value.asset_name.toLowerCase().trim()) ||
          (t.task_name && asset.value.asset_name && t.task_name.toLowerCase().includes(asset.value.asset_name.toLowerCase())) ||
          (t.task_name && asset.value.asset_name && asset.value.asset_name.toLowerCase().includes(t.task_name.toLowerCase()))
        ) || (matchedTasks.length === 1 ? matchedTasks[0] : null)

        if (tTarget) {
          const { error: taskErr } = await supabase
            .from('project_tasks')
            .update({ status: 'Approved' })
            .eq('task_id', tTarget.task_id)

          if (taskErr && taskErr.message?.includes('check constraint')) {
            await supabase.from('project_tasks').update({ status: 'Completed' }).eq('task_id', tTarget.task_id)
          }
        }
      }
    } catch (taskSyncErr) {
      console.warn('Sync project_tasks warning:', taskSyncErr)
    }

    showApproveModal.value = false
    selectedVersion.value = null
    versionToApprove.value = null

    await fetchAsset()
  } catch (err) {
    console.error('confirmApproveVersion error:', err)
    alert('Failed to approve version: ' + (err.message || err))
  } finally {
    approveSubmitting.value = false
  }
}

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

// === STATUS UPDATE & REVISION ===
async function updateStatus(newStatus) {
  if (isAdmin.value || isProjectCompleted.value || !asset.value) return
  if (newStatus === 'Approved') {
    openApproveModal()
    return
  }
  if (newStatus === 'Revision') {
    openRevisionModal()
    return
  }
  try {
    const updateData = { status: newStatus }
    const { error } = await supabase
      .from('assets')
      .update(updateData)
      .eq('asset_id', asset.value.asset_id)
    if (error) throw error

    await syncProjectStatus(asset.value.project_id)
    await fetchAsset()
  } catch (err) {
    console.error('updateStatus error', err)
    alert('Failed to update status: ' + (err.message || err))
  }
}

async function confirmRevision() {
  if (isAdmin.value || isProjectCompleted.value || !asset.value || !versionToRevise.value) return
  if (!revisionFeedback.value.trim()) {
    alert('Please enter feedback explaining what changes are needed.')
    return
  }
  revisionSubmitting.value = true
  try {
    const target = versionToRevise.value
    const vNum = Number(target.version_number) || Number(asset.value.current_version) || 1
    const userId = authStore.user?.id

    // 1. Update asset status to 'Revision', reset approved_by
    const updatePayload = {
      status: 'Revision',
      approved_by: null,
      current_version: vNum,
    }
    const { error: updateErr } = await supabase
      .from('assets')
      .update(updatePayload)
      .eq('asset_id', asset.value.asset_id)
    if (updateErr) throw updateErr

    // 2. Insert comment with revision feedback
    const revisionCommentText = `[Revision Request · v${vNum}]: ${revisionFeedback.value.trim()}`
    const { error: commentErr } = await supabase
      .from('comments')
      .insert({
        asset_id: asset.value.asset_id,
        project_id: asset.value.project_id,
        comment_by: userId,
        comment: revisionCommentText,
      })
    if (commentErr) console.warn('Revision comment insert warning:', commentErr)

    // 3. Dispatch Telegram notification
    notifyTelegramRevisionRequested({
      assetId: asset.value.asset_id,
      assetName: asset.value.asset_name,
      projectId: asset.value.project_id,
      requesterId: userId,
      requesterName: authStore.userName || authStore.user?.email,
      version: vNum,
      feedback: revisionFeedback.value.trim(),
    }).catch(e => console.warn('Telegram revision notification error:', e))

    // 4. Synchronize project status and tasks
    await syncProjectStatus(asset.value.project_id)
    try {
      const { data: matchedTasks } = await supabase
        .from('project_tasks')
        .select('task_id, task_name')
        .eq('project_id', asset.value.project_id)

      if (matchedTasks && matchedTasks.length > 0) {
        const targetTask = matchedTasks.find(t =>
          (t.task_name && asset.value.asset_name && t.task_name.toLowerCase().trim() === asset.value.asset_name.toLowerCase().trim()) ||
          (t.task_name && asset.value.asset_name && t.task_name.toLowerCase().includes(asset.value.asset_name.toLowerCase())) ||
          (t.task_name && asset.value.asset_name && asset.value.asset_name.toLowerCase().includes(t.task_name.toLowerCase()))
        ) || (matchedTasks.length === 1 ? matchedTasks[0] : null)

        if (targetTask) {
          const { error: taskErr } = await supabase
            .from('project_tasks')
            .update({ status: 'Revise' })
            .eq('task_id', targetTask.task_id)

          if (taskErr && taskErr.message?.includes('check constraint')) {
            await supabase.from('project_tasks').update({ status: 'In Progress' }).eq('task_id', targetTask.task_id)
          }
        }
      }
    } catch (taskSyncErr) {
      console.warn('Sync project_tasks warning:', taskSyncErr)
    }

    showRevisionModal.value = false
    versionToRevise.value = null
    revisionFeedback.value = ''

    await fetchAsset()
  } catch (err) {
    console.error('confirmRevision error:', err)
    alert('Failed to request revision: ' + (err.message || err))
  } finally {
    revisionSubmitting.value = false
  }
}

// === VERSION UPLOAD ===
function handleVersionFileChange(e) {
  const f = e.target.files && e.target.files[0]
  if (!f) return
  versionFile.value = f
}

function openVersionModal() {
  if (isAdmin.value || isProjectCompleted.value) return
  versionFile.value = null
  showVersionModal.value = true
}

async function uploadNewVersion() {
  if (isAdmin.value || isProjectCompleted.value || !versionFile.value || !asset.value) {
    alert('Please select a file to upload.')
    return
  }
  versionUploadLoading.value = true
  try {
    const file = versionFile.value
    const timestamp = Date.now()
    const storagePath = `assets/files/${timestamp}-${file.name}`

    const { data: storageData, error: storageError } = await supabase.storage
      .from('assets')
      .upload(storagePath, file, {
        contentType: file.type || 'application/octet-stream',
        upsert: false,
      })
    if (storageError) throw storageError

    const filePath = storageData.path
    const userId = authStore.user?.id
    if (!userId) throw new Error('User not authenticated')

    const existingNums = (assetVersions.value || []).map(v => Number(v.version_number) || 0)
    if (asset.value?.current_version) existingNums.push(Number(asset.value.current_version))
    const maxVer = Math.max(0, ...existingNums)
    const newVersionNumber = maxVer + 1

    // First, preserve the current version in asset_versions if not already there
    const curNum = Number(asset.value.current_version) || 1
    const { data: existingVersions } = await supabase
      .from('asset_versions')
      .select('version_id, version_number')
      .eq('asset_id', asset.value.asset_id)
      .eq('version_number', curNum)

    if (!existingVersions || existingVersions.length === 0) {
      // Save current asset data as the old version record
      const { error: saveOldError } = await supabase
        .from('asset_versions')
        .insert({
          asset_id: asset.value.asset_id,
          version_number: curNum,
          uploaded_by: asset.value.uploaded_by || userId,
          file_name: asset.value.file_name,
          file_path: asset.value.file_path,
          file_type: asset.value.file_type,
          file_size: asset.value.file_size,
        })
      if (saveOldError) throw saveOldError
    }

    // Update the assets table with new version info
    const { error: updateError } = await supabase
      .from('assets')
      .update({
        file_name: file.name,
        file_path: filePath,
        file_type: file.type || 'application/octet-stream',
        file_size: file.size,
        current_version: newVersionNumber,
        status: 'Pending',
        approved_by: null,
      })
      .eq('asset_id', asset.value.asset_id)
    if (updateError) throw updateError

    // Insert the new version record
    const { error: versionError } = await supabase
      .from('asset_versions')
      .insert({
        asset_id: asset.value.asset_id,
        version_number: newVersionNumber,
        uploaded_by: userId,
        file_name: file.name,
        file_path: filePath,
        file_type: file.type || 'application/octet-stream',
        file_size: file.size,
      })
    if (versionError) throw versionError

    showVersionModal.value = false
    await fetchAsset()
  } catch (err) {
    console.error('uploadNewVersion error', err)
    alert('Failed to upload new version: ' + (err.message || err))
  } finally {
    versionUploadLoading.value = false
  }
}

// === COMMENTS ===
function openCommentModal() {
  if (isAdmin.value || isProjectCompleted.value) return
  newComment.value = ''
  showCommentModal.value = true
}

async function submitComment(commentText = '', annotation = null) {
  if (isAdmin.value || isProjectCompleted.value) return
  const text = typeof commentText === 'string' && commentText ? commentText : newComment.value
  if (!text.trim() || !asset.value) {
    alert('Please enter a comment.')
    return
  }
  commentLoading.value = true
  try {
    const userId = authStore.user?.id
    if (!userId) throw new Error('User not authenticated')

    const { data, error } = await supabase
      .from('comments')
      .insert({
        asset_id: asset.value.asset_id,
        project_id: asset.value.project_id,
        comment_by: userId,
        comment: text.trim(),
        annotation: annotation // stores { x, y } coordinates in JSON
      })
      .select('*, users!comments_comment_by_fkey(name)')
      .single()
    if (error) throw error

    // Dispatch notification to Account Service, Designer, and Lead
    notifyTelegramCommentAdded({
      assetId: asset.value.asset_id,
      projectId: asset.value.project_id,
      commentBy: userId,
      commenterName: data?.users?.name || authStore.userName,
      commentText: text.trim(),
    }).catch(e => console.warn('notifyTelegramCommentAdded error:', e))

    showCommentModal.value = false
    newComment.value = ''
    await fetchComments(asset.value.asset_id)
  } catch (err) {
    console.error('submitComment error', err)
    alert('Failed to submit comment: ' + (err.message || err))
  } finally {
    commentLoading.value = false
  }
}

async function deleteComment(commentId) {
  if (isProjectCompleted.value) return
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

// === DELETE ASSET ===
function confirmDelete() {
  if (isProjectCompleted.value) return
  showDeleteConfirm.value = true
}

async function deleteAsset() {
  if (!asset.value || isProjectCompleted.value) return
  deleteLoading.value = true
  try {
    const targetAssetId = asset.value.asset_id
    const targetFilePath = asset.value.file_path
    const targetCoverUrl = asset.value.cover_url

    // Clean up all storage files (versions and covers) before or alongside DB deletion
    await deleteAssetStorage(targetAssetId, targetFilePath, targetCoverUrl)

    const { error: versionError } = await supabase
      .from('asset_versions')
      .delete()
      .eq('asset_id', targetAssetId)
    if (versionError) throw versionError

    const { error: assetError } = await supabase
      .from('assets')
      .delete()
      .eq('asset_id', targetAssetId)
    if (assetError) throw assetError

    showDeleteConfirm.value = false
    goBack()
  } catch (err) {
    console.error('deleteAsset error', err)
    alert('Failed to delete asset: ' + (err.message || err))
  } finally {
    deleteLoading.value = false
  }
}

function cancelDelete() {
  showDeleteConfirm.value = false
}

onMounted(() => {
  fetchAsset()
  
  // Real-time subscription for this asset and its comments
  const assetSubscription = supabase
    .channel('asset-detail-changes')
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'assets', filter: `asset_id=eq.${route.params.assetId}` },
      () => {
        if (asset.value) {
          fetchAsset()
        }
      }
    )
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'comments', filter: `asset_id=eq.${route.params.assetId}` },
      () => {
        if (asset.value) {
          fetchComments(asset.value.asset_id)
        }
      }
    )
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'asset_versions', filter: `asset_id=eq.${route.params.assetId}` },
      () => {
        if (asset.value) {
          fetchVersions(asset.value.asset_id)
        }
      }
    )
    .subscribe()
  
  // Cleanup on unmount
  onBeforeUnmount(() => {
    supabase.removeChannel(assetSubscription)
  })
})
</script>

<template>
  <DashboardLayout>
    <div class="asset-detail-page">
          <!-- Loading state -->
          <div v-if="loading" class="loading-state">
            <p>Loading asset details...</p>
          </div>

          <!-- Asset not found -->
          <div v-else-if="!asset" class="empty-state">
            <h3>Asset not found</h3>
            <button class="btn-primary" @click="goBack">Back to Assets</button>
          </div>

          <template v-else>
            <!-- Breadcrumbs navigation -->
            <Breadcrumbs :items="breadcrumbs" />

            <!-- Header with back button -->
            <div class="detail-header">
              <button class="btn-back" @click="goBack">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M19 12H5M12 19L5 12L12 5" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
                Back to Assets
              </button>
              <div class="header-actions">
                <button v-if="!isProjectCompleted" class="btn-danger" @click="confirmDelete">Delete</button>
                <span v-else class="header-locked-tag">
                  🔒 Project Completed · Deliverable Finalized
                </span>
              </div>
            </div>

            <!-- Project Completed / Finalized Lock Banner -->
            <div v-if="isProjectCompleted" class="project-completed-lock-banner">
              <div class="lock-banner-icon">🔒</div>
              <div class="lock-banner-text">
                <div class="lock-banner-title">Project Completed & Signed Off</div>
                <div class="lock-banner-desc">This project has been signed off and completed. All creative assets and deliverables are permanently finalized and locked against revisions or modifications.</div>
              </div>
            </div>

            <div class="detail-content">
              <!-- Left column: File preview and details -->
              <div class="detail-left">
                <!-- File preview -->
                <div class="file-preview-card">
                  <div v-if="isImage(previewAsset.file_type)" class="file-preview-image">
                    <AssetAnnotator 
                      :asset="previewAsset" 
                      :comments="assetComments" 
                      :read-only="isAdmin || isProjectCompleted"
                      @comment-added="data => submitComment(data.commentText, data.annotation)" 
                    />
                  </div>
                  <div v-else class="file-preview-doc">
                    <span class="file-icon-large">{{ getFileIcon(previewAsset.file_type) }}</span>
                    <div class="file-info-text">
                      <div class="file-name-scroll-box" @wheel.passive="handleHorizontalWheel" :title="previewAsset.file_name">
                        <a :href="getPublicUrl(previewAsset.file_path)" target="_blank" class="file-link">{{ previewAsset.file_name }}</a>
                      </div>
                      <span class="file-meta">{{ formatFileSize(previewAsset.file_size) }} · {{ previewAsset.file_type }}</span>
                    </div>
                  </div>
                </div>

                <!-- Details grid -->
                <div class="details-card">
                  <div v-if="selectedVersion && Number(selectedVersion.version_number) !== Number(asset.current_version)" class="details-preview-callout">
                    <span class="callout-icon">ℹ️</span>
                    <span class="callout-text">
                      Currently inspecting archive <strong>Version v{{ selectedVersion.version_number }}</strong>. Official active asset is <strong>Version v{{ asset.current_version }}</strong> (Status: <strong>{{ formatAssetStatusLabel(asset.status) }}</strong>).
                    </span>
                  </div>

                  <h3 class="asset-title">{{ asset.asset_name }}</h3>
                  <div class="detail-grid">
                    <div class="detail-item">
                      <span class="detail-label">{{ selectedVersion ? `Status (v${selectedVersion.version_number})` : 'Status' }}</span>
                      <span class="detail-value">
                        <span class="status-badge-indicator" :class="getStatusClass(selectedVersion ? (Number(selectedVersion.version_number) === Number(asset.current_version) ? asset.status : 'Draft') : asset.status)">
                          <span class="dot"></span>{{ selectedVersion ? getVersionStatusInfo(selectedVersion).label : formatAssetStatusLabel(asset.status) }}
                        </span>
                      </span>
                    </div>
                    <div class="detail-item">
                      <span class="detail-label">Inspecting Version</span>
                      <span class="detail-value">
                        <strong>v{{ selectedVersion ? selectedVersion.version_number : asset.current_version }}</strong>
                        <span v-if="selectedVersion && Number(selectedVersion.version_number) !== Number(asset.current_version)" class="version-subtext-hint">
                          (Archive · Live is v{{ asset.current_version }})
                        </span>
                      </span>
                    </div>
                    <div class="detail-item">
                      <span class="detail-label">Project</span>
                      <span class="detail-value">{{ asset.project_name || 'N/A' }}</span>
                    </div>
                    <div class="detail-item">
                      <span class="detail-label">Uploaded By</span>
                      <span class="detail-value">{{ selectedVersion ? selectedVersion.author : asset.author }}</span>
                    </div>
                    <div class="detail-item">
                      <span class="detail-label">Date</span>
                      <span class="detail-value">{{ selectedVersion ? formatDate(selectedVersion.created_at) : asset.date }}</span>
                    </div>
                    <div class="detail-item">
                      <span class="detail-label">File Size</span>
                      <span class="detail-value">{{ formatFileSize(previewAsset.file_size) }}</span>
                    </div>
                    <div v-if="asset.approved_by_name" class="detail-item">
                      <span class="detail-label">Approved By</span>
                      <span class="detail-value approved-by-value">✅ {{ asset.approved_by_name }} (for v{{ asset.current_version }})</span>
                    </div>
                    <div v-if="asset.approved_by" class="detail-item">
                      <span class="detail-label">Approved Date</span>
                      <span class="detail-value">{{ formatDate(asset.raw?.updated_at) }}</span>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Right column: Comments and Version History -->
              <div class="detail-right">
                <!-- Comments Section -->
                <div class="comments-section">
                  <div class="section-header">
                    <h3>Comments & Feedback</h3>
                    <button v-if="!isAdmin && !isProjectCompleted" class="btn-add-comment" @click="openCommentModal">+ Add Comment</button>
                    <span v-else-if="isProjectCompleted" class="locked-badge-mini">🔒 Archived</span>
                  </div>
                  <div v-if="commentsLoading" class="comments-loading">Loading comments...</div>
                  <div v-else-if="assetComments.length === 0" class="comments-empty">No comments yet.</div>
                  <div v-else class="comments-list">
                    <div v-for="c in assetComments" :key="c.comment_id" class="comment-item">
                      <div class="comment-header">
                        <span class="comment-author">{{ c.author }}</span>
                        <span class="comment-date">{{ formatDateTime(c.created_at) }}</span>
                        <button v-if="authStore.user?.id === c.comment_by && !isProjectCompleted" class="comment-delete-btn" @click="deleteComment(c.comment_id)" title="Delete comment">✕</button>
                      </div>
                      <div class="comment-text">{{ c.comment }}</div>
                    </div>
                  </div>
                </div>

                <!-- Version History -->
                <div class="version-history-section">
                  <div class="section-header" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; margin-top: 24px;">
                    <div>
                      <h3 style="margin: 0;">Version History</h3>
                      <p style="margin: 2px 0 0; font-size: 12px; color: #64748b;">Review, approve, or request revisions per version</p>
                    </div>
                    <button v-if="computedVersions.length > 1" class="btn-secondary btn-sm" @click="showCompareModal = true" style="padding: 4px 8px; font-size: 11px;">Compare Versions</button>
                  </div>
                  <div v-if="versionsLoading" class="versions-loading">Loading versions...</div>
                  <div v-else-if="computedVersions.length === 0" class="versions-empty">No version history available.</div>
                  <div v-else class="version-list">
                    <div 
                      v-for="ver in computedVersions" 
                      :key="ver.version_id" 
                      class="version-item"
                      :class="{ 
                        'is-selected': isVersionSelected(ver), 
                        'is-approved-item': getVersionStatusInfo(ver).code === 'approved',
                        'is-revision-item': getVersionStatusInfo(ver).code === 'revision',
                        'is-superseded-item': getVersionStatusInfo(ver).code === 'superseded'
                      }"
                      @click="selectVersion(ver)"
                    >
                      <div 
                        class="version-number-badge" 
                        :class="{ 
                          'badge-approved-number': getVersionStatusInfo(ver).code === 'approved',
                          'badge-revision-number': getVersionStatusInfo(ver).code === 'revision',
                          'badge-superseded-number': getVersionStatusInfo(ver).code === 'superseded'
                        }"
                      >
                        v{{ ver.version_number }}
                      </div>
                      <div class="version-details">
                        <div class="version-title-row">
                          <div class="version-name-scroll-box" @wheel.passive="handleHorizontalWheel" :title="ver.file_name">
                            <a :href="getPublicUrl(ver.file_path)" target="_blank" class="version-file-name" @click.stop>
                              {{ ver.file_name }}
                            </a>
                          </div>
                          <!-- Clear Version Status Pill -->
                          <span class="version-status-pill" :class="'pill-' + getVersionStatusInfo(ver).class">
                            {{ getVersionStatusInfo(ver).icon }} {{ getVersionStatusInfo(ver).label }}
                          </span>
                        </div>
                        <div class="version-meta-row">
                          <span>{{ getFileIcon(ver.file_type) }} {{ formatFileSize(ver.file_size) }}</span>
                          <span class="version-separator">·</span>
                          <span>{{ ver.author }}</span>
                          <span class="version-separator">·</span>
                          <span>{{ formatDate(ver.created_at) }}</span>
                        </div>
                      </div>
                      <div class="version-item-actions" @click.stop>
                        <button 
                          type="button"
                          class="btn-ver-action btn-ver-preview" 
                          :class="{ active: isVersionSelected(ver) }"
                          @click="selectVersion(ver)"
                          :title="isVersionSelected(ver) ? 'Currently previewing' : 'Preview this version'"
                        >
                          {{ isVersionSelected(ver) ? 'Viewing' : 'Preview' }}
                        </button>
                        <button 
                          v-if="!isAdmin && !isProjectCompleted && getVersionStatusInfo(ver).code !== 'approved'" 
                          type="button"
                          class="btn-ver-action btn-ver-approve" 
                          @click="openApproveModal(ver)"
                          :title="`Approve Version v${ver.version_number} as Final`"
                        >
                          ✓ Approve
                        </button>
                        <button 
                          v-if="!isAdmin && !isProjectCompleted" 
                          type="button"
                          class="btn-ver-action btn-ver-revise" 
                          @click="openRevisionModal(ver)"
                          :title="`Request revision on Version v${ver.version_number}`"
                        >
                          ↺ Revise
                        </button>
                        <span v-if="isProjectCompleted" class="btn-ver-locked-chip" title="Project is completed and signed off">
                          🔒 Signed Off
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </template>

          <!-- ====== VERSION UPLOAD MODAL ====== -->
          <div v-if="showVersionModal && asset" class="modal-overlay" @click.self="showVersionModal = false">
            <div class="modal-card">
              <div class="modal-header">
                <h2>Upload New Version</h2>
                <button class="modal-close" @click="showVersionModal = false">✕</button>
              </div>
              <form @submit.prevent="uploadNewVersion" class="modal-body-form">
                <div class="version-info-box">
                  <p><strong>Asset:</strong> {{ asset.asset_name }}</p>
                  <p><strong>Current Version:</strong> v{{ asset.current_version }}</p>
                  <p><strong>New Version:</strong> v{{ (asset.current_version || 1) + 1 }}</p>
                </div>
                <div class="form-group">
                  <label>New File <span class="req">*</span></label>
                  <div class="file-upload-wrapper">
                    <input type="file" accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.zip,.psd,.ai,.svg" @change="handleVersionFileChange" class="file-input" id="versionFileUpload" />
                    <label for="versionFileUpload" class="file-upload-label">
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 15V19C21 20.1 20.1 21 19 21H5C3.9 21 3 20.1 3 19V15"/><path d="M17 8L12 3L7 8"/><path d="M12 3V15"/></svg>
                      {{ versionFile ? versionFile.name : 'Choose file' }}
                    </label>
                  </div>
                  <div v-if="versionFile" class="file-info">
                    <span>{{ getFileIcon(versionFile.type) }} {{ versionFile.name }}</span>
                    <span class="file-size">{{ formatFileSize(versionFile.size) }}</span>
                  </div>
                </div>
                <div class="modal-actions">
                  <button type="button" class="btn-cancel" @click="showVersionModal = false">Cancel</button>
                  <button type="submit" class="btn-primary" :disabled="versionUploadLoading">
                    {{ versionUploadLoading ? 'Uploading...' : 'Upload Version' }}
                  </button>
                </div>
              </form>
            </div>
          </div>

          <!-- ====== COMMENT MODAL ====== -->
          <div v-if="showCommentModal && asset" class="modal-overlay" @click.self="showCommentModal = false">
            <div class="modal-card comment-card">
              <div class="modal-header">
                <h2>Add Comment</h2>
                <button class="modal-close" @click="showCommentModal = false">✕</button>
              </div>
              <div class="modal-body-form">
                <div class="form-group">
                  <label>Asset</label>
                  <div class="comment-asset-info">{{ asset.asset_name }}</div>
                </div>
                <div class="form-group">
                  <label for="assetDetailNewComment">Your Comment <span class="req">*</span></label>
                  <textarea id="assetDetailNewComment" name="assetDetailNewComment" v-model="newComment" rows="4" placeholder="Enter your comment or feedback..." class="comment-textarea"></textarea>
                </div>
                <div class="modal-actions">
                  <button type="button" class="btn-cancel" @click="showCommentModal = false">Cancel</button>
                  <button type="button" class="btn-primary" :disabled="commentLoading || !newComment.trim()" @click="submitComment">
                    {{ commentLoading ? 'Submitting...' : 'Submit Comment' }}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- ====== DELETE CONFIRM MODAL ====== -->
          <div v-if="showDeleteConfirm && asset" class="modal-overlay" @click.self="cancelDelete">
            <div class="modal-card confirm-card">
              <div class="modal-header">
                <h2>Delete Asset</h2>
                <button class="modal-close" @click="cancelDelete">✕</button>
              </div>
              <div class="confirm-body">
                <div class="confirm-icon">⚠️</div>
                <p>Are you sure you want to delete <strong>{{ asset.asset_name }}</strong>?</p>
                <p class="confirm-subtext">This will permanently delete the asset and all its versions. This action cannot be undone.</p>
                <div class="modal-actions">
                  <button class="btn-cancel" @click="cancelDelete">Cancel</button>
                  <button class="btn-danger-confirm" :disabled="deleteLoading" @click="deleteAsset">
                    {{ deleteLoading ? 'Deleting...' : 'Delete Permanently' }}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- ====== APPROVE VERSION CONFIRM MODAL ====== -->
          <div v-if="showApproveModal && versionToApprove && asset" class="modal-overlay" @click.self="showApproveModal = false">
            <div class="modal-card approve-card">
              <div class="modal-header">
                <h2>Approve Final Version</h2>
                <button class="modal-close" @click="showApproveModal = false">✕</button>
              </div>
              <div class="approve-body">
                <div class="approve-icon">✅</div>
                <p class="approve-title">Approve <strong>Version v{{ versionToApprove.version_number }}</strong> as the final asset?</p>
                <div class="approve-target-box">
                  <span class="approve-target-icon">{{ getFileIcon(versionToApprove.file_type) }}</span>
                  <div class="approve-target-info">
                    <span class="approve-target-name">{{ versionToApprove.file_name }}</span>
                    <span class="approve-target-size">{{ formatFileSize(versionToApprove.file_size) }} · Uploaded by {{ versionToApprove.author || asset.author }}</span>
                  </div>
                  <span class="approve-target-badge">v{{ versionToApprove.version_number }}</span>
                </div>
                <div class="approve-disappear-notice" style="background: #f0fdf4; border-color: #bbf7d0; color: #166534;">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M20 6L9 17l-5-5" stroke-linecap="round" stroke-linejoin="round"/>
                  </svg>
                  <span>
                    <strong>Version v{{ versionToApprove.version_number }}</strong> will be certified as the <strong>Approved Final</strong> asset. All previous version iterations will be preserved in the archive.
                  </span>
                </div>
                <div class="modal-actions">
                  <button class="btn-cancel" @click="showApproveModal = false">Cancel</button>
                  <button class="btn-approve-confirm" :disabled="approveSubmitting" @click="confirmApproveVersion">
                    {{ approveSubmitting ? 'Approving...' : `✓ Certify v${versionToApprove.version_number} as Approved Final` }}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- ====== REVISION REQUEST CONFIRM MODAL ====== -->
          <div v-if="showRevisionModal && versionToRevise && asset" class="modal-overlay" @click.self="showRevisionModal = false">
            <div class="modal-card revision-card">
              <div class="modal-header">
                <h2>Request Revision</h2>
                <button class="modal-close" @click="showRevisionModal = false">✕</button>
              </div>
              <div class="revision-body">
                <div class="revision-icon">↺</div>
                <p class="revision-title">
                  Send <strong>Version v{{ versionToRevise.version_number || asset.current_version }}</strong> back for revisions
                </p>
                <div class="revision-target-box">
                  <span class="revision-target-icon">{{ getFileIcon(versionToRevise.file_type || asset.file_type) }}</span>
                  <div class="revision-target-info">
                    <span class="revision-target-name">{{ versionToRevise.file_name || asset.file_name }}</span>
                    <span class="revision-target-size">{{ formatFileSize(versionToRevise.file_size || asset.file_size) }} · Uploaded by {{ versionToRevise.author || asset.author }}</span>
                  </div>
                  <span class="revision-target-badge">v{{ versionToRevise.version_number || asset.current_version }}</span>
                </div>

                <div class="revision-form-group">
                  <label class="revision-form-label">
                    Quick Suggestion Tags <span class="tag-hint">(Click to insert)</span>
                  </label>
                  <div class="preset-tags-row">
                    <button 
                      v-for="tag in presetRevisionTags" 
                      :key="tag" 
                      type="button" 
                      class="preset-tag-chip"
                      @click="addPresetTag(tag)"
                    >
                      + {{ tag }}
                    </button>
                  </div>
                </div>

                <div class="revision-form-group">
                  <label class="revision-form-label">
                    Revision Feedback / Instructions <span class="req">*</span>
                  </label>
                  <textarea 
                    id="revisionFeedbackTextarea"
                    name="revisionFeedbackTextarea"
                    v-model="revisionFeedback" 
                    rows="4" 
                    placeholder="Provide clear, specific notes for the designer on what needs to be changed..."
                    class="revision-textarea"
                    autofocus
                  ></textarea>
                </div>

                <div class="revision-notice-box">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10"/>
                    <line x1="12" y1="8" x2="12" y2="12"/>
                    <line x1="12" y1="16" x2="12.01" y2="16"/>
                  </svg>
                  <span>
                    Asset status will change to <strong>Needs Revision</strong>. Your notes will be added to the comments and sent to the designer via Telegram.
                  </span>
                </div>

                <div class="modal-actions">
                  <button class="btn-cancel" @click="showRevisionModal = false">Cancel</button>
                  <button 
                    class="btn-revision-confirm" 
                    :disabled="revisionSubmitting || !revisionFeedback.trim()" 
                    @click="confirmRevision"
                  >
                    {{ revisionSubmitting ? 'Submitting...' : `↺ Send Revision Request (v${versionToRevise.version_number || asset.current_version})` }}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- ====== VERSION COMPARER MODAL ====== -->
          <VersionComparer 
            v-if="showCompareModal && asset" 
            :asset="asset" 
            :versions="computedVersions" 
            @close="showCompareModal = false" 
          />
        </div>
  </DashboardLayout>
</template>

<style scoped>
.asset-detail-page {
  padding: 32px 40px 64px;
  background-color: #fafbfc;
  min-height: 100vh;
  box-sizing: border-box;
  width: 100%;
  max-width: 100%;
}

.loading-state {
  text-align: center;
  padding: 60px;
  color: #64748b;
}

.empty-state {
  text-align: center;
  padding: 80px 20px;
  color: #64748b;
}
.empty-state h3 {
  font-size: 18px;
  color: #334155;
  margin: 0 0 16px;
}

/* Header */
.detail-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
  flex-wrap: wrap;
  gap: 12px;
}

.btn-back {
  display: flex;
  align-items: center;
  gap: 6px;
  background: transparent;
  border: none;
  font-size: 13px;
  font-weight: 600;
  color: #0152cc;
  cursor: pointer;
  padding: 6px 10px;
  border-radius: 6px;
}
.btn-back:hover {
  background: #eff6ff;
}

.header-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

/* Content layout */
.detail-content {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 24px;
  align-items: start;
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
}

@media (max-width: 900px) {
  .detail-content {
    grid-template-columns: 1fr;
  }
}

/* Left column */
.detail-left {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
  max-width: 100%;
}

.file-preview-card {
  background: white;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  overflow: hidden;
  min-width: 0;
  max-width: 100%;
}

.file-preview-image img {
  width: 100%;
  max-height: 400px;
  object-fit: cover;
}

.file-preview-doc {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 24px;
}

.file-icon-large {
  font-size: 36px;
}

.file-info-text {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  min-width: 0;
  max-width: 100%;
}

.file-name-scroll-box {
  width: 100%;
  max-width: 100%;
  overflow-x: auto;
  overflow-y: hidden;
  white-space: nowrap;
  scrollbar-width: thin;
  scrollbar-color: rgba(148, 163, 184, 0.4) transparent;
  padding-bottom: 2px;
  -webkit-overflow-scrolling: touch;
}

.file-name-scroll-box::-webkit-scrollbar {
  height: 4px;
}
.file-name-scroll-box::-webkit-scrollbar-track {
  background: transparent;
}
.file-name-scroll-box::-webkit-scrollbar-thumb {
  background: rgba(148, 163, 184, 0.35);
  border-radius: 4px;
}
.file-name-scroll-box::-webkit-scrollbar-thumb:hover {
  background: rgba(100, 116, 139, 0.6);
}

.file-link {
  font-size: 15px;
  color: #0152cc;
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
  display: inline-block;
}
.file-link:hover { text-decoration: underline; }

.file-meta {
  font-size: 12px;
  color: #94a3b8;
}

.details-card {
  background: white;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  padding: 24px;
}

.asset-title {
  font-size: 20px;
  font-weight: 700;
  color: #0f172a;
  margin: 0 0 20px 0;
}

.detail-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.detail-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.detail-label {
  font-size: 11px;
  font-weight: 600;
  color: #9ca3af;
  text-transform: uppercase;
  letter-spacing: 0.3px;
}

.detail-value {
  font-size: 14px;
  color: #334155;
  margin: 0;
}

.approved-by-value {
  color: #166534;
  font-weight: 600;
}

/* Right column */
.detail-right {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
  max-width: 100%;
}

.comments-section,
.version-history-section {
  background: white;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  padding: 24px;
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.section-header h3 {
  font-size: 16px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}

.comments-loading,
.comments-empty,
.versions-loading,
.versions-empty {
  font-size: 13px;
  color: #94a3b8;
  padding: 16px;
  text-align: center;
}

.comments-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.comment-item {
  padding: 12px;
  background: #f8fafc;
  border-radius: 8px;
  border-left: 3px solid #0152cc;
}

.comment-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.comment-author {
  font-size: 12px;
  font-weight: 700;
  color: #334155;
}

.comment-date {
  font-size: 11px;
  color: #94a3b8;
}

.comment-delete-btn {
  margin-left: auto;
  width: 20px;
  height: 20px;
  border-radius: 4px;
  border: none;
  background: transparent;
  color: #9ca3af;
  cursor: pointer;
  font-size: 11px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.comment-delete-btn:hover {
  background: #fef2f2;
  color: #ef4444;
}

.comment-text {
  font-size: 13px;
  color: #475569;
  line-height: 1.5;
  white-space: pre-wrap;
}

.btn-add-comment {
  background: transparent;
  border: 1px dashed #cbd5e1;
  border-radius: 6px;
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 600;
  color: #0152cc;
  cursor: pointer;
  transition: all 0.15s;
}
.btn-add-comment:hover {
  border-color: #0152cc;
  background: #eff6ff;
}

/* Approval info */
.approval-info-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  background: #f0fdf4;
  border: 1px solid #bbf7d0;
  border-radius: 8px;
  margin-bottom: 12px;
}

.approval-info-icon {
  font-size: 18px;
}

.approval-info-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.approval-info-label {
  font-size: 13px;
  color: #166534;
}

.approval-info-date {
  font-size: 11px;
  color: #6b7280;
}

/* Version list */
.version-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.version-item {
  display: flex;
  gap: 12px;
  padding: 12px 14px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  align-items: center;
  transition: all 0.15s ease;
  cursor: pointer;
  min-width: 0;
  max-width: 100%;
}

.version-item:hover {
  background: #f1f5f9;
  border-color: #cbd5e1;
}

.version-item.is-selected {
  background: #f0f7ff;
  border-color: #93c5fd;
  box-shadow: 0 0 0 1px #93c5fd;
}

.version-item.is-approved-item {
  background: #f0fdf4;
  border-color: #bbf7d0;
}

.version-item.is-revision-item {
  background: #fffbeb;
  border-color: #fde68a;
}

.version-item.is-superseded-item {
  background: #f8fafc;
  border-color: #e2e8f0;
}

.version-number-badge {
  background: #0152cc;
  color: white;
  font-size: 11px;
  font-weight: 700;
  padding: 4px 8px;
  border-radius: 6px;
  white-space: nowrap;
  min-width: fit-content;
}

.version-number-badge.badge-approved-number {
  background: #10b981;
}

.version-number-badge.badge-revision-number {
  background: #d97706;
}

.version-number-badge.badge-superseded-number {
  background: #94a3b8;
}

.version-details {
  flex: 1;
  min-width: 0;
}

.version-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  max-width: 100%;
}

.version-name-scroll-box {
  flex: 1;
  min-width: 110px;
  max-width: 260px;
  overflow-x: auto;
  overflow-y: hidden;
  white-space: nowrap;
  scrollbar-width: thin;
  scrollbar-color: rgba(148, 163, 184, 0.4) transparent;
  padding-bottom: 2px;
  -webkit-overflow-scrolling: touch;
}

.version-name-scroll-box::-webkit-scrollbar {
  height: 3px;
}
.version-name-scroll-box::-webkit-scrollbar-track {
  background: transparent;
}
.version-name-scroll-box::-webkit-scrollbar-thumb {
  background: rgba(148, 163, 184, 0.35);
  border-radius: 3px;
}
.version-name-scroll-box::-webkit-scrollbar-thumb:hover {
  background: rgba(100, 116, 139, 0.6);
}

.version-file-name {
  font-size: 13px;
  font-weight: 600;
  color: #0f172a;
  text-decoration: none;
  white-space: nowrap;
  display: inline-block;
}
.version-file-name:hover { text-decoration: underline; color: #0152cc; }

.version-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 99px;
  letter-spacing: 0.2px;
  white-space: nowrap;
}

.version-status-pill.pill-approved {
  background: #dcfce7;
  color: #15803d;
  border: 1px solid #bbf7d0;
}

.version-status-pill.pill-revision {
  background: #fef2f2;
  color: #b91c1c;
  border: 1px solid #fecaca;
}

.version-status-pill.pill-pending {
  background: #eff6ff;
  color: #1d4ed8;
  border: 1px solid #bfdbfe;
}

.version-status-pill.pill-superseded {
  background: #f1f5f9;
  color: #64748b;
  border: 1px solid #e2e8f0;
}

.badge-approved-final {
  background: #dcfce7;
  color: #15803d;
  font-size: 10px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 99px;
  letter-spacing: 0.2px;
}

.version-meta-row {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: #64748b;
  margin-top: 4px;
  flex-wrap: wrap;
}

.version-separator {
  color: #cbd5e1;
}

.version-item-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.btn-ver-action {
  font-size: 11px;
  font-weight: 600;
  padding: 5px 9px;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.15s ease;
  border: 1px solid transparent;
}

.btn-ver-preview {
  background: #ffffff;
  border-color: #cbd5e1;
  color: #475569;
}
.btn-ver-preview:hover {
  background: #f8fafc;
  color: #0f172a;
}
.btn-ver-preview.active {
  background: #eff6ff;
  border-color: #93c5fd;
  color: #0152cc;
}

.btn-ver-approve {
  background: #ecfdf5;
  border-color: #a7f3d0;
  color: #059669;
}
.btn-ver-approve:hover {
  background: #10b981;
  border-color: #10b981;
  color: #ffffff;
}

.btn-ver-revise {
  background: #fff1f2;
  border-color: #fecdd3;
  color: #be123c;
}
.btn-ver-revise:hover {
  background: #e11d48;
  border-color: #e11d48;
  color: #ffffff;
}

/* Details Card Preview Callout */
.details-preview-callout {
  display: flex;
  align-items: center;
  gap: 8px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-left: 3px solid #64748b;
  border-radius: 8px;
  padding: 10px 14px;
  margin-bottom: 16px;
  font-size: 12px;
  color: #475569;
}
.callout-icon {
  font-size: 14px;
}
.callout-text {
  line-height: 1.4;
}
.version-subtext-hint {
  font-size: 11px;
  color: #64748b;
  margin-left: 4px;
  font-weight: 500;
}

/* Revision Modal Styles */
.revision-card {
  max-width: 520px;
  width: 100%;
}

.revision-body {
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.revision-icon {
  font-size: 36px;
  text-align: center;
}

.revision-title {
  font-size: 16px;
  color: #0f172a;
  margin: 0;
  text-align: center;
}

.revision-target-box {
  display: flex;
  align-items: center;
  gap: 12px;
  background: #fff1f2;
  border: 1px solid #fecdd3;
  border-radius: 10px;
  padding: 12px 16px;
  width: 100%;
  text-align: left;
  box-sizing: border-box;
}

.revision-target-icon {
  font-size: 24px;
}

.revision-target-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.revision-target-name {
  font-size: 13px;
  font-weight: 600;
  color: #881337;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.revision-target-size {
  font-size: 11px;
  color: #9f1239;
}

.revision-target-badge {
  background: #e11d48;
  color: white;
  font-size: 11px;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 6px;
}

.revision-form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
  text-align: left;
}

.revision-form-label {
  font-size: 12px;
  font-weight: 600;
  color: #334155;
}

.tag-hint {
  font-size: 11px;
  font-weight: normal;
  color: #94a3b8;
}

.preset-tags-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.preset-tag-chip {
  background: #f1f5f9;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 4px 8px;
  font-size: 11px;
  font-weight: 500;
  color: #475569;
  cursor: pointer;
  transition: all 0.15s ease;
}
.preset-tag-chip:hover {
  background: #e2e8f0;
  color: #0f172a;
  border-color: #94a3b8;
}

.revision-textarea {
  width: 100%;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 13px;
  color: #0f172a;
  resize: vertical;
  outline: none;
  font-family: inherit;
  box-sizing: border-box;
}
.revision-textarea:focus {
  border-color: #e11d48;
  box-shadow: 0 0 0 3px rgba(225, 29, 72, 0.1);
}

.revision-notice-box {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  background: #fffbeb;
  border: 1px solid #fde68a;
  color: #92400e;
  border-radius: 8px;
  padding: 12px 14px;
  font-size: 12px;
  line-height: 1.5;
  text-align: left;
  width: 100%;
  box-sizing: border-box;
}

.revision-notice-box svg {
  flex-shrink: 0;
  margin-top: 1px;
  stroke: #d97706;
}

.btn-revision-confirm {
  background: #e11d48;
  color: white;
  border: none;
  font-size: 13px;
  font-weight: 600;
  padding: 9px 18px;
  border-radius: 8px;
  cursor: pointer;
  transition: background 0.15s ease;
}
.btn-revision-confirm:hover {
  background: #be123c;
}
.btn-revision-confirm:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

/* Approve Version Modal */
.approve-card {
  max-width: 480px;
  width: 100%;
}

.approve-body {
  padding: 24px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 16px;
}

.approve-icon {
  font-size: 42px;
}

.approve-title {
  font-size: 16px;
  color: #0f172a;
  margin: 0;
}

.approve-target-box {
  display: flex;
  align-items: center;
  gap: 12px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 12px 16px;
  width: 100%;
  text-align: left;
}

.approve-target-icon {
  font-size: 24px;
}

.approve-target-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.approve-target-name {
  font-size: 13px;
  font-weight: 600;
  color: #0f172a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.approve-target-size {
  font-size: 11px;
  color: #64748b;
}

.approve-target-badge {
  background: #10b981;
  color: white;
  font-size: 11px;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 6px;
}

.approve-disappear-notice {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  background: #fef2f2;
  border: 1px solid #fecaca;
  color: #991b1b;
  border-radius: 8px;
  padding: 12px 14px;
  font-size: 12px;
  line-height: 1.5;
  text-align: left;
  width: 100%;
}

.approve-disappear-notice svg {
  flex-shrink: 0;
  margin-top: 1px;
  stroke: #dc2626;
}

.btn-approve-confirm {
  background: #10b981;
  color: white;
  border: none;
  font-size: 13px;
  font-weight: 600;
  padding: 9px 18px;
  border-radius: 8px;
  cursor: pointer;
  transition: background 0.15s ease;
}
.btn-approve-confirm:hover {
  background: #059669;
}
.btn-approve-confirm:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

/* Status badge */
.status-badge-indicator {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 20px;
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

/* Buttons */
.btn-primary {
  padding: 8px 16px;
  border-radius: 6px;
  border: none;
  background: #0152cc;
  font-size: 12px;
  font-weight: 600;
  color: white;
  cursor: pointer;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}
.btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }

.btn-primary-sm {
  padding: 6px 12px;
  border-radius: 6px;
  border: none;
  background: #10b981;
  font-size: 12px;
  font-weight: 600;
  color: white;
  cursor: pointer;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

.btn-secondary {
  padding: 8px 16px;
  border-radius: 6px;
  border: 1px solid #e2e8f0;
  background: white;
  font-size: 12px;
  font-weight: 600;
  color: #475569;
  cursor: pointer;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif; 
}

.btn-danger {
  padding: 6px 12px;
  border-radius: 6px;
  border: 1px solid #fecaca;
  background: #fef2f2;
  font-size: 12px;
  font-weight: 600;
  color: #dc2626;
  cursor: pointer;
}
.btn-danger:hover {
  background: #fee2e2;
}

.btn-danger-confirm {
  padding: 8px 16px;
  border-radius: 6px;
  border: none;
  background: #ef4444;
  font-size: 12px;
  font-weight: 600;
  color: white;
  cursor: pointer;
}
.btn-danger-confirm:disabled { opacity: 0.6; cursor: not-allowed; }

.btn-cancel {
  padding: 8px 16px;
  border-radius: 6px;
  border: 1px solid #e2e8f0;
  background: white;
  font-size: 12px;
  font-weight: 600;
  color: #64748b;
  cursor: pointer;
}

/* Modal styles */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.4);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.modal-card {
  background: white;
  border-radius: 14px;
  width: 520px;
  max-width: 90vw;
  max-height: 85vh;
  overflow-y: auto;
  box-shadow: 0 25px 50px rgba(0,0,0,0.15);
  animation: slideUp 0.25s ease;
}

@keyframes slideUp {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}

.confirm-card { width: 440px; }
.comment-card { width: 480px; }

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 20px 24px;
  border-bottom: 1px solid #f1f5f9;
}
.modal-header h2 { font-size: 16px; font-weight: 700; color: #0f172a; margin: 0; }

.modal-close {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  border: none;
  background: #f3f4f6;
  color: #6b7280;
  cursor: pointer;
  font-size: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.modal-close:hover { background: #e5e7eb; }

.modal-body-form {
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.form-group label {
  font-size: 12px;
  font-weight: 600;
  color: #475569;
}
.req { color: #ef4444; }

.form-group input, .form-group select, .form-group textarea {
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 8px 12px;
  font-size: 13px;
  outline: none;
  width: 100%;
  box-sizing: border-box;
}
.form-group input:focus, .form-group select:focus, .form-group textarea:focus {
  border-color: #0152cc;
}

.comment-textarea {
  resize: vertical;
  min-height: 80px;
}

.comment-asset-info {
  font-size: 13px;
  color: #334155;
  padding: 6px 0;
  font-weight: 500;
}

.file-upload-wrapper { position: relative; }
.file-input { position: absolute; opacity: 0; width: 0; height: 0; }
.file-upload-label {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: 1px dashed #cbd5e1;
  border-radius: 6px;
  background: #f8fafc;
  font-size: 12px;
  color: #64748b;
  cursor: pointer;
  transition: all 0.15s;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.file-upload-label:hover {
  border-color: #0152cc;
  background: #eff6ff;
  color: #0152cc;
}

.file-info {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 6px 10px;
  background: #f8fafc;
  border-radius: 4px;
  font-size: 12px;
  color: #475569;
}
.file-size {
  color: #94a3b8;
  font-size: 11px;
}

.version-info-box {
  background: #f8fafc;
  border-radius: 8px;
  padding: 12px 16px;
}
.version-info-box p {
  margin: 4px 0;
  font-size: 13px;
  color: #475569;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 4px;
}

.confirm-body {
  padding: 24px;
  text-align: center;
}
.confirm-icon {
  font-size: 36px;
  margin-bottom: 12px;
}
.confirm-body p {
  font-size: 14px;
  color: #475569;
  margin: 0 0 8px;
}
.confirm-subtext {
  font-size: 12px;
  color: #94a3b8;
}

.project-completed-lock-banner {
  display: flex;
  align-items: center;
  gap: 16px;
  background: linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(59, 130, 246, 0.08) 100%);
  border: 1px solid rgba(16, 185, 129, 0.28);
  border-radius: 12px;
  padding: 14px 20px;
  margin-bottom: 20px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.03);
}

.lock-banner-icon {
  font-size: 24px;
  flex-shrink: 0;
  background: white;
  width: 44px;
  height: 44px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.06);
}

.lock-banner-text {
  flex: 1;
}

.lock-banner-title {
  font-size: 14px;
  font-weight: 700;
  color: #065f46;
  margin-bottom: 2px;
}

.lock-banner-desc {
  font-size: 13px;
  color: #334155;
  line-height: 1.4;
}

.header-locked-tag {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: #065f46;
  background: #ecfdf5;
  border: 1px solid #a7f3d0;
  padding: 6px 14px;
  border-radius: 9999px;
}

.btn-ver-locked-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  background: #f1f5f9;
  border: 1px solid #cbd5e1;
  color: #475569;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 600;
}

.locked-badge-mini {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
  background: #f1f5f9;
  padding: 3px 8px;
  border-radius: 6px;
}
</style>