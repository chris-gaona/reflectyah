import { readDayText, saveDayForOffline, type DayDeps } from '../reading-day'
import {
  mapFailedCall,
  parsePassageBody,
  parseStoredDay,
  toPayload,
} from '../reading-passage-result'
import type { PassageResult } from '../reading-passage-result'
import { SAVE_LIMIT, type SaveOutcome } from '../reading-plan-repository'

const NOW = new Date('2027-01-05T20:00:00.000Z')
const PASSAGE_ID = 'GEN.1.1-GEN.3.24'

const OK: Extract<PassageResult, { status: 'ok' }> = {
  status: 'ok',
  passageId: PASSAGE_ID,
  reference: 'Genesis 1:1–3:24',
  content: 'In the beginning…',
  copyright: 'Test copyright',
  verseCount: 80,
}

// A fake device: saved days live in a map, and fetches and saves are recorded so tests can check them.
function makeDeps(
  overrides: Partial<DayDeps> & { saved?: Map<number, string> } = {},
) {
  const saved = overrides.saved ?? new Map<number, string>()
  const fetchPassage = jest
    .fn<Promise<PassageResult>, [string]>()
    .mockResolvedValue(OK)
  const saveDay = jest
    .fn<Promise<SaveOutcome>, [Parameters<DayDeps['saveDay']>[0]]>()
    .mockResolvedValue({ status: 'saved', replacedDay: null })
  const deps: DayDeps = {
    now: () => NOW,
    getSavedPayload: jest.fn(async (day: number) => {
      const payload = saved.get(day)
      return payload === undefined
        ? null
        : { payload, savedUntil: '2027-01-19T20:00:00.000Z' }
    }),
    savedCount: jest.fn(async () => saved.size),
    fetchPassage,
    saveDay,
    ...overrides,
  }
  return { deps, saved, fetchPassage, saveDay }
}

describe('readDayText', () => {
  it('shows the saved copy without fetching when there is one', async () => {
    const payload = JSON.stringify([toPayload(OK, NOW)])
    const { deps, fetchPassage, saveDay } = makeDeps({
      saved: new Map([[1, payload]]),
    })

    const result = await readDayText(deps, { day: 1, passageIds: [PASSAGE_ID] })

    expect(result).toMatchObject({
      source: 'saved',
      passages: [{ reference: 'Genesis 1:1–3:24' }],
    })
    expect(fetchPassage).not.toHaveBeenCalled()
    expect(saveDay).not.toHaveBeenCalled()
  })

  it('fetches and saves an opened day when it is not saved', async () => {
    const { deps, fetchPassage, saveDay } = makeDeps()

    const result = await readDayText(deps, { day: 1, passageIds: [PASSAGE_ID] })

    expect(fetchPassage).toHaveBeenCalledWith(PASSAGE_ID)
    expect(saveDay).toHaveBeenCalledWith(
      expect.objectContaining({
        day: 1,
        passageId: PASSAGE_ID,
        source: 'opened',
        now: NOW,
      }),
    )
    expect(result).toMatchObject({
      source: 'network',
      saveOutcome: { status: 'saved', replacedDay: null },
    })
  })

  it('reports when the opened day could not be kept because the set is full of chosen saves', async () => {
    const { deps } = makeDeps({
      saveDay: jest.fn().mockResolvedValue({ status: 'not_saved_full' }),
    })

    const result = await readDayText(deps, { day: 1, passageIds: [PASSAGE_ID] })

    expect(result).toMatchObject({
      source: 'network',
      saveOutcome: { status: 'not_saved_full' },
    })
  })

  it('returns the reason and saves nothing when the day cannot be fetched', async () => {
    for (const status of [
      'offline',
      'anonymous',
      'quota',
      'not_found',
      'error',
    ] as const) {
      const { deps, saveDay } = makeDeps({
        fetchPassage: jest.fn().mockResolvedValue({ status }),
      })

      const result = await readDayText(deps, {
        day: 1,
        passageIds: [PASSAGE_ID],
      })

      expect(result).toEqual({ source: 'unavailable', reason: status })
      expect(saveDay).not.toHaveBeenCalled()
    }
  })

  it('falls back to a fetch when the saved copy cannot be read', async () => {
    const { deps, fetchPassage } = makeDeps({
      saved: new Map([[1, 'not json']]),
    })

    const result = await readDayText(deps, { day: 1, passageIds: [PASSAGE_ID] })

    expect(fetchPassage).toHaveBeenCalled()
    expect(result.source).toBe('network')
  })
})

describe('saveDayForOffline', () => {
  it('saves a chosen day with one fetch and reports saved', async () => {
    const { deps, fetchPassage, saveDay } = makeDeps()

    const result = await saveDayForOffline(deps, {
      day: 2,
      passageIds: [PASSAGE_ID],
    })

    expect(result).toEqual({ status: 'saved' })
    expect(fetchPassage).toHaveBeenCalledTimes(1)
    expect(saveDay).toHaveBeenCalledWith(
      expect.objectContaining({ day: 2, source: 'chosen' }),
    )
  })

  it('reports already_saved without fetching', async () => {
    const payload = JSON.stringify([toPayload(OK, NOW)])
    const { deps, fetchPassage } = makeDeps({ saved: new Map([[2, payload]]) })

    expect(
      await saveDayForOffline(deps, { day: 2, passageIds: [PASSAGE_ID] }),
    ).toEqual({ status: 'already_saved' })
    expect(fetchPassage).not.toHaveBeenCalled()
  })

  it('reports full without fetching when all 14 slots are in use', async () => {
    const payload = JSON.stringify([toPayload(OK, NOW)])
    const saved = new Map<number, string>()
    for (let day = 1; day <= SAVE_LIMIT; day += 1) {
      saved.set(day, payload)
    }
    const { deps, fetchPassage, saveDay } = makeDeps({ saved })

    expect(
      await saveDayForOffline(deps, { day: 20, passageIds: [PASSAGE_ID] }),
    ).toEqual({ status: 'full' })
    expect(fetchPassage).not.toHaveBeenCalled()
    expect(saveDay).not.toHaveBeenCalled()
  })

  it('returns the reason when the fetch fails, and saves nothing', async () => {
    const { deps, saveDay } = makeDeps({
      fetchPassage: jest.fn().mockResolvedValue({ status: 'offline' }),
    })

    expect(
      await saveDayForOffline(deps, { day: 2, passageIds: [PASSAGE_ID] }),
    ).toEqual({
      status: 'unavailable',
      reason: 'offline',
    })
    expect(saveDay).not.toHaveBeenCalled()
  })
})

describe('parsePassageBody', () => {
  it('accepts the function response shape', () => {
    expect(
      parsePassageBody({ ...OK, remaining: 3, returnedId: PASSAGE_ID }),
    ).toEqual({
      status: 'ok',
      passageId: PASSAGE_ID,
      reference: 'Genesis 1:1–3:24',
      content: 'In the beginning…',
      copyright: 'Test copyright',
      verseCount: 80,
    })
  })

  it('treats a changed or empty response as an error, never as blank text', () => {
    expect(parsePassageBody(null)).toEqual({ status: 'error' })
    expect(parsePassageBody({ ...OK, content: '   ' })).toEqual({
      status: 'error',
    })
    expect(parsePassageBody({ ...OK, verseCount: '80' })).toEqual({
      status: 'error',
    })
  })
})

describe('mapFailedCall', () => {
  it('names each failure the day screen shows', () => {
    expect(mapFailedCall(undefined, true)).toEqual({ status: 'offline' })
    expect(mapFailedCall(403, false)).toEqual({ status: 'anonymous' })
    expect(mapFailedCall(429, false)).toEqual({ status: 'quota' })
    expect(mapFailedCall(404, false)).toEqual({ status: 'not_found' })
    expect(mapFailedCall(502, false)).toEqual({ status: 'error' })
    expect(mapFailedCall(401, false)).toEqual({ status: 'error' })
  })
})

describe('stored payloads', () => {
  it('round-trips a day of passages and rejects anything that is not one', () => {
    const day = [toPayload(OK, NOW), toPayload(OK, NOW)]
    expect(parseStoredDay(JSON.stringify(day))).toEqual(day)
    expect(parseStoredDay(JSON.stringify([]))).toBeNull()
    expect(parseStoredDay(JSON.stringify(toPayload(OK, NOW)))).toBeNull()
    expect(parseStoredDay('[{"passageId": 1}]')).toBeNull()
    expect(parseStoredDay('')).toBeNull()
  })
})

describe('multi-run days', () => {
  const SECOND_ID = 'MAT.1.1-MAT.1.25'

  it('fetches every run and saves them together as one day', async () => {
    const fetchPassage = jest
      .fn<Promise<PassageResult>, [string]>()
      .mockImplementation(async id => ({ ...OK, passageId: id }))
    const { deps, saveDay } = makeDeps({ fetchPassage })

    const result = await readDayText(deps, {
      day: 1,
      passageIds: [PASSAGE_ID, SECOND_ID],
    })

    expect(fetchPassage.mock.calls.map(call => call[0])).toEqual([
      PASSAGE_ID,
      SECOND_ID,
    ])
    expect(saveDay).toHaveBeenCalledWith(
      expect.objectContaining({
        passageId: `${PASSAGE_ID},${SECOND_ID}`,
        source: 'opened',
      }),
    )
    const saved = JSON.parse(saveDay.mock.calls[0][0].payload) as unknown[]
    expect(saved).toHaveLength(2)
    expect(result).toMatchObject({
      source: 'network',
      passages: [{ passageId: PASSAGE_ID }, { passageId: SECOND_ID }],
    })
  })

  it('saves nothing when the second run fails', async () => {
    const { deps, saveDay } = makeDeps({
      fetchPassage: jest
        .fn<Promise<PassageResult>, [string]>()
        .mockImplementation(async id =>
          id === PASSAGE_ID ? OK : { status: 'offline' },
        ),
    })

    const result = await readDayText(deps, {
      day: 1,
      passageIds: [PASSAGE_ID, SECOND_ID],
    })

    expect(result).toEqual({ source: 'unavailable', reason: 'offline' })
    expect(saveDay).not.toHaveBeenCalled()
  })
})
