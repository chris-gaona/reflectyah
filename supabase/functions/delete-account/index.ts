// Entry point for delete-account. Wires the real Supabase admin client into the handler.
// Request logic lives in handler.ts. Runs on Deno.
// Reads SUPABASE_URL and SUPABASE_PUBLISHABLE_KEYS (injected by Supabase), plus a secret key:
// SUPABASE_SECRET_KEYS, or SUPABASE_SERVICE_ROLE_KEY as a fallback. The secret key never leaves the server.

// Deno resolves npm: specifiers at runtime; Node-side lint can't.
// eslint-disable-next-line import/no-unresolved
import { createClient } from 'npm:@supabase/supabase-js@2'
import { handleDeleteAccount } from './handler.ts'

// Browsers need these headers on every response. Native apps ignore CORS.
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'content-type': 'application/json' },
  })
}

// Reads the secret key. Supabase may inject it as a JSON object with a `default` key,
// or as a plain string, so accept both shapes. Throws if neither is set.
function secretKey(): string {
  const raw =
    Deno.env.get('SUPABASE_SECRET_KEYS') ??
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

  if (!raw) {
    throw new Error('No secret key is set for delete-account')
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

Deno.serve(async req => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS })
  }

  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const result = await handleDeleteAccount(
      { method: req.method, authHeader: req.headers.get('Authorization') },
      {
        // getUser checks the token with Supabase Auth, so a forged or expired token gets null.
        userIdForToken: async token => {
          const { data, error } = await admin.auth.getUser(token)
          if (error || !data.user) {
            return null
          }
          return data.user.id
        },
        removeAvatar: async userId => {
          // Same path the app uploads to: {user id}/avatar.jpg in the private avatars bucket.
          const { error } = await admin.storage
            .from('avatars')
            .remove([`${userId}/avatar.jpg`])
          if (error) {
            throw new Error(`avatar removal failed: ${error.message}`)
          }
        },
        removeTestimonyMedia: async userId => {
          const { data, error: lookupError } = await admin
            .from('testimony_media')
            .select('storage_path')
            .eq('user_id', userId)
          if (lookupError) {
            throw new Error(
              `testimony media lookup failed: ${lookupError.message}`,
            )
          }

          const paths = ((data ?? []) as { storage_path: string }[]).map(
            row => row.storage_path,
          )
          if (paths.length === 0) {
            return
          }

          const { error } = await admin.storage
            .from('testimony-media')
            .remove(paths)
          if (error) {
            throw new Error(`testimony media removal failed: ${error.message}`)
          }
        },
        purgeTestimonyData: async userId => {
          const { error } = await admin.rpc(
            'purge_testimony_data_for_account',
            {
              p_user_id: userId,
            },
          )
          if (error) {
            throw new Error(`testimony purge failed: ${error.message}`)
          }
        },
        deleteUser: async userId => {
          const { error } = await admin.auth.admin.deleteUser(userId)
          if (error) {
            throw new Error(`delete failed: ${error.message}`)
          }
        },
      },
    )

    return json(result.status, result.body)
  } catch (error) {
    // Log the message only, never the token or the key.
    console.error(
      'delete-account failed:',
      error instanceof Error ? error.message : 'unknown error',
    )
    return json(500, { error: 'internal' })
  }
})
