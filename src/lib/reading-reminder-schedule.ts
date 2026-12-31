import { localDateString } from './reading-today'

// The daily reading reminder, as a pure function. It decides which notifications should exist, given the clock,
// the plan, and the check-offs. The shell in reading-reminders.ts applies the result through expo-notifications.
//
// Dates are local calendar days as 'YYYY-MM-DD'. Date arithmetic on those keys is done in UTC, so the result doesn't
// depend on the device's time zone. Turning a day and a time into an instant is injected (localTime), so the caller
// decides how wall-clock time maps to an instant, including across daylight saving changes.

export const READING_REMINDER_ID_PREFIX = 'reading-reminder-'
export const READING_REMINDER_DEFAULT_MINUTES = 20 * 60
// How many days ahead to schedule. Reminders are rewritten on every app open, sync, and check-off, so a short horizon is enough.
export const READING_REMINDER_HORIZON_DAYS = 7
// Two days in a row with no check-off pause the reminders until the app is opened again.
const UNREAD_DAYS_TO_PAUSE = 2

export type ReadingReminderInput = {
  now: Date
  enabled: boolean
  // The plan that is active on this device, with its start date. Null when no plan is active.
  plan: { startDate: string } | null
  // Minutes after local midnight, 0 to 1439.
  minutesOfDay: number
  // Local dates on which at least one day of the active plan was checked off.
  checkedDates: ReadonlySet<string>
  // The local date the app was last opened. Unread days before it don't count toward a pause.
  lastOpenDate: string | null
  // Returns the instant at this local date and minutes after midnight.
  localTime: (dateKey: string, minutesOfDay: number) => Date
}

export type ReadingReminder = {
  identifier: string
  dateKey: string
  fireAt: Date
}

export function addDaysToKey(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split('-').map(Number)
  const shifted = new Date(Date.UTC(year, month - 1, day + days))
  return shifted.toISOString().slice(0, 10)
}

export function reminderIdentifier(dateKey: string): string {
  return `${READING_REMINDER_ID_PREFIX}${dateKey}`
}

export function planReadingReminders(
  input: ReadingReminderInput,
): ReadingReminder[] {
  const { now, enabled, plan, minutesOfDay, checkedDates, lastOpenDate } = input

  if (!enabled || plan === null) {
    return []
  }

  const startDate = plan.startDate
  const today = localDateString(now)

  const reminders: ReadingReminder[] = []

  for (let offset = 0; offset < READING_REMINDER_HORIZON_DAYS; offset += 1) {
    const dateKey = addDaysToKey(today, offset)

    if (dateKey < startDate || checkedDates.has(dateKey)) {
      continue
    }

    const fireAt = input.localTime(dateKey, minutesOfDay)

    if (fireAt.getTime() <= now.getTime()) {
      continue
    }

    if (isPaused(dateKey, { startDate, lastOpenDate, checkedDates })) {
      continue
    }

    reminders.push({
      identifier: reminderIdentifier(dateKey),
      dateKey,
      fireAt,
    })
  }

  return reminders
}

// Two days in a row that end without a check-off pause the reminders. The pause lasts until the app is opened again.
// So the reminder for dateKey is paused when a pair of consecutive unread days ends before dateKey and starts on or
// after the last app open. An open on or before the pair's first day means the user is still engaged, so it doesn't count.
function isPaused(
  dateKey: string,
  {
    startDate,
    lastOpenDate,
    checkedDates,
  }: {
    startDate: string
    lastOpenDate: string | null
    checkedDates: ReadonlySet<string>
  },
): boolean {
  const first =
    lastOpenDate !== null && lastOpenDate > startDate ? lastOpenDate : startDate
  // The last pair that ends before dateKey starts two days before it.
  const last = addDaysToKey(dateKey, -UNREAD_DAYS_TO_PAUSE)

  for (let start = first; start <= last; start = addDaysToKey(start, 1)) {
    if (!checkedDates.has(start) && !checkedDates.has(addDaysToKey(start, 1))) {
      return true
    }
  }

  return false
}

// Whether to offer the reminder when a plan starts. Offered once per device, and only when it's off and the phone
// hasn't blocked notifications for the app (a blocked app can't be turned on from inside the app).
export function shouldOfferReadingReminder({
  reminderOn,
  permissionBlocked,
  alreadyOffered,
}: {
  reminderOn: boolean
  permissionBlocked: boolean
  alreadyOffered: boolean
}): boolean {
  return !reminderOn && !permissionBlocked && !alreadyOffered
}
