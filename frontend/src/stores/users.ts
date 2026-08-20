import { ref } from 'vue'
import { defineStore } from 'pinia'
import { supabase } from '../lib/supabase'
import type { User } from '../types'

export const useUserStore = defineStore('users', () => {
  const loading = ref<boolean>(false)

  async function fetchUserProfile(userId: string): Promise<User | null> {
    loading.value = true
    try {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('user_id', userId)
        .single()

      if (error) throw error
      return data as User
    } catch (err) {
      console.error('Error fetching user profile:', err)
      throw err
    } finally {
      loading.value = false
    }
  }

  return {
    loading,
    fetchUserProfile,
  }
})
