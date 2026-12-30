// Request handling for reading-passage. No Deno APIs and no network code here:
// the entry point passes in the real clients, and tests pass in fakes.
// Order of work: method, caller, body, quota, fetch, check the returned range, respond.

// Deno needs the explicit .ts extension on relative imports when it bundles the function.
import { BOOK_CHAPTER_COUNTS } from '../_shared/bible-references.ts'

// Result of one API.Bible passage request, as the entry point reads it.
// returnedId is the range API.Bible actually served. A range over 200 verses comes back cut short,
// so the handler compares returnedId with the request.
export type UpstreamPassage =
  | {
      status: 'ok'
      returnedId: string
      reference: string
      content: string
      copyright: string
      verseCount: number
    }
  | { status: 'not_found' }
  | { status: 'error' }

export type PassageDeps = {
  // Who is calling. 'anonymous' and null (no valid user) are both refused.
  caller: () => Promise<'signed_in' | 'anonymous' | null>
  // Counts one request for the caller. Returns how many are left today, or null at the limit.
  consumeQuota: () => Promise<number | null>
  fetchPassage: (passageId: string) => Promise<UpstreamPassage>
}

export type PassageResponse =
  | {
      status: 200
      body: {
        passageId: string
        returnedId: string
        reference: string
        content: string
        copyright: string
        verseCount: number
        // Requests left for this user today, after this one.
        remaining: number
      }
    }
  | { status: 400 | 401 | 403 | 404 | 405 | 429 | 502; body: { error: string } }

// A verse reference: book code, chapter, verse. A passage is two of them joined by a hyphen.
const PASSAGE_ID_PATTERN =
  /^([0-9A-Z]{2,3})\.(\d+)\.(\d+)-([0-9A-Z]{2,3})\.(\d+)\.(\d+)$/

// True for a passage ID whose start and end are real canon chapters, in canonical order.
// It doesn't count verses. The returned-range check catches a span that is too long.
export function isCanonPassageId(passageId: string): boolean {
  const match = PASSAGE_ID_PATTERN.exec(passageId)
  if (!match) {
    return false
  }

  const [
    ,
    startBook,
    startChapterText,
    startVerseText,
    endBook,
    endChapterText,
    endVerseText,
  ] = match
  const books = Object.keys(BOOK_CHAPTER_COUNTS)
  const startIndex = books.indexOf(startBook)
  const endIndex = books.indexOf(endBook)
  if (startIndex < 0 || endIndex < 0) {
    return false
  }

  const startChapter = Number(startChapterText)
  const startVerse = Number(startVerseText)
  const endChapter = Number(endChapterText)
  const endVerse = Number(endVerseText)

  if (startChapter < 1 || startChapter > BOOK_CHAPTER_COUNTS[startBook]) {
    return false
  }
  if (endChapter < 1 || endChapter > BOOK_CHAPTER_COUNTS[endBook]) {
    return false
  }
  if (startVerse < 1 || endVerse < 1) {
    return false
  }

  if (endIndex < startIndex) {
    return false
  }
  if (endIndex === startIndex) {
    if (endChapter < startChapter) {
      return false
    }
    if (endChapter === startChapter && endVerse < startVerse) {
      return false
    }
  }

  return true
}

// Reads the passage ID from the request body. Returns null if it's missing or malformed.
export function readPassageId(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) {
    return null
  }
  const passageId = (body as { passageId?: unknown }).passageId
  if (typeof passageId !== 'string' || passageId.length > 40) {
    return null
  }
  return passageId
}

export async function handlePassage(
  input: { method: string; body: unknown },
  deps: PassageDeps,
): Promise<PassageResponse> {
  if (input.method !== 'POST') {
    return { status: 405, body: { error: 'method_not_allowed' } }
  }

  const caller = await deps.caller()
  if (caller === null) {
    return { status: 401, body: { error: 'unauthorized' } }
  }
  if (caller === 'anonymous') {
    return { status: 403, body: { error: 'anonymous_not_allowed' } }
  }

  const passageId = readPassageId(input.body)
  if (passageId === null || !isCanonPassageId(passageId)) {
    return { status: 400, body: { error: 'invalid_passage' } }
  }

  // Counted before the upstream call, so no request reaches API.Bible without using the quota.
  // A failed upstream call still uses one, which keeps the count honest.
  const remaining = await deps.consumeQuota()
  if (remaining === null) {
    return { status: 429, body: { error: 'quota_exceeded' } }
  }

  const upstream = await deps.fetchPassage(passageId)
  if (upstream.status === 'not_found') {
    return { status: 404, body: { error: 'not_found' } }
  }
  if (upstream.status === 'error') {
    return { status: 502, body: { error: 'upstream_error' } }
  }

  // API.Bible cuts a range over 200 verses and reports only what it served. Showing that as the
  // whole day would silently skip text, so the mismatch is an error.
  if (upstream.returnedId !== passageId) {
    return { status: 502, body: { error: 'range_mismatch' } }
  }

  return {
    status: 200,
    body: {
      passageId,
      returnedId: upstream.returnedId,
      reference: upstream.reference,
      content: upstream.content,
      copyright: upstream.copyright,
      verseCount: upstream.verseCount,
      remaining,
    },
  }
}
