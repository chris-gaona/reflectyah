import {
  handlePassage,
  isCanonPassageId,
  readPassageId,
  type PassageDeps,
  type UpstreamPassage,
} from '../reading-passage/handler'

const OK_UPSTREAM: UpstreamPassage = {
  status: 'ok',
  returnedId: 'GEN.1.1-GEN.1.5',
  reference: 'Genesis 1:1-5',
  content: 'In the beginning...',
  copyright: 'Test copyright',
  verseCount: 5,
}

function makeDeps(overrides: Partial<PassageDeps> = {}): PassageDeps {
  return {
    caller: jest.fn().mockResolvedValue('signed_in'),
    consumeQuota: jest.fn().mockResolvedValue(59),
    fetchPassage: jest.fn().mockResolvedValue(OK_UPSTREAM),
    ...overrides,
  }
}

const POST = (passageId: unknown) => ({ method: 'POST', body: { passageId } })

describe('isCanonPassageId', () => {
  it('accepts a single chapter, a span across chapters, and a span across books', () => {
    expect(isCanonPassageId('GEN.1.1-GEN.1.31')).toBe(true)
    expect(isCanonPassageId('GEN.1.1-GEN.3.24')).toBe(true)
    expect(isCanonPassageId('MRK.16.1-MAT.1.17')).toBe(false) // out of canonical order
    expect(isCanonPassageId('MAT.26.1-MRK.16.20')).toBe(true)
    expect(isCanonPassageId('PSA.119.1-PSA.119.88')).toBe(true)
    expect(isCanonPassageId('PSA.119.89-PSA.120.7')).toBe(true) // Psalm 120 has 7 verses
  })

  it('rejects unknown books, chapters outside the book, and verses below 1', () => {
    expect(isCanonPassageId('FOO.1.1-FOO.1.2')).toBe(false)
    expect(isCanonPassageId('GEN.51.1-GEN.51.2')).toBe(false)
    expect(isCanonPassageId('GEN.0.1-GEN.0.2')).toBe(false)
    expect(isCanonPassageId('GEN.1.0-GEN.1.2')).toBe(false)
    expect(isCanonPassageId('GEN.1.1-GEN.1.0')).toBe(false)
  })

  it('rejects reversed ranges', () => {
    expect(isCanonPassageId('GEN.3.1-GEN.1.5')).toBe(false)
    expect(isCanonPassageId('GEN.1.5-GEN.1.1')).toBe(false)
    expect(isCanonPassageId('EXO.1.1-GEN.1.1')).toBe(false)
  })

  it('rejects anything that is not a passage ID', () => {
    expect(isCanonPassageId('GEN.1.1')).toBe(false)
    expect(isCanonPassageId('GEN.1.1 - GEN.1.2')).toBe(false)
    expect(isCanonPassageId('')).toBe(false)
    expect(isCanonPassageId('GEN.1.1-GEN.1.2; DROP TABLE')).toBe(false)
  })
})

describe('readPassageId', () => {
  it('returns the ID from a well-formed body', () => {
    expect(readPassageId({ passageId: 'GEN.1.1-GEN.1.5' })).toBe(
      'GEN.1.1-GEN.1.5',
    )
  })

  it('returns null for a missing, non-string, or overlong ID, or a body that is not an object', () => {
    expect(readPassageId(undefined)).toBeNull()
    expect(readPassageId('GEN.1.1')).toBeNull()
    expect(readPassageId({})).toBeNull()
    expect(readPassageId({ passageId: 7 })).toBeNull()
    expect(readPassageId({ passageId: 'x'.repeat(41) })).toBeNull()
  })
})

describe('handlePassage', () => {
  it('returns 405 for non-POST requests without checking the caller or quota', async () => {
    const deps = makeDeps()
    const result = await handlePassage({ method: 'GET', body: undefined }, deps)

    expect(result).toEqual({
      status: 405,
      body: { error: 'method_not_allowed' },
    })
    expect(deps.caller).not.toHaveBeenCalled()
    expect(deps.consumeQuota).not.toHaveBeenCalled()
  })

  it('returns 401 when the token does not identify a user', async () => {
    const deps = makeDeps({ caller: jest.fn().mockResolvedValue(null) })
    const result = await handlePassage(POST('GEN.1.1-GEN.1.5'), deps)

    expect(result.status).toBe(401)
    expect(deps.fetchPassage).not.toHaveBeenCalled()
  })

  it('returns 403 for anonymous users, without using quota or calling the provider', async () => {
    const deps = makeDeps({ caller: jest.fn().mockResolvedValue('anonymous') })
    const result = await handlePassage(POST('GEN.1.1-GEN.1.5'), deps)

    expect(result).toEqual({
      status: 403,
      body: { error: 'anonymous_not_allowed' },
    })
    expect(deps.consumeQuota).not.toHaveBeenCalled()
    expect(deps.fetchPassage).not.toHaveBeenCalled()
  })

  it('returns 400 for a missing, malformed, or non-canon passage ID, without using quota', async () => {
    for (const bad of [
      undefined,
      42,
      'nope',
      'FOO.1.1-FOO.1.2',
      'GEN.3.1-GEN.1.5',
    ]) {
      const deps = makeDeps()
      const result = await handlePassage(POST(bad), deps)
      expect(result).toEqual({
        status: 400,
        body: { error: 'invalid_passage' },
      })
      expect(deps.consumeQuota).not.toHaveBeenCalled()
    }
  })

  it('returns 429 when the daily quota is used up, without calling the provider', async () => {
    const deps = makeDeps({ consumeQuota: jest.fn().mockResolvedValue(null) })
    const result = await handlePassage(POST('GEN.1.1-GEN.1.5'), deps)

    expect(result).toEqual({ status: 429, body: { error: 'quota_exceeded' } })
    expect(deps.fetchPassage).not.toHaveBeenCalled()
  })

  it('returns the passage with the requests left today', async () => {
    const deps = makeDeps()
    const result = await handlePassage(POST('GEN.1.1-GEN.1.5'), deps)

    expect(result).toEqual({
      status: 200,
      body: {
        passageId: 'GEN.1.1-GEN.1.5',
        returnedId: 'GEN.1.1-GEN.1.5',
        reference: 'Genesis 1:1-5',
        content: 'In the beginning...',
        copyright: 'Test copyright',
        verseCount: 5,
        remaining: 59,
      },
    })
  })

  it('returns 404 when API.Bible has no such passage', async () => {
    const deps = makeDeps({
      fetchPassage: jest.fn().mockResolvedValue({ status: 'not_found' }),
    })
    expect(await handlePassage(POST('GEN.1.1-GEN.1.5'), deps)).toEqual({
      status: 404,
      body: { error: 'not_found' },
    })
  })

  it('returns 502 when the provider fails', async () => {
    const deps = makeDeps({
      fetchPassage: jest.fn().mockResolvedValue({ status: 'error' }),
    })
    expect(await handlePassage(POST('GEN.1.1-GEN.1.5'), deps)).toEqual({
      status: 502,
      body: { error: 'upstream_error' },
    })
  })

  it('returns 502 when API.Bible served a shorter range than requested', async () => {
    // What API.Bible does with a range over 200 verses: it cuts it and reports the range it served.
    const deps = makeDeps({
      fetchPassage: jest
        .fn()
        .mockResolvedValue({ ...OK_UPSTREAM, returnedId: 'GEN.1.1-GEN.8.16' }),
    })
    const result = await handlePassage(POST('GEN.1.1-GEN.8.22'), deps)

    expect(result).toEqual({ status: 502, body: { error: 'range_mismatch' } })
  })

  it('counts the quota before calling the provider', async () => {
    const order: string[] = []
    const deps = makeDeps({
      consumeQuota: jest.fn(async () => {
        order.push('quota')
        return 10
      }),
      fetchPassage: jest.fn(async () => {
        order.push('fetch')
        return OK_UPSTREAM
      }),
    })
    await handlePassage(POST('GEN.1.1-GEN.1.5'), deps)

    expect(order).toEqual(['quota', 'fetch'])
  })
})
