import { getSession, signInWithEmail, signOut, signUpWithEmail } from '../auth'
import { supabase } from '../supabase'

// Keeps the real client, and its native storage, out of the test run.
jest.mock('../supabase', () => ({
  supabase: {
    auth: {
      signUp: jest.fn(),
      signInWithPassword: jest.fn(),
      signOut: jest.fn(),
      getSession: jest.fn(),
    },
  },
}))

const auth = supabase.auth as unknown as Record<string, jest.Mock>

describe('auth', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('signUpWithEmail returns the data on success', async () => {
    auth.signUp.mockResolvedValue({ data: { user: { id: '1' } }, error: null })

    await expect(signUpWithEmail('a@b.co', 'pw-123456')).resolves.toEqual({
      user: { id: '1' },
    })
    expect(auth.signUp).toHaveBeenCalledWith({
      email: 'a@b.co',
      password: 'pw-123456',
    })
  })

  it('signInWithEmail throws the Supabase error on failure', async () => {
    const error = new Error('Invalid login credentials')
    auth.signInWithPassword.mockResolvedValue({ data: null, error })

    await expect(signInWithEmail('a@b.co', 'wrong')).rejects.toBe(error)
  })

  it('signOut throws the Supabase error on failure', async () => {
    const error = new Error('network down')
    auth.signOut.mockResolvedValue({ error })

    await expect(signOut()).rejects.toBe(error)
  })

  it('getSession returns the current session or null', async () => {
    auth.getSession.mockResolvedValue({
      data: { session: null },
      error: null,
    })

    await expect(getSession()).resolves.toBeNull()
  })
})
