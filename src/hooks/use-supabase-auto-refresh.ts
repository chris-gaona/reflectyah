import { useEffect } from 'react'
import { AppState } from 'react-native'

import { signOutIfSessionRejected } from '../lib/auth'
import { supabase } from '../lib/supabase'

// A rejected session can't be checked while offline, so a failed check is ignored. It runs again on the next resume.
function checkSession() {
  signOutIfSessionRejected().catch(() => undefined)
}

// Refreshes the auth token only while the app is in the foreground.
export function useSupabaseAutoRefresh() {
  useEffect(() => {
    supabase.auth.startAutoRefresh()
    checkSession()

    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        supabase.auth.startAutoRefresh()
        checkSession()
      } else {
        supabase.auth.stopAutoRefresh()
      }
    })

    return () => {
      subscription.remove()
      supabase.auth.stopAutoRefresh()
    }
  }, [])
}
