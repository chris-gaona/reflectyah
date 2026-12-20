import { authErrorCode, authErrorMessage } from '../auth-errors'

// Shaped like a Supabase AuthApiError: an Error with a string code.
function apiError(code: string) {
  return Object.assign(new Error('raw API text'), { code, status: 400 })
}

describe('auth errors', () => {
  describe('authErrorCode', () => {
    it('reads the code from a Supabase error', () => {
      expect(authErrorCode(apiError('email_exists'))).toBe('email_exists')
    })

    it('returns undefined for values without a string code', () => {
      expect(authErrorCode(new Error('nope'))).toBeUndefined()
      expect(authErrorCode(null)).toBeUndefined()
      expect(authErrorCode('email_exists')).toBeUndefined()
    })
  })

  describe('authErrorMessage', () => {
    it('maps a known code to a plain message', () => {
      expect(authErrorMessage(apiError('invalid_credentials'))).toBe(
        "That email or password isn't right.",
      )
    })

    it('treats email_exists and user_already_exists the same', () => {
      expect(authErrorMessage(apiError('email_exists'))).toBe(
        authErrorMessage(apiError('user_already_exists')),
      )
    })

    it('never shows the raw API text', () => {
      expect(authErrorMessage(apiError('something_new'))).toBe(
        'Something went wrong. Please try again.',
      )
    })

    it('shows the connection message for a fetch failure', () => {
      expect(authErrorMessage(new TypeError('Network request failed'))).toBe(
        "Can't reach ReflectYah. Check your connection and try again.",
      )
    })

    it('shows the connection message for a retryable Supabase error', () => {
      const error = new Error('timeout')
      error.name = 'AuthRetryableFetchError'
      expect(authErrorMessage(error)).toBe(
        "Can't reach ReflectYah. Check your connection and try again.",
      )
    })

    it('falls back to the generic message for anything else', () => {
      expect(authErrorMessage(undefined)).toBe(
        'Something went wrong. Please try again.',
      )
    })
  })
})
