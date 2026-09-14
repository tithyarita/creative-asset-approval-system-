import { ref } from 'vue'
import { defineStore } from 'pinia'
import { supabase } from '../lib/supabase'
import { notifyTelegramCommentAdded } from '../services/telegramService'
import type { CommentRow } from '../types'

export const useCommentStore = defineStore('comments', () => {
  const loading = ref<boolean>(false)

  async function fetchProjectComments(projectId: string): Promise<CommentRow[]> {
    loading.value = true
    try {
      const { data, error } = await supabase
        .from('comments')
        .select('*, users!comments_comment_by_fkey(name)')
        .eq('project_id', projectId)
        .is('asset_id', null)
        .order('created_at', { ascending: false })

      if (error) throw error

      const mapped = (data || []).map((c: any) => ({
        comment_id: c.comment_id,
        project_id: c.project_id,
        comment_by: c.comment_by,
        author: c.users?.name || 'Unknown',
        comment: c.comment,
        created_at: c.created_at,
      })) as CommentRow[]
      return mapped
    } catch (err) {
      console.error('Error fetching project comments:', err)
      throw err
    } finally {
      loading.value = false
    }
  }

  async function fetchClientFeedbackLogs(): Promise<CommentRow[]> {
    loading.value = true
    try {
      const { data, error } = await supabase
        .from('comments')
        .select('*, users!comments_comment_by_fkey(name), assets(asset_name, project_id, projects(project_name))')
        .like('comment', '[Client Feedback%')
        .order('created_at', { ascending: false })

      if (error) throw error
      return (data || []) as CommentRow[]
    } catch (err) {
      console.error('Error fetching client feedback logs:', err)
      throw err
    } finally {
      loading.value = false
    }
  }

  async function fetchProjectLevelFeedbackLogs(): Promise<CommentRow[]> {
    loading.value = true
    try {
      const { data, error } = await supabase
        .from('comments')
        .select('*, projects(project_name, client_name), users!comments_comment_by_fkey(name)')
        .is('asset_id', null)
        .like('comment', '%[Client Feedback - Logged by%')
        .order('created_at', { ascending: false })
      if (error) throw error
      return (data || []) as CommentRow[]
    } catch (err) {
      console.error('Error fetching project-level feedback logs:', err)
      throw err
    } finally {
      loading.value = false
    }
  }

  async function fetchAssetComments(assetId: string): Promise<CommentRow[]> {
    loading.value = true
    try {
      const { data, error } = await supabase
        .from('comments')
        .select('*, users!comments_comment_by_fkey(name)')
        .eq('asset_id', assetId)
        .order('created_at', { ascending: true })

      if (error) throw error

      const mapped = (data || []).map((c: any) => ({
        comment_id: c.comment_id,
        project_id: c.project_id,
        comment_by: c.comment_by,
        author: c.users?.name || 'Unknown',
        comment: c.comment,
        created_at: c.created_at,
      })) as CommentRow[]
      return mapped
    } catch (err) {
      console.error('Error fetching asset comments:', err)
      throw err
    } finally {
      loading.value = false
    }
  }

  async function insertComment(payload: {
    asset_id: string | null
    project_id: string
    comment_by: string
    comment: string
  }): Promise<any> {
    loading.value = true
    try {
      const { data, error } = await supabase
        .from('comments')
        .insert(payload)
        .select()
        .single()
      if (error) throw error

      // Dispatch notification to Account Service, Creative Lead, and Designer
      notifyTelegramCommentAdded({
        assetId: payload.asset_id,
        projectId: payload.project_id,
        commentBy: payload.comment_by,
        commentText: payload.comment,
      }).catch(e => console.warn('notifyTelegramCommentAdded error:', e))

      return data
    } catch (err) {
      console.error('Error inserting comment:', err)
      throw err
    } finally {
      loading.value = false
    }
  }

  return {
    loading,
    fetchProjectComments,
    fetchClientFeedbackLogs,
    fetchProjectLevelFeedbackLogs,
    fetchAssetComments,
    insertComment,
  }
})
