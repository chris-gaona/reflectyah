// Input checks shared by the sign-in and sign-up screens.

// Keep in step with minimum_password_length in supabase/config.jsonc.
export const PASSWORD_MIN_LENGTH = 8

// Length of the emailed one-time code. The code fields cap input at this many characters.
export const CODE_LENGTH = 6

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const CODE_PATTERN = new RegExp(`^\\d{${CODE_LENGTH}}$`)

// Trim and lowercase, so the address typed at sign-up matches the one at sign-in.
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

export function isValidEmail(email: string): boolean {
  return EMAIL_PATTERN.test(normalizeEmail(email))
}

export function isValidPassword(password: string): boolean {
  return password.length >= PASSWORD_MIN_LENGTH
}

// Supabase emails a 6-digit code (otp_length in supabase/config.jsonc).
export function isValidCode(code: string): boolean {
  return CODE_PATTERN.test(code.trim())
}
