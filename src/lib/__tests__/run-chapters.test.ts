import { parsePassageBlocks } from '../passage-blocks'
import { dayPassageIds, runChapters } from '../reading-today'

// Day 23 has one run that crosses from Genesis into Exodus.
describe('runChapters', () => {
  it('lists each chapter of a run with its book, across a book boundary', () => {
    const passageId = dayPassageIds(23).find(id => id.startsWith('GEN.'))
    expect(passageId).toBeDefined()
    const chapters = runChapters(23, passageId as string)
    const books = chapters.map(chapter => chapter.usfm)
    expect(books).toContain('GEN')
    expect(books).toContain('EXO')
    const exodus = chapters.findIndex(chapter => chapter.usfm === 'EXO')
    expect(chapters[exodus]).toEqual({ usfm: 'EXO', chapter: 1 })
    expect(chapters[exodus - 1].usfm).toBe('GEN')
  })

  it('returns nothing for a passage ID that is not in the day', () => {
    expect(runChapters(23, 'NOPE.1.1-NOPE.1.2')).toEqual([])
  })
})

describe('parsePassageBlocks across a book boundary', () => {
  it('uses the schedule sequence, so Exodus 1 does not continue as chapter 51', () => {
    const content =
      ' [25] Then Joseph died.\n [1] These are the names of the sons of Israel.'
    const blocks = parsePassageBlocks(content, 'GEN.50.25-EXO.1.1', [
      { usfm: 'GEN', chapter: 50 },
      { usfm: 'EXO', chapter: 1 },
    ])
    const chapters = blocks.flatMap(block =>
      block.kind === 'chapter' ? [block] : [],
    )
    expect(chapters).toEqual([
      { kind: 'chapter', chapter: 50, bookStart: false },
      { kind: 'chapter', chapter: 1, bookStart: true },
    ])
  })
})
