import { ref } from 'vue'
import { defineStore } from 'pinia'
import { supabase } from '../lib/supabase'
import type { ProjectRow, MappedProject } from '../types'
import { isProjectAllTasksApproved } from '../utils/projectStatus'

export const useProjectStore = defineStore('projects', () => {
  const projects = ref<MappedProject[]>([])
  const loading = ref<boolean>(false)

  async function fetchCompletedProjects(): Promise<void> {
    loading.value = true
    try {
      // 1. Fetch Approved, Completed, and Rejected projects and nested assets & tasks
      const { data, error } = await supabase
        .from('projects')
        .select(`
          *,
          assets!assets_project_id_fkey(asset_id, asset_name, file_name, status),
          project_tasks!project_tasks_project_id_fkey(task_id, task_name, status)
        `)
        .in('status', ['Approved', 'Completed', 'Rejected'])
        .order('created_at', { ascending: false })

      if (error) throw error

      // 2. Fetch client approvals
      const { data: approvalComments } = await supabase
        .from('comments')
        .select('project_id')
        .is('asset_id', null)
        .like('comment', '[Client Approval%')

      const approvedProjectIds = new Set<string>((approvalComments || []).map(c => c.project_id))

      // Filter: Account Service sees ONLY projects where ALL tasks are approved!
      const eligibleProjects = (data || []).filter((p: any) => isProjectAllTasksApproved(p.project_tasks, p.assets))

      // 3. Map projects to view structure
      projects.value = eligibleProjects.map((p: any) => {
        const totalTasks = p.project_tasks ? p.project_tasks.length : 0
        const totalAssets = p.assets ? p.assets.length : 0
        const isClientApproved = p.status === 'Completed' || approvedProjectIds.has(p.project_id)
        const isClientRejected = p.status === 'Rejected'
        
        let badge = 'active'
        let notes = 'Under Review'
        let progress = 0

        if (p.status === 'Completed') {
          badge = 'on-track'
          notes = 'Project Completed & Client Approved'
          progress = 100
        } else if (p.status === 'Approved') {
          badge = 'ready'
          notes = 'Lead Approved - Ready for Client Review'
          progress = 80
        } else if (p.status === 'Rejected') {
          badge = 'urgent'
          notes = 'Project Rejected by Client'
          progress = 0
        } else {
          badge = 'ready'
          notes = 'All Tasks Approved'
          progress = 80
        }

        return {
          raw: p as ProjectRow,
          title: p.project_name || '',
          category: 'Project',
          client: p.client_name || '',
          progress: progress,
          approved: totalTasks > 0 ? 'All Tasks Approved' : (totalAssets > 0 ? 'All Assets Approved' : 'Approved'),
          status: p.status || 'Pending',
          badge: badge,
          notes: notes,
          clientApproved: isClientApproved,
          clientRejected: isClientRejected,
        }
      })
    } catch (err) {
      console.error('Error fetching completed projects:', err)
      projects.value = []
      throw err
    } finally {
      loading.value = false
    }
  }

  async function fetchAllProjects(status?: string): Promise<Array<{ project_id: string; project_name: string }>> {
    loading.value = true
    try {
      let query = supabase
        .from('projects')
        .select('project_id, project_name')
      if (status) {
        query = query.eq('status', status)
      }
      const { data, error } = await query.order('project_name', { ascending: true })
      if (error) throw error
      return (data || []) as Array<{ project_id: string; project_name: string }>
    } catch (err) {
      console.error('Error fetching all projects:', err)
      throw err
    } finally {
      loading.value = false
    }
  }

  async function fetchCompletedProjectsCount(): Promise<number> {
    const { data, error } = await supabase
      .from('projects')
      .select(`
        project_id,
        status,
        assets!assets_project_id_fkey(asset_id, asset_name, file_name, status),
        project_tasks!project_tasks_project_id_fkey(task_id, task_name, status)
      `)
      .eq('status', 'Completed')

    if (error) throw error
    const eligible = (data || []).filter((p: any) => isProjectAllTasksApproved(p.project_tasks, p.assets))
    return eligible.length
  }

  async function updateProjectStatus(projectId: string, status: string): Promise<void> {
    const { error } = await supabase
      .from('projects')
      .update({ status })
      .eq('project_id', projectId)
    if (error) throw error
  }

  return {
    projects,
    loading,
    fetchCompletedProjects,
    fetchAllProjects,
    fetchCompletedProjectsCount,
    updateProjectStatus,
  }
})
