// Marks where a search match starts and ends in a snippet. The control characters can't appear in typed text.
export const HIGHLIGHT_START = '\u0001'
export const HIGHLIGHT_END = '\u0002'

export type HighlightSegment = {
  text: string
  match: boolean
}

// Splits a snippet from FTS5 into plain and matched parts. Returns null when the text has no match,
// so the caller can show the normal text instead.
export function parseHighlight(
  snippet: string | null | undefined,
): HighlightSegment[] | null {
  if (snippet === null || snippet === undefined) {
    return null
  }

  if (!snippet.includes(HIGHLIGHT_START)) {
    return null
  }

  const segments: HighlightSegment[] = []
  const [before, ...rest] = snippet.split(HIGHLIGHT_START)

  if (before) {
    segments.push({ text: before, match: false })
  }

  for (const part of rest) {
    const [matched = '', after = ''] = part.split(HIGHLIGHT_END)

    if (matched) {
      segments.push({ text: matched, match: true })
    }

    if (after) {
      segments.push({ text: after, match: false })
    }
  }

  return segments
}
