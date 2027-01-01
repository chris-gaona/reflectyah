import {
  ensureSession,
  getSession,
  isAnonymousUser,
  deleteAccount,
  signOutIfSessionRejected,
  linkEmail,
  sendPasswordResetCode,
  setPassword,
  sendSignInCode,
  signInWithEmail,
  signOut,
  verifyEmailCode,
  verifyPasswordResetCode,
  verifySignInCode,
} from '../auth'
import { forgetPinnedPassages } from '../pinned-passage'
import { supabase } from '../supabase'

// Keeps the device pin out of the test run, so its native storage is never loaded.
jest.mock('../pinned-passage', () => ({
  forgetPinnedPassages: jest.fn(),
}))

// Keeps the real client, and its native storage, out of the test run.
jest.mock('../supabase', () => ({
  supabase: {
    auth: {
      signInAnonymously: jest.fn(),
      signInWithPassword: jest.fn(),
      signOut: jest.fn(),
      getSession: jest.fn(),
      refreshSession: jest.fn(),
      updateUser: jest.fn(),
      verifyOtp: jest.fn(),
      resetPasswordForEmail: jest.fn(),
      signInWithOtp: jest.fn(),
    },
    functions: {
      invoke: jest.fn(),
    },
  },
}))

const auth = supabase.auth as unknown as Record<string, jest.Mock>
const functions = supabase.functions as unknown as Record<string, jest.Mock>

const ANON_USER = { id: 'anon-1', is_anonymous: true }
const REAL_USER = { id: 'real-1', is_anonymous: false }

function sessionFor(user: object | null) {
  return { data: { session: user ? { user } : null }, error: null }
}

describe('auth', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    auth.getSession.mockResolvedValue(sessionFor(null))
  })

  describe('isAnonymousUser', () => {
    it('is true only for is_anonymous users', () => {
      expect(isAnonymousUser(ANON_USER as never)).toBe(true)
      expect(isAnonymousUser(REAL_USER as never)).toBe(false)
      expect(isAnonymousUser(null)).toBe(false)
    })
  })

  describe('ensureSession', () => {
    it('returns the stored user without signing in again', async () => {
      auth.getSession.mockResolvedValue(sessionFor(ANON_USER))

      await expect(ensureSession()).resolves.toEqual(ANON_USER)
      expect(auth.signInAnonymously).not.toHaveBeenCalled()
    })

    it('creates an anonymous account when there is no session', async () => {
      auth.signInAnonymously.mockResolvedValue({
        data: { user: ANON_USER },
        error: null,
      })

      await expect(ensureSession()).resolves.toEqual(ANON_USER)
      expect(auth.signInAnonymously).toHaveBeenCalledTimes(1)
    })

    it('creates only one anonymous account for concurrent calls', async () => {
      auth.signInAnonymously.mockResolvedValue({
        data: { user: ANON_USER },
        error: null,
      })

      const results = await Promise.all([
        ensureSession(),
        ensureSession(),
        ensureSession(),
      ])

      expect(results).toEqual([ANON_USER, ANON_USER, ANON_USER])
      expect(auth.signInAnonymously).toHaveBeenCalledTimes(1)
    })

    it('throws the Supabase error when anonymous sign-in fails', async () => {
      const error = new Error('rate limit exceeded')
      auth.signInAnonymously.mockResolvedValue({ data: null, error })

      await expect(ensureSession()).rejects.toBe(error)
    })

    it('allows a new attempt after a failure', async () => {
      auth.signInAnonymously
        .mockResolvedValueOnce({
          data: null,
          error: new Error('offline'),
        })
        .mockResolvedValueOnce({ data: { user: ANON_USER }, error: null })

      await expect(ensureSession()).rejects.toThrow('offline')
      await expect(ensureSession()).resolves.toEqual(ANON_USER)
    })
  })

  describe('linkEmail (conversion step 1)', () => {
    it('sends the email through updateUser, not signUp', async () => {
      auth.updateUser.mockResolvedValue({
        data: { user: ANON_USER },
        error: null,
      })

      await linkEmail('a@b.co')

      expect(auth.updateUser).toHaveBeenCalledWith({ email: 'a@b.co' })
    })

    it('throws the Supabase error, such as email_exists', async () => {
      const error = Object.assign(new Error('already registered'), {
        code: 'email_exists',
      })
      auth.updateUser.mockResolvedValue({ data: null, error })

      await expect(linkEmail('a@b.co')).rejects.toBe(error)
    })
  })

  describe('verifyEmailCode (conversion step 2)', () => {
    it('verifies the 6-digit code as an email change', async () => {
      auth.verifyOtp.mockResolvedValue({
        data: { user: REAL_USER },
        error: null,
      })

      await verifyEmailCode('a@b.co', '123456')

      expect(auth.verifyOtp).toHaveBeenCalledWith({
        email: 'a@b.co',
        token: '123456',
        type: 'email_change',
      })
    })

    it('throws the Supabase error for a wrong code', async () => {
      const error = new Error('Token has expired or is invalid')
      auth.verifyOtp.mockResolvedValue({ data: null, error })

      await expect(verifyEmailCode('a@b.co', '000000')).rejects.toBe(error)
    })
  })

  describe('setPassword (conversion step 3)', () => {
    it('sets the password and then refreshes the session', async () => {
      auth.updateUser.mockResolvedValue({
        data: { user: REAL_USER },
        error: null,
      })
      auth.refreshSession.mockResolvedValue({
        data: { session: { user: REAL_USER } },
        error: null,
      })

      await setPassword('pw-123456')

      expect(auth.updateUser).toHaveBeenCalledWith({ password: 'pw-123456' })
      expect(auth.refreshSession).toHaveBeenCalledTimes(1)
    })

    it('does not refresh when the password update fails', async () => {
      const error = new Error('Password should be at least 6 characters')
      auth.updateUser.mockResolvedValue({ data: null, error })

      await expect(setPassword('x')).rejects.toBe(error)
      expect(auth.refreshSession).not.toHaveBeenCalled()
    })
  })

  describe('sendPasswordResetCode', () => {
    it('asks Supabase to email the reset code for the address', async () => {
      auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null })

      await sendPasswordResetCode('a@b.co')

      expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('a@b.co')
    })

    it('throws the Supabase error on failure', async () => {
      const error = new Error('Email rate limit exceeded')
      auth.resetPasswordForEmail.mockResolvedValue({ data: null, error })

      await expect(sendPasswordResetCode('a@b.co')).rejects.toBe(error)
    })
  })

  describe('verifyPasswordResetCode', () => {
    it('verifies the 6-digit code as a recovery', async () => {
      auth.verifyOtp.mockResolvedValue({
        data: { user: REAL_USER },
        error: null,
      })

      await verifyPasswordResetCode('a@b.co', '123456')

      expect(auth.verifyOtp).toHaveBeenCalledWith({
        email: 'a@b.co',
        token: '123456',
        type: 'recovery',
      })
    })

    it('throws the Supabase error for a wrong or expired code', async () => {
      const error = new Error('Token has expired or is invalid')
      auth.verifyOtp.mockResolvedValue({ data: null, error })

      await expect(verifyPasswordResetCode('a@b.co', '000000')).rejects.toBe(
        error,
      )
    })
  })

  describe('signInWithEmail', () => {
    it('throws the Supabase error on failure', async () => {
      const error = new Error('Invalid login credentials')
      auth.signInWithPassword.mockResolvedValue({ data: null, error })

      await expect(signInWithEmail('a@b.co', 'wrong')).rejects.toBe(error)
    })
  })

  describe('sendSignInCode', () => {
    it('emails a code and never creates an account', async () => {
      auth.signInWithOtp.mockResolvedValue({ data: {}, error: null })

      await sendSignInCode('a@b.co')

      expect(auth.signInWithOtp).toHaveBeenCalledWith({
        email: 'a@b.co',
        options: { shouldCreateUser: false },
      })
    })

    it('throws the Supabase error on failure', async () => {
      const error = new Error('Signups not allowed for otp')
      auth.signInWithOtp.mockResolvedValue({ data: null, error })

      await expect(sendSignInCode('a@b.co')).rejects.toBe(error)
    })
  })

  describe('verifySignInCode', () => {
    it('verifies the 6-digit code as an email sign-in', async () => {
      auth.verifyOtp.mockResolvedValue({
        data: { user: REAL_USER },
        error: null,
      })

      await verifySignInCode('a@b.co', '123456')

      expect(auth.verifyOtp).toHaveBeenCalledWith({
        email: 'a@b.co',
        token: '123456',
        type: 'email',
      })
    })

    it('throws the Supabase error for a wrong or expired code', async () => {
      const error = new Error('Token has expired or is invalid')
      auth.verifyOtp.mockResolvedValue({ data: null, error })

      await expect(verifySignInCode('a@b.co', '000000')).rejects.toBe(error)
    })
  })

  describe('signOut', () => {
    it('blocks anonymous users and does not call Supabase', async () => {
      auth.getSession.mockResolvedValue(sessionFor(ANON_USER))

      await expect(signOut()).rejects.toThrow('Anonymous users cannot sign out')
      expect(auth.signOut).not.toHaveBeenCalled()
    })

    it('signs out only this device for a real user', async () => {
      auth.getSession.mockResolvedValue(sessionFor(REAL_USER))
      auth.signOut.mockResolvedValue({ error: null })

      await signOut()

      expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
    })

    it('throws the Supabase error on failure', async () => {
      auth.getSession.mockResolvedValue(sessionFor(REAL_USER))
      const error = new Error('network down')
      auth.signOut.mockResolvedValue({ error })

      await expect(signOut()).rejects.toBe(error)
    })

    it('succeeds offline: the device is signed out even when the server revoke cannot be sent', async () => {
      auth.getSession.mockResolvedValue(sessionFor(REAL_USER))
      const offline = Object.assign(new Error('fetch failed'), {
        name: 'AuthRetryableFetchError',
      })
      auth.signOut.mockResolvedValue({ error: offline })

      await expect(signOut()).resolves.toBeUndefined()
    })
  })

  describe('deleteAccount', () => {
    it('calls the delete-account function, then clears this device only', async () => {
      functions.invoke.mockResolvedValue({
        data: { deleted: true },
        error: null,
      })
      auth.signOut.mockResolvedValue({ error: null })

      await deleteAccount()

      expect(functions.invoke).toHaveBeenCalledWith('delete-account')
      expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
    })

    it('keeps the local session when the server delete fails', async () => {
      const error = new Error('Edge Function returned a non-2xx status code')
      functions.invoke.mockResolvedValue({ data: null, error })

      await expect(deleteAccount()).rejects.toBe(error)
      expect(auth.signOut).not.toHaveBeenCalled()
    })
  })

  describe('signOutIfSessionRejected', () => {
    it('does nothing when there is no session', async () => {
      await signOutIfSessionRejected()

      expect(auth.refreshSession).not.toHaveBeenCalled()
      expect(auth.signOut).not.toHaveBeenCalled()
    })

    it('signs out when the server rejects the session with a 4xx', async () => {
      auth.getSession.mockResolvedValue(sessionFor(REAL_USER))
      auth.refreshSession.mockResolvedValue({
        data: { session: null },
        error: { status: 403, message: 'User not found' },
      })

      await signOutIfSessionRejected()

      expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
      expect(forgetPinnedPassages).toHaveBeenCalledTimes(1)
    })

    it('keeps the session when the network is unavailable', async () => {
      auth.getSession.mockResolvedValue(sessionFor(REAL_USER))
      auth.refreshSession.mockResolvedValue({
        data: { session: null },
        error: { status: 0, message: 'Failed to fetch' },
      })

      await signOutIfSessionRejected()

      expect(auth.signOut).not.toHaveBeenCalled()
      expect(forgetPinnedPassages).not.toHaveBeenCalled()
    })

    it('keeps the session when the refresh succeeds', async () => {
      auth.getSession.mockResolvedValue(sessionFor(REAL_USER))
      auth.refreshSession.mockResolvedValue({
        data: { session: { user: REAL_USER } },
        error: null,
      })

      await signOutIfSessionRejected()

      expect(auth.signOut).not.toHaveBeenCalled()
    })
  })

  describe('getSession', () => {
    it('returns null when there is no session', async () => {
      await expect(getSession()).resolves.toBeNull()
    })
  })
})
