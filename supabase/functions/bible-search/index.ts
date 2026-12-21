// Entry point for bible-search. Wires the real Supabase, Anthropic, and
// API.Bible clients into the handler. Request logic lives in handler.ts.
// Runs on Deno. Secrets it reads: ANTHROPIC_API_KEY, API_BIBLE_KEY, API_BIBLE_ID,
// BIBLE_TRANSLATION, BIBLE_CREDIT. SUPABASE_URL and SUPABASE_PUBLISHABLE_KEYS are injected by Supabase.

// Deno resolves npm: specifiers at runtime; Node-side lint can't.
// eslint-disable-next-line import/no-unresolved
import { createClient } from 'npm:@supabase/supabase-js@2'
import {
  handleSearch,
  buildReferenceTool,
  buildSystemPrompt,
  REFERENCE_TOOL_NAME,
  type PassageResult,
  type SearchDeps,
} from './handler.ts'
import {
  ANTHROPIC_URL,
  ANTHROPIC_VERSION,
  API_BIBLE_BASE_URL,
  CLAUDE_MAX_TOKENS,
  ANONYMOUS_DAILY_SEARCH_LIMIT,
  MAX_COMMENTARY_LENGTH,
  MAX_PASSAGES,
  MAX_QUESTION_LENGTH,
  SEARCH_MODEL,
  SIGNED_IN_DAILY_SEARCH_LIMIT,
  UPSTREAM_TIMEOUT_MS,
} from './config.ts'

// Supabase injects the publishable key. Its JSON shape is not confirmed yet,
// so accept either a JSON object with a `default` key or a plain string.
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

// Reads a required secret or setting. Throws if it's missing, so a misconfigured
// deploy fails loudly on the first request rather than sending empty keys upstream.
function requireEnv(name: string): string {
  const value = Deno.env.get(name)

  if (!value) {
    throw new Error(`${name} is not set`)
  }

  return value
}

// Builds the real clients for one request. The caller's own Authorization header is
// forwarded to Supabase, so auth.uid() inside consume_search_quota is the caller, not a shared account.
function buildDeps(authHeader: string): SearchDeps {
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    publishableKey(),
    {
      global: { headers: { Authorization: authHeader } },
    },
  )

  const anthropicKey = requireEnv('ANTHROPIC_API_KEY')
  const apiBibleKey = requireEnv('API_BIBLE_KEY')
  const apiBibleId = requireEnv('API_BIBLE_ID')
  const tool = buildReferenceTool(MAX_PASSAGES)

  return {
    // Calls the quota function from the migration. The RPC error is rethrown here
    // and caught by Deno.serve, which returns a 500 rather than a quota answer.
    // Anonymous users get the smaller daily limit. Signed-in users get the larger one.
    // The token is passed to getUser directly because this function has no stored session.
    consumeQuota: async () => {
      const token = authHeader.replace(/^Bearer\s+/i, '')
      const { data: userData, error: userError } =
        await supabase.auth.getUser(token)

      if (userError || !userData.user) {
        throw new Error(
          `user lookup failed: ${userError?.message ?? 'no user'}`,
        )
      }

      const limit =
        userData.user.is_anonymous === true
          ? ANONYMOUS_DAILY_SEARCH_LIMIT
          : SIGNED_IN_DAILY_SEARCH_LIMIT

      const { data, error } = await supabase.rpc('consume_search_quota', {
        p_limit: limit,
      })

      if (error) {
        throw new Error(`quota check failed: ${error.message}`)
      }

      // The function returns searches left, or null when the limit is reached.
      return typeof data === 'number' ? data : null
    },

    // Sends the question to Claude with the reference tool, and returns only the tool's input.
    // tool_choice forces the tool call, so the reply is always structured data, never prose.
    askModel: async question => {
      const response = await fetch(ANTHROPIC_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': anthropicKey,
          'anthropic-version': ANTHROPIC_VERSION,
        },
        body: JSON.stringify({
          model: SEARCH_MODEL,
          max_tokens: CLAUDE_MAX_TOKENS,
          system: buildSystemPrompt(MAX_PASSAGES),
          messages: [{ role: 'user', content: question }],
          tools: [tool],
          tool_choice: { type: 'tool', name: REFERENCE_TOOL_NAME },
        }),
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      })

      if (!response.ok) {
        throw new Error(`model call failed with status ${response.status}`)
      }

      // The reply is a list of content blocks. Find the tool_use block for our tool.
      // If it's missing, return an empty list, which the handler treats as "no passages".
      const payload = await response.json()
      const block = Array.isArray(payload.content)
        ? payload.content.find(
            (item: { type?: string; name?: string }) =>
              item.type === 'tool_use' && item.name === REFERENCE_TOOL_NAME,
          )
        : undefined

      // Return the whole tool input; the handler reads commentary and references from it.
      return block?.input ?? {}
    },

    // Fetches one passage's text from API.Bible. A 404 means the reference doesn't exist
    // (the validator missed it), so it's dropped. Other failures are also dropped, not retried.
    fetchPassage: async (passageId): Promise<PassageResult> => {
      // Plain text, no verse numbers or headings, so the app controls the layout.
      const params = new URLSearchParams({
        'content-type': 'text',
        'include-verse-numbers': 'false',
        'include-titles': 'false',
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
      const text =
        typeof payload?.data?.content === 'string'
          ? payload.data.content.trim()
          : ''
      const reference =
        typeof payload?.data?.reference === 'string'
          ? payload.data.reference
          : passageId
      // The copyright line for this passage, as API.Bible provides it. Empty if not sent.
      const copyright =
        typeof payload?.data?.copyright === 'string'
          ? payload.data.copyright.trim()
          : ''

      if (text.length === 0) {
        return { status: 'error' }
      }

      return { status: 'ok', reference, text, copyright }
    },
  }
}

// Browsers (web builds) need these headers on every response, including errors, and on the
// OPTIONS preflight. Native apps ignore CORS, so this only matters for web.
// supabase-js sends authorization, apikey, x-client-info, and content-type.
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

// Builds a JSON response. Every response from this function goes through here.
function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'content-type': 'application/json' },
  })
}

// Request entry point. verify_jwt (on by default) already rejects bad tokens before this runs.
// The header check here is a second guard, and it gives a clear 401 when the header is missing.
Deno.serve(async req => {
  // The preflight has no Authorization header, so answer it before the auth check.
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS })
  }

  const authHeader = req.headers.get('Authorization')

  if (!authHeader) {
    return json(401, { error: 'unauthorized' })
  }

  let body: unknown = undefined

  // Only POST carries a body. A malformed JSON body becomes undefined, which the handler rejects as 400.
  if (req.method === 'POST') {
    try {
      body = await req.json()
    } catch {
      body = undefined
    }
  }

  try {
    const result = await handleSearch(
      { method: req.method, body },
      buildDeps(authHeader),
      {
        maxQuestionLength: MAX_QUESTION_LENGTH,
        maxCommentaryLength: MAX_COMMENTARY_LENGTH,
        maxPassages: MAX_PASSAGES,
        translation: requireEnv('BIBLE_TRANSLATION'),
        credit: requireEnv('BIBLE_CREDIT'),
      },
    )

    return json(result.status, result.body)
  } catch (error) {
    // Log the error message only. Never log the question or the keys.
    console.error(
      'bible-search failed:',
      error instanceof Error ? error.message : 'unknown error',
    )
    return json(500, { error: 'internal' })
  }
})
