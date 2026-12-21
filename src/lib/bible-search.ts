import * as Sentry from '@sentry/react-native'
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js'

import { supabase } from './supabase'

// Calls the bible-search Edge Function. The session token is sent by
// supabase-js automatically. Failures come back as a typed result, not a throw,
// so the screen can show a specific message for each case.

export type SearchPassage = {
  reference: string
  text: string
  translation: string
  credit: string
}

export type SearchResult = {
  commentary: string
  passages: SearchPassage[]
  dropped: number
  // Searches left today after this one. Optional so an older function deploy still works.
  remaining?: number
}

export type SearchErrorCode =
  | 'quota_exceeded'
  | 'model_unavailable'
  | 'invalid_question'
  | 'unauthorized'
  | 'network'
  | 'unknown'

export type SearchOutcome =
  { ok: true; data: SearchResult } | { ok: false; code: SearchErrorCode }

// Error bodies look like { error: '<code>' }. Anything not listed here is unknown.
const KNOWN_ERROR_CODES: readonly SearchErrorCode[] = [
  'quota_exceeded',
  'model_unavailable',
  'invalid_question',
  'unauthorized',
]

// Used only when the body can't be read, so the status alone still gives a useful code.
function codeFromStatus(status: number): SearchErrorCode {
  switch (status) {
    case 400:
      return 'invalid_question'
    case 401:
      return 'unauthorized'
    case 429:
      return 'quota_exceeded'
    case 503:
      return 'model_unavailable'
    default:
      return 'unknown'
  }
}

async function codeFromHttpError(
  error: FunctionsHttpError,
): Promise<SearchErrorCode> {
  try {
    const body = (await error.context.json()) as { error?: unknown }
    const code = body?.error
    if (
      typeof code === 'string' &&
      (KNOWN_ERROR_CODES as readonly string[]).includes(code)
    ) {
      return code as SearchErrorCode
    }
  } catch {
    // Body was missing or not JSON. Fall through to the status code.
  }
  return codeFromStatus(error.context.status)
}

function isSearchResult(value: unknown): value is SearchResult {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const candidate = value as Partial<SearchResult>
  return (
    typeof candidate.commentary === 'string' &&
    Array.isArray(candidate.passages) &&
    typeof candidate.dropped === 'number'
  )
}

export async function searchBible(question: string): Promise<SearchOutcome> {
  const { data, error } = await supabase.functions.invoke('bible-search', {
    body: { question },
  })

  if (error) {
    if (error instanceof FunctionsFetchError) {
      return { ok: false, code: 'network' }
    }
    if (error instanceof FunctionsHttpError) {
      const code = await codeFromHttpError(error)
      if (code === 'unknown') {
        Sentry.captureException(error, {
          tags: { feature: 'bible-search', code },
        })
      }
      return { ok: false, code }
    }
    // Relay errors and anything else are not actionable for the user.
    Sentry.captureException(error, {
      tags: { feature: 'bible-search', code: 'unknown' },
    })
    return { ok: false, code: 'unknown' }
  }

  if (!isSearchResult(data)) {
    // Log the shape problem without the response body, which can include the user's question.
    Sentry.captureMessage('bible-search returned an unexpected response', {
      tags: { feature: 'bible-search' },
    })
    return { ok: false, code: 'unknown' }
  }

  return { ok: true, data }
}
