import { createClient } from '@supabase/supabase-js'

const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : (typeof process !== 'undefined' ? process.env : {})
const supabaseUrl = env?.VITE_SUPABASE_URL?.trim() || 'https://nembfxarpwvzztepxnzf.supabase.co'
const supabaseAnonKey = env?.VITE_SUPABASE_ANON_KEY?.trim() || 'sb_publishable_370JxmABjKaRm5gLqnMjnw_wmdWZXZJ'

if (!supabaseUrl || !supabaseAnonKey) {
  console.error('Missing Supabase environment variables')
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
