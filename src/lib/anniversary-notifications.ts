import 'expo-sqlite/localStorage/install'

import * as Notifications from 'expo-notifications'
import { AndroidImportance } from 'expo-notifications'
import { Platform } from 'react-native'

import {
  buildAnniversaryReminders,
  REMINDER_ID_PREFIX,
  reminderBody,
} from './anniversary-prompts'
import type { AnniversaryRow } from './testimony-types'

// The monthly reminder: local notifications only, scheduled on this device. Off by default.
// Kept in the expo-sqlite localStorage shim, like the other device preferences. Not synced, because the
// notifications are scheduled per device.
const ENABLED_KEY = 'anniversary-notifications-enabled'
const CHANNEL_ID = 'anniversary'
export const ANNIVERSARY_ROUTE = 'anniversary'

// Everything that changes the schedule goes through here, so the rescheduling logic lives in one place.

export function getAnniversaryNotificationsEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) === 'true'
  } catch {
    // Unreadable storage counts as off.
    return false
  }
}

function setAnniversaryNotificationsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(ENABLED_KEY, enabled ? 'true' : 'false')
  } catch {
    // Storage is unavailable. The setting reads as off next time.
  }
}

// Runs one reschedule at a time. Two overlapping runs could cancel each other's reminders or schedule duplicates.
let queue: Promise<void> = Promise.resolve()

function enqueue(task: () => Promise<void>): Promise<void> {
  const next = queue.then(task)
  queue = next.catch(() => undefined)
  return next
}

// The signature of the schedule last written, so an unchanged schedule isn't rewritten on every list load.
let lastApplied: string | null = null

async function applySchedule(
  reminders: ReturnType<typeof buildAnniversaryReminders>,
): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync()

  for (const request of scheduled) {
    if (request.identifier.startsWith(REMINDER_ID_PREFIX)) {
      await Notifications.cancelScheduledNotificationAsync(request.identifier)
    }
  }

  if (reminders.length === 0) {
    return
  }

  // Android needs the channel before a notification can use it. Other platforms ignore it.
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Anniversary reminders',
    importance: AndroidImportance.DEFAULT,
  })

  for (const reminder of reminders) {
    await Notifications.scheduleNotificationAsync({
      identifier: reminder.identifier,
      content: {
        title: 'ReflectYah',
        body: reminderBody(reminder.count),
        // Tells the tap handler where to go. Only the route name, so no testimony content is stored in the payload.
        data: { route: ANNIVERSARY_ROUTE },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: reminder.fireAt,
        channelId: CHANNEL_ID,
      },
    })
  }
}

// Brings the scheduled reminders in line with the testimonies and the setting. Call it on app open, after a save, and
// after a sync. Does nothing when the setting is off or permission isn't granted (it cancels any old reminders then).
export function syncAnniversaryNotifications(
  testimonies: AnniversaryRow[],
  now: Date = new Date(),
): Promise<void> {
  if (Platform.OS === 'web') {
    return Promise.resolve()
  }

  return enqueue(async () => {
    const permission = getAnniversaryNotificationsEnabled()
      ? await Notifications.getPermissionsAsync()
      : null
    const reminders =
      permission?.granted === true
        ? buildAnniversaryReminders(testimonies, now)
        : []

    const signature = JSON.stringify(
      reminders.map(reminder => [
        reminder.identifier,
        reminder.fireAt.getTime(),
        reminder.count,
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
export async function enableAnniversaryNotifications(
  testimonies: AnniversaryRow[],
  now: Date = new Date(),
): Promise<boolean> {
  if (Platform.OS === 'web') {
    return false
  }

  const permission = await Notifications.requestPermissionsAsync()

  if (!permission.granted) {
    setAnniversaryNotificationsEnabled(false)
    return false
  }

  setAnniversaryNotificationsEnabled(true)
  await syncAnniversaryNotifications(testimonies, now)

  return true
}

// The setting can be on while the phone's notification permission for the app is off, for example after the user turns
// notifications off in phone settings. This turns the setting off to match and cancels the reminders. Resolves to whether
// the reminders are really on.
export async function reconcileAnniversaryNotifications(): Promise<boolean> {
  if (Platform.OS === 'web' || !getAnniversaryNotificationsEnabled()) {
    return false
  }

  const permission = await Notifications.getPermissionsAsync()

  if (permission.granted) {
    return true
  }

  await disableAnniversaryNotifications()

  return false
}

// Turns the reminders off and cancels the ones already scheduled.
export async function disableAnniversaryNotifications(): Promise<void> {
  setAnniversaryNotificationsEnabled(false)
  await syncAnniversaryNotifications([])
}
