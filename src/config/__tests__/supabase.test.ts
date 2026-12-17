import { resolveSupabaseConfig } from '../supabase'

// Builds an unsigned JWT-shaped string with the given role claim.
function fakeJwt(role: string): string {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ role })}.signature`
}

const URL_VALUE = 'https://example.supabase.co'
const PUBLISHABLE = 'sb_publishable_abc123'

describe('resolveSupabaseConfig', () => {
  it('returns the url and publishable key when both are set', () => {
    expect(resolveSupabaseConfig(URL_VALUE, PUBLISHABLE)).toEqual({
      url: URL_VALUE,
      publishableKey: PUBLISHABLE,
    })
  })

  it('accepts a legacy anon JWT', () => {
    const anon = fakeJwt('anon')
    expect(resolveSupabaseConfig(URL_VALUE, anon).publishableKey).toBe(anon)
  })

  it('throws when the url is missing', () => {
    expect(() => resolveSupabaseConfig(undefined, PUBLISHABLE)).toThrow(
      'EXPO_PUBLIC_SUPABASE_URL is not set',
    )
  })

  it('throws when the url is not a valid URL', () => {
    expect(() => resolveSupabaseConfig('not a url', PUBLISHABLE)).toThrow(
      'EXPO_PUBLIC_SUPABASE_URL is not a valid URL',
    )
  })

  it('throws when the publishable key is missing', () => {
    expect(() => resolveSupabaseConfig(URL_VALUE, '')).toThrow(
      'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set',
    )
  })

  it('rejects a secret key', () => {
    expect(() =>
      resolveSupabaseConfig(URL_VALUE, 'sb_secret_should_not_ship'),
    ).toThrow('must be the publishable key')
  })

  it('rejects a service_role JWT', () => {
    expect(() =>
      resolveSupabaseConfig(URL_VALUE, fakeJwt('service_role')),
    ).toThrow('must be the publishable key')
  })
})
