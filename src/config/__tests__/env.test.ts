import { resolveAppEnv } from '../env'

describe('resolveAppEnv', () => {
  it('defaults to development when unset', () => {
    expect(resolveAppEnv(undefined)).toBe('development')
  })

  it('defaults to development when empty', () => {
    expect(resolveAppEnv('')).toBe('development')
  })

  it.each(['development', 'preview', 'production'] as const)(
    'accepts %s',
    value => {
      expect(resolveAppEnv(value)).toBe(value)
    },
  )

  it('throws on an unknown environment name', () => {
    expect(() => resolveAppEnv('staging')).toThrow(
      'EXPO_PUBLIC_APP_ENV must be one of development, preview, production',
    )
  })
})
