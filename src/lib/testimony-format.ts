import type { Testimony, TestimonyStorage } from './testimony-types'
import { OCCURRED_YEAR_MIN } from './testimony-validation'

// Month names are fixed here so the labels don't depend on the device locale.
export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

// Years for the happened-date picker: newest first, from the current year back to the earliest allowed year.
export function occurredYearOptions(now: Date = new Date()): number[] {
  const years: number[] = []

  for (let year = now.getFullYear(); year >= OCCURRED_YEAR_MIN; year -= 1) {
    years.push(year)
  }

  return years
}

// "March 2024" for the month and year the testimony happened, or null when neither is set.
export function formatOccurred(
  year: number | null,
  month: number | null,
): string | null {
  if (year === null || month === null) {
    return null
  }

  const name = MONTH_NAMES[month - 1]

  return name === undefined ? null : `${name} ${year}`
}

// "Dec 21, 2026" in the device's local time zone.
export function formatWrittenDate(iso: string): string {
  const date = new Date(iso)

  return `${MONTH_SHORT[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`
}

export function storageLabel(storage: TestimonyStorage): string {
  return storage === 'synced' ? 'Saved to my account' : 'Only on this device'
}

// Only synced testimonies sync. A device-only testimony with unsaved changes is not waiting for anything.
export function isWaitingToSync(
  testimony: Pick<Testimony, 'storage' | 'dirty'>,
): boolean {
  return testimony.storage === 'synced' && testimony.dirty
}

// The sync line for a testimony, or null when it's fine. A failed save wins over waiting,
// since a failed row is still dirty.
export function syncStatusLabel(
  testimony: Pick<Testimony, 'storage' | 'dirty' | 'syncError'>,
): string | null {
  if (testimony.storage !== 'synced') {
    return null
  }

  if (testimony.syncError === 'push_failed') {
    return 'Sync failed'
  }

  return testimony.dirty ? 'Waiting to sync' : null
}

// The first two lines of the story, used when a testimony has no title.
export function storyExcerpt(body: string): string {
  return body.split('\n').slice(0, 2).join('\n')
}
