import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js'

import { searchBible } from '../bible-search'
import { supabase } from '../supabase'

// The Sentry SDK is ESM and needs native modules, so keep it out of the test run.
jest.mock('@sentry/react-native', () => ({
  captureException: jest.fn(),
  captureMessage: jest.fn(),
}))

// Keeps the real client, and its native storage, out of the test run.
jest.mock('../supabase', () => ({
  supabase: {
    functions: {
      invoke: jest.fn(),
    },
  },
}))

const invoke = supabase.functions.invoke as unknown as jest.Mock

const RESULT = {
  commentary: 'Scripture speaks to worry directly.',
  passages: [
    {
      reference: 'Philippians 4:6-7',
      text: 'Do not be anxious...',
      translation: 'NLT',
      credit: 'Copyright credit',
    },
  ],
  dropped: 0,
}

// Mimics the Response the client attaches to FunctionsHttpError.
function httpError(status: number, body: unknown) {
  const context = {
    status,
    json: async () => {
      if (body === undefined) {
        throw new SyntaxError('Unexpected end of JSON input')
      }
      return body
    },
  }
  return new FunctionsHttpError(context as unknown as Response)
}

describe('searchBible', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('sends the question in the body and returns the result', async () => {
    invoke.mockResolvedValue({ data: RESULT, error: null })

    const outcome = await searchBible('how do I handle anxiety?')

    expect(invoke).toHaveBeenCalledWith('bible-search', {
      body: { question: 'how do I handle anxiety?' },
    })
    expect(outcome).toEqual({ ok: true, data: RESULT })
  })

  it('maps each known error code from the function body', async () => {
    const cases = [
      'quota_exceeded',
      'model_unavailable',
      'invalid_question',
      'unauthorized',
    ] as const

    for (const code of cases) {
      invoke.mockResolvedValue({
        data: null,
        error: httpError(400, { error: code }),
      })

      await expect(searchBible('q')).resolves.toEqual({ ok: false, code })
    }
  })

  it('falls back to the status code when the body is unreadable', async () => {
    const cases: [number, string][] = [
      [400, 'invalid_question'],
      [401, 'unauthorized'],
      [429, 'quota_exceeded'],
      [503, 'model_unavailable'],
      [500, 'unknown'],
    ]

    for (const [status, code] of cases) {
      invoke.mockResolvedValue({
        data: null,
        error: httpError(status, undefined),
      })

      await expect(searchBible('q')).resolves.toEqual({ ok: false, code })
    }
  })

  it('treats an unrecognized error code as unknown', async () => {
    invoke.mockResolvedValue({
      data: null,
      error: httpError(500, { error: 'internal' }),
    })

    await expect(searchBible('q')).resolves.toEqual({
      ok: false,
      code: 'unknown',
    })
  })

  it('maps a network failure to network', async () => {
    invoke.mockResolvedValue({
      data: null,
      error: new FunctionsFetchError({} as Response),
    })

    await expect(searchBible('q')).resolves.toEqual({
      ok: false,
      code: 'network',
    })
  })

  it('maps a malformed success body to unknown', async () => {
    invoke.mockResolvedValue({ data: { passages: [] }, error: null })

    await expect(searchBible('q')).resolves.toEqual({
      ok: false,
      code: 'unknown',
    })
  })
})
