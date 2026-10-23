import { ref, computed } from 'vue'
import { defineStore } from 'pinia'
import { supabase } from '../lib/supabase'

export const useAuthStore = defineStore('auth', () => {
  const user = ref(null)
  const session = ref(null)
  const loading = ref(true)
  const userRole = ref(null)

  const isAuthenticated = computed(() => !!user.value)

  async function initialize() {
    loading.value = true
    const { data: { session: currentSession } } = await supabase.auth.getSession()
    session.value = currentSession
    user.value = currentSession?.user ?? null
    if (user.value) {
      await fetchUserRole()
      subscribeToUserRoleUpdates()
    }
    loading.value = false

    supabase.auth.onAuthStateChange((_event, newSession) => {
      session.value = newSession
      user.value = newSession?.user ?? null
      if (!newSession) {
        userRole.value = null
        if (userRealtimeChannel) {
          supabase.removeChannel(userRealtimeChannel)
          userRealtimeChannel = null
        }
      } else {
        subscribeToUserRoleUpdates()
      }
    })
  }

  let userRealtimeChannel = null

  function subscribeToUserRoleUpdates() {
    if (userRealtimeChannel) {
      supabase.removeChannel(userRealtimeChannel)
      userRealtimeChannel = null
    }
    if (!user.value?.id) return

    userRealtimeChannel = supabase
      .channel(`auth-user-role-${user.value.id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'users', filter: `user_id=eq.${user.value.id}` },
        (payload) => {
          if (payload.new?.role) {
            userRole.value = payload.new.role
          }
        }
      )
      .subscribe()
  }

  async function fetchUserRole() {
    if (!user.value?.id) {
      userRole.value = null
      return
    }
    try {
      const { data, error } = await supabase
        .from('users')
        .select('role')
        .eq('user_id', user.value.id)
        .maybeSingle()
      if (error) throw error
      userRole.value = data?.role || null
    } catch (err) {
      console.warn('fetchUserRole notice', err)
      userRole.value = null
    }
  }

  async function login(email, password) {
    const cleanEmail = (email || '').trim().toLowerCase()
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password
    })

    if (error) throw error

    user.value = data.user
    session.value = data.session

    await fetchUserRole()

    if (data.user) {
      const { data: profile, error: profileError } = await supabase
        .from("users")
        .select("role,name")
        .eq("user_id", data.user.id)
        .maybeSingle()

      if (profileError) {
        console.error("Profile error:", profileError)
        return data
      }

      const { error: auditError } = await supabase
        .from("audit_logs")
        .insert({
          user_id: data.user.id,
          user_role: profile.role,
          action: "LOGIN",
          table_name: "auth",
          record_id: data.user.id,
          resource_name: profile.name,
          description: `${profile.name} logged in`
        })

      if (auditError) {
        console.error("Login audit error:", auditError)
      }
    }

    return data
  }

  async function register(email, password, profile = {}) {
    const cleanEmail = (email || '').trim().toLowerCase()
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: {
          display_name: profile.displayName || '',
        },
      },
    })
    if (error) throw error

    // Check if email confirmation is required
    if (data?.user?.identities?.length === 0) {
      throw new Error('This email is already registered. Please sign in instead.')
    }

    // If no session returned, email confirmation is required
    if (!data.session) {
      throw new Error('Registration successful! Please check your email to confirm your account before signing in.')
    }

    return data
  }

  async function logout() {
    const { data: { user } } = await supabase.auth.getUser()

    if (user) {
      const { data: profile, error } = await supabase
        .from("users")
        .select("role,name")
        .eq("user_id", user.id)
        .single()

      if (!error && profile) {
        const { error: auditError } = await supabase
          .from("audit_logs")
          .insert({
            user_id: user.id,
            user_role: profile.role,
            action: "LOGOUT",
            table_name: "auth",
            record_id: user.id,
            resource_name: profile.name,
            description: `${profile.name} logged out`
          })

        if (auditError) {
          console.error(auditError)
        }
      }
    }

    await supabase.auth.signOut()

    user.value = null
    session.value = null
    userRole.value = null
  }

  async function resetPasswordForEmail(email) {
    const cleanEmail = (email || '').trim().toLowerCase()
    const redirectTo = `${window.location.origin}/reset-password`
    const { data, error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo,
    })
    if (error) throw error
    return data
  }

  async function updatePassword(newPassword) {
    const { data, error } = await supabase.auth.updateUser({
      password: newPassword,
    })
    if (error) throw error
    return data
  }

  return {
    user,
    session,
    loading,
    isAuthenticated,
    userRole,
    fetchUserRole,
    initialize,
    login,
    register,
    logout,
    resetPasswordForEmail,
    updatePassword,
  }
})