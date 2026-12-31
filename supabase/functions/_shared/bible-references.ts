// Validates scripture references returned by the model and turns them into
// API.Bible passage IDs. Pure logic: no network, no runtime-specific imports.

// API.Bible book codes (USFM) with their chapter counts.
export const BOOK_CHAPTER_COUNTS: Readonly<Record<string, number>> = {
  GEN: 50,
  EXO: 40,
  LEV: 27,
  NUM: 36,
  DEU: 34,
  JOS: 24,
  JDG: 21,
  RUT: 4,
  '1SA': 31,
  '2SA': 24,
  '1KI': 22,
  '2KI': 25,
  '1CH': 29,
  '2CH': 36,
  EZR: 10,
  NEH: 13,
  EST: 10,
  JOB: 42,
  PSA: 150,
  PRO: 31,
  ECC: 12,
  SNG: 8,
  ISA: 66,
  JER: 52,
  LAM: 5,
  EZK: 48,
  DAN: 12,
  HOS: 14,
  JOL: 3,
  AMO: 9,
  OBA: 1,
  JON: 4,
  MIC: 7,
  NAM: 3,
  HAB: 3,
  ZEP: 3,
  HAG: 2,
  ZEC: 14,
  MAL: 4,
  MAT: 28,
  MRK: 16,
  LUK: 24,
  JHN: 21,
  ACT: 28,
  ROM: 16,
  '1CO': 16,
  '2CO': 13,
  GAL: 6,
  EPH: 6,
  PHP: 4,
  COL: 4,
  '1TH': 5,
  '2TH': 3,
  '1TI': 6,
  '2TI': 4,
  TIT: 3,
  PHM: 1,
  HEB: 13,
  JAS: 5,
  '1PE': 5,
  '2PE': 3,
  '1JN': 5,
  '2JN': 1,
  '3JN': 1,
  JUD: 1,
  REV: 22,
}

// One contiguous range within a single chapter.
export type VerseRange = {
  book: string
  chapter: number
  start: number
  end: number
}

export type RejectedReference = {
  input: unknown
  reason: string
}

export type ValidationResult = {
  valid: VerseRange[]
  rejected: RejectedReference[]
}

export type PassageSelection = {
  passageIds: string[]
  rejected: RejectedReference[]
  // Valid ranges dropped because the passage limit was reached.
  overLimit: VerseRange[]
}

export const DEFAULT_MAX_PASSAGES = 5

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1
}

// Spoken references can run the chapter and verse digits together, so "Romans 5:1-5"
// can arrive as chapter 51 and verse 5. When the chapter doesn't exist, this tries
// splitting its digits into a real chapter and verse. The split is used only when the
// result is a valid reference, so a truly bad chapter is still rejected.
// Returns null when no split works.
function splitRunTogetherChapter(
  chapter: number,
  start: number,
  end: number,
  chapterCount: number,
): { chapter: number; start: number; end: number } | null {
  const digits = String(chapter)

  // Try each split point that leaves a non-empty chapter and verse, longest chapter first.
  // For example, 160 in Psalms is 16:0 (invalid, since verse 0 doesn't exist), so it falls
  // through to 1:60.
  for (let split = digits.length - 1; split >= 1; split--) {
    const splitChapter = Number(digits.slice(0, split))
    const verse = Number(digits.slice(split))

    if (
      !isPositiveInteger(splitChapter) ||
      splitChapter > chapterCount ||
      !isPositiveInteger(verse)
    ) {
      continue
    }

    // The model's start verse was the verse that followed the chapter, so it becomes the
    // end of the range. Its end verse, if given, is kept as the end.
    const rangeStart = verse
    const rangeEnd = end > start ? end : start

    if (rangeEnd < rangeStart) {
      continue
    }

    return { chapter: splitChapter, start: rangeStart, end: rangeEnd }
  }

  return null
}

// Checks one model-returned item. Expects { book, chapter, start, end? }.
// A missing end means a single verse.
export function validateReference(input: unknown): {
  range?: VerseRange
  reason?: string
} {
  if (typeof input !== 'object' || input === null) {
    return { reason: 'not an object' }
  }

  const item = input as Record<string, unknown>
  const { book, chapter, start } = item
  const end = item.end ?? start

  if (
    typeof book !== 'string' ||
    !Object.prototype.hasOwnProperty.call(BOOK_CHAPTER_COUNTS, book)
  ) {
    return { reason: `unknown book code: ${String(book)}` }
  }

  const chapterCount = BOOK_CHAPTER_COUNTS[book]

  if (!isPositiveInteger(chapter)) {
    return { reason: `chapter out of range for ${book}: ${String(chapter)}` }
  }

  if (chapter > chapterCount) {
    const split =
      isPositiveInteger(start) && isPositiveInteger(end)
        ? splitRunTogetherChapter(chapter, start, end, chapterCount)
        : null

    if (split) {
      return { range: { book, ...split } }
    }

    return { reason: `chapter out of range for ${book}: ${String(chapter)}` }
  }

  if (!isPositiveInteger(start)) {
    return { reason: `invalid start verse: ${String(start)}` }
  }

  if (!isPositiveInteger(end) || end < start) {
    return { reason: `invalid end verse: ${String(end)}` }
  }

  return { range: { book, chapter, start, end } }
}

// Splits model output into valid ranges and rejected items. Rejected items
// are returned, not thrown, so one bad item doesn't discard the rest.
export function validateReferences(input: unknown): ValidationResult {
  const valid: VerseRange[] = []
  const rejected: RejectedReference[] = []

  if (!Array.isArray(input)) {
    return { valid, rejected: [{ input, reason: 'expected an array' }] }
  }

  for (const item of input) {
    const result = validateReference(item)

    if (result.range) {
      valid.push(result.range)
    } else {
      rejected.push({ input: item, reason: result.reason ?? 'invalid' })
    }
  }

  return { valid, rejected }
}

// Merges overlapping or adjacent ranges within the same chapter. Groups keep
// the order in which their chapter first appears, so the model's ranking is
// preserved.
export function mergeRanges(ranges: VerseRange[]): VerseRange[] {
  const groups = new Map<string, VerseRange[]>()

  for (const range of ranges) {
    const key = `${range.book}.${range.chapter}`
    const group = groups.get(key) ?? []
    group.push(range)
    groups.set(key, group)
  }

  const merged: VerseRange[] = []

  for (const group of groups.values()) {
    const sorted = [...group].sort((a, b) => a.start - b.start)
    let current = { ...sorted[0] }

    for (const next of sorted.slice(1)) {
      if (next.start <= current.end + 1) {
        current.end = Math.max(current.end, next.end)
      } else {
        merged.push(current)
        current = { ...next }
      }
    }

    merged.push(current)
  }

  return merged
}

// Builds an API.Bible passage ID, such as JHN.3.16-JHN.3.19.
export function toPassageId(range: VerseRange): string {
  const prefix = `${range.book}.${range.chapter}`
  return `${prefix}.${range.start}-${prefix}.${range.end}`
}

// Full pipeline: validate, merge, cap. Ranges beyond the cap are reported so
// the caller can log them. Single-chapter ranges never exceed API.Bible's
// 200-verse passage limit, since the longest chapter (Psalm 119) has 176.
export function selectPassages(
  input: unknown,
  maxPassages: number = DEFAULT_MAX_PASSAGES,
): PassageSelection {
  const { valid, rejected } = validateReferences(input)
  const merged = mergeRanges(valid)
  const kept = merged.slice(0, maxPassages)
  const overLimit = merged.slice(maxPassages)

  return {
    passageIds: kept.map(toPassageId),
    rejected,
    overLimit,
  }
}
