import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  extractStoragePath,
  deleteStorageFiles,
  deleteAssetStorage,
  deleteProjectStorage,
  deleteUserStorage,
  pruneRemovedFiles
} from './storageCleanup'
import { supabase } from '../lib/supabase'

vi.mock('../lib/supabase', () => ({
  supabase: {
    storage: {
      from: vi.fn(),
    },
    from: vi.fn(),
  },
}))

describe('storageCleanup utility', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('extractStoragePath', () => {
    it('returns null for null, empty or non-string input', () => {
      expect(extractStoragePath(null, 'assets')).toBeNull()
      expect(extractStoragePath('', 'assets')).toBeNull()
      expect(extractStoragePath(123, 'assets')).toBeNull()
    })

    it('extracts relative path from standard Supabase public URL', () => {
      const url = 'https://nembfxarpwvzztepxnzf.supabase.co/storage/v1/object/public/assets/assets/files/1728-test.png'
      expect(extractStoragePath(url, 'assets')).toBe('assets/files/1728-test.png')
    })

    it('extracts path from signed Supabase URL with query string', () => {
      const url = 'https://nembfxarpwvzztepxnzf.supabase.co/storage/v1/object/sign/avatars/user-avatars/avatar.png?token=secret123'
      expect(extractStoragePath(url, 'avatars')).toBe('user-avatars/avatar.png')
    })

    it('extracts path from projects URL', () => {
      const url = 'https://nembfxarpwvzztepxnzf.supabase.co/storage/v1/object/public/projects/project-42/brief.pdf'
      expect(extractStoragePath(url, 'projects')).toBe('project-42/brief.pdf')
    })

    it('returns raw relative path as-is without leading slashes', () => {
      expect(extractStoragePath('/assets/files/123.jpg', 'assets')).toBe('assets/files/123.jpg')
      expect(extractStoragePath('project-10/doc.pdf', 'projects')).toBe('project-10/doc.pdf')
      expect(extractStoragePath('user-avatars/pic.png', 'avatars')).toBe('user-avatars/pic.png')
    })

    it('handles URL-encoded characters properly', () => {
      const url = 'https://test.supabase.co/storage/v1/object/public/projects/project-1/My%20Design%20File.png'
      expect(extractStoragePath(url, 'projects')).toBe('project-1/My Design File.png')
    })
  })

  describe('deleteStorageFiles', () => {
    it('calls supabase.storage.from(bucket).remove with normalized unique paths', async () => {
      const mockRemove = vi.fn().mockResolvedValue({ data: [], error: null })
      supabase.storage.from.mockReturnValue({ remove: mockRemove })

      const files = [
        'https://test.supabase.co/storage/v1/object/public/assets/assets/files/one.png',
        'assets/files/two.png',
        'https://test.supabase.co/storage/v1/object/public/assets/assets/files/one.png', // duplicate
      ]

      const res = await deleteStorageFiles('assets', files)
      expect(res.success).toBe(true)
      expect(supabase.storage.from).toHaveBeenCalledWith('assets')
      expect(mockRemove).toHaveBeenCalledWith(['assets/files/one.png', 'assets/files/two.png'])
    })

    it('handles empty inputs gracefully without calling storage', async () => {
      const mockRemove = vi.fn()
      supabase.storage.from.mockReturnValue({ remove: mockRemove })

      const res = await deleteStorageFiles('assets', [])
      expect(res.success).toBe(true)
      expect(mockRemove).not.toHaveBeenCalled()
    })
  })

  describe('deleteProjectStorage', () => {
    it('lists and removes files in project folder and project assets', async () => {
      const mockList = vi.fn().mockResolvedValue({
        data: [{ name: 'file1.pdf' }, { name: 'file2.png' }],
        error: null,
      })
      const mockRemoveProjects = vi.fn().mockResolvedValue({ data: [], error: null })
      const mockRemoveAssets = vi.fn().mockResolvedValue({ data: [], error: null })

      supabase.storage.from.mockImplementation((bucket) => {
        if (bucket === 'projects') {
          return { list: mockList, remove: mockRemoveProjects }
        }
        return { remove: mockRemoveAssets }
      })

      // Mock database queries for assets
      const mockSelectAssets = vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({
          data: [
            { asset_id: 101, file_path: 'assets/files/v1.png', cover_url: 'assets/covers/c1.jpg' }
          ],
        }),
      })

      const mockSelectVersions = vi.fn().mockReturnValue({
        in: vi.fn().mockResolvedValue({
          data: [{ file_path: 'assets/files/v2.png' }],
        }),
      })

      supabase.from.mockImplementation((table) => {
        if (table === 'assets') return { select: mockSelectAssets }
        if (table === 'asset_versions') return { select: mockSelectVersions }
        return { select: vi.fn() }
      })

      await deleteProjectStorage(55, ['project-55/extra.pdf'])

      expect(mockList).toHaveBeenCalledWith('project-55', { limit: 100 })
      expect(mockRemoveProjects).toHaveBeenCalledWith([
        'project-55/file1.pdf',
        'project-55/file2.png',
      ])
      expect(mockRemoveProjects).toHaveBeenCalledWith(['project-55/extra.pdf'])
      expect(mockRemoveAssets).toHaveBeenCalledWith([
        'assets/files/v1.png',
        'assets/covers/c1.jpg',
        'assets/files/v2.png',
      ])
    })
  })

  describe('pruneRemovedFiles', () => {
    it('removes only files that are in old list but missing from new list', async () => {
      const mockRemove = vi.fn().mockResolvedValue({ data: [], error: null })
      supabase.storage.from.mockReturnValue({ remove: mockRemove })

      const oldFiles = ['project-1/fileA.pdf', 'project-1/fileB.pdf']
      const newFiles = ['project-1/fileA.pdf']

      await pruneRemovedFiles('projects', oldFiles, newFiles)
      expect(mockRemove).toHaveBeenCalledWith(['project-1/fileB.pdf'])
    })
  })
})
