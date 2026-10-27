/**
 * Project Status & Timeline Helpers
 * 
 * Rules:
 * - If terminal / explicit status ('Completed', 'Approved', 'Rejected'): keep existing status.
 * - If start_date is not set: default to existing status or 'Pending'.
 * - If start_date > today (not yet reached current date): status is 'Pending'.
 * - If start_date <= today (matches current date or past start date): status is 'In Progress'.
 */

export function getLocalDateString(d = new Date()) {
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function resolveProjectStatus(status, startDate) {
  if (['Completed', 'Approved', 'Rejected'].includes(status)) {
    return status
  }

  if (!startDate) {
    return status || 'Pending'
  }

  const today = getLocalDateString()
  const sDate = typeof startDate === 'string' ? startDate.split('T')[0] : getLocalDateString(new Date(startDate))

  if (sDate <= today) {
    return 'In Progress'
  } else {
    return 'Pending'
  }
}

/**
 * Checks if all tasks and deliverables for a project are approved.
 * 
 * Rules:
 * 1. If project has tasks in project_tasks:
 *    - MUST have at least 1 task.
 *    - EVERY single task must be approved (status is 'Approved' / 'Completed' OR has a matching asset in assets that is 'Approved').
 *    - No asset in the project may be in 'Revision' or 'Revise'.
 * 2. If project has no project_tasks:
 *    - MUST have at least 1 asset in assets.
 *    - EVERY single asset must have status === 'Approved'.
 * 3. If project has 0 tasks and 0 assets:
 *    - Returns false (cannot be approved if nothing exists).
 */
export function isProjectAllTasksApproved(projectTasks = [], projectAssets = []) {
  const tasks = projectTasks || []
  const assets = projectAssets || []

  // Check if any asset in the project is currently in Revision / Revise
  const anyAssetRevision = assets.some(a => a && (a.status === 'Revision' || a.status === 'Revise'))
  if (anyAssetRevision) return false

  // Case 1: Project has tasks defined in project_tasks
  if (tasks.length > 0) {
    const allApproved = tasks.every(task => {
      if (!task) return false

      // Direct task approval status
      if (task.status === 'Approved' || task.status === 'Completed') {
        return true
      }

      // Check for matching deliverable asset that is Approved
      const tClean = (task.task_name || '').toLowerCase().trim()
      const matchingAsset = assets.find(a => {
        if (!a) return false
        const aClean = (a.asset_name || a.file_name || '').toLowerCase().trim()
        return (
          (tClean && aClean === tClean) ||
          (tClean && aClean && aClean.includes(tClean)) ||
          (aClean && tClean && tClean.includes(aClean))
        )
      })

      return matchingAsset && matchingAsset.status === 'Approved'
    })

    return allApproved
  }

  // Case 2: No project_tasks defined, fallback to assets
  if (assets.length > 0) {
    return assets.every(a => a && a.status === 'Approved')
  }

  return false
}

/**
 * Computes the derived project status based on tasks and assets.
 * Ensures a project is ONLY marked 'Approved' when ALL tasks are approved.
 */
export function getDerivedProjectStatus(tasks = [], assets = [], existingStatus = null, startDate = null) {
  if (existingStatus === 'Completed') return 'Completed'
  if (existingStatus === 'Rejected') return 'Rejected'

  const allTasks = tasks || []
  const allAssets = assets || []

  // 1. All tasks approved -> 'Approved'
  if (isProjectAllTasksApproved(allTasks, allAssets)) {
    return 'Approved'
  }

  // 2. Any task or asset needs revision -> 'In Progress'
  const anyTaskRevision = allTasks.some(t => t && (t.status === 'Revise' || t.status === 'Revision'))
  const anyAssetRevision = allAssets.some(a => a && (a.status === 'Revision' || a.status === 'Revise'))
  if (anyTaskRevision || anyAssetRevision) {
    return 'In Progress'
  }

  // 3. Any active work in progress / submitted
  const anyTaskActive = allTasks.some(t => t && (t.status === 'In Progress' || t.status === 'Submitted' || t.status === 'Approved'))
  const anyAssetActive = allAssets.some(a => a && (a.status === 'In Progress' || a.status === 'Submitted' || a.status === 'Approved' || a.status === 'Draft'))
  if (anyTaskActive || anyAssetActive) {
    return 'In Progress'
  }

  // 4. Default timeline resolution
  return resolveProjectStatus(existingStatus || 'Pending', startDate)
}


