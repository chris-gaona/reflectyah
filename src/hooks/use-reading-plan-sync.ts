import * as Sentry from '@sentry/react-native'
import { useEffect, useState } from 'react'
import { AppState } from 'react-native'
import type { ReadingPlanDb } from '../lib/reading-plan-schema'
import { runReadingPlanSync } from '../lib/reading-plan-sync'
import { createSupabaseReadingPlanRemote } from '../lib/reading-plan-sync-remote'
import {
  recordReadingAppOpen,
  syncReadingReminders,
} from '../lib/reading-reminders'
import { useAuth } from './use-auth'
import { getReadingPlanDb } from './use-reading-plan-db'
import { useIsOnline } from './use-is-online'

type SyncTarget = { db: ReadingPlanDb; userId: string }

// Set by the mounted hook. Screens call notifyReadingPlanChanged after a check-off, a plan
// start or stop, or a save, so the next sync runs soon.
let requestSync: (() => void) | null = null
let currentTarget: SyncTarget | null = null
// The reminders work offline, so they use the signed-in user and the open database, not the sync target.
let reminderTarget: SyncTarget | null = null
let running = false
let queued = false

// Brings the daily reading reminders in line with the local plan. Runs offline too, since check-offs are local.
function rescheduleReminders(): void {
  const target = reminderTarget

  if (target === null) {
    return
  }

  syncReadingReminders(target.db, { userId: target.userId }).catch(
    (error: unknown) => {
      Sentry.captureException(error, { tags: { feature: 'reading-reminders' } })
    },
  )
}

// Screens that show the plan (the Today row, the plan and day screens) reload when it changes.
type ChangeListener = () => void
const changeListeners = new Set<ChangeListener>()

export function subscribeToReadingPlanChanges(
  listener: ChangeListener,
): () => void {
  changeListeners.add(listener)
  return () => {
    changeListeners.delete(listener)
  }
}

export function notifyReadingPlanChanged(): void {
  changeListeners.forEach(listener => listener())
  rescheduleReminders()
  requestSync?.()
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

  // A sync can bring in check-offs from another device, so the reminders follow it.
  rescheduleReminders()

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
    reminderTarget = db !== null && userId !== null ? { db, userId } : null
    rescheduleReminders()
  }, [db, userId])

  useEffect(() => {
    // Launch counts as an open, so a pause from earlier ends here.
    recordReadingAppOpen()
    rescheduleReminders()

    const appState = AppState.addEventListener('change', nextState => {
      if (nextState === 'active') {
        recordReadingAppOpen()
        rescheduleReminders()
        void runOnce()
      }
    })

    return () => {
      appState.remove()
      requestSync = null
      currentTarget = null
      reminderTarget = null
    }
  }, [])
}
