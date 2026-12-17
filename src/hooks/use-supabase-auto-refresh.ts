import { useEffect } from 'react'
import { AppState } from 'react-native'

import { supabase } from '../lib/supabase'

// Refreshes the auth token only while the app is in the foreground.
export function useSupabaseAutoRefresh() {
  useEffect(() => {
    supabase.auth.startAutoRefresh()

    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        supabase.auth.startAutoRefresh()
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
