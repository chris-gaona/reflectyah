import * as Sentry from '@sentry/react-native'
import { useEffect } from 'react'
import { AppState } from 'react-native'

import { syncAnniversaryNotifications } from '../lib/anniversary-notifications'
import { listAnniversaryRows } from '../lib/testimony-repository'
import { useAuth } from './use-auth'
import { useTestimonyDb } from './use-testimony-db'
import { subscribeToTestimonySync } from './use-testimony-sync'

// Keeps the monthly reminders in line with the testimonies from app open, not only when the list loads.
// Runs on launch, when the app comes back to the foreground, and after each background sync. Signed-out, anonymous
// and web sessions have no local list, so there is nothing to schedule.
export function useAnniversaryReminderSync(): void {
  const { isReady, user, isAnonymous } = useAuth()
  const { db } = useTestimonyDb()
  const userId = isReady && !isAnonymous ? (user?.id ?? null) : null

  useEffect(() => {
    if (db === null || userId === null) {
      return
    }

    const resync = () => {
      listAnniversaryRows(db, userId)
        .then(rows => syncAnniversaryNotifications(rows))
        .catch((error: unknown) => {
          Sentry.captureException(error, {
            tags: { feature: 'anniversary-notifications' },
          })
        })
    }

    resync()

    const appState = AppState.addEventListener('change', state => {
      if (state === 'active') {
        resync()
      }
    })
    const unsubscribeSync = subscribeToTestimonySync(resync)

    return () => {
      appState.remove()
      unsubscribeSync()
    }
  }, [db, userId])
}
