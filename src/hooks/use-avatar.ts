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

export type AvatarState = {
  // Signed URL with a version suffix. Changes on every re-sign.
  url: string | null
  // Placeholder hash shown while the image loads.
  blurhash: string | null
  // Stable across re-signs, so the image cache keeps the photo. Changes only when the photo changes.
  cacheKey: string | null
}

const EMPTY_AVATAR: AvatarState = { url: null, blurhash: null, cacheKey: null }

// The last avatar loaded per user, kept in memory only. Remounting the account screen shows it at
// once while the profile loads again. A stale URL is harmless: the image error path signs it again.
const avatarCache = new Map<string, AvatarState>()

function noop() {}

// Loads the signed-in user's avatar. Pass null for anonymous or signed-out users.
// It is empty (all fields null) when the user has no photo, while loading, or if loading failed.
// Call `refresh` when the image fails to load, so the URL is signed again.
export function useAvatar(userId: string | null | undefined): AvatarState & {
  refresh: () => void
} {
  // The avatar loaded for one user. It is only used while it matches the current user.
  const [loaded, setLoaded] = useState<{
    userId: string
    avatar: AvatarState
  } | null>(null)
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
          avatarCache.set(userId as string, EMPTY_AVATAR)
          setLoaded({ userId: userId as string, avatar: EMPTY_AVATAR })
          return
        }
        const signed = await createAvatarSignedUrl(profile.avatarPath)
        if (!active) {
          return
        }
        const separator = signed.includes('?') ? '&' : '?'
        const versioned = `${signed}${separator}v=${encodeURIComponent(profile.updatedAt)}`
        const avatar: AvatarState = {
          url: versioned,
          blurhash: profile.avatarBlurhash,
          cacheKey: `avatar:${profile.avatarPath}:${profile.updatedAt}`,
        }
        avatarCache.set(userId as string, avatar)
        setLoaded({ userId: userId as string, avatar })

        resignTimer = setTimeout(() => {
          setRevision(value => value + 1)
        }, RESIGN_AFTER_MS)
      } catch (error) {
        if (!active) {
          return
        }
        Sentry.captureException(error, { tags: { feature: 'avatar-load' } })
        // Offline or a failed request: keep the photo we already have, so it doesn't vanish.
        if (avatarCache.has(userId as string)) {
          return
        }
        // Nothing to fall back to: show the default icon rather than a broken image.
        setLoaded({ userId: userId as string, avatar: EMPTY_AVATAR })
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
    return { ...EMPTY_AVATAR, refresh: noop }
  }
  const avatar =
    loaded?.userId === userId
      ? loaded.avatar
      : (avatarCache.get(userId) ?? EMPTY_AVATAR)
  return { ...avatar, refresh }
}
