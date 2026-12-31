import {
  parsePassageBlocks,
  verseSegments,
  verseUnits,
} from '../passage-blocks'
import { bookNameOf } from '../reading-today'

describe('verseUnits', () => {
  it('gives each verse its key and text, in reading order', () => {
    const blocks = parsePassageBlocks(
      '[1] In the beginning God created. [2] The earth was formless [3] and empty.',
      'GEN.1.1-GEN.1.3',
      [{ usfm: 'GEN', chapter: 1 }],
    )

    expect(verseUnits(blocks)).toEqual([
      {
        key: 'GEN.1.1',
        usfm: 'GEN',
        chapter: 1,
        verse: 1,
        text: 'In the beginning God created.',
      },
      {
        key: 'GEN.1.2',
        usfm: 'GEN',
        chapter: 1,
        verse: 2,
        text: 'The earth was formless',
      },
      {
        key: 'GEN.1.3',
        usfm: 'GEN',
        chapter: 1,
        verse: 3,
        text: 'and empty.',
      },
    ])
  })

  it('joins a verse that continues onto the next line into one unit', () => {
    const blocks = parsePassageBlocks(
      '[1] First line\nsecond line of verse one.\n[2] Next.',
      'GEN.1.1-GEN.1.2',
      [{ usfm: 'GEN', chapter: 1 }],
    )

    const units = verseUnits(blocks)
    expect(units.map(unit => unit.key)).toEqual(['GEN.1.1', 'GEN.1.2'])
    expect(units[0].text).toBe('First line second line of verse one.')
  })

  it('uses the new book for a verse 1 that starts a chapter in the next book', () => {
    const blocks = parsePassageBlocks(
      '[1] Last of Malachi. [2] Still Malachi.\n[1] First of Matthew.',
      'MAL.4.1-MAT.1.1',
      [
        { usfm: 'MAL', chapter: 4 },
        { usfm: 'MAT', chapter: 1 },
      ],
    )

    expect(verseUnits(blocks).map(unit => unit.key)).toEqual([
      'MAL.4.1',
      'MAL.4.2',
      'MAT.1.1',
    ])
  })

  it('leaves text before the first verse without a key', () => {
    const blocks = parsePassageBlocks(
      'Leading words [1] In the beginning.',
      'GEN.1.1-GEN.1.1',
      [{ usfm: 'GEN', chapter: 1 }],
    )

    const segments = verseSegments(blocks).flat()
    expect(segments[0].key).toBeNull()
    expect(verseUnits(blocks).map(unit => unit.key)).toEqual(['GEN.1.1'])
  })
})

describe('bookNameOf', () => {
  it('gives the schedule name for a book code', () => {
    expect(bookNameOf('GEN')).toBe('Genesis')
    expect(bookNameOf('MAT')).toBe('Matthew')
  })

  it('returns null for a code the schedule does not use', () => {
    expect(bookNameOf('XXX')).toBeNull()
  })
})
