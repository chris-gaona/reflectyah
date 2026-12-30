import { readFileSync } from 'fs'
import { join } from 'path'

import schedule from '../../data/bible-1-year-schedule.json'

// The verse counts the schedule was built from (see tools/bible-schedule/generate.mjs).
type SourceBook = {
  book: string
  abbr: string
  chapters: { chapter: string; verses: string }[]
}
const sourceBooks: SourceBook[] = JSON.parse(
  readFileSync(
    join(
      __dirname,
      '../../../tools/bible-schedule/source/bible-verse-counts.json',
    ),
    'utf8',
  ),
)

type Unit = {
  usfm: string
  book: string
  chapter: number
  verse_start: number
  verse_end: number
}
type Day = {
  day: number
  label: string
  verses: number
  units: Unit[]
  break_after: string
}

const days = schedule.days as Day[]
const OT_BOOK_COUNT = 39

// Verse counts keyed by book name and chapter, from the source file.
const expectedVerses = new Map<string, number>()
sourceBooks.forEach(book => {
  book.chapters.forEach(entry => {
    expectedVerses.set(`${book.book}|${entry.chapter}`, Number(entry.verses))
  })
})

// Book names in canonical order, for ordering checks.
const bookOrder = new Map<string, number>()
sourceBooks.forEach((book, index) => bookOrder.set(book.book, index))

describe('bible-1-year schedule data', () => {
  it('has 365 days, numbered in order, with no empty day', () => {
    expect(days).toHaveLength(365)
    days.forEach((day, index) => {
      expect(day.day).toBe(index + 1)
      expect(day.units.length).toBeGreaterThan(0)
      expect(day.label.length).toBeGreaterThan(0)
    })
  })

  it('covers every chapter, and every verse exactly once, in canonical order', () => {
    const seen = new Map<string, number[]>()
    const flattened = days.flatMap(day => day.units)

    flattened.forEach(unit => {
      const key = `${unit.book}|${unit.chapter}`
      const list = seen.get(key) ?? []
      list.push(unit.verse_start, unit.verse_end)
      seen.set(key, list)
    })

    expectedVerses.forEach((verses, key) => {
      const ranges = seen.get(key)
      expect(ranges).toBeDefined()
      // Ranges for a chapter must run from verse 1 to its last verse, with no gap or overlap.
      const pairs: [number, number][] = []
      for (let i = 0; i < (ranges as number[]).length; i += 2) {
        pairs.push([(ranges as number[])[i], (ranges as number[])[i + 1]])
      }
      pairs.sort((a, b) => a[0] - b[0])
      expect(pairs[0][0]).toBe(1)
      for (let i = 1; i < pairs.length; i += 1) {
        expect(pairs[i][0]).toBe(pairs[i - 1][1] + 1)
      }
      expect(pairs[pairs.length - 1][1]).toBe(verses)
    })

    // Canonical order within each testament. The two testaments are interleaved across the year,
    // so each one is checked as its own stream.
    const streams = {
      OT: flattened.filter(
        unit => (bookOrder.get(unit.book) as number) < OT_BOOK_COUNT,
      ),
      NT: flattened.filter(
        unit => (bookOrder.get(unit.book) as number) >= OT_BOOK_COUNT,
      ),
    }
    Object.values(streams).forEach(stream => {
      let lastBook = -1
      let lastChapter = 0
      let lastVerse = 0
      stream.forEach(unit => {
        const book = bookOrder.get(unit.book) as number
        if (book === lastBook) {
          expect(unit.chapter).toBeGreaterThanOrEqual(lastChapter)
          if (unit.chapter === lastChapter) {
            expect(unit.verse_start).toBeGreaterThan(lastVerse)
          }
        } else {
          expect(book).toBeGreaterThan(lastBook)
        }
        lastBook = book
        lastChapter = unit.chapter
        lastVerse = unit.verse_end
      })
    })
  })

  it('totals the canon: 1,189 chapters and 31,102 verses', () => {
    expect(expectedVerses.size).toBe(1189)
    const total = Array.from(expectedVerses.values()).reduce(
      (sum, n) => sum + n,
      0,
    )
    expect(total).toBe(31102)
    const scheduled = days.reduce((sum, day) => sum + day.verses, 0)
    expect(scheduled).toBe(31102)
  })

  it('keeps each day within the verse cap and matches its own verse count', () => {
    days.forEach(day => {
      expect(day.verses).toBeLessThanOrEqual(schedule.verse_cap)
      const counted = day.units.reduce(
        (sum, unit) => sum + (unit.verse_end - unit.verse_start + 1),
        0,
      )
      expect(day.verses).toBe(counted)
    })
  })

  it('uses 1 to 5 units a day, with one-unit days only where the cap forces them', () => {
    days.forEach(day => {
      expect(day.units.length).toBeGreaterThanOrEqual(1)
      expect(day.units.length).toBeLessThanOrEqual(5)
    })
    const singleUnitDays = days
      .filter(day => day.units.length === 1)
      .map(day => day.label)
    // Five days are forced by the cap: Numbers 7, Mark 14, 1 Chronicles 2 and 6, and Psalm 119:1–88.
    expect(singleUnitDays).toHaveLength(5)
  })

  it('reads each day in canonical order, Old Testament before New Testament', () => {
    days.forEach(day => {
      const books = day.units.map(unit => bookOrder.get(unit.book) as number)
      const sorted = [...books].sort((a, b) => a - b)
      expect(books).toEqual(sorted)
      const hasNewTestament = books.some(book => book >= OT_BOOK_COUNT)
      if (hasNewTestament) {
        // Once a New Testament book appears in a day, no Old Testament book follows it.
        const firstNt = books.findIndex(book => book >= OT_BOOK_COUNT)
        expect(books.slice(firstNt).every(book => book >= OT_BOOK_COUNT)).toBe(
          true,
        )
      }
    })
  })

  it('splits Psalm 119 at verse 88, which is a stanza boundary', () => {
    const parts = days.filter(day => day.label.includes('Psalm 119'))
    expect(parts.map(day => day.label)).toEqual([
      'Psalm 119:1–88',
      'Psalm 119:89–176; Psalm 120',
    ])
  })

  it('marks break points, with the last day as end of plan', () => {
    const allowed = new Set(['book_end', 'review', 'end_of_plan'])
    days.forEach(day => {
      expect(allowed.has(day.break_after)).toBe(true)
    })
    expect(days[days.length - 1].break_after).toBe('end_of_plan')
  })
})
