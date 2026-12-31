import schedule from '../data/bible-1-year-schedule.json'
import { CANONICAL_BOOK_CODES } from './bible-book-order'
import type { PassageChapter } from './passage-blocks'

// Reads the bundled 1-year schedule. Works offline, so a day's reference always shows, even when
// its text isn't saved.

export const BIBLE_PLAN_ID = 'bible-1-year'

export type ScheduleUnit = {
  usfm: string
  book: string
  chapter: number
  verse_start: number
  verse_end: number
}

export type ScheduleDay = {
  day: number
  label: string
  verses: number
  units: ScheduleUnit[]
  break_after: string
}

const DAYS = schedule.days as ScheduleDay[]

export const PLAN_DAYS = DAYS.length

export function scheduleDay(day: number): ScheduleDay | null {
  if (!Number.isInteger(day) || day < 1 || day > PLAN_DAYS) {
    return null
  }
  return DAYS[day - 1]
}

// Two units join one run when they're next to each other in the Bible: the same chapter with
// no verses missing between them, the next chapter of the same book, or the next book.
function joinsPrevious(prev: ScheduleUnit, next: ScheduleUnit): boolean {
  if (prev.usfm === next.usfm) {
    if (next.chapter === prev.chapter) {
      return next.verse_start === prev.verse_end + 1
    }
    return next.chapter === prev.chapter + 1
  }
  return (
    CANONICAL_BOOK_CODES.indexOf(next.usfm) ===
    CANONICAL_BOOK_CODES.indexOf(prev.usfm) + 1
  )
}

// Groups a day's units into contiguous runs, in reading order.
export function dayRuns(day: number): ScheduleUnit[][] {
  const entry = scheduleDay(day)
  if (entry === null) {
    return []
  }
  const runs: ScheduleUnit[][] = []
  for (const unit of entry.units) {
    const current = runs[runs.length - 1]
    const previous = current?.[current.length - 1]
    if (current && previous && joinsPrevious(previous, unit)) {
      current.push(unit)
    } else {
      runs.push([unit])
    }
  }
  return runs
}

// One passage ID per run, such as "GEN.1.1-GEN.3.24". Passage IDs are inclusive at both ends.
export function dayPassageIds(day: number): string[] {
  return dayRuns(day).map(run => {
    const first = run[0]
    const last = run[run.length - 1]
    return `${first.usfm}.${first.chapter}.${first.verse_start}-${last.usfm}.${last.chapter}.${last.verse_end}`
  })
}

// The chapters of one run, in reading order, with the book code for each. Empty if the passage ID
// doesn't match a run of this day, so the caller falls back to counting from the passage ID.
export function runChapters(day: number, passageId: string): PassageChapter[] {
  const index = dayPassageIds(day).indexOf(passageId)
  if (index < 0) {
    return []
  }
  const chapters: PassageChapter[] = []
  for (const unit of dayRuns(day)[index]) {
    const last = chapters[chapters.length - 1]
    if (last?.usfm !== unit.usfm || last?.chapter !== unit.chapter) {
      chapters.push({ usfm: unit.usfm, chapter: unit.chapter })
    }
  }
  return chapters
}

export function dayReference(day: number): string | null {
  return scheduleDay(day)?.label ?? null
}

// The day before or after `day`, or null at either end of the plan.
export function neighbourDay(day: number, delta: 1 | -1): number | null {
  const next = day + delta
  return scheduleDay(next) === null ? null : next
}

// How many days have been checked off.
export function countDaysRead(
  progress: readonly { completedAt: string | null }[],
): number {
  return progress.filter(row => row.completedAt !== null).length
}

// Today's date in the device's time zone, as YYYY-MM-DD. Used as the default start date.
export function localDateString(now: Date): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

// The book's name for a book code, from the schedule. Null for a code the schedule doesn't use.
let bookNames: Map<string, string> | undefined
export function bookNameOf(usfm: string): string | null {
  if (bookNames === undefined) {
    bookNames = new Map()
    for (const day of DAYS) {
      for (const unit of day.units) {
        bookNames.set(unit.usfm, unit.book)
      }
    }
  }
  return bookNames.get(usfm) ?? null
}
