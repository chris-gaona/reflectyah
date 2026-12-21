import * as Sentry from '@sentry/react-native'
import type { User } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'

import { getCurrentUser, isAnonymousUser } from '../lib/auth'
import { supabase } from '../lib/supabase'

export type AuthState = {
  // False until the stored session has been read once.
  isReady: boolean
  user: User | null
  isAnonymous: boolean
}

// Tracks the current user and whether it is anonymous. Does not create an
// anonymous account; call ensureSession from the search path for that.
export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>({
    isReady: false,
    user: null,
    isAnonymous: false,
  })

  useEffect(() => {
    let active = true

    const apply = (user: User | null) => {
      if (!active) {
        return
      }
      setState({
        isReady: true,
        user,
        isAnonymous: isAnonymousUser(user),
      })
    }

    getCurrentUser()
      .then(apply)
      .catch((error: unknown) => {
        Sentry.captureException(error, { tags: { feature: 'session-check' } })
        apply(null)
      })

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      apply(session?.user ?? null)
    })

    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  return state
}
