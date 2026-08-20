import { ref } from 'vue'
import { defineStore } from 'pinia'
import { supabase } from '../lib/supabase.js'
import type { AssetRow, MappedAsset } from '../types'

export const useAssetStore = defineStore('assets', () => {
  const assets = ref<AssetRow[]>([])
  const loading = ref<boolean>(false)

  async function fetchProjectAssets(projectId: string): Promise<AssetRow[]> {
    loading.value = true
    try {
      const { data, error } = await supabase
        .from('assets')
        .select('*, users!assets_uploaded_by_fkey(name)')
        .eq('project_id', projectId)
        .order('created_at', { ascending: false })

      if (error) throw error

      const mapped = (data || []).map((a: any) => ({
        asset_id: a.asset_id,
        project_id: a.project_id,
        asset_name: a.asset_name,
        file_name: a.file_name || 'No file',
        file_type: a.file_type,
        file_size: a.file_size,
        current_version: a.current_version || 1,
        uploaded_by: a.uploaded_by,
        author: a.users?.name || 'Unknown',
        status: a.status || 'Pending',
        created_at: a.created_at,
        updated_at: a.updated_at,
      })) as AssetRow[]
      return mapped
    } catch (err) {
      console.error('Error fetching project assets:', err)
      throw err
    } finally {
      loading.value = false
    }
  }

  async function fetchRecentApprovedAssets(): Promise<MappedAsset[]> {
    loading.value = true
    try {
      const { data, error } = await supabase
        .from('assets')
        .select('*, projects!assets_project_id_fkey(project_name, client_name)')
        .eq('status', 'Approved')
        .order('created_at', { ascending: false })
        .limit(4)

      if (error) throw error

      const mapped = (data || []).map((a: any) => ({
        asset_id: a.asset_id,
        name: a.asset_name,
        project: a.projects?.project_name || 'Unknown Project',
        client: a.projects?.client_name || 'Unknown Client',
        date: new Date(a.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
        status: a.status || 'Pending',
        badge: '',
      })) as MappedAsset[]
      return mapped
    } catch (err) {
      console.error('Error fetching recent approved assets:', err)
      throw err
    } finally {
      loading.value = false
    }
  }

  async function fetchAssetsCountByStatus(status: string): Promise<number> {
    const { count, error } = await supabase
      .from('assets')
      .select('*', { count: 'exact', head: true })
      .eq('status', status)
    if (error) throw error
    return count || 0
  }

  async function fetchTotalAssetsCount(): Promise<number> {
    const { count, error } = await supabase
      .from('assets')
      .select('*', { count: 'exact', head: true })
    if (error) throw error
    return count || 0
  }

  async function fetchAssetsByStatus(status: string): Promise<AssetRow[]> {
    loading.value = true
    try {
      const { data, error } = await supabase
        .from('assets')
        .select('*, projects!assets_project_id_fkey(project_name, client_name)')
        .eq('status', status)
        .order('updated_at', { ascending: false })
      if (error) throw error
      return (data || []) as AssetRow[]
    } catch (err) {
      console.error('Error fetching assets by status:', err)
      throw err
    } finally {
      loading.value = false
    }
  }

  async function approveAllProjectAssets(projectId: string): Promise<void> {
    const { error } = await supabase
      .from('assets')
      .update({ status: 'Approved' })
      .eq('project_id', projectId)
    if (error) throw error
  }

  async function updateAssetStatus(assetId: string, status: string): Promise<void> {
    const { error } = await supabase
      .from('assets')
      .update({ status })
      .eq('asset_id', assetId)
    if (error) throw error
  }

  return {
    assets,
    loading,
    fetchProjectAssets,
    fetchRecentApprovedAssets,
    fetchAssetsCountByStatus,
    fetchTotalAssetsCount,
    fetchAssetsByStatus,
    approveAllProjectAssets,
    updateAssetStatus,
  }
})
