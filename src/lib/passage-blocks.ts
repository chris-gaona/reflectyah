// Turns one run's plain text from reading-passage into blocks the day screen can lay out.
// Pure functions only, so the rules can be tested without React Native.
//
// The text comes from API.Bible in the form "[2]" for verse numbers, with section titles on their
// own lines and no chapter numbers. A chapter starts where the verse numbers go back to 1. The chapter
// numbers come from the schedule's chapter sequence for the run, because a run can cross into the next
// book and the verse numbers restart there. Without that sequence, the number comes from the passage ID.

export type PassagePart =
  { kind: 'verse'; verse: number } | { kind: 'text'; text: string }

export type PassageBlock =
  | { kind: 'title'; text: string }
  | {
      kind: 'chapter'
      chapter: number
      // True when this chapter is the first in a new book, so it gets more space above.
      bookStart: boolean
    }
  | {
      kind: 'line'
      // True after a blank line in the source, so the line gets extra space above.
      breakBefore: boolean
      chapter: number
      parts: PassagePart[]
    }

// One chapter in a run, in reading order. USFM is the book code, such as "GEN".
export type PassageChapter = { usfm: string; chapter: number }

// The chapter a run starts in. Passage IDs look like "GEN.1.1-GEN.3.24". Falls back to chapter 1.
export function startChapterOf(passageId: string): number {
  const match = /^[A-Z0-9]+\.(\d+)\./.exec(passageId)
  return match ? Number(match[1]) : 1
}

// A title line has no verse number, starts with a capital letter, and doesn't end in punctuation.
// Quoted speech starts with a quote mark, so it is never a title. Poetry lines end in punctuation.
const TITLE_MAX_LENGTH = 80
const TITLE_ENDING_PUNCTUATION = /[.,;:!?…—“”"‘’'")\]]$/

export function isTitleLine(line: string): boolean {
  return (
    !/\[\d+\]/.test(line) &&
    /^[A-Z]/.test(line) &&
    line.length <= TITLE_MAX_LENGTH &&
    !TITLE_ENDING_PUNCTUATION.test(line)
  )
}

// Splits one run's text into blocks, in reading order. `chapters` is the run's chapter sequence from
// the schedule. Without it, chapters are counted up from the passage ID.
export function parsePassageBlocks(
  content: string,
  passageId: string,
  chapters: readonly PassageChapter[] = [],
): PassageBlock[] {
  const sequence: readonly PassageChapter[] =
    chapters.length > 0
      ? chapters
      : [{ usfm: '', chapter: startChapterOf(passageId) }]
  const blocks: PassageBlock[] = []
  let index = 0
  let chapter = sequence[0].chapter
  let bookStart = false
  let lastVerse: number | null = null
  let breakNext = false

  // Moves to the next chapter in the run. Falls back to counting up if the text has more chapters
  // than the schedule lists, so a mismatch shows a wrong number rather than crashing.
  const advanceChapter = () => {
    if (index + 1 < sequence.length) {
      index += 1
      chapter = sequence[index].chapter
      bookStart = sequence[index].usfm !== sequence[index - 1].usfm
    } else {
      chapter += 1
      bookStart = false
    }
  }

  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim()
    if (line === '') {
      breakNext = true
      continue
    }

    if (isTitleLine(line)) {
      blocks.push({ kind: 'title', text: line })
      breakNext = true
      continue
    }

    // Splitting on a capture group gives [text, verse, text, verse, text, ...].
    const pieces = line.split(/\[(\d+)\]/)
    let parts: PassagePart[] = []
    let lineBreak = breakNext
    breakNext = false

    const emitLine = () => {
      if (parts.length > 0) {
        blocks.push({ kind: 'line', breakBefore: lineBreak, chapter, parts })
        parts = []
        lineBreak = false
      }
    }

    const leading = pieces[0].trim()
    if (leading !== '') {
      parts.push({ kind: 'text', text: leading })
    }

    for (let i = 1; i < pieces.length; i += 2) {
      const verse = Number(pieces[i])
      if (lastVerse === null) {
        // The run's first verse: show the chapter it is in, so every run starts with its chapter number.
        emitLine()
        blocks.push({ kind: 'chapter', chapter, bookStart: false })
      } else if (verse === 1) {
        // Verse 1 after an earlier verse starts a new chapter.
        emitLine()
        advanceChapter()
        blocks.push({ kind: 'chapter', chapter, bookStart })
      }
      parts.push({ kind: 'verse', verse })
      lastVerse = verse

      const text = (pieces[i + 1] ?? '').trim()
      if (text !== '') {
        parts.push({ kind: 'text', text })
      }
    }

    emitLine()
  }

  return chapterBeforeTitle(blocks)
}

// Printed Bibles set the chapter number first and the section heading under it. When a title sits
// directly before a chapter number, swap them. Only adjacent blocks move, so verse order is unchanged.
function chapterBeforeTitle(blocks: PassageBlock[]): PassageBlock[] {
  const result = [...blocks]
  for (let i = 0; i < result.length - 1; i += 1) {
    if (result[i].kind === 'title' && result[i + 1].kind === 'chapter') {
      const title = result[i]
      result[i] = result[i + 1]
      result[i + 1] = title
    }
  }
  return result
}

// The verse a block starts at, for resume points. Null for titles, chapter headings, and text-only lines.
export type VerseAnchor = { chapter: number; verse: number }

export function anchorOf(block: PassageBlock): VerseAnchor | null {
  if (block.kind !== 'line') {
    return null
  }
  const first = block.parts.find(part => part.kind === 'verse')
  if (first === undefined || first.kind !== 'verse') {
    return null
  }
  return { chapter: block.chapter, verse: first.verse }
}
