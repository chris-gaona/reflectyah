import type { Testimony } from '../testimony-types'

// The real install replaces globalThis.localStorage with the native store, which isn't in Jest.
jest.mock('expo-sqlite/localStorage/install', () => ({}))

// Only the calls the scheduling uses are mocked. Each test gets fresh mocks.
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getAllScheduledNotificationsAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  AndroidImportance: { DEFAULT: 5 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
}))

// December 2026, local time. The reminder for January 2019's testimony fires on 1 January 2027 at 9:00.
const NOW = new Date(2026, 11, 28, 10, 0, 0)
const JANUARY_2027 = 'anniversary-2027-01'

function testimony(id: string, year: number, month: number): Testimony {
  return {
    id,
    userId: 'user-1',
    title: null,
    body: id,
    occurredYear: year,
    occurredMonth: month,
    storage: 'synced',
    createdAt: '2026-01-01T12:00:00.000Z',
    updatedAt: '2026-01-01T12:00:00.000Z',
    deletedAt: null,
    dirty: false,
    hasDraft: false,
    syncError: null,
    needsReview: false,
    photo: null,
  }
}

function installMemoryStorage() {
  const store = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value)
      },
      removeItem: (key: string) => {
        store.delete(key)
      },
    },
  })
}

type NotificationsModule = typeof import('expo-notifications')
type Lib = typeof import('../anniversary-notifications')

let Notifications: jest.Mocked<NotificationsModule>
let lib: Lib

beforeEach(() => {
  // The module keeps the last schedule and a queue in memory, so each test starts from a fresh copy.
  jest.resetModules()
  installMemoryStorage()

  // Jest needs require() here, so each test gets fresh modules after resetModules.
  /* eslint-disable @typescript-eslint/no-require-imports */
  Notifications =
    require('expo-notifications') as jest.Mocked<NotificationsModule>
  lib = require('../anniversary-notifications')
  /* eslint-enable @typescript-eslint/no-require-imports */

  Notifications.getPermissionsAsync.mockResolvedValue({
    granted: true,
  } as never)
  Notifications.requestPermissionsAsync.mockResolvedValue({
    granted: true,
  } as never)
  Notifications.getAllScheduledNotificationsAsync.mockResolvedValue([])
  Notifications.cancelScheduledNotificationAsync.mockResolvedValue(undefined)
  Notifications.scheduleNotificationAsync.mockResolvedValue('id')
  Notifications.setNotificationChannelAsync.mockResolvedValue(null)
})

describe('syncAnniversaryNotifications', () => {
  it('schedules nothing while the setting is off', async () => {
    await lib.syncAnniversaryNotifications([testimony('a', 2019, 1)], NOW)

    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled()
  })

  it('schedules a reminder for a month with a match, at 9:00 on the 1st', async () => {
    await lib.enableAnniversaryNotifications([testimony('a', 2019, 1)], NOW)

    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1)
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith({
      identifier: JANUARY_2027,
      content: {
        title: 'ReflectYah',
        body: 'You have 1 testimony from this month in past years.',
        data: { route: 'anniversary' },
      },
      trigger: {
        type: 'date',
        date: new Date(2027, 0, 1, 9, 0, 0),
        channelId: 'anniversary',
      },
    })
  })

  it('does not schedule again when the schedule has not changed', async () => {
    const testimonies = [testimony('a', 2019, 1)]

    await lib.enableAnniversaryNotifications(testimonies, NOW)
    await lib.syncAnniversaryNotifications(testimonies, NOW)

    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1)
  })

  it('replaces the reminder when the count for its month changes', async () => {
    await lib.enableAnniversaryNotifications([testimony('a', 2019, 1)], NOW)
    Notifications.getAllScheduledNotificationsAsync.mockResolvedValue([
      { identifier: JANUARY_2027 } as never,
    ])

    await lib.syncAnniversaryNotifications(
      [testimony('a', 2019, 1), testimony('b', 2020, 1)],
      NOW,
    )

    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
      JANUARY_2027,
    )
    expect(Notifications.scheduleNotificationAsync).toHaveBeenLastCalledWith(
      expect.objectContaining({
        identifier: JANUARY_2027,
        content: expect.objectContaining({
          body: 'You have 2 testimonies from this month in past years.',
        }),
      }),
    )
  })

  it('cancels only the app’s own reminders, and leaves other notifications alone', async () => {
    await lib.enableAnniversaryNotifications([testimony('a', 2019, 1)], NOW)
    Notifications.getAllScheduledNotificationsAsync.mockResolvedValue([
      { identifier: 'something-else' } as never,
      { identifier: 'anniversary-2026-06' } as never,
    ])

    await lib.syncAnniversaryNotifications([], NOW)

    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
      'anniversary-2026-06',
    )
    expect(
      Notifications.cancelScheduledNotificationAsync,
    ).not.toHaveBeenCalledWith('something-else')
  })

  it('keeps the setting off and schedules nothing when permission is refused', async () => {
    Notifications.requestPermissionsAsync.mockResolvedValue({
      granted: false,
    } as never)

    const on = await lib.enableAnniversaryNotifications(
      [testimony('a', 2019, 1)],
      NOW,
    )

    expect(on).toBe(false)
    expect(lib.getAnniversaryNotificationsEnabled()).toBe(false)
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled()
  })
})

describe('disableAnniversaryNotifications', () => {
  it('turns the setting off and cancels the reminders already scheduled', async () => {
    await lib.enableAnniversaryNotifications([testimony('a', 2019, 1)], NOW)
    Notifications.getAllScheduledNotificationsAsync.mockResolvedValue([
      { identifier: JANUARY_2027 } as never,
    ])

    await lib.disableAnniversaryNotifications()

    expect(lib.getAnniversaryNotificationsEnabled()).toBe(false)
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
      JANUARY_2027,
    )
  })
})

describe('reconcileAnniversaryNotifications', () => {
  it('reports off without asking the system when the setting is off', async () => {
    expect(await lib.reconcileAnniversaryNotifications()).toBe(false)
    expect(Notifications.getPermissionsAsync).not.toHaveBeenCalled()
  })

  it('keeps the reminders on while permission is still granted', async () => {
    await lib.enableAnniversaryNotifications([testimony('a', 2019, 1)], NOW)

    expect(await lib.reconcileAnniversaryNotifications()).toBe(true)
    expect(lib.getAnniversaryNotificationsEnabled()).toBe(true)
  })

  it('turns the setting off and cancels reminders when permission was removed in phone settings', async () => {
    await lib.enableAnniversaryNotifications([testimony('a', 2019, 1)], NOW)
    Notifications.getPermissionsAsync.mockResolvedValue({
      granted: false,
    } as never)
    Notifications.getAllScheduledNotificationsAsync.mockResolvedValue([
      { identifier: JANUARY_2027 } as never,
    ])

    expect(await lib.reconcileAnniversaryNotifications()).toBe(false)
    expect(lib.getAnniversaryNotificationsEnabled()).toBe(false)
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
      JANUARY_2027,
    )
  })
})
