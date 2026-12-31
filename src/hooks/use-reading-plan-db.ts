import * as Sentry from '@sentry/react-native'
import { useEffect, useState } from 'react'

import { openReadingPlanDatabase } from '../lib/reading-plan-database'
import type { ReadingPlanDb } from '../lib/reading-plan-schema'

let dbPromise: Promise<ReadingPlanDb> | null = null

// One shared connection for the whole app. A failed open clears the cache so the next call can retry.
export function getReadingPlanDb(): Promise<ReadingPlanDb> {
  if (dbPromise === null) {
    dbPromise = openReadingPlanDatabase().catch((error: unknown) => {
      dbPromise = null
      throw error
    })
  }

  return dbPromise
}

export type ReadingPlanDbState = {
  // Null until the database is open.
  db: ReadingPlanDb | null
  error: boolean
}

// Opens the shared reading-plan database. Screens show their loading and error states from this.
export function useReadingPlanDb(): ReadingPlanDbState {
  const [state, setState] = useState<ReadingPlanDbState>({
    db: null,
    error: false,
  })

  useEffect(() => {
    let active = true

    getReadingPlanDb()
      .then(db => {
        if (active) {
          setState({ db, error: false })
        }
      })
      .catch((error: unknown) => {
        Sentry.captureException(error, { tags: { feature: 'reading-plan-db' } })

        if (active) {
          setState({ db: null, error: true })
        }
      })

    return () => {
      active = false
    }
  }, [])

  return state
}
