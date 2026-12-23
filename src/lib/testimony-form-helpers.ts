import { codePointLength } from './testimony-validation'

// Longest title the form suggests. Shorter than the field limit, so a suggestion reads as a title.
const SUGGESTED_TITLE_MAX = 48

// How much of the story the field's spoken label reads before it stops.
const STORY_LABEL_MAX = 160

export type WhenPresetId =
  'this-month' | 'last-month' | 'last-year' | 'three-years-ago'

export type WhenPreset = {
  id: WhenPresetId
  label: string
  // How many months before the current month this preset points to.
  monthsBack: number
}

// The quick date choices. Each one resolves to a real month and year, which the form shows as text.
export const WHEN_PRESETS: WhenPreset[] = [
  { id: 'this-month', label: 'This month', monthsBack: 0 },
  { id: 'last-month', label: 'Last month', monthsBack: 1 },
  { id: 'last-year', label: 'Last year', monthsBack: 12 },
  { id: 'three-years-ago', label: 'Three years ago', monthsBack: 36 },
]

// Returns the month (1 to 12) and year a preset points to, counted back from `now`.
export function resolveWhenPreset(
  preset: WhenPreset,
  now: Date,
): { month: number; year: number } {
  const target = new Date(
    now.getFullYear(),
    now.getMonth() - preset.monthsBack,
    1,
  )

  return { month: target.getMonth() + 1, year: target.getFullYear() }
}

// Returns the preset that matches the month and year, or null when none does (an exact date).
export function matchWhenPreset(
  month: number | null,
  year: number | null,
  now: Date,
): WhenPresetId | null {
  if (month === null || year === null) {
    return null
  }

  const match = WHEN_PRESETS.find(preset => {
    const resolved = resolveWhenPreset(preset, now)

    return resolved.month === month && resolved.year === year
  })

  return match?.id ?? null
}

// The spoken name of the story field. It reads the start of the story, so a screen reader user hears what is written.
export function storyLabel(body: string): string {
  const collapsed = body.replace(/\s+/g, ' ').trim()

  if (collapsed === '') {
    return 'Your story, not written yet'
  }

  const chars = [...collapsed]

  if (chars.length <= STORY_LABEL_MAX) {
    return `Your story: ${collapsed}`
  }

  return `Your story: ${chars.slice(0, STORY_LABEL_MAX).join('').trimEnd()}…`
}

// Suggests a title from the first sentence or line of the story. Returns null when there is nothing to suggest.
export function suggestTitle(body: string): string | null {
  const firstLine = body.split(/\r?\n/).find(line => line.trim() !== '') ?? ''
  const firstSentence = firstLine.split(/(?<=[.!?])\s/)[0] ?? ''
  const collapsed = firstSentence.replace(/\s+/g, ' ').trim()

  if (collapsed === '') {
    return null
  }

  if (codePointLength(collapsed) <= SUGGESTED_TITLE_MAX) {
    return collapsed
  }

  // Cut at the last word that fits, so the title doesn't end mid-word.
  const chars = [...collapsed].slice(0, SUGGESTED_TITLE_MAX)
  const lastSpace = chars.lastIndexOf(' ')
  const cut = lastSpace > 0 ? chars.slice(0, lastSpace) : chars

  return `${cut.join('').replace(/[\s,;:-]+$/, '')}…`
}
