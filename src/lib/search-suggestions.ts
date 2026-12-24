// Example searches shown on the start screen.
export const SEARCH_SUGGESTIONS: readonly string[] = [
  'Verses about peace',
  'Psalm 23',
  'How to forgive',
  'Verses about hope',
  'Comfort for anxiety',
  'Verses about gratitude',
  'Who was Ruth?',
  'Verses about patience',
  'Where is God in trials?',
  'Verses about love',
  'Verses about courage',
  'Verses about rest',
  'Who was Moses?',
  'Verses about joy',
  'Verses about strength',
]

export const SUGGESTIONS_SHOWN = 3

// Picked once when the JS bundle loads, so the examples change on every app launch
// but stay the same while the app is open.
export const LAUNCH_SUGGESTION_START = Math.floor(
  Math.random() * SEARCH_SUGGESTIONS.length,
)

// The suggestions from `start` onward, wrapping past the end of the list.
// Any start index (including negative ones) gives a full set.
export function suggestionWindow(
  start: number,
  count: number = SUGGESTIONS_SHOWN,
): string[] {
  const size = SEARCH_SUGGESTIONS.length
  return Array.from({ length: count }, (_, offset) => {
    const wrapped = (((start + offset) % size) + size) % size
    return SEARCH_SUGGESTIONS[wrapped]
  })
}
