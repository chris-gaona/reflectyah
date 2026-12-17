export type SupabaseConfig = {
  url: string
  publishableKey: string
}

const SECRET_KEY_PREFIX = 'sb_secret_'

// Returns true when a JWT-style key carries the service_role claim.
// Those keys bypass row-level security and must never ship in the app.
function isServiceRoleJwt(key: string): boolean {
  const parts = key.split('.')
  if (parts.length !== 3) {
    return false
  }

  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const payload = JSON.parse(atob(base64)) as { role?: unknown }
    return payload.role === 'service_role'
  } catch {
    return false
  }
}

export function resolveSupabaseConfig(
  url: string | undefined,
  publishableKey: string | undefined,
): SupabaseConfig {
  if (!url) {
    throw new Error('EXPO_PUBLIC_SUPABASE_URL is not set')
  }

  try {
    new URL(url)
  } catch {
    throw new Error(`EXPO_PUBLIC_SUPABASE_URL is not a valid URL, got "${url}"`)
  }

  if (!publishableKey) {
    throw new Error('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set')
  }

  if (
    publishableKey.startsWith(SECRET_KEY_PREFIX) ||
    isServiceRoleJwt(publishableKey)
  ) {
    throw new Error(
      'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be the publishable key. Secret and service_role keys must never be bundled into the app.',
    )
  }

  return { url, publishableKey }
}

// Expo inlines process.env.EXPO_PUBLIC_* at bundle time. Keep dot notation.
export function getSupabaseConfig(): SupabaseConfig {
  return resolveSupabaseConfig(
    process.env.EXPO_PUBLIC_SUPABASE_URL,
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  )
}
