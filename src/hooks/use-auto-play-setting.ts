import { useCallback, useEffect, useState } from 'react'

import {
  fetchAutoPlay,
  getCachedAutoPlay,
  saveAutoPlay,
  subscribeToAutoPlayChanges,
} from '../lib/profile'

// The read-results-aloud setting for one signed-in user. Off when there is no user.
// The value comes from this device's copy first, then the server. Saves are optimistic
// and roll back if the server rejects them.
export function useAutoPlaySetting(userId: string | null) {
  // Only used while it matches the current user, so a sign-out never shows the old value.
  const [loaded, setLoaded] = useState<{ userId: string; enabled: boolean }>()

  const enabled =
    userId === null
      ? false
      : loaded?.userId === userId
        ? loaded.enabled
        : (getCachedAutoPlay(userId) ?? false)

  useEffect(() => {
    if (userId === null) {
      return
    }

    let active = true
    const refreshFromCache = () => {
      setLoaded({ userId, enabled: getCachedAutoPlay(userId) ?? false })
    }
    fetchAutoPlay(userId)
      .then(value => {
        if (active) {
          setLoaded({ userId, enabled: value })
        }
      })
      .catch(() => {
        // Keeps the device copy. The next visit to the account page loads it again.
      })
    const unsubscribe = subscribeToAutoPlayChanges(refreshFromCache)

    return () => {
      active = false
      unsubscribe()
    }
  }, [userId])

  // Throws if the server rejects the save. The caller shows the error; the value is rolled back here.
  const setEnabled = useCallback(
    async (next: boolean) => {
      if (userId === null) {
        return
      }
      const previous = enabled
      setLoaded({ userId, enabled: next })
      try {
        await saveAutoPlay(userId, next)
      } catch (error) {
        setLoaded({ userId, enabled: previous })
        throw error
      }
    },
    [userId, enabled],
  )

  return { enabled, setEnabled }
}
