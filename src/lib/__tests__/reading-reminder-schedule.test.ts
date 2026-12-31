import {
  addDaysToKey,
  planReadingReminders,
  shouldOfferReadingReminder,
  reminderIdentifier,
  type ReadingReminderInput,
} from '../reading-reminder-schedule'

// Local wall-clock time, as the shell builds it.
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

const EIGHT_PM = 20 * 60

// 10 January 2027, 10:00 local. The plan started on 1 January.
const NOW = new Date(2027, 0, 10, 10, 0, 0)

function input(
  overrides: Partial<ReadingReminderInput> = {},
): ReadingReminderInput {
  return {
    now: NOW,
    enabled: true,
    plan: { startDate: '2027-01-01' },
    minutesOfDay: EIGHT_PM,
    checkedDates: new Set<string>(),
    lastOpenDate: '2027-01-10',
    localTime,
    ...overrides,
  }
}

function dateKeys(reminders: { dateKey: string }[]): string[] {
  return reminders.map(reminder => reminder.dateKey)
}

describe('addDaysToKey', () => {
  it('moves across month and year ends', () => {
    expect(addDaysToKey('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDaysToKey('2027-01-01', -1)).toBe('2026-12-31')
    expect(addDaysToKey('2027-02-27', 2)).toBe('2027-03-01')
  })
})

describe('planReadingReminders', () => {
  it('schedules one reminder per unchecked day at the chosen time, within the horizon', () => {
    // Checks on the 11th, 13th and 15th keep every pair of days from going unread, so nothing pauses.
    const reminders = planReadingReminders(
      input({
        checkedDates: new Set(['2027-01-11', '2027-01-13', '2027-01-15']),
      }),
    )

    expect(dateKeys(reminders)).toEqual([
      '2027-01-10',
      '2027-01-12',
      '2027-01-14',
      '2027-01-16',
    ])
    expect(reminders[0].identifier).toBe(reminderIdentifier('2027-01-10'))
    expect(reminders[0].fireAt).toEqual(new Date(2027, 0, 10, 20, 0))
  })

  it('schedules nothing when reminders are off', () => {
    expect(planReadingReminders(input({ enabled: false }))).toEqual([])
  })

  it('schedules nothing when no plan is active', () => {
    expect(planReadingReminders(input({ plan: null }))).toEqual([])
  })

  it('skips days before the plan starts', () => {
    const reminders = planReadingReminders(
      input({
        plan: { startDate: '2027-01-12' },
        lastOpenDate: '2027-01-12',
        checkedDates: new Set(['2027-01-13', '2027-01-15']),
      }),
    )

    expect(dateKeys(reminders)).toEqual([
      '2027-01-12',
      '2027-01-14',
      '2027-01-16',
    ])
  })

  it('skips today when its time has already passed, and keeps the rest', () => {
    const reminders = planReadingReminders(
      input({ now: new Date(2027, 0, 10, 21, 0) }),
    )

    expect(dateKeys(reminders)[0]).toBe('2027-01-11')
  })

  it('cancels a day that is checked off, and keeps the others', () => {
    const reminders = planReadingReminders(
      input({ checkedDates: new Set(['2027-01-10']) }),
    )

    expect(dateKeys(reminders)).not.toContain('2027-01-10')
    expect(dateKeys(reminders)).toContain('2027-01-11')
  })

  it('uses the chosen time of day', () => {
    const reminders = planReadingReminders(
      input({ minutesOfDay: 7 * 60 + 30, now: new Date(2027, 0, 10, 6, 0) }),
    )

    expect(reminders[0].fireAt).toEqual(new Date(2027, 0, 10, 7, 30))
  })

  it('asks for the chosen wall-clock time on every day, so a daylight saving change keeps the time', () => {
    const requested: [string, number][] = []

    planReadingReminders(
      input({
        localTime: (dateKey, minutes) => {
          requested.push([dateKey, minutes])
          return localTime(dateKey, minutes)
        },
      }),
    )

    expect(requested.map(([dateKey, minutes]) => [dateKey, minutes])).toEqual(
      expect.arrayContaining([
        ['2027-01-14', EIGHT_PM],
        ['2027-01-16', EIGHT_PM],
      ]),
    )
    expect(requested.every(([, minutes]) => minutes === EIGHT_PM)).toBe(true)
  })

  describe('pausing after two unread days', () => {
    it('pauses when two days in a row end without a check-off and the app has not been opened since', () => {
      const reminders = planReadingReminders(
        input({ lastOpenDate: '2027-01-01' }),
      )

      expect(reminders).toEqual([])
    })

    it('resumes on the next app open', () => {
      const paused = planReadingReminders(input({ lastOpenDate: '2027-01-01' }))
      const resumed = planReadingReminders(
        input({ lastOpenDate: '2027-01-10' }),
      )

      expect(paused).toEqual([])
      expect(dateKeys(resumed)).toEqual(['2027-01-10', '2027-01-11'])
    })

    it('does not pause for unread days that are not in a row', () => {
      // Unread days 7 and 9 are apart, and checks on 8 and 10 separate them. Days 11 and 12 are the first pair in a row.
      const reminders = planReadingReminders(
        input({
          lastOpenDate: '2027-01-07',
          checkedDates: new Set(['2027-01-08', '2027-01-10']),
        }),
      )

      expect(dateKeys(reminders)).toEqual(['2027-01-11', '2027-01-12'])
    })

    it('a check-off breaks a run of unread days', () => {
      const reminders = planReadingReminders(
        input({
          lastOpenDate: null,
          checkedDates: new Set([
            '2027-01-02',
            '2027-01-04',
            '2027-01-06',
            '2027-01-08',
          ]),
        }),
      )

      // Every pair up to 8 January includes a checked day. Days 9 and 10 are both unread, so the 11th pauses.
      expect(dateKeys(reminders)).toEqual(['2027-01-10'])
    })
  })
})

describe('shouldOfferReadingReminder', () => {
  const base = {
    reminderOn: false,
    permissionBlocked: false,
    alreadyOffered: false,
  }

  it('offers once when the reminder is off and notifications are not blocked', () => {
    expect(shouldOfferReadingReminder(base)).toBe(true)
  })

  it('does not offer when the reminder is already on', () => {
    expect(shouldOfferReadingReminder({ ...base, reminderOn: true })).toBe(
      false,
    )
  })

  it('does not offer when the phone has blocked notifications for the app', () => {
    expect(
      shouldOfferReadingReminder({ ...base, permissionBlocked: true }),
    ).toBe(false)
  })

  it('does not offer again once it has been shown on this device', () => {
    expect(shouldOfferReadingReminder({ ...base, alreadyOffered: true })).toBe(
      false,
    )
  })
})
