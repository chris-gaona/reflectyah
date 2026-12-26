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
  'Verses about faith',
  'How to pray',
  'Verses about kindness',
  'Who was David?',
  'Verses about wisdom',
  'Verses about trust',
  'How to deal with fear',
  'Who was Esther?',
  'Verses about comfort',
  'Verses about forgiveness',
  'Verses about blessing',
  'Who was Daniel?',
  'How to be patient with others',
  'Verses about the future',
  'Verses about healing',
  'How to find purpose',
  'Who was Abraham?',
  'Verses about serving others',
  'How to handle loneliness',
  'Who was Mary?',
  'Verses about God’s faithfulness',
  'Verses about light in darkness',
  'How to say sorry',
  'Who was Joseph?',
  'Verses about generosity',
  'Verses about God’s love',
  'How to overcome temptation',
  'Who was Elijah?',
  'Verses about perseverance',
  'Verses about God’s promises',
  'How to be content',
  'Who was Paul?',
  'Verses about humility',
  'Verses about God’s guidance',
  'How to deal with disappointment',
  'Who was Peter?',
  'Verses about courage in trials',
  'Verses about God’s protection',
  'How to be a good friend',
  'Who was Jonah?',
  'Verses about hope in hard times',
  'Verses about God’s mercy',
  'How to handle stress',
  'Who was Samuel?',
  'Verses about joy in the Lord',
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
