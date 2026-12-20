// Turns Supabase auth errors into messages a person can act on. Codes come from
// https://supabase.com/docs/guides/auth/debugging/error-codes. Anything not listed
// gets the generic message, so a new code never shows raw API text.

const MESSAGES_BY_CODE: Record<string, string> = {
  invalid_credentials: "That email or password isn't right.",
  email_not_confirmed: 'Confirm your email before signing in.',
  email_exists: 'An account with this email already exists. Sign in instead.',
  user_already_exists:
    'An account with this email already exists. Sign in instead.',
  weak_password: 'That password is too weak. Try a longer one.',
  otp_expired:
    'That code is wrong or has expired. Check it, or request a new code.',
  over_email_send_rate_limit:
    'Too many emails were sent to this address. Wait a few minutes, then try again.',
  over_request_rate_limit:
    'Too many attempts. Wait a few minutes, then try again.',
  email_address_invalid:
    "That email address can't be used. Check it and try again.",
  email_address_not_authorized: "We can't send email to that address yet.",
  signup_disabled: 'Creating accounts is unavailable right now.',
  email_provider_disabled: 'Creating accounts is unavailable right now.',
  session_expired: 'Your session has ended. Please sign in again.',
  session_not_found: 'Your session has ended. Please sign in again.',
  refresh_token_not_found: 'Your session has ended. Please sign in again.',
}

const NETWORK_MESSAGE =
  "Can't reach ReflectYah. Check your connection and try again."
const GENERIC_MESSAGE = 'Something went wrong. Please try again.'

// Supabase puts the error code on AuthError.code. Returns undefined for anything else.
export function authErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return undefined
  }
  return typeof error.code === 'string' ? error.code : undefined
}

export function authErrorMessage(error: unknown): string {
  const code = authErrorCode(error)
  if (code !== undefined && code in MESSAGES_BY_CODE) {
    return MESSAGES_BY_CODE[code]
  }

  if (isNetworkError(error)) {
    return NETWORK_MESSAGE
  }

  return GENERIC_MESSAGE
}

// Supabase raises AuthRetryableFetchError when the request never completes.
// A plain TypeError is what fetch throws when the device is offline.
function isNetworkError(error: unknown): boolean {
  if (error instanceof TypeError) {
    return true
  }
  return error instanceof Error && error.name === 'AuthRetryableFetchError'
}
