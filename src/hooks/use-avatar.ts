import * as Sentry from '@sentry/react-native'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'

import {
  AVATAR_URL_TTL_SECONDS,
  createAvatarSignedUrl,
  fetchAvatarProfile,
  subscribeToAvatarChanges,
} from '../lib/avatar'

// Re-sign a little before the URL expires, so an open screen never shows a dead link.
const RESIGN_AFTER_MS = (AVATAR_URL_TTL_SECONDS - 5 * 60) * 1000

// Stops a persistent image failure from re-signing in a loop.
const MIN_REFRESH_INTERVAL_MS = 10 * 1000

type AvatarState = {
  url: string | null
}

// Signed-out and anonymous users have no avatar.
const NO_AVATAR: AvatarState = { url: null }

function noop() {}

// Loads the signed-in user's avatar. Pass null for anonymous or signed-out users.
// `url` is a signed URL with a version suffix, so a new photo is not served from cache.
// It is null when the user has no photo, while loading, or if loading failed.
// Call `refresh` when the image fails to load, so the URL is signed again.
export function useAvatar(userId: string | null | undefined): {
  url: string | null
  refresh: () => void
} {
  const [state, setState] = useState<AvatarState>(NO_AVATAR)
  // Bumped on every avatar change or re-sign, so the effect below runs again.
  const [revision, setRevision] = useState(0)
  const lastRefreshAt = useRef(0)

  useEffect(() => {
    const unsubscribe = subscribeToAvatarChanges(() => {
      setRevision(value => value + 1)
    })
    return unsubscribe
  }, [])

  // Timers can stall while the app is in the background, so re-sign when it becomes active again.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', nextState => {
      if (nextState === 'active') {
        setRevision(value => value + 1)
      }
    })
    return () => {
      subscription.remove()
    }
  }, [])

  const refresh = useCallback(() => {
    const now = Date.now()
    if (now - lastRefreshAt.current < MIN_REFRESH_INTERVAL_MS) {
      return
    }
    lastRefreshAt.current = now
    setRevision(value => value + 1)
  }, [])

  useEffect(() => {
    if (userId == null) {
      return
    }

    let active = true
    let resignTimer: ReturnType<typeof setTimeout> | undefined

    async function load() {
      try {
        const profile = await fetchAvatarProfile(userId as string)
        if (!active) {
          return
        }
        if (profile?.avatarPath == null) {
          setState({ url: null })
          return
        }
        const signed = await createAvatarSignedUrl(profile.avatarPath)
        if (!active) {
          return
        }
        const separator = signed.includes('?') ? '&' : '?'
        const versioned = `${signed}${separator}v=${encodeURIComponent(profile.updatedAt)}`
        setState({ url: versioned })

        resignTimer = setTimeout(() => {
          setRevision(value => value + 1)
        }, RESIGN_AFTER_MS)
      } catch (error) {
        if (!active) {
          return
        }
        // Show the default icon rather than a broken image.
        Sentry.captureException(error, { tags: { feature: 'avatar-load' } })
        setState({ url: null })
      }
    }

    load()

    return () => {
      active = false
      if (resignTimer !== undefined) {
        clearTimeout(resignTimer)
      }
    }
  }, [userId, revision])

  // Answer "no user" during render, not in an effect, so a signed-out user never sees a stale URL.
  if (userId == null) {
    return { url: NO_AVATAR.url, refresh: noop }
  }
  return { url: state.url, refresh }
}
