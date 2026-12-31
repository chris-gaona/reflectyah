// What the app gets back from the reading-passage function, and how failures are named.
// Pure functions only, so tests don't need the Supabase client.

export type PassageContent = {
  passageId: string
  reference: string
  content: string
  copyright: string
  verseCount: number
}

export type PassageResult =
  | ({ status: 'ok' } & PassageContent)
  | { status: 'offline' }
  | { status: 'anonymous' }
  | { status: 'quota' }
  | { status: 'not_found' }
  | { status: 'error' }

// The text saved on the device for one day. Stored as JSON in reading_saved_day.payload.
export type PassagePayload = PassageContent & { fetchedAt: string }

// Reads the function's 200 body. Anything that doesn't match the expected shape is an error,
// so a changed response never shows up as blank text.
export function parsePassageBody(data: unknown): PassageResult {
  if (typeof data !== 'object' || data === null) {
    return { status: 'error' }
  }
  const body = data as Record<string, unknown>
  if (
    typeof body.passageId !== 'string' ||
    typeof body.reference !== 'string' ||
    typeof body.content !== 'string' ||
    body.content.trim().length === 0 ||
    typeof body.copyright !== 'string' ||
    typeof body.verseCount !== 'number'
  ) {
    return { status: 'error' }
  }
  return {
    status: 'ok',
    passageId: body.passageId,
    reference: body.reference,
    content: body.content,
    copyright: body.copyright,
    verseCount: body.verseCount,
  }
}

// Maps a failed function call to a result. `networkFailure` is true when no response arrived at all.
export function mapFailedCall(
  httpStatus: number | undefined,
  networkFailure: boolean,
): PassageResult {
  if (networkFailure) {
    return { status: 'offline' }
  }
  switch (httpStatus) {
    case 403:
      return { status: 'anonymous' }
    case 429:
      return { status: 'quota' }
    case 404:
      return { status: 'not_found' }
    default:
      return { status: 'error' }
  }
}

// Builds the payload saved on the device from a successful result.
export function toPayload(
  result: PassageContent,
  fetchedAt: Date,
): PassagePayload {
  return {
    passageId: result.passageId,
    reference: result.reference,
    content: result.content,
    copyright: result.copyright,
    verseCount: result.verseCount,
    fetchedAt: fetchedAt.toISOString(),
  }
}

// A day's saved text: one passage per contiguous run, in reading order. Stored as a JSON array.
export type DayPayload = PassagePayload[]

// Reads one saved passage. Returns null if it isn't the expected shape.
function parsePassageItem(value: unknown): PassagePayload | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const item = value as Partial<PassagePayload>
  if (
    typeof item.passageId !== 'string' ||
    typeof item.reference !== 'string' ||
    typeof item.content !== 'string' ||
    typeof item.copyright !== 'string' ||
    typeof item.verseCount !== 'number' ||
    typeof item.fetchedAt !== 'string'
  ) {
    return null
  }
  return {
    passageId: item.passageId,
    reference: item.reference,
    content: item.content,
    copyright: item.copyright,
    verseCount: item.verseCount,
    fetchedAt: item.fetchedAt,
  }
}

// Reads a saved day back. Returns null if the stored text isn't a non-empty list of passages,
// so a damaged copy is fetched again rather than shown.
export function parseStoredDay(raw: string): DayPayload | null {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return null
    }
    const passages = parsed.map(parsePassageItem)
    if (passages.some(passage => passage === null)) {
      return null
    }
    return passages as PassagePayload[]
  } catch {
    return null
  }
}
