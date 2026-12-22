import * as Sentry from '@sentry/react-native'
import { useCallback, useEffect, useState } from 'react'

import { openTestimonyDatabase } from '../lib/testimony-database'
import type { TestimonyDb } from '../lib/testimony-types'

let dbPromise: Promise<TestimonyDb> | null = null

// One shared connection for the whole app. A failed open clears the cache so the next call can retry.
function getTestimonyDb(): Promise<TestimonyDb> {
  if (dbPromise === null) {
    dbPromise = openTestimonyDatabase().catch((error: unknown) => {
      dbPromise = null
      throw error
    })
  }

  return dbPromise
}

export type TestimonyDbState = {
  // Null until the database is open.
  db: TestimonyDb | null
  error: boolean
  retry: () => void
}

// Opens the shared testimonies database. Screens show their loading and error states from this.
export function useTestimonyDb(): TestimonyDbState {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{
    db: TestimonyDb | null
    error: boolean
  }>({ db: null, error: false })

  useEffect(() => {
    let active = true

    getTestimonyDb()
      .then(db => {
        if (active) {
          setState({ db, error: false })
        }
      })
      .catch((error: unknown) => {
        Sentry.captureException(error, { tags: { feature: 'testimony-db' } })

        if (active) {
          setState({ db: null, error: true })
        }
      })

    return () => {
      active = false
    }
  }, [attempt])

  const retry = useCallback(() => {
    setAttempt(current => current + 1)
  }, [])

  return { db: state.db, error: state.error, retry }
}
