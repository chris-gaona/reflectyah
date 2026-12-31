import type { SearchPassage } from './bible-search'

// Plain text used for copy, share, and whole-answer share, so every action reads the same.
// Example: "John 3:16 (NIV)\nFor God so loved the world..."
export function formatPassage(passage: SearchPassage): string {
  const name = passage.translation === '' ? '' : ` (${passage.translation})`
  return `${passage.reference}${name}\n${passage.text}`
}
