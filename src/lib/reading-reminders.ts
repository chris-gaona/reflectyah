import 'expo-sqlite/localStorage/install'

import * as Notifications from 'expo-notifications'
import { AndroidImportance } from 'expo-notifications'
import { Platform } from 'react-native'

import { getActivePlan, listProgress } from './reading-plan-repository'
import type { ReadingPlanDb } from './reading-plan-schema'
import { localDateString } from './reading-today'
import {
  planReadingReminders,
  shouldOfferReadingReminder,
  READING_REMINDER_DEFAULT_MINUTES,
  READING_REMINDER_ID_PREFIX,
  type ReadingReminder,
} from './reading-reminder-schedule'

// The daily reading reminder: local notifications only, scheduled on this device. Off by default.
// The setting, the time, and the last app open are kept in the expo-sqlite localStorage shim, like the other device
// preferences. They aren't synced, because the notifications are scheduled per device.
const ENABLED_KEY = 'reading-reminder-enabled'
const MINUTES_KEY = 'reading-reminder-minutes'
const LAST_OPEN_KEY = 'reading-reminder-last-open'
// Set once the plan-start offer has been shown on this device, so it never repeats.
const OFFERED_KEY = 'reading-reminder-offered'
const CHANNEL_ID = 'reading'
export const READING_ROUTE = 'reading-today'
const COPY = "Today's reading is ready."

export function getReadingReminderEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) === 'true'
  } catch {
    // Unreadable storage counts as off.
    return false
  }
}

function setReadingReminderEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(ENABLED_KEY, enabled ? 'true' : 'false')
  } catch {
    // Storage is unavailable. The setting reads as off next time.
  }
}

// Minutes after local midnight. Unset or unreadable values fall back to 8 pm.
export function getReadingReminderMinutes(): number {
  try {
    const stored = localStorage.getItem(MINUTES_KEY)

    // Nothing stored yet. Checked first, because Number(null) is 0, which would read as midnight.
    if (stored === null) {
      return READING_REMINDER_DEFAULT_MINUTES
    }

    const value = Number(stored)
    const valid = Number.isInteger(value) && value >= 0 && value < 24 * 60
    return valid ? value : READING_REMINDER_DEFAULT_MINUTES
  } catch {
    return READING_REMINDER_DEFAULT_MINUTES
  }
}

function setReadingReminderMinutes(minutes: number): void {
  try {
    localStorage.setItem(MINUTES_KEY, String(minutes))
  } catch {
    // Storage is unavailable. The default time applies next time.
  }
}

function getLastOpenDate(): string | null {
  try {
    return localStorage.getItem(LAST_OPEN_KEY)
  } catch {
    return null
  }
}

// Called when the app comes to the foreground or launches. A pause ends here, since the reminders count unread days
// only from the last open.
export function recordReadingAppOpen(now: Date = new Date()): void {
  try {
    localStorage.setItem(LAST_OPEN_KEY, localDateString(now))
  } catch {
    // Storage is unavailable. The pause simply lasts until the next open that succeeds.
  }
}

// Turns a local date and minutes after midnight into an instant. Local Date handles daylight saving changes.
function localTime(dateKey: string, minutesOfDay: number): Date {
  const [year, month, day] = dateKey.split('-').map(Number)
  return new Date(
    year,
    month - 1,
    day,
    Math.floor(minutesOfDay / 60),
    minutesOfDay % 60,
  )
}

// Runs one reschedule at a time. Two overlapping runs could cancel each other's reminders or schedule duplicates.
let queue: Promise<void> = Promise.resolve()

function enqueue(task: () => Promise<void>): Promise<void> {
  const next = queue.then(task)
  queue = next.catch(() => undefined)
  return next
}

// The signature of the schedule last written, so an unchanged schedule isn't rewritten on every sync.
let lastApplied: string | null = null

async function applySchedule(reminders: ReadingReminder[]): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync()

  for (const request of scheduled) {
    if (request.identifier.startsWith(READING_REMINDER_ID_PREFIX)) {
      await Notifications.cancelScheduledNotificationAsync(request.identifier)
    }
  }

  if (reminders.length === 0) {
    return
  }

  // Android needs the channel before a notification can use it. Other platforms ignore it.
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Reading reminders',
    importance: AndroidImportance.DEFAULT,
  })

  for (const reminder of reminders) {
    await Notifications.scheduleNotificationAsync({
      identifier: reminder.identifier,
      content: {
        title: 'ReflectYah',
        body: COPY,
        // Tells the tap handler where to go. Only the route name is stored in the payload.
        data: { route: READING_ROUTE },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: reminder.fireAt,
        channelId: CHANNEL_ID,
      },
    })
  }
}

async function cancelAllReadingReminders(): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync()

  for (const request of scheduled) {
    if (request.identifier.startsWith(READING_REMINDER_ID_PREFIX)) {
      await Notifications.cancelScheduledNotificationAsync(request.identifier)
    }
  }

  lastApplied = null
}

// Brings the scheduled reminders in line with the plan, the check-offs, and the setting. Call it on app open, after a
// sync, and after a check-off or a plan change. When the setting is off, the plan is inactive, or permission isn't
// granted, it cancels any reminders instead.
export function syncReadingReminders(
  db: ReadingPlanDb,
  { userId, now = new Date() }: { userId: string; now?: Date },
): Promise<void> {
  if (Platform.OS === 'web') {
    return Promise.resolve()
  }

  return enqueue(async () => {
    const permission = getReadingReminderEnabled()
      ? await Notifications.getPermissionsAsync()
      : null
    const active =
      permission?.granted === true ? await getActivePlan(db, { userId }) : null

    let reminders: ReadingReminder[] = []

    if (active !== null) {
      const progress = await listProgress(db, {
        userId,
        planId: active.planId,
      })
      const checkedDates = new Set(
        progress
          .filter(row => row.completedAt !== null)
          .map(row => localDateString(new Date(row.completedAt as string))),
      )

      reminders = planReadingReminders({
        now,
        enabled: true,
        plan: { startDate: active.startDate },
        minutesOfDay: getReadingReminderMinutes(),
        checkedDates,
        lastOpenDate: getLastOpenDate(),
        localTime,
      })
    }

    const signature = JSON.stringify(
      reminders.map(reminder => [
        reminder.identifier,
        reminder.fireAt.getTime(),
      ]),
    )

    if (signature === lastApplied) {
      return
    }

    await applySchedule(reminders)
    lastApplied = signature
  })
}

// Called from the settings switch. Asks for notification permission at this moment, not on first launch.
// Resolves to whether the reminders are now on. If permission is refused, the setting stays off.
export async function enableReadingReminders(
  db: ReadingPlanDb,
  userId: string,
): Promise<boolean> {
  if (Platform.OS === 'web') {
    return false
  }

  const permission = await Notifications.requestPermissionsAsync()

  if (!permission.granted) {
    setReadingReminderEnabled(false)
    return false
  }

  setReadingReminderEnabled(true)
  await syncReadingReminders(db, { userId })

  return true
}

// Turns the reminders off and cancels the ones already scheduled.
export async function disableReadingReminders(): Promise<void> {
  setReadingReminderEnabled(false)

  if (Platform.OS === 'web') {
    return
  }

  await enqueue(cancelAllReadingReminders)
}

// Saves the time of day and reschedules straight away, so the new time takes effect without waiting for a sync.
export async function setReadingReminderTime(
  db: ReadingPlanDb,
  userId: string,
  minutesOfDay: number,
): Promise<void> {
  setReadingReminderMinutes(minutesOfDay)

  if (getReadingReminderEnabled()) {
    await syncReadingReminders(db, { userId })
  }
}

// The setting can be on while the phone's notification permission for the app is off. This turns the setting off to
// match and cancels the reminders. Resolves to whether the reminders are really on.
export async function reconcileReadingReminders(): Promise<boolean> {
  if (Platform.OS === 'web' || !getReadingReminderEnabled()) {
    return false
  }

  const permission = await Notifications.getPermissionsAsync()

  if (permission.granted) {
    return true
  }

  await disableReadingReminders()

  return false
}

// Whether the plan-start offer should be shown now. Shown at most once per device. Marking it shown happens here, so
// the offer doesn't come back if the app is closed while the sheet is open.
export async function takeReadingReminderOffer(): Promise<boolean> {
  if (Platform.OS === 'web') {
    return false
  }

  const permission = await Notifications.getPermissionsAsync()
  const show = shouldOfferReadingReminder({
    reminderOn: getReadingReminderEnabled(),
    permissionBlocked: permission.status === 'denied',
    alreadyOffered: getReadingReminderOffered(),
  })

  if (show) {
    markReadingReminderOffered()
  }

  return show
}

function getReadingReminderOffered(): boolean {
  try {
    return localStorage.getItem(OFFERED_KEY) === 'true'
  } catch {
    // Unreadable storage counts as not offered, so the offer may show again.
    return false
  }
}

function markReadingReminderOffered(): void {
  try {
    localStorage.setItem(OFFERED_KEY, 'true')
  } catch {
    // Storage is unavailable. The offer may show again next time.
  }
}
