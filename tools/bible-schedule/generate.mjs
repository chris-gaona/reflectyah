#!/usr/bin/env node
// Builds the 365-day Bible reading schedule for the 1-year plan.
// One-off tool: it is not part of the app bundle. Run it with the Node path recorded
// in .claude-tmp/node-path, from the repository root:
//   node tools/bible-schedule/generate.mjs [--cap 105]
//
// Inputs:
//   - supabase/functions/_shared/bible-references.ts (BOOK_CHAPTER_COUNTS, USFM codes)
//   - tools/bible-schedule/source/bible-verse-counts.json (verses per chapter)
// Output:
//   - src/data/bible-1-year-schedule.json
//
// Rules (see docs/bible-reading-plan.md):
//   - Protestant canon, canonical order within each testament.
//   - New Testament chapters are spread evenly through the year, not alternated by day.
//   - A day has 1 to 5 units and at most --cap verses.
//   - A chapter longer than the cap is split into equal verse ranges (Psalm 119 at 100 -> 1-88, 89-176).
//   - Days are balanced by verse count. A dynamic program picks the cut points.

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')

const DAYS = 365
const MIN_UNITS_PER_DAY = 2
const MAX_UNITS_PER_DAY = 5
// Score penalty for a one-unit day, in squared verses. About 50 verses off average.
const SINGLE_UNIT_PENALTY = 2500
const OT_BOOK_COUNT = 39

// 105 is the lowest cap tested that fits 365 days with the 1 to 5 unit rule. At 100 the
// contiguous packing has no room (the average day is about 85 verses), so the plan can't be
// built. The only published API.Bible figure (100 verses) is a printing limit, not a display limit.
const DEFAULT_VERSE_CAP = 105
const capFlag = process.argv.indexOf('--cap')
const VERSE_CAP =
  capFlag > -1 ? Number(process.argv[capFlag + 1]) : DEFAULT_VERSE_CAP

if (!Number.isInteger(VERSE_CAP) || VERSE_CAP < 1) {
  throw new Error(
    `--cap must be a positive whole number, got ${process.argv[capFlag + 1]}`,
  )
}

// Reads BOOK_CHAPTER_COUNTS from the shared TypeScript file. Keys are kept in file order,
// which is canonical order.
function readBookChapterCounts() {
  const text = readFileSync(
    join(root, 'supabase/functions/_shared/bible-references.ts'),
    'utf8',
  )
  const start = text.indexOf('BOOK_CHAPTER_COUNTS')
  if (start < 0) throw new Error('BOOK_CHAPTER_COUNTS not found')
  const end = text.indexOf('}', start)
  const body = text.slice(start, end)
  const entries = []
  const pattern = /'?([0-9A-Z]{2,3})'?:\s*(\d+)/g
  let match
  while ((match = pattern.exec(body)) !== null) {
    entries.push({ usfm: match[1], chapters: Number(match[2]) })
  }
  return entries
}

const usfmBooks = readBookChapterCounts()
const sourceBooks = JSON.parse(
  readFileSync(join(here, 'source/bible-verse-counts.json'), 'utf8'),
)

if (usfmBooks.length !== 66 || sourceBooks.length !== 66) {
  throw new Error(
    `expected 66 books, got ${usfmBooks.length} (USFM) and ${sourceBooks.length} (source)`,
  )
}

// Cross-check: book order and chapter counts must agree between the two sources.
sourceBooks.forEach((book, index) => {
  const expected = usfmBooks[index]
  if (book.chapters.length !== expected.chapters) {
    throw new Error(
      `${book.book}: ${book.chapters.length} chapters in source, ${expected.chapters} in ${expected.usfm}`,
    )
  }
})

// Splits any chapter over the cap into equal verse ranges.
function buildUnits() {
  const units = []
  sourceBooks.forEach((book, bookIndex) => {
    const usfm = usfmBooks[bookIndex].usfm
    const testament = bookIndex < OT_BOOK_COUNT ? 'OT' : 'NT'
    book.chapters.forEach(entry => {
      const chapter = Number(entry.chapter)
      const verses = Number(entry.verses)
      const parts = Math.ceil(verses / VERSE_CAP)
      for (let part = 0; part < parts; part += 1) {
        const verseStart = Math.floor((verses * part) / parts) + 1
        const verseEnd = Math.floor((verses * (part + 1)) / parts)
        units.push({
          order: units.length,
          testament,
          usfm,
          book: book.book,
          chapter,
          verse_start: verseStart,
          verse_end: verseEnd,
          verses: verseEnd - verseStart + 1,
          split: parts > 1,
        })
      }
    })
  })
  return units
}

// Spreads the New Testament evenly through the sequence. Each stream keeps its canonical order.
function interleave(units) {
  const ot = units.filter(u => u.testament === 'OT')
  const nt = units.filter(u => u.testament === 'NT')
  const keyed = [
    ...ot.map((unit, index) => ({
      unit,
      key: (index + 0.5) / ot.length,
      rank: 0,
    })),
    ...nt.map((unit, index) => ({
      unit,
      key: (index + 0.5) / nt.length,
      rank: 1,
    })),
  ]
  keyed.sort((a, b) => a.key - b.key || a.rank - b.rank)
  return keyed.map(entry => entry.unit)
}

// Cuts the sequence into exactly DAYS blocks. Minimises the squared distance of each day's
// verse count from the average, with 1 to MAX_UNITS_PER_DAY units and at most VERSE_CAP verses per day.
function partition(sequence) {
  const n = sequence.length
  const prefix = new Array(n + 1).fill(0)
  for (let i = 0; i < n; i += 1) prefix[i + 1] = prefix[i] + sequence[i].verses
  const average = prefix[n] / DAYS

  let previous = new Float64Array(n + 1).fill(Infinity)
  previous[0] = 0
  const backs = []

  for (let day = 1; day <= DAYS; day += 1) {
    const current = new Float64Array(n + 1).fill(Infinity)
    const back = new Int32Array(n + 1)
    for (let i = 1; i <= n; i += 1) {
      for (let units = 1; units <= MAX_UNITS_PER_DAY; units += 1) {
        const j = i - units
        if (j < 0) break
        if (previous[j] === Infinity) continue
        const total = prefix[i] - prefix[j]
        if (total > VERSE_CAP) continue
        // A one-unit day is allowed only when the verse cap forces it, so it is penalised.
        const penalty = units < MIN_UNITS_PER_DAY ? SINGLE_UNIT_PENALTY : 0
        const cost = previous[j] + (total - average) ** 2 + penalty
        if (cost < current[i]) {
          current[i] = cost
          back[i] = j
        }
      }
    }
    backs.push(back)
    previous = current
  }

  if (previous[n] === Infinity) {
    throw new Error(
      `no schedule fits ${DAYS} days with a cap of ${VERSE_CAP} verses. Raise --cap.`,
    )
  }

  const days = []
  let i = n
  for (let day = DAYS; day >= 1; day -= 1) {
    const j = backs[day - 1][i]
    days.push(sequence.slice(j, i))
    i = j
  }
  return days.reverse()
}

// "Genesis 1–3; Malachi 4" style label, grouping consecutive chapters in the same book.
function label(units) {
  const groups = []
  units.forEach(unit => {
    const last = groups[groups.length - 1]
    if (last && last.usfm === unit.usfm) {
      last.units.push(unit)
    } else {
      groups.push({ usfm: unit.usfm, book: unit.book, units: [unit] })
    }
  })
  // Each segment names its book, so a split chapter ("Psalm 119:1–88") reads clearly next to a whole one.
  const segments = []
  groups.forEach(group => {
    let runStart = null
    let runEnd = null
    const flushRun = () => {
      if (runStart === null) return
      const range =
        runStart === runEnd ? `${runStart}` : `${runStart}–${runEnd}`
      segments.push(`${group.book} ${range}`)
      runStart = null
      runEnd = null
    }
    group.units.forEach(unit => {
      if (unit.split) {
        flushRun()
        segments.push(
          `${group.book} ${unit.chapter}:${unit.verse_start}–${unit.verse_end}`,
        )
      } else if (runStart !== null && unit.chapter === runEnd + 1) {
        runEnd = unit.chapter
      } else {
        flushRun()
        runStart = unit.chapter
        runEnd = unit.chapter
      }
    })
    flushRun()
  })
  return segments.join('; ')
}

const sequence = interleave(buildUnits())
const days = partition(sequence)

// Each day reads in canonical order, so Old Testament units come before New Testament units.
const orderedDays = days.map(units =>
  [...units].sort((a, b) => a.order - b.order),
)

const output = orderedDays.map((units, index) => {
  const nextDay = orderedDays[index + 1]
  let breakAfter = 'end_of_plan'
  if (nextDay) {
    const last = units[units.length - 1]
    const next = nextDay[0]
    if (last.split) {
      breakAfter = 'review'
    } else if (last.usfm !== next.usfm) {
      breakAfter = 'book_end'
    } else {
      breakAfter = 'review'
    }
  }
  return {
    day: index + 1,
    label: label(units),
    verses: units.reduce((sum, unit) => sum + unit.verses, 0),
    units: units.map(unit => ({
      usfm: unit.usfm,
      book: unit.book,
      chapter: unit.chapter,
      verse_start: unit.verse_start,
      verse_end: unit.verse_end,
    })),
    break_after: breakAfter,
  }
})

const schedule = {
  plan_id: 'bible-1-year',
  schedule_version: 1,
  verse_cap: VERSE_CAP,
  verse_counts_source:
    'https://github.com/bkuhl/bible-verse-counts-per-chapter (copy in tools/bible-schedule/source; no licence stated in that repo)',
  days: output,
}

writeFileSync(
  join(root, 'src/data/bible-1-year-schedule.json'),
  `${JSON.stringify(schedule, null, 2)}\n`,
)

// Summary for the developer running the tool.
const verseCounts = output.map(day => day.verses)
const chapterCounts = output.map(day => day.units.length)
const ntPerDay = days.map(
  units => units.filter(unit => unit.testament === 'NT').length,
)
const count = (list, value) => list.filter(item => item === value).length
console.log(`days: ${output.length}`)
console.log(
  `verses per day: min ${Math.min(...verseCounts)}, max ${Math.max(...verseCounts)}, cap ${VERSE_CAP}`,
)
console.log(
  `units per day: min ${Math.min(...chapterCounts)}, max ${Math.max(...chapterCounts)}`,
)
console.log(
  `days with 2–5 units: ${output.filter(d => d.units.length >= 2).length}`,
)
console.log(
  `New Testament units per day: 0 on ${count(ntPerDay, 0)} days, 1 on ${count(ntPerDay, 1)}, 2+ on ${ntPerDay.filter(n => n >= 2).length}`,
)
console.log(
  `break_after: book_end ${count(
    output.map(d => d.break_after),
    'book_end',
  )}, review ${count(
    output.map(d => d.break_after),
    'review',
  )}`,
)
console.log('wrote src/data/bible-1-year-schedule.json')
