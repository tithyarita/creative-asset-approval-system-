import { vi, describe, it, expect, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useProjectStore } from '../projects'

// Mock Supabase client
const mockSelect = vi.fn()
const mockInsert = vi.fn()
const mockUpdate = vi.fn()
const mockEq = vi.fn()
const mockIs = vi.fn()
const mockLike = vi.fn()
const mockOrder = vi.fn()
const mockLimit = vi.fn()

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: mockSelect,
      insert: mockInsert,
      update: mockUpdate,
      eq: mockEq,
      is: mockIs,
      like: mockLike,
      order: mockOrder,
      limit: mockLimit,
    })),
  },
}))

describe('projects store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    
    // Default chain returns
    mockSelect.mockReturnValue({
      eq: mockEq.mockReturnValue({
        order: mockOrder.mockReturnValue(Promise.resolve({ data: [], error: null }))
      }),
      order: mockOrder.mockReturnValue(Promise.resolve({ data: [], error: null }))
    })
    mockUpdate.mockReturnValue({
      eq: mockEq.mockReturnValue(Promise.resolve({ error: null }))
    })
  })

  it('initializes with empty projects', () => {
    const store = useProjectStore()
    expect(store.projects).toEqual([])
    expect(store.loading).toBe(false)
  })

  it('fetches completed projects and maps them correctly', async () => {
    const store = useProjectStore()

    // Mock project query results
    const mockProjectsData = [
      {
        project_id: 'proj-123',
        project_name: 'Alpha Project',
        client_name: 'Client Alpha',
        status: 'Completed',
        assets: [
          { status: 'Approved' },
          { status: 'Approved' }
        ],
        created_at: '2026-08-14T00:00:00Z'
      }
    ]

    mockSelect.mockReturnValueOnce({
      eq: mockEq.mockReturnValueOnce({
        order: mockOrder.mockReturnValueOnce(Promise.resolve({ data: mockProjectsData, error: null }))
      })
    })

    // Mock comments query results (for client approvals)
    mockSelect.mockReturnValueOnce({
      is: mockIs.mockReturnValueOnce({
        like: mockLike.mockReturnValueOnce(Promise.resolve({ data: [{ project_id: 'proj-123' }], error: null }))
      })
    })

    await store.fetchCompletedProjects()

    expect(store.projects.length).toBe(1)
    const mapped = store.projects[0]
    expect(mapped.title).toBe('Alpha Project')
    expect(mapped.client).toBe('Client Alpha')
    expect(mapped.progress).toBe(100)
    expect(mapped.clientApproved).toBe(true)
  })

  it('updates project status correctly', async () => {
    const store = useProjectStore()
    await store.updateProjectStatus('proj-123', 'Completed')
    expect(mockUpdate).toHaveBeenCalledWith({ status: 'Completed' })
    expect(mockEq).toHaveBeenCalledWith('project_id', 'proj-123')
  })
})
