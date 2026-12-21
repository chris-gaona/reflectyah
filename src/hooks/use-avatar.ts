import * as Sentry from '@sentry/react-native'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { getNetworkStateAsync } from 'expo-network'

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

// Prefix for the saved avatar in the expo-sqlite localStorage shim, one key per user.
const STORAGE_PREFIX = 'avatar-cache:'

export type AvatarState = {
  // Signed URL with a version suffix. Changes on every re-sign.
  url: string | null
  // Placeholder hash shown while the image loads.
  blurhash: string | null
  // Stable across re-signs, so the image cache keeps the photo. Changes only when the photo changes.
  cacheKey: string | null
}

const EMPTY_AVATAR: AvatarState = { url: null, blurhash: null, cacheKey: null }

// The last avatar loaded per user. It is kept in memory and saved locally, so the photo shows
// at once on the account screen, including offline after a cold start. A stale URL is harmless:
// the image uses its cache key, and the image error path signs the URL again.
const avatarCache = new Map<string, AvatarState>()

function readSavedAvatar(userId: string): AvatarState | undefined {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + userId)
    return raw ? (JSON.parse(raw) as AvatarState) : undefined
  } catch {
    return undefined
  }
}

function getCachedAvatar(userId: string): AvatarState | undefined {
  return avatarCache.get(userId) ?? readSavedAvatar(userId)
}

function saveAvatar(userId: string, avatar: AvatarState) {
  avatarCache.set(userId, avatar)
  try {
    localStorage.setItem(STORAGE_PREFIX + userId, JSON.stringify(avatar))
  } catch {
    // Saving is best effort. The photo still shows for this session.
  }
}

// Call when the user signs out or deletes the account, so their photo isn't left on a shared device.
export function forgetAvatar(userId: string) {
  avatarCache.delete(userId)
  try {
    localStorage.removeItem(STORAGE_PREFIX + userId)
  } catch {
    // Nothing to remove if storage is unavailable.
  }
}

async function isOffline(): Promise<boolean> {
  try {
    const state = await getNetworkStateAsync()
    return state.isConnected === false || state.isInternetReachable === false
  } catch {
    return false
  }
}

function noop() {}

// Loads the signed-in user's avatar. Pass null for anonymous or signed-out users.
// It is empty (all fields null) when the user has no photo, while loading, or if loading failed
// and nothing was saved earlier.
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
          saveAvatar(userId as string, EMPTY_AVATAR)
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
        saveAvatar(userId as string, avatar)
        setLoaded({ userId: userId as string, avatar })

        resignTimer = setTimeout(() => {
          setRevision(value => value + 1)
        }, RESIGN_AFTER_MS)
      } catch (error) {
        if (!active) {
          return
        }
        // Offline errors are expected and would only add noise to Sentry.
        if (!(await isOffline())) {
          Sentry.captureException(error, { tags: { feature: 'avatar-load' } })
        }
        // Offline or a failed request: keep the photo we already have, so it doesn't vanish.
        if (getCachedAvatar(userId as string) !== undefined) {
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
      : (getCachedAvatar(userId) ?? EMPTY_AVATAR)
  return { ...avatar, refresh }
}
