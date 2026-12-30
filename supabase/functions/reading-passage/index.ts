// Entry point for reading-passage. Wires the real Supabase and API.Bible clients into the handler.
// Request logic lives in handler.ts. Runs on Deno.
// Secrets it reads: API_BIBLE_KEY, API_BIBLE_ID. SUPABASE_URL and SUPABASE_PUBLISHABLE_KEYS are injected by Supabase.
// Web isn't part of the first release, so this function sends no CORS headers.

// Deno resolves npm: specifiers at runtime; Node-side lint can't.
// eslint-disable-next-line import/no-unresolved
import { createClient } from 'npm:@supabase/supabase-js@2'
import {
  handlePassage,
  type PassageDeps,
  type UpstreamPassage,
} from './handler.ts'
import {
  API_BIBLE_BASE_URL,
  PASSAGE_CONTENT_TYPE,
  PASSAGE_DAILY_LIMIT,
  PASSAGE_INCLUDE_TITLES,
  PASSAGE_INCLUDE_VERSE_NUMBERS,
  UPSTREAM_TIMEOUT_MS,
} from './config.ts'

// Supabase injects the publishable key. Its JSON shape is not confirmed yet, so accept either form.
function publishableKey(): string {
  const raw = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')
  if (!raw) {
    throw new Error('SUPABASE_PUBLISHABLE_KEYS is not set')
  }
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed.default === 'string') {
      return parsed.default
    }
  } catch {
    // Not JSON: use the raw value.
  }
  return raw
}

// Reads a required secret. Throws if it's missing, so a misconfigured deploy fails on the first request.
function requireEnv(name: string): string {
  const value = Deno.env.get(name)
  if (!value) {
    throw new Error(`${name} is not set`)
  }
  return value
}

// Builds the clients for one request. The caller's Authorization header goes to Supabase, so
// consume_passage_quota counts the caller, not a shared account.
function buildDeps(authHeader: string): PassageDeps {
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    publishableKey(),
    {
      global: { headers: { Authorization: authHeader } },
    },
  )
  const apiBibleKey = requireEnv('API_BIBLE_KEY')
  const apiBibleId = requireEnv('API_BIBLE_ID')
  const token = authHeader.replace(/^Bearer\s+/i, '')

  return {
    caller: async () => {
      const { data, error } = await supabase.auth.getUser(token)
      if (error || !data.user) {
        return null
      }
      return data.user.is_anonymous === true ? 'anonymous' : 'signed_in'
    },

    consumeQuota: async () => {
      const { data, error } = await supabase.rpc('consume_passage_quota', {
        p_limit: PASSAGE_DAILY_LIMIT,
      })
      if (error) {
        throw new Error(`quota check failed: ${error.message}`)
      }
      return typeof data === 'number' ? data : null
    },

    fetchPassage: async (passageId): Promise<UpstreamPassage> => {
      const params = new URLSearchParams({
        'content-type': PASSAGE_CONTENT_TYPE,
        'include-verse-numbers': PASSAGE_INCLUDE_VERSE_NUMBERS,
        'include-titles': PASSAGE_INCLUDE_TITLES,
      })
      const url = `${API_BIBLE_BASE_URL}/bibles/${apiBibleId}/passages/${passageId}?${params}`

      const response = await fetch(url, {
        headers: { 'api-key': apiBibleKey },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      })
      if (response.status === 404) {
        return { status: 'not_found' }
      }
      if (!response.ok) {
        return { status: 'error' }
      }

      const payload = await response.json()
      const data = payload?.data
      if (
        typeof data?.content !== 'string' ||
        data.content.trim().length === 0
      ) {
        return { status: 'error' }
      }

      return {
        status: 'ok',
        returnedId: typeof data.id === 'string' ? data.id : '',
        reference:
          typeof data.reference === 'string' ? data.reference : passageId,
        content: data.content,
        copyright:
          typeof data.copyright === 'string' ? data.copyright.trim() : '',
        verseCount: typeof data.verseCount === 'number' ? data.verseCount : 0,
      }
    },
  }
}

Deno.serve(async req => {
  const authHeader = req.headers.get('Authorization')
  if (!authHeader) {
    return new Response(JSON.stringify({ error: 'unauthorized' }), {
      status: 401,
      headers: { 'content-type': 'application/json' },
    })
  }

  let body: unknown = undefined
  if (req.method === 'POST') {
    try {
      body = await req.json()
    } catch {
      body = undefined
    }
  }

  try {
    const result = await handlePassage(
      { method: req.method, body },
      buildDeps(authHeader),
    )
    return new Response(JSON.stringify(result.body), {
      status: result.status,
      headers: { 'content-type': 'application/json' },
    })
  } catch (error) {
    // Log the message only. Never log verse text or the token.
    console.error(
      'reading-passage failed:',
      error instanceof Error ? error.message : 'unknown error',
    )
    return new Response(JSON.stringify({ error: 'server_error' }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    })
  }
})
