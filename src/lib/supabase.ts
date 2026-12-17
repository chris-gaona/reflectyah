import 'expo-sqlite/localStorage/install'
import { createClient } from '@supabase/supabase-js'

import { getSupabaseConfig } from '../config/supabase'

// Throws at startup if the public env vars are missing or invalid.
const config = getSupabaseConfig()

// Sessions persist through the expo-sqlite localStorage shim, so a signed-in
// user stays signed in across launches and can create records offline.
export const supabase = createClient(config.url, config.publishableKey, {
  auth: {
    storage: localStorage,
    autoRefreshToken: true,
    persistSession: true,
    // Native apps have no URL to read a session from.
    detectSessionInUrl: false,
  },
})
