import * as Sentry from '@sentry/react-native'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'

import { syncTestimonies } from '../lib/testimony-sync'
import { createSupabaseTestimonyRemote } from '../lib/testimony-sync-remote'
import type { TestimonyDb } from '../lib/testimony-types'
import { useAuth } from './use-auth'
import { useIsOnline } from './use-is-online'
import { useTestimonyDb } from './use-testimony-db'

// Screens call notifyTestimoniesChanged after a local save, so the runner syncs soon.
// Screens that show testimonies subscribe to find out when a sync changed what's on the device.
type Listener = () => void

const saveListeners = new Set<Listener>()
const syncedListeners = new Set<Listener>()

export function notifyTestimoniesChanged(): void {
  saveListeners.forEach(listener => listener())
}

export function subscribeToTestimonySaves(listener: Listener): () => void {
  saveListeners.add(listener)
  return () => {
    saveListeners.delete(listener)
  }
}

export function subscribeToTestimonySync(listener: Listener): () => void {
  syncedListeners.add(listener)
  return () => {
    syncedListeners.delete(listener)
  }
}

// Set by the mounted runner. Lets a screen (pull to refresh) start a sync and wait for it.
let manualSync: (() => Promise<void>) | null = null

export async function syncTestimoniesNow(): Promise<void> {
  await manualSync?.()
}

const MIN_RETRY_MS = 30_000
const MAX_RETRY_MS = 5 * 60_000

type SyncTarget = { db: TestimonyDb; userId: string }

// Mutable state for one runner. A run never overlaps another; a trigger during a run queues one more.
type SyncControl = {
  running: boolean
  queued: boolean
  retryDelay: number
  retryTimer: ReturnType<typeof setTimeout> | null
}

function clearRetry(control: SyncControl): void {
  if (control.retryTimer !== null) {
    clearTimeout(control.retryTimer)
    control.retryTimer = null
  }
}

async function runTestimonySync(
  getTarget: () => SyncTarget | null,
  control: SyncControl,
): Promise<void> {
  const target = getTarget()

  if (target === null) {
    return
  }

  if (control.running) {
    control.queued = true
    return
  }

  control.running = true
  clearRetry(control)

  try {
    await syncTestimonies(
      target.db,
      createSupabaseTestimonyRemote(target.userId),
      target.userId,
    )

    control.retryDelay = MIN_RETRY_MS

    // Every successful run can change local data, including photos alone, which the counts below don't cover.
    // Screens reload from the local database, so this costs little.
    syncedListeners.forEach(listener => listener())
  } catch (error: unknown) {
    Sentry.captureException(error, { tags: { feature: 'testimony-sync' } })

    // A failed run can still change data (a failure count, or the "Sync failed" flag), so screens reload here too.
    syncedListeners.forEach(listener => listener())

    control.retryTimer = setTimeout(() => {
      control.retryTimer = null
      void runTestimonySync(getTarget, control)
    }, control.retryDelay)

    control.retryDelay = Math.min(control.retryDelay * 2, MAX_RETRY_MS)
  } finally {
    control.running = false
  }

  if (control.queued) {
    control.queued = false
    void runTestimonySync(getTarget, control)
  }
}

// Runs sync for the signed-in, non-anonymous user. Mount once, near the root.
// Triggers: sign-in and launch (once the database is open), reconnect, return to the foreground,
// and local saves. A failed run retries with backoff.
export function useTestimonySync(): void {
  const { db } = useTestimonyDb()
  const { isReady, user, isAnonymous } = useAuth()
  const isOnline = useIsOnline()

  const userId = user?.id ?? null
  const canSync =
    isReady && userId !== null && !isAnonymous && isOnline && db !== null

  const [control] = useState<SyncControl>(() => ({
    running: false,
    queued: false,
    retryDelay: MIN_RETRY_MS,
    retryTimer: null,
  }))

  // Written in an effect, so the runner always reads the target from the latest committed render.
  const targetRef = useRef<SyncTarget | null>(null)

  const run = useCallback(
    () => runTestimonySync(() => targetRef.current, control),
    [control],
  )

  // Sign-in, launch, and reconnect turn canSync on and run. Sign-out or going offline turns it off.
  useEffect(() => {
    targetRef.current =
      canSync && db !== null && userId !== null ? { db, userId } : null

    if (targetRef.current !== null) {
      void run()
    }
  }, [canSync, db, userId, run])

  useEffect(() => {
    manualSync = run

    return () => {
      manualSync = null
    }
  }, [run])

  useEffect(() => {
    const unsubscribeSaves = subscribeToTestimonySaves(() => {
      void run()
    })

    const appState = AppState.addEventListener('change', nextState => {
      if (nextState === 'active') {
        void run()
      }
    })

    return () => {
      unsubscribeSaves()
      appState.remove()
      clearRetry(control)
    }
  }, [run, control])
}
