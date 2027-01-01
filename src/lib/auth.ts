import type { Session, User } from '@supabase/supabase-js'

import { forgetPinnedPassages } from './pinned-passage'
import { supabase } from './supabase'

// Auth functions throw the Supabase error on failure, so callers can show a
// message. Converting an anonymous user always goes through updateUser (or
// linkIdentity for OAuth), never signUp or signInWithOAuth, because those
// create a second user and orphan the anonymous account's data.

// Shared by the lazy sign-in and the conversion steps, so two concurrent
// searches cannot each create their own anonymous account.
let anonymousSignIn: Promise<User> | null = null

export function isAnonymousUser(user: User | null | undefined): boolean {
  return user?.is_anonymous === true
}

// Creates an anonymous account the first time it is needed (for example, the
// first search). Returns the existing user when a session is already stored.
export async function ensureSession(): Promise<User> {
  const session = await getSession()
  if (session?.user) {
    return session.user
  }

  if (anonymousSignIn === null) {
    anonymousSignIn = signInAnonymously().finally(() => {
      anonymousSignIn = null
    })
  }

  return anonymousSignIn
}

async function signInAnonymously(): Promise<User> {
  const { data, error } = await supabase.auth.signInAnonymously()
  if (error) {
    throw error
  }
  if (!data.user) {
    throw new Error('Anonymous sign-in returned no user')
  }
  return data.user
}

// Step 1 of converting an anonymous account. Supabase emails a 6-digit code
// to the address. The account stays anonymous until verifyEmailCode succeeds.
// Throws with code 'email_exists' when another account already uses the email.
export async function linkEmail(email: string) {
  const { data, error } = await supabase.auth.updateUser({ email })
  if (error) {
    throw error
  }
  return data
}

// Step 2: confirms the emailed code. Supabase may return a new session, so the
// caller should then call setPassword.
export async function verifyEmailCode(email: string, token: string) {
  const { data, error } = await supabase.auth.verifyOtp({
    email,
    token,
    type: 'email_change',
  })
  if (error) {
    throw error
  }
  return data
}

// Step 3: sets the password on the converted account. Requires a verified
// email, so this only succeeds after verifyEmailCode.
export async function setPassword(password: string) {
  const { data, error } = await supabase.auth.updateUser({ password })
  if (error) {
    throw error
  }
  await refreshSession()
  return data
}

// Emails a 6-digit reset code. Supabase returns no error for unknown addresses, so the
// screen can't tell whether an account exists. Needs the recovery template to contain {{ .Token }}.
export async function sendPasswordResetCode(email: string) {
  const { data, error } = await supabase.auth.resetPasswordForEmail(email)
  if (error) {
    throw error
  }
  return data
}

// Confirms the reset code. Supabase signs the user in with the new session, so the
// caller should then call setPassword to choose the new password.
export async function verifyPasswordResetCode(email: string, token: string) {
  const { data, error } = await supabase.auth.verifyOtp({
    email,
    token,
    type: 'recovery',
  })
  if (error) {
    throw error
  }
  return data
}

export async function signInWithEmail(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  })
  if (error) {
    throw error
  }
  return data
}

// Passwordless sign-in for accounts created without a password. Emails a 6-digit code.
// shouldCreateUser is false, so this never creates an account.
export async function sendSignInCode(email: string) {
  const { data, error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false },
  })
  if (error) {
    throw error
  }
  return data
}

// Confirms the sign-in code. Supabase signs the user in with the returned session.
export async function verifySignInCode(email: string, token: string) {
  const { data, error } = await supabase.auth.verifyOtp({
    email,
    token,
    type: 'email',
  })
  if (error) {
    throw error
  }
  return data
}

// Deletes the signed-in account on the server. Only the server can remove the auth user,
// so this calls the delete-account function. The local session is cleared only after the
// server confirms, so a failed delete leaves the user signed in.
export async function deleteAccount() {
  const { error } = await supabase.functions.invoke('delete-account')
  if (error) {
    throw error
  }
  await supabase.auth.signOut({ scope: 'local' })
}

// Asks the server to refresh the stored session. If the server rejects it with a 4xx (for example, the
// account was deleted on another device), this device is signed out. Network and server failures keep the
// session, so offline use still works.
export async function signOutIfSessionRejected(): Promise<void> {
  const { data } = await supabase.auth.getSession()
  if (data.session === null) {
    return
  }
  const userId = data.session.user.id

  const { error } = await supabase.auth.refreshSession()
  const status = (error as { status?: number } | null)?.status
  if (typeof status === 'number' && status >= 400 && status < 500) {
    await supabase.auth.signOut({ scope: 'local' })
    // The pinned verses are for signed-in users only, so they go with the session.
    forgetPinnedPassages(userId)
  }
}

// Local sign-out only: clears this device's session and leaves other devices
// signed in. Anonymous users cannot sign out, because they have no account
// to return to. Once a real user signs out, ensureSession creates a new
// anonymous session on the next search.
export async function signOut() {
  const user = await getCurrentUser()
  if (isAnonymousUser(user)) {
    throw new Error('Anonymous users cannot sign out')
  }

  const { error } = await supabase.auth.signOut({ scope: 'local' })
  // Supabase clears this device's session before it asks the server to revoke the token. When the
  // server can't be reached, the device is still signed out, so that failure is not reported.
  if (error && error.name !== 'AuthRetryableFetchError') {
    throw error
  }
}

// Global sign-out: revokes every session for this account, on this device and others.
// Same anonymous guard as signOut. The next search creates a fresh anonymous session.
export async function signOutEverywhere() {
  const user = await getCurrentUser()
  if (isAnonymousUser(user)) {
    throw new Error('Anonymous users cannot sign out')
  }

  const { error } = await supabase.auth.signOut({ scope: 'global' })
  if (error) {
    throw error
  }
}

export async function getSession(): Promise<Session | null> {
  const { data, error } = await supabase.auth.getSession()
  if (error) {
    throw error
  }
  return data.session
}

export async function getCurrentUser(): Promise<User | null> {
  const session = await getSession()
  return session?.user ?? null
}

export async function refreshSession(): Promise<Session | null> {
  const { data, error } = await supabase.auth.refreshSession()
  if (error) {
    throw error
  }
  return data.session
}
