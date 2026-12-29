import 'expo-sqlite/localStorage/install'

import { MONTH_NAMES } from './testimony-format'
import type { AnniversaryRow } from './testimony-types'

// "This month in past years": testimonies whose happened month is this month, in an earlier year.
// Matching runs on local rows with the device's local time, so it works offline and for device-only testimonies.

// Testimonies that match this month. Year-only, undated and deleted testimonies never match.
// Sorted by the most recent past year first, then by when they were written, newest first.
export function findAnniversaryMatches<T extends AnniversaryRow>(
  testimonies: T[],
  now: Date,
): T[] {
  const currentYear = now.getFullYear()
  const currentMonth = now.getMonth() + 1

  return testimonies
    .filter(testimony => {
      if (testimony.deletedAt !== null) {
        return false
      }

      const { occurredYear: year, occurredMonth: month } = testimony

      return (
        year !== null &&
        month !== null &&
        year < currentYear &&
        month === currentMonth
      )
    })
    .sort((a, b) => {
      const yearOrder = (b.occurredYear ?? 0) - (a.occurredYear ?? 0)

      if (yearOrder !== 0) {
        return yearOrder
      }

      return b.createdAt.localeCompare(a.createdAt)
    })
}

// "7 years ago", or "1 year ago". Uses the calendar year, so December 2026 shows "7 years ago" for December 2019.
export function yearsAgoLabel(year: number, now: Date): string {
  return agoPhrase(now.getFullYear() - year)
}

function agoPhrase(years: number): string {
  return years === 1 ? '1 year ago' : `${years} years ago`
}

// The headline for the card. When every match is from one year, it gives that gap: "2 years ago this month".
// When the matches span years, it counts them instead: "3 testimonies from this month". Expects at least one year.
export function anniversaryHeadline(years: number[], now: Date): string {
  if (new Set(years).size === 1) {
    return `${agoPhrase(now.getFullYear() - years[0])} this month`
  }

  return `${years.length} testimonies from this month`
}

// Up to `size` items to show, starting at an offset that moves each year, so over time every item gets a turn.
// The offset is the year modulo the count, and the window wraps around the end of the list.
// Stays the same within a year, so the card doesn't reshuffle when the list reloads.
export function rotatingWindow<T>(items: T[], now: Date, size: number): T[] {
  if (items.length <= size) {
    return items
  }

  const start = now.getFullYear() % items.length

  return Array.from(
    { length: size },
    (_, offset) => items[(start + offset) % items.length],
  )
}

// "March 2019" for a testimony's happened date. Only called for testimonies that have a month and year.
export function happenedMonthLabel(year: number, month: number): string {
  return `${MONTH_NAMES[month - 1]} ${year}`
}

// The monthly reminder fires at 9:00 local time on the 1st. Decided in the plan.
export const REMINDER_HOUR = 9

// How many months ahead reminders are scheduled. Each app open and save reschedules, so this only needs to cover
// the stretch between opens.
export const REMINDER_MONTHS_AHEAD = 12

// Identifiers start with this prefix, so only the app's own reminders are cancelled and replaced.
export const REMINDER_ID_PREFIX = 'anniversary-'

export type AnniversaryReminder = {
  identifier: string
  // The moment the reminder fires: 9:00 local time on the 1st of the month.
  fireAt: Date
  // How many testimonies match in the month it fires. Fixed when scheduled, so the copy is specific to that month.
  count: number
}

// The reminders to schedule from now on. Only months with at least one match get one.
// The current month is skipped, because its 1st has already passed.
export function buildAnniversaryReminders(
  testimonies: AnniversaryRow[],
  now: Date,
): AnniversaryReminder[] {
  const reminders: AnniversaryReminder[] = []

  for (let offset = 1; offset <= REMINDER_MONTHS_AHEAD; offset += 1) {
    const fireAt = new Date(
      now.getFullYear(),
      now.getMonth() + offset,
      1,
      REMINDER_HOUR,
      0,
      0,
    )
    const count = findAnniversaryMatches(testimonies, fireAt).length

    if (count === 0) {
      continue
    }

    reminders.push({
      identifier: `${REMINDER_ID_PREFIX}${anniversaryMonthKey(fireAt)}`,
      fireAt,
      count,
    })
  }

  return reminders
}

// Generic copy only. The lock screen may show it, so it names no testimony and no text.
export function reminderBody(count: number): string {
  return count === 1
    ? 'You have 1 testimony from this month in past years.'
    : `You have ${count} testimonies from this month in past years.`
}

// Identifies the month, like "2026-12". The card reappears next month because the key changes.
export function anniversaryMonthKey(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, '0')

  return `${now.getFullYear()}-${month}`
}

// Kept in the expo-sqlite localStorage shim, like the other device preferences. Only the latest dismissed month matters,
// so one value is enough. Not synced: the card is about this device's list.
const STORAGE_KEY = 'anniversary-card-dismissed-month'

// True when the user dismissed the card during this month on this device.
export function isAnniversaryCardDismissed(now: Date): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === anniversaryMonthKey(now)
  } catch {
    // Unreadable storage counts as not dismissed, so the card can show again.
    return false
  }
}

// Brings the card back for this month, for example when a reminder is tapped.
export function clearAnniversaryCardDismissal(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Storage is unavailable. The card follows the saved state, which is already not dismissed.
  }
}

// Records "Dismiss" for this month. Saving is best effort: if it fails, the card may show again.
export function dismissAnniversaryCard(now: Date): void {
  try {
    localStorage.setItem(STORAGE_KEY, anniversaryMonthKey(now))
  } catch {
    // Storage is unavailable. The card can show again next time.
  }
}
