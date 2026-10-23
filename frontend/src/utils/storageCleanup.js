import { supabase } from '../lib/supabase.js'

/**
 * Storage Cleanup Utility
 * Ensures that when projects, assets, versions, or user avatars are deleted
 * (or updated/replaced), corresponding files in Supabase Storage are automatically deleted.
 */

/**
 * Extracts the storage object path inside a bucket from a full URL or relative path.
 * Examples:
 * - "https://xyz.supabase.co/storage/v1/object/public/assets/assets/files/123-abc.png" -> "assets/files/123-abc.png"
 * - "https://xyz.supabase.co/storage/v1/object/public/projects/project-5/file.pdf" -> "project-5/file.pdf"
 * - "assets/files/123-abc.png" -> "assets/files/123-abc.png"
 * - "project-5/file.pdf" -> "project-5/file.pdf"
 * - "user-avatars/123-avatar.png" -> "user-avatars/123-avatar.png"
 *
 * @param {string} urlOrPath 
 * @param {string} bucketName 
 * @returns {string|null}
 */
export function extractStoragePath(urlOrPath, bucketName) {
  if (!urlOrPath || typeof urlOrPath !== 'string') return null

  let clean = urlOrPath.trim()
  if (!clean) return null

  // Strip query string (e.g. ?t=12345 or signed tokens)
  if (clean.includes('?')) {
    clean = clean.split('?')[0]
  }

  // If it's a full URL
  if (clean.startsWith('http://') || clean.startsWith('https://')) {
    try {
      const urlObj = new URL(clean)
      const pathname = decodeURIComponent(urlObj.pathname)

      // Supabase storage public or sign URL pattern:
      // /storage/v1/object/public/<bucketName>/<path>
      // /storage/v1/object/sign/<bucketName>/<path>
      // /storage/v1/object/<bucketName>/<path>
      const pattern = new RegExp(`/storage/v1/object/(?:public/|sign/)?${bucketName}/(.+)`, 'i')
      const match = pathname.match(pattern)
      if (match && match[1]) {
        return match[1].replace(/^\/+/, '')
      }

      // Generic fallback: check if pathname has /<bucketName>/
      const bucketIdx = pathname.indexOf(`/${bucketName}/`)
      if (bucketIdx !== -1) {
        return pathname.substring(bucketIdx + bucketName.length + 2).replace(/^\/+/, '')
      }

      // If URL does not mention the bucket name in pathname, take pathname without leading slash
      return pathname.replace(/^\/+/, '')
    } catch {
      // If URL parsing fails, continue to string match
    }
  }

  // If it's a relative path, strip leading slash
  clean = clean.replace(/^\/+/, '')

  // If relative path starts with "<bucketName>/", some uploads mistakenly prefix the bucket name
  if (clean.startsWith(`${bucketName}/`)) {
    // Keep as is unless the bucket root doesn't contain a folder named after bucketName.
    // In our codebase:
    // assets are uploaded as `assets/files/...` or `assets/covers/...` into bucket 'assets'.
    // avatars are uploaded as `user-avatars/...` or `avatars/...` into bucket 'avatars'.
    // projects are uploaded as `project-${id}/...` into bucket 'projects'.
    return clean
  }

  return clean
}

/**
 * Removes files from a specified Supabase storage bucket.
 * 
 * @param {string} bucketName - 'assets' | 'projects' | 'avatars'
 * @param {string|string[]} rawPathsOrUrls 
 * @returns {Promise<{ success: boolean, removed: string[], error: any }>}
 */
export async function deleteStorageFiles(bucketName, rawPathsOrUrls) {
  if (!bucketName || !rawPathsOrUrls) {
    return { success: true, removed: [], error: null }
  }

  const items = Array.isArray(rawPathsOrUrls) ? rawPathsOrUrls : [rawPathsOrUrls]
  const cleanPaths = [
    ...new Set(
      items
        .map(item => extractStoragePath(item, bucketName))
        .filter(p => typeof p === 'string' && p.length > 0)
    )
  ]

  if (cleanPaths.length === 0) {
    return { success: true, removed: [], error: null }
  }

  try {
    const { data, error } = await supabase.storage
      .from(bucketName)
      .remove(cleanPaths)

    if (error) {
      console.warn(`[storageCleanup] Error removing files from '${bucketName}':`, error, cleanPaths)
      return { success: false, removed: [], error }
    }

    console.info(`[storageCleanup] Successfully removed ${cleanPaths.length} file(s) from '${bucketName}':`, cleanPaths)
    return { success: true, removed: cleanPaths, error: null }
  } catch (err) {
    console.warn(`[storageCleanup] Exception removing files from '${bucketName}':`, err)
    return { success: false, removed: [], error: err }
  }
}

/**
 * Clean up an avatar file from the 'avatars' bucket.
 * 
 * @param {string} avatarUrlOrPath 
 */
export async function deleteAvatarStorage(avatarUrlOrPath) {
  if (!avatarUrlOrPath) return
  return await deleteStorageFiles('avatars', avatarUrlOrPath)
}

/**
 * Clean up all storage files for an asset (including all version files and cover image).
 * 
 * @param {string|number} assetId 
 * @param {string} [knownFilePath] 
 * @param {string} [knownCoverUrl] 
 */
export async function deleteAssetStorage(assetId, knownFilePath, knownCoverUrl) {
  if (!assetId) return

  const pathsToDelete = []
  if (knownFilePath) pathsToDelete.push(knownFilePath)
  if (knownCoverUrl) pathsToDelete.push(knownCoverUrl)

  try {
    // 1. Fetch file_path from all asset_versions for this asset
    const { data: versions } = await supabase
      .from('asset_versions')
      .select('file_path')
      .eq('asset_id', assetId)

    if (versions && versions.length > 0) {
      for (const v of versions) {
        if (v.file_path) pathsToDelete.push(v.file_path)
      }
    }

    // 2. Fetch the asset row if known paths were not fully provided
    if (!knownFilePath || !knownCoverUrl) {
      const { data: assetRow } = await supabase
        .from('assets')
        .select('file_path, cover_url')
        .eq('asset_id', assetId)
        .maybeSingle()

      if (assetRow) {
        if (assetRow.file_path) pathsToDelete.push(assetRow.file_path)
        if (assetRow.cover_url) pathsToDelete.push(assetRow.cover_url)
      }
    }
  } catch (err) {
    console.warn('[storageCleanup] Error querying asset paths for deletion:', err)
  }

  const uniquePaths = [...new Set(pathsToDelete.filter(Boolean))]
  if (uniquePaths.length > 0) {
    return await deleteStorageFiles('assets', uniquePaths)
  }
  return { success: true, removed: [] }
}

/**
 * Clean up a single asset version file from 'assets' bucket.
 * 
 * @param {string} filePath 
 */
export async function deleteAssetVersionStorage(filePath) {
  if (!filePath) return
  return await deleteStorageFiles('assets', filePath)
}

/**
 * Clean up all storage files belonging to a project:
 * 1. All files under prefix "project-${projectId}/" in 'projects' bucket.
 * 2. Any explicit URLs or paths listed in project.projects_file.
 * 3. All asset files & cover images belonging to this project in 'assets' bucket.
 * 
 * @param {string|number} projectId 
 * @param {string|string[]|null} [projectsFiles] 
 */
export async function deleteProjectStorage(projectId, projectsFiles) {
  if (!projectId) return

  // 1. Clean up 'projects' bucket folder "project-${projectId}"
  try {
    const folderPrefix = `project-${projectId}`
    const { data: fileList, error: listErr } = await supabase.storage
      .from('projects')
      .list(folderPrefix, { limit: 100 })

    if (!listErr && fileList && fileList.length > 0) {
      const folderPaths = fileList
        .filter(f => f.name && !f.name.startsWith('.'))
        .map(f => `${folderPrefix}/${f.name}`)
      if (folderPaths.length > 0) {
        await deleteStorageFiles('projects', folderPaths)
      }
    }
  } catch (err) {
    console.warn('[storageCleanup] Error listing project folder in storage:', err)
  }

  // 2. Clean up any explicit files from projects_file
  if (projectsFiles) {
    let filesArr = []
    if (Array.isArray(projectsFiles)) {
      filesArr = projectsFiles
    } else if (typeof projectsFiles === 'string') {
      try {
        const parsed = JSON.parse(projectsFiles)
        filesArr = Array.isArray(parsed) ? parsed : [projectsFiles]
      } catch {
        filesArr = [projectsFiles]
      }
    }
    if (filesArr.length > 0) {
      await deleteStorageFiles('projects', filesArr)
    }
  }

  // 3. Clean up all assets and version files for this project in 'assets' bucket
  try {
    const { data: assets } = await supabase
      .from('assets')
      .select('asset_id, file_path, cover_url')
      .eq('project_id', projectId)

    if (assets && assets.length > 0) {
      const assetIds = assets.map(a => a.asset_id)
      const { data: versions } = await supabase
        .from('asset_versions')
        .select('file_path')
        .in('asset_id', assetIds)

      const assetPaths = []
      for (const a of assets) {
        if (a.file_path) assetPaths.push(a.file_path)
        if (a.cover_url) assetPaths.push(a.cover_url)
      }
      if (versions) {
        for (const v of versions) {
          if (v.file_path) assetPaths.push(v.file_path)
        }
      }

      const uniqueAssetPaths = [...new Set(assetPaths.filter(Boolean))]
      if (uniqueAssetPaths.length > 0) {
        await deleteStorageFiles('assets', uniqueAssetPaths)
      }
    }
  } catch (err) {
    console.warn('[storageCleanup] Error cleaning project assets storage:', err)
  }

  return { success: true }
}

/**
 * Clean up a user's storage files:
 * 1. Avatar from 'avatars' bucket.
 * 2. All assets and versions uploaded by the user from 'assets' bucket.
 * 
 * @param {string} userId 
 * @param {string} [avatarUrl] 
 */
export async function deleteUserStorage(userId, avatarUrl) {
  if (!userId) return

  // 1. Delete avatar
  if (avatarUrl) {
    await deleteAvatarStorage(avatarUrl)
  } else {
    try {
      const { data: userRow } = await supabase
        .from('users')
        .select('avatar_url')
        .eq('user_id', userId)
        .maybeSingle()
      if (userRow?.avatar_url) {
        await deleteAvatarStorage(userRow.avatar_url)
      }
    } catch (err) {
      console.warn('[storageCleanup] Error fetching user avatar for deletion:', err)
    }
  }

  // 2. Delete all assets uploaded by this user
  try {
    const { data: assets } = await supabase
      .from('assets')
      .select('asset_id, file_path, cover_url')
      .eq('uploaded_by', userId)

    if (assets && assets.length > 0) {
      const assetIds = assets.map(a => a.asset_id)
      const { data: versions } = await supabase
        .from('asset_versions')
        .select('file_path')
        .in('asset_id', assetIds)

      const assetPaths = []
      for (const a of assets) {
        if (a.file_path) assetPaths.push(a.file_path)
        if (a.cover_url) assetPaths.push(a.cover_url)
      }
      if (versions) {
        for (const v of versions) {
          if (v.file_path) assetPaths.push(v.file_path)
        }
      }

      const uniqueAssetPaths = [...new Set(assetPaths.filter(Boolean))]
      if (uniqueAssetPaths.length > 0) {
        await deleteStorageFiles('assets', uniqueAssetPaths)
      }
    }
  } catch (err) {
    console.warn('[storageCleanup] Error cleaning user uploaded assets:', err)
  }

  return { success: true }
}

/**
 * Compares an old file list against a new file list, and removes any files
 * that were deleted from the bucket.
 * 
 * @param {string} bucketName 
 * @param {string[]} oldFiles 
 * @param {string[]} newFiles 
 */
export async function pruneRemovedFiles(bucketName, oldFiles, newFiles) {
  if (!oldFiles || !Array.isArray(oldFiles) || oldFiles.length === 0) return
  const currentSet = new Set(newFiles || [])
  const removedFiles = oldFiles.filter(f => !currentSet.has(f))
  if (removedFiles.length > 0) {
    await deleteStorageFiles(bucketName, removedFiles)
  }
}
