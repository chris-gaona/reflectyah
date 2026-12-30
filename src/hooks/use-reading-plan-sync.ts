import * as Sentry from '@sentry/react-native'
import { useEffect, useState } from 'react'
import { AppState } from 'react-native'

import { openReadingPlanDatabase } from '../lib/reading-plan-database'
import type { ReadingPlanDb } from '../lib/reading-plan-schema'
import { runReadingPlanSync } from '../lib/reading-plan-sync'
import { createSupabaseReadingPlanRemote } from '../lib/reading-plan-sync-remote'
import { useAuth } from './use-auth'
import { useIsOnline } from './use-is-online'

type SyncTarget = { db: ReadingPlanDb; userId: string }

// Set by the mounted hook. Screens call notifyReadingPlanChanged after a check-off, a plan
// start or stop, or a save, so the next sync runs soon.
let requestSync: (() => void) | null = null
let currentTarget: SyncTarget | null = null
let running = false
let queued = false

export function notifyReadingPlanChanged(): void {
  requestSync?.()
}

let dbPromise: Promise<ReadingPlanDb> | null = null

// One shared connection for the app. A failed open clears the cache so the next call can retry.
function getReadingPlanDb(): Promise<ReadingPlanDb> {
  if (dbPromise === null) {
    dbPromise = openReadingPlanDatabase().catch((error: unknown) => {
      dbPromise = null
      throw error
    })
  }

  return dbPromise
}

// One run at a time. A trigger during a run queues one more run, so a change is never left unsent.
async function runOnce(): Promise<void> {
  const target = currentTarget

  if (target === null) {
    return
  }

  if (running) {
    queued = true
    return
  }

  running = true

  try {
    await runReadingPlanSync(target.db, {
      userId: target.userId,
      remote: createSupabaseReadingPlanRemote(),
    })
  } catch (error: unknown) {
    Sentry.captureException(error, { tags: { feature: 'reading-plan-sync' } })
  } finally {
    running = false
  }

  if (queued) {
    queued = false
    void runOnce()
  }
}

// Runs the reading plan sync for the signed-in, non-anonymous user. Mount once, near the root.
// Triggers: sign-in and launch (once the database is open), reconnect, return to the foreground,
// and changes reported through notifyReadingPlanChanged. A failed run leaves its rows dirty, so
// the next trigger sends them. Anonymous users have no plan, so they never sync.
export function useReadingPlanSync(): void {
  const { isReady, user, isAnonymous } = useAuth()
  const isOnline = useIsOnline()
  const [db, setDb] = useState<ReadingPlanDb | null>(null)

  const userId = isReady && !isAnonymous ? (user?.id ?? null) : null
  const canSync = userId !== null && isOnline && db !== null

  useEffect(() => {
    let active = true

    getReadingPlanDb()
      .then(opened => {
        if (active) {
          setDb(opened)
        }
      })
      .catch((error: unknown) => {
        Sentry.captureException(error, {
          tags: { feature: 'reading-plan-db' },
        })
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    currentTarget =
      canSync && db !== null && userId !== null ? { db, userId } : null
    requestSync = () => {
      void runOnce()
    }

    if (currentTarget !== null) {
      void runOnce()
    }
  }, [canSync, db, userId])

  useEffect(() => {
    const appState = AppState.addEventListener('change', nextState => {
      if (nextState === 'active') {
        void runOnce()
      }
    })

    return () => {
      appState.remove()
      requestSync = null
      currentTarget = null
    }
  }, [])
}
