import { defineStore } from 'pinia'
import { ref } from 'vue'
import { supabase } from '../lib/supabase'
import {
  notifyTelegramCommentAdded,
  notifyTelegramProjectAssigned,
  notifyTelegramTaskAssigned
} from '../services/telegramService'
import { resolveProjectStatus } from '../utils/projectStatus'
import { deleteProjectStorage, pruneRemovedFiles } from '../utils/storageCleanup'

export const useCreativeStore = defineStore('creative', () => {
  const projects = ref([])
  const loading = ref(false)
  const usersList = ref([])
  const designersList = ref([])
  
  // Dashboard states
  const dashboardMetrics = ref([
    { title: 'Pending approvals', value: '—', change: 'Loading...', isPositive: true },
    { title: 'Active projects', value: '—', change: 'Loading...', isPositive: true },
    { title: 'Assets approved', value: '—', change: '—', isPositive: true },
    { title: 'Team availability', value: '—', change: 'Loading...', isPositive: true },
  ])
  const pendingAssets = ref([])
  const recentActivity = ref([])
  const dashboardLoading = ref(false)

  // Active project detail states
  const activeProjectTasks = ref([])
  const activeTaskDesignersMap = ref({})
  const activeProjectAssets = ref([])
  const activeAssetCommentsMap = ref({})
  const activeProjectComments = ref([])
  const activeCurrentUserCommentedAssets = ref(new Set())
  
  const tasksLoading = ref(false)
  const assetsLoading = ref(false)
  const commentsLoading = ref(false)

  // Helpers
  function formatFileSize(bytes) {
    if (!bytes) return '—'
    const units = ['B', 'KB', 'MB', 'GB']
    let size = bytes
    let unitIdx = 0
    while (size >= 1024 && unitIdx < units.length - 1) {
      size /= 1024
      unitIdx++
    }
    return `${size.toFixed(1)} ${units[unitIdx]}`
  }

  function timeAgo(dateStr) {
    if (!dateStr) return ''
    const d = new Date(dateStr)
    const now = new Date()
    const diffMs = now - d
    const mins = Math.floor(diffMs / 60000)
    const hours = Math.floor(diffMs / 3600000)
    const days = Math.floor(diffMs / 86400000)
    if (mins < 1) return 'Just now'
    if (mins < 60) return `${mins}m ago`
    if (hours < 24) return `${hours}h ago`
    return `${days}d ago`
  }

  function getStatusClass(status) {
    const map = {
      'Pending': 'planning',
      'Planning': 'planning',
      'In Progress': 'progress',
      'Review Required': 'review',
      'Urgent Attention': 'urgent',
      'Approved': 'approved',
      'Completed': 'completed',
    }
    return map[status] || 'planning'
  }

  function getStatusColor(status) {
    const map = {
      'Pending': '#f59e0b',
      'Planning': '#f59e0b',
      'In Progress': '#3b82f6',
      'Review Required': '#d97706',
      'Urgent Attention': '#dc2626',
      'Approved': '#8b5cf6',
      'Completed': '#10b981',
    }
    return map[status] || '#f59e0b'
  }

  // Dashboard actions
  async function fetchDashboardData(userId) {
    if (!userId) return
    dashboardLoading.value = true
    try {
      const { data: projs, error: projsErr } = await supabase
        .from('projects')
        .select('project_id, project_name, status, created_at')
        .eq('creative_lead_id', userId)

      if (projsErr) throw projsErr

      const activeProjects = (projs || []).filter(p => p.status !== 'Completed')
      const totalProjects = projs?.length || 0

      let projectIds = (projs || []).map(p => p.project_id)
      let approvedCount = 0
      let totalAssets = 0

      if (projectIds.length > 0) {
        const { data: assets, error: assetsErr } = await supabase
          .from('assets')
          .select(`
            asset_id,
            asset_name,
            project_id,
            status,
            created_at,
            file_size,
            projects!inner(project_name)
          `)
          .in('project_id', projectIds)
          .order('created_at', { ascending: false })

        if (!assetsErr && assets) {
          totalAssets = assets.length
          approvedCount = assets.filter(a => a.status === 'Approved').length

          pendingAssets.value = assets
            .filter(a => a.status === 'Pending' || a.status === 'Revision')
            .slice(0, 5)
            .map(a => ({
              asset_id: a.asset_id,
              name: a.asset_name,
              project: a.projects?.project_name || 'Unknown',
              owner: '—',
              size: a.file_size ? formatFileSize(a.file_size) : '—',
              submitted: timeAgo(a.created_at),
              status: a.status || 'Pending'
            }))
        }
      } else {
        pendingAssets.value = []
      }

      const { data: designers, error: desErr } = await supabase
        .from('users')
        .select('user_id, name')
        .eq('role', 'Designer')
        .eq('active', true)

      let availableText = '—'
      if (!desErr && designers) {
        const totalDesigners = designers.length
        const { data: busy } = await supabase
          .from('task_assignments')
          .select('designer_id')
          .in('designer_id', designers.map(d => d.user_id))

        const busyCount = new Set((busy || []).map(b => b.designer_id)).size
        const freeCount = totalDesigners - busyCount
        availableText = `${freeCount}/${totalDesigners} free now`
      }

      const { data: logs, error: logsErr } = await supabase
        .from('audit_logs')
        .select('description, created_at, user_role')
        .order('created_at', { ascending: false })
        .limit(5)

      if (!logsErr && logs) {
        recentActivity.value = logs.map(log => ({
          title: log.description || 'Activity entry',
          detail: timeAgo(log.created_at),
        }))
      }

      const approvalPct = totalAssets > 0 ? Math.round((approvedCount / totalAssets) * 100) : 0

      dashboardMetrics.value = [
        { title: 'Pending approvals', value: String(pendingAssets.value.length), change: `of ${totalAssets} assets`, isPositive: true },
        { title: 'Active projects', value: String(activeProjects.length), change: `${totalProjects} total`, isPositive: true },
        { title: 'Assets approved', value: `${approvalPct}%`, change: `${approvedCount}/${totalAssets}`, isPositive: approvalPct >= 50 },
        { title: 'Team availability', value: availableText.split(' ')[0] || '—', change: availableText, isPositive: true },
      ]
    } catch (err) {
      console.error('fetchDashboardData error:', err)
    } finally {
      dashboardLoading.value = false
    }
  }

  // Metadata actions
  async function fetchUsers() {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('name, email, role, user_id')
        .order('name', { ascending: true })
      if (error) throw error
      usersList.value = data || []
    } catch (err) {
      console.error('fetchUsers error', err)
    }
  }

  async function fetchDesigners() {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('user_id, name, email')
        .eq('role', 'Designer')
        .eq('active', true)
        .order('name', { ascending: true })
      if (error) throw error
      designersList.value = data || []
    } catch (err) {
      console.error('fetchDesigners error', err)
    }
  }

  async function fetchProjects(userId) {
    if (!userId) return
    loading.value = true
    try {
      const { data, error } = await supabase
        .from('projects')
        .select('*')
        .eq('creative_lead_id', userId)
        .order('created_at', { ascending: false })
      if (error) throw error

      projects.value = (data || []).map(p => {
        let filesArr = []
        if (p.projects_file) {
          try {
            filesArr = typeof p.projects_file === 'string' ? JSON.parse(p.projects_file) : p.projects_file
          } catch (e) {
            filesArr = [p.projects_file]
          }
        }
        const resolvedStatus = resolveProjectStatus(p.status, p.start_date)
        if (
          resolvedStatus !== p.status &&
          !['Completed', 'Approved', 'Rejected'].includes(p.status)
        ) {
          supabase
            .from('projects')
            .update({ status: resolvedStatus, updated_at: new Date().toISOString() })
            .eq('project_id', p.project_id)
            .then(() => {})
            .catch(err => console.warn('creative store auto-sync status error:', err))
        }

        return {
          id: p.project_id,
          project_id: p.project_id,
          name: p.project_name,
          client: p.client_name,
          description: p.description || '',
          manager: p.manager_lead_name || 'Unassigned',
          designer: p.designer_name || '',
          status: resolvedStatus,
          startDate: p.start_date,
          progress: resolvedStatus === 'Completed' ? 100 : (resolvedStatus === 'Approved' ? 80 : (resolvedStatus === 'In Progress' ? 50 : 20)),
          statusClass: getStatusClass(resolvedStatus),
          barColor: getStatusColor(resolvedStatus),
          projects_files: filesArr,
          raw: { ...p, status: resolvedStatus }
        }
      })
    } catch (err) {
      console.error('fetchProjects error', err)
      projects.value = []
    } finally {
      loading.value = false
    }
  }

  // Upload files helper
  async function uploadProjectFiles(files, projectId) {
    if (!files || files.length === 0) return []
    const uploadedUrls = []
    for (const file of files) {
      try {
        const filename = `project-${projectId}/${Date.now()}-${file.name}`
        const { data, error } = await supabase.storage
          .from('projects')
          .upload(filename, file, {
            contentType: file.type || 'application/octet-stream',
            upsert: true,
          })
        if (error) throw error
        const { data: urlData } = supabase.storage
          .from('projects')
          .getPublicUrl(data.path)
        if (urlData.publicUrl) {
          uploadedUrls.push(urlData.publicUrl)
        }
      } catch (err) {
        console.error('upload error for', file.name, err)
      }
    }
    return uploadedUrls
  }

  // Save project (Admin only)
  async function createProject(payload, files, userId) {
    try {
      // Permission check: only admin can create new projects
      if (userId) {
        const { data: userRow } = await supabase
          .from('users')
          .select('role')
          .eq('user_id', userId)
          .maybeSingle()
        if (userRow && !['Admin', 'Super Admin'].includes(userRow.role)) {
          throw new Error('Permission denied: Only administrators can create new projects.')
        }
      }

      const { data: inserted, error } = await supabase
        .from('projects')
        .insert({
          ...payload,
          creative_lead_id: userId
        })
        .select()
        .single()
      if (error) throw error

      const newId = inserted.project_id
      if (files && files.length > 0) {
        const urls = await uploadProjectFiles(files, newId)
        if (urls.length > 0) {
          await supabase.from('projects').update({ projects_file: JSON.stringify(urls) }).eq('project_id', newId)
        }
      }

      // Notify assigned Designer if present
      if (payload.designer_name && payload.designer_name !== 'Unassigned') {
        notifyTelegramProjectAssigned({
          projectId: newId,
          projectName: payload.project_name,
          userName: payload.designer_name,
          userRole: 'Designer',
          assignedById: userId,
        }).catch(e => console.warn('notifyTelegramProjectAssigned designer error:', e))
      }

      await fetchProjects(userId)
    } catch (err) {
      console.error('createProject error:', err)
      throw err
    }
  }

  async function updateProject(projectId, payload, files, existingFiles, userId) {
    try {
      // Clean up files removed during edit
      try {
        const { data: currentProj } = await supabase
          .from('projects')
          .select('projects_file')
          .eq('project_id', projectId)
          .maybeSingle()

        if (currentProj?.projects_file) {
          let prevFiles = []
          try {
            const parsed = typeof currentProj.projects_file === 'string' ? JSON.parse(currentProj.projects_file) : currentProj.projects_file
            prevFiles = Array.isArray(parsed) ? parsed : [currentProj.projects_file]
          } catch {}
          await pruneRemovedFiles('projects', prevFiles, existingFiles || [])
        }
      } catch (pruneErr) {
        console.warn('Prune removed files notice:', pruneErr)
      }

      let finalFiles = [...existingFiles]
      if (files && files.length > 0) {
        const urls = await uploadProjectFiles(files, projectId)
        finalFiles = finalFiles.concat(urls)
      }
      const finalPayload = {
        ...payload,
        projects_file: JSON.stringify(finalFiles)
      }
      const { error } = await supabase.from('projects').update(finalPayload).eq('project_id', projectId)
      if (error) throw error

      // Notify assigned Designer if present
      if (payload.designer_name && payload.designer_name !== 'Unassigned') {
        notifyTelegramProjectAssigned({
          projectId,
          projectName: payload.project_name,
          userName: payload.designer_name,
          userRole: 'Designer',
          assignedById: userId,
        }).catch(e => console.warn('notifyTelegramProjectAssigned designer error:', e))
      }

      await fetchProjects(userId)
    } catch (err) {
      console.error('updateProject error:', err)
      throw err
    }
  }

  async function deleteProject(projectId, userId) {
    try {
      // 1. Fetch project to get its projects_file before database deletion
      const { data: projData } = await supabase
        .from('projects')
        .select('projects_file')
        .eq('project_id', projectId)
        .maybeSingle()

      // 2. Clean up storage for all project files and all asset files
      await deleteProjectStorage(projectId, projData?.projects_file)

      // 3. Delete database records
      const { data: assets } = await supabase
        .from('assets')
        .select('asset_id')
        .eq('project_id', projectId)
      
      if (assets && assets.length > 0) {
        const assetIds = assets.map(a => a.asset_id)
        await supabase.from('comments').delete().in('asset_id', assetIds)
        await supabase.from('asset_versions').delete().in('asset_id', assetIds)
        await supabase.from('assets').delete().in('asset_id', assetIds)
      }
      
      await supabase.from('comments').delete().eq('project_id', projectId)
      const { error } = await supabase.from('projects').delete().eq('project_id', projectId)
      if (error) throw error
      await fetchProjects(userId)
    } catch (err) {
      console.error('deleteProject error', err)
      throw err
    }
  }

  // Task actions
  async function fetchProjectTasks(projectId) {
    if (!projectId) return
    tasksLoading.value = true
    try {
      const { data: tasks, error: tasksError } = await supabase
        .from('project_tasks')
        .select('*')
        .eq('project_id', projectId)
        .order('created_at', { ascending: true })
      if (tasksError) throw tasksError
      activeProjectTasks.value = tasks || []

      if (activeProjectTasks.value.length > 0) {
        const taskIds = activeProjectTasks.value.map(t => t.task_id)
        const { data: assignments, error: assignError } = await supabase
          .from('task_assignments')
          .select('*, users!task_assignments_designer_id_fkey(name)')
          .in('task_id', taskIds)
        if (assignError) throw assignError

        const map = {}
        for (const task of activeProjectTasks.value) {
          const taskAssignments = (assignments || []).filter(a => a.task_id === task.task_id)
          map[task.task_id] = taskAssignments.map(a => a.users?.name || 'Unknown Designer')
        }
        activeTaskDesignersMap.value = map
      }
    } catch (err) {
      console.error('fetchProjectTasks error', err)
      activeProjectTasks.value = []
    } finally {
      tasksLoading.value = false
    }
  }

  async function saveTask(projectId, taskId, payload, designerIds, userId) {
    try {
      let activeTaskId = taskId
      if (taskId) {
        let { error: updateError } = await supabase
          .from('project_tasks')
          .update(payload)
          .eq('task_id', taskId)
        if (updateError && updateError.message?.includes('check constraint')) {
          const fallback = (payload.status === 'Approved' || payload.status === 'Submitted') ? 'Completed' : 'In Progress'
          const { error: fbErr } = await supabase
            .from('project_tasks')
            .update({ ...payload, status: fallback })
            .eq('task_id', taskId)
          if (fbErr) throw fbErr
        } else if (updateError) {
          throw updateError
        }
      } else {
        let { data: newTask, error: insertError } = await supabase
          .from('project_tasks')
          .insert({
            ...payload,
            project_id: projectId,
            created_by: userId
          })
          .select()
          .single()
        if (insertError && insertError.message?.includes('check constraint')) {
          const fallback = (payload.status === 'Approved' || payload.status === 'Submitted') ? 'Completed' : 'In Progress'
          const { data: fbTask, error: fbErr } = await supabase
            .from('project_tasks')
            .insert({
              ...payload,
              status: fallback,
              project_id: projectId,
              created_by: userId
            })
            .select()
            .single()
          if (fbErr) throw fbErr
          newTask = fbTask
        } else if (insertError) {
          throw insertError
        }
        activeTaskId = newTask.task_id
      }

      // Update assignments only if designerIds is explicitly provided as an array
      if (Array.isArray(designerIds)) {
        await supabase
          .from('task_assignments')
          .delete()
          .eq('task_id', activeTaskId)

        if (designerIds.length > 0) {
          const newAssignments = designerIds.map(dId => ({
            task_id: activeTaskId,
            designer_id: dId,
          }))
          const { error: assignError } = await supabase
            .from('task_assignments')
            .insert(newAssignments)
          if (assignError) throw assignError

          // Dispatch Telegram notifications to all newly assigned designers
          designerIds.forEach(designerId => {
            notifyTelegramTaskAssigned({
              taskId: activeTaskId,
              taskName: payload.task_name,
              projectId,
              designerId,
              assignedById: userId,
            }).catch(e => console.warn('notifyTelegramTaskAssigned error:', e))
          })
        }
      }

      await fetchProjectTasks(projectId)
    } catch (err) {
      console.error('saveTask error:', err)
      throw err
    }
  }

  async function deleteTask(taskId, projectId) {
    try {
      await supabase.from('task_assignments').delete().eq('task_id', taskId)
      const { error } = await supabase.from('project_tasks').delete().eq('task_id', taskId)
      if (error) throw error
      await fetchProjectTasks(projectId)
    } catch (err) {
      console.error('deleteTask error:', err)
      throw err
    }
  }

  async function updateTaskStatus(task, newStatus, projectId, userId) {
    try {
      let { error } = await supabase
        .from('project_tasks')
        .update({ status: newStatus })
        .eq('task_id', task.task_id)
      if (error && error.message?.includes('check constraint')) {
        const fallback = (newStatus === 'Approved' || newStatus === 'Submitted') ? 'Completed' : 'In Progress'
        const { error: fbErr } = await supabase
          .from('project_tasks')
          .update({ status: fallback })
          .eq('task_id', task.task_id)
        if (fbErr) throw fbErr
      } else if (error) {
        throw error
      }

      // Fetch assets for project to properly determine project status
      const { data: assetsData } = await supabase
        .from('assets')
        .select('status')
        .eq('project_id', projectId)

      const { data: curProj } = await supabase
        .from('projects')
        .select('status')
        .eq('project_id', projectId)
        .single()

      if (assetsData && assetsData.length > 0) {
        const derived = getDerivedStatus(assetsData, curProj?.status)
        await supabase
          .from('projects')
          .update({ status: derived.label })
          .eq('project_id', projectId)
      } else {
        const { data: allTasks, error: tasksError } = await supabase
          .from('project_tasks')
          .select('status')
          .eq('project_id', projectId)
        if (tasksError) throw tasksError

        const taskStatuses = (allTasks || []).map(t => t.status)
        let newProjectStatus = 'Pending'

        if (taskStatuses.some(s => s === 'In Progress')) {
          newProjectStatus = 'In Progress'
        }

        await supabase
          .from('projects')
          .update({ status: newProjectStatus })
          .eq('project_id', projectId)
      }

      await fetchProjects(userId)
      await fetchProjectTasks(projectId)
    } catch (err) {
      console.error('updateTaskStatus error:', err)
      throw err
    }
  }

  // Assets & Comments actions
  async function fetchProjectAssets(projectId, userId) {
    if (!projectId) return
    assetsLoading.value = true
    try {
      const { data, error } = await supabase
        .from('assets')
        .select('*, users!assets_uploaded_by_fkey(name)')
        .eq('project_id', projectId)
        .order('created_at', { ascending: false })
      if (error) throw error
      activeProjectAssets.value = (data || []).map(a => ({
        asset_id: a.asset_id,
        asset_name: a.asset_name,
        file_name: a.file_name,
        file_type: a.file_type,
        file_size: a.file_size,
        current_version: a.current_version || 1,
        status: a.status || 'Pending',
        author: a.users?.name || 'Unknown',
        created_at: a.created_at,
        file_path: a.file_path,
      }))
      
      // Auto-sync project status from assets list only if status or completion date actually changed
      const { data: currentProj } = await supabase
        .from('projects')
        .select('status, completed_date, start_date')
        .eq('project_id', projectId)
        .single()

      const derived = getDerivedStatus(activeProjectAssets.value, currentProj?.status, currentProj?.start_date)
      const statusChanged = currentProj && currentProj.status !== derived.label
      const needsCompletedDate = derived.label === 'Completed' && currentProj && !currentProj.completed_date

      if (statusChanged || needsCompletedDate) {
        const updatePayload = { status: derived.label }
        if (needsCompletedDate) {
          updatePayload.completed_date = new Date().toISOString()
        }
        await supabase.from('projects').update(updatePayload).eq('project_id', projectId)
      }

      await fetchAssetComments(projectId, userId)
    } catch (err) {
      console.error('fetchProjectAssets error', err)
      activeProjectAssets.value = []
    } finally {
      assetsLoading.value = false
    }
  }

  function getDerivedStatus(assets, existingStatus = null, startDate = null) {
    if (existingStatus === 'Completed') {
      return { label: 'Completed', class: 'completed' }
    }
    if (!assets || assets.length === 0) {
      const resolved = resolveProjectStatus(existingStatus || 'Pending', startDate)
      return { label: resolved, class: getStatusClass(resolved) }
    }
    const statuses = assets.map(a => a.status)
    const allApproved = statuses.every(s => s === 'Approved')
    const anyRevision = statuses.some(s => s === 'Revision')
    const anyPending = statuses.some(s => s === 'Pending' || s === 'Draft')
    
    if (allApproved) return { label: 'Approved', class: 'approved' }
    if (anyRevision) return { label: 'In Progress', class: 'progress' }
    if (anyPending) return { label: 'In Progress', class: 'progress' }
    return { label: 'In Progress', class: 'progress' }
  }

  async function fetchAssetComments(projectId, userId) {
    if (!projectId) return
    commentsLoading.value = true
    try {
      const { data, error } = await supabase
        .from('comments')
        .select('*, users!comments_comment_by_fkey(name)')
        .eq('project_id', projectId)
        .not('asset_id', 'is', null)
        .order('created_at', { ascending: true })
      if (error) throw error
      
      const map = {}
      for (const c of data || []) {
        if (!map[c.asset_id]) map[c.asset_id] = []
        map[c.asset_id].push({
          ...c,
          author: c.users?.name || 'Unknown',
        })
      }
      activeAssetCommentsMap.value = map

      const commentedSet = new Set()
      for (const assetId in map) {
        const assetComments = map[assetId] || []
        const hasCurrentUserComment = assetComments.some(c => c.comment_by === userId)
        if (hasCurrentUserComment) {
          commentedSet.add(assetId)
        }
      }
      activeCurrentUserCommentedAssets.value = commentedSet
    } catch (err) {
      console.error('fetchAssetComments error', err)
      activeAssetCommentsMap.value = {}
    } finally {
      commentsLoading.value = false
    }
  }

  // Project Comments
  async function fetchProjectComments(projectId) {
    if (!projectId) return
    commentsLoading.value = true
    try {
      const { data, error } = await supabase
        .from('comments')
        .select('*, users!comments_comment_by_fkey(name)')
        .eq('project_id', projectId)
        .order('created_at', { ascending: true })
      if (error) throw error
      activeProjectComments.value = (data || []).map(c => ({
        ...c,
        author: c.users?.name || 'Unknown',
      }))
    } catch (err) {
      console.error('fetchProjectComments error', err)
    } finally {
      commentsLoading.value = false
    }
  }

  async function submitAssetComment(assetId, projectId, commentText, userId) {
    try {
      const { error } = await supabase
        .from('comments')
        .insert({
          asset_id: assetId,
          project_id: projectId,
          comment_by: userId,
          comment: commentText.trim(),
        })
      if (error) throw error
      
      // Dispatch notification to Account Service, Creative Lead, and Designer
      notifyTelegramCommentAdded({
        assetId,
        projectId,
        commentBy: userId,
        commentText: commentText.trim(),
      }).catch(e => console.warn('notifyTelegramCommentAdded error:', e))

      await fetchAssetComments(projectId, userId)
    } catch (err) {
      console.error('submitAssetComment error:', err)
      throw err
    }
  }

  async function deleteAssetComment(commentId, assetId, projectId, userId) {
    try {
      const { error } = await supabase.from('comments').delete().eq('comment_id', commentId)
      if (error) throw error
      await fetchAssetComments(projectId, userId)
    } catch (err) {
      console.error('deleteAssetComment error:', err)
      throw err
    }
  }

  async function submitProjectComment(projectId, commentText, userId) {
    try {
      const { error } = await supabase
        .from('comments')
        .insert({
          project_id: projectId,
          comment_by: userId,
          comment: commentText.trim(),
        })
      if (error) throw error

      // Dispatch notification to Account Service and Project Lead
      notifyTelegramCommentAdded({
        assetId: null,
        projectId,
        commentBy: userId,
        commentText: commentText.trim(),
      }).catch(e => console.warn('notifyTelegramCommentAdded error:', e))

      await fetchProjectComments(projectId)
    } catch (err) {
      console.error('submitProjectComment error:', err)
      throw err
    }
  }

  async function deleteProjectComment(commentId, projectId) {
    try {
      const { error } = await supabase.from('comments').delete().eq('comment_id', commentId)
      if (error) throw error
      await fetchProjectComments(projectId)
    } catch (err) {
      console.error('deleteProjectComment error:', err)
      throw err
    }
  }

  return {
    projects,
    loading,
    usersList,
    designersList,
    dashboardMetrics,
    pendingAssets,
    recentActivity,
    dashboardLoading,
    activeProjectTasks,
    activeTaskDesignersMap,
    activeProjectAssets,
    activeAssetCommentsMap,
    activeProjectComments,
    activeCurrentUserCommentedAssets,
    tasksLoading,
    assetsLoading,
    commentsLoading,
    fetchDashboardData,
    fetchUsers,
    fetchDesigners,
    fetchProjects,
    createProject,
    updateProject,
    deleteProject,
    fetchProjectTasks,
    saveTask,
    deleteTask,
    updateTaskStatus,
    fetchProjectAssets,
    fetchAssetComments,
    fetchProjectComments,
    submitAssetComment,
    deleteAssetComment,
    submitProjectComment,
    deleteProjectComment,
  }
})
