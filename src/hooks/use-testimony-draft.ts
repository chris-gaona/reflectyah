import * as Sentry from '@sentry/react-native'
import { useCallback, useEffect, useRef } from 'react'

import type {
  TestimonyDraft,
  TestimonyDraftStore,
} from '../lib/testimony-types'

// How long after the last change the draft is written. Long enough to skip writes on every keystroke.
export const DRAFT_SAVE_DELAY_MS = 500

type PendingWrite = { draft: TestimonyDraft | null }

function writePending(
  pending: PendingWrite,
  store: TestimonyDraftStore | null,
): void {
  if (store === null) {
    return
  }

  // A null draft means the values are back to the saved testimony, so there is nothing to keep.
  const write =
    pending.draft === null ? store.clear() : store.save(pending.draft)

  write.catch((error: unknown) => {
    Sentry.captureException(error, { tags: { feature: 'testimony-draft' } })
  })
}

// Autosaves the form's unsaved text. Pass the draft when it differs from the saved testimony, or null when it doesn't.
// Call `close` once the draft should be gone (saved or discarded). Nothing is written after that.
export function useTestimonyDraft(
  store: TestimonyDraftStore | null,
  draft: TestimonyDraft | null,
): { close: () => Promise<void> } {
  const storeRef = useRef(store)
  const pendingRef = useRef<PendingWrite | null>(null)
  const closedRef = useRef(false)

  useEffect(() => {
    storeRef.current = store
  }, [store])

  useEffect(() => {
    if (closedRef.current) {
      return
    }

    pendingRef.current = { draft }

    const timer = setTimeout(() => {
      const pending = pendingRef.current

      pendingRef.current = null

      if (pending !== null) {
        writePending(pending, storeRef.current)
      }
    }, DRAFT_SAVE_DELAY_MS)

    return () => {
      clearTimeout(timer)
    }
  }, [draft])

  // Leaving the screen with a change still waiting to be written saves it now.
  useEffect(() => {
    return () => {
      const pending = pendingRef.current

      pendingRef.current = null

      if (pending !== null && !closedRef.current) {
        writePending(pending, storeRef.current)
      }
    }
  }, [])

  const close = useCallback(async () => {
    closedRef.current = true
    pendingRef.current = null

    const current = storeRef.current

    if (current === null) {
      return
    }

    try {
      await current.clear()
    } catch (error: unknown) {
      Sentry.captureException(error, { tags: { feature: 'testimony-draft' } })
    }
  }, [])

  return { close }
}
