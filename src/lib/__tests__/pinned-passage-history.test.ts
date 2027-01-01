import type { PinnedPassage } from '../pinned-passage'
import {
  addToPinHistory,
  parsePinHistory,
  PIN_HISTORY_LIMIT,
  removeFromPinHistory,
} from '../pinned-passage-history'

// The real install replaces globalThis.localStorage with the native store, which isn't in Jest.
jest.mock('expo-sqlite/localStorage/install', () => ({}))

function pin(reference: string, translation = 'NLT'): PinnedPassage {
  return {
    reference,
    text: `Text of ${reference}`,
    translation,
    credit: 'Copyright credit',
    savedAt: '2026-01-01T00:00:00.000Z',
  }
}

describe('addToPinHistory', () => {
  it('puts the newest pin first', () => {
    const list = addToPinHistory([pin('John 3:16')], pin('Psalm 23:1'))

    expect(list.map(entry => entry.reference)).toEqual([
      'Psalm 23:1',
      'John 3:16',
    ])
  })

  it('moves a repeat of the same verse to the top instead of adding it twice', () => {
    const list = addToPinHistory(
      [pin('Psalm 23:1'), pin('John 3:16')],
      pin('John 3:16'),
    )

    expect(list.map(entry => entry.reference)).toEqual([
      'John 3:16',
      'Psalm 23:1',
    ])
  })

  it('treats the same verse in another translation as a different entry', () => {
    const list = addToPinHistory(
      [pin('John 3:16', 'NLT')],
      pin('John 3:16', 'ESV'),
    )

    expect(list).toHaveLength(2)
  })

  it(`keeps only the newest ${PIN_HISTORY_LIMIT} verses`, () => {
    let list: PinnedPassage[] = []
    for (let index = 1; index <= PIN_HISTORY_LIMIT + 5; index += 1) {
      list = addToPinHistory(list, pin(`Verse ${index}`))
    }

    expect(list).toHaveLength(PIN_HISTORY_LIMIT)
    expect(list[0].reference).toBe(`Verse ${PIN_HISTORY_LIMIT + 5}`)
    expect(list.map(entry => entry.reference)).not.toContain('Verse 1')
  })

  it('does not change the list it was given', () => {
    const before = [pin('John 3:16')]
    addToPinHistory(before, pin('Psalm 23:1'))

    expect(before.map(entry => entry.reference)).toEqual(['John 3:16'])
  })
})

describe('removeFromPinHistory', () => {
  it('removes the verse by reference and translation', () => {
    const list = removeFromPinHistory(
      [pin('John 3:16'), pin('Psalm 23:1')],
      pin('John 3:16'),
    )

    expect(list.map(entry => entry.reference)).toEqual(['Psalm 23:1'])
  })

  it('leaves the list alone when the verse is not in it', () => {
    const list = removeFromPinHistory([pin('John 3:16')], pin('Psalm 23:1'))

    expect(list.map(entry => entry.reference)).toEqual(['John 3:16'])
  })
})

describe('parsePinHistory', () => {
  it('returns an empty list when nothing is saved', () => {
    expect(parsePinHistory(null)).toEqual([])
  })

  it('returns an empty list for invalid JSON or a non-list', () => {
    expect(parsePinHistory('{not json')).toEqual([])
    expect(parsePinHistory(JSON.stringify({ reference: 'John 3:16' }))).toEqual(
      [],
    )
  })

  it('drops malformed entries and keeps the valid ones', () => {
    const raw = JSON.stringify([
      { reference: 42 },
      pin('John 3:16'),
      null,
      pin('Psalm 23:1'),
    ])

    expect(parsePinHistory(raw).map(entry => entry.reference)).toEqual([
      'John 3:16',
      'Psalm 23:1',
    ])
  })

  it('keeps the first of a repeated verse', () => {
    const raw = JSON.stringify([pin('John 3:16'), pin('John 3:16')])

    expect(parsePinHistory(raw)).toHaveLength(1)
  })

  it(`caps a saved list at ${PIN_HISTORY_LIMIT} entries`, () => {
    const raw = JSON.stringify(
      Array.from({ length: PIN_HISTORY_LIMIT + 3 }, (_, index) =>
        pin(`Verse ${index}`),
      ),
    )

    expect(parsePinHistory(raw)).toHaveLength(PIN_HISTORY_LIMIT)
  })
})
