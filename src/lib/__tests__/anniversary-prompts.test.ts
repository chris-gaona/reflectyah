import {
  anniversaryHeadline,
  anniversaryMonthKey,
  buildAnniversaryReminders,
  dismissAnniversaryCard,
  findAnniversaryMatches,
  isAnniversaryCardDismissed,
  reminderBody,
  rotatingWindow,
  yearsAgoLabel,
} from '../anniversary-prompts'
import type { Testimony } from '../testimony-types'

// The real install replaces globalThis.localStorage with the native store, which isn't in Jest.
jest.mock('expo-sqlite/localStorage/install', () => ({}))

// December 2026, local time. Months are 0-based in the Date constructor.
const NOW = new Date(2026, 11, 28, 10, 0, 0)

function testimony(
  id: string,
  occurredYear: number | null,
  occurredMonth: number | null,
  overrides: Partial<Testimony> = {},
): Testimony {
  return {
    id,
    userId: 'user-1',
    title: null,
    body: id,
    occurredYear,
    occurredMonth,
    storage: 'synced',
    createdAt: '2026-01-01T12:00:00.000Z',
    updatedAt: '2026-01-01T12:00:00.000Z',
    deletedAt: null,
    dirty: false,
    hasDraft: false,
    syncError: null,
    needsReview: false,
    photo: null,
    ...overrides,
  }
}

function ids(testimonies: Testimony[]): string[] {
  return testimonies.map(item => item.id)
}

describe('findAnniversaryMatches', () => {
  it('matches a testimony from this month in an earlier year', () => {
    const matches = findAnniversaryMatches([testimony('a', 2019, 12)], NOW)

    expect(ids(matches)).toEqual(['a'])
  })

  it('excludes a testimony from this month in the current year', () => {
    expect(
      ids(findAnniversaryMatches([testimony('a', 2026, 12)], NOW)),
    ).toEqual([])
  })

  it('excludes a testimony from a later year', () => {
    expect(
      ids(findAnniversaryMatches([testimony('a', 2027, 12)], NOW)),
    ).toEqual([])
  })

  it('excludes a testimony from a different month', () => {
    expect(
      ids(findAnniversaryMatches([testimony('a', 2019, 11)], NOW)),
    ).toEqual([])
  })

  it('excludes a year-only testimony with no month', () => {
    expect(
      ids(findAnniversaryMatches([testimony('a', 2019, null)], NOW)),
    ).toEqual([])
  })

  it('excludes a month-only testimony with no year', () => {
    expect(
      ids(findAnniversaryMatches([testimony('a', null, 12)], NOW)),
    ).toEqual([])
  })

  it('excludes an undated testimony', () => {
    expect(
      ids(findAnniversaryMatches([testimony('a', null, null)], NOW)),
    ).toEqual([])
  })

  it('excludes a deleted testimony', () => {
    const deleted = testimony('a', 2019, 12, {
      deletedAt: '2026-06-01T00:00:00.000Z',
    })

    expect(ids(findAnniversaryMatches([deleted], NOW))).toEqual([])
  })

  it('includes a device-only testimony', () => {
    const deviceOnly = testimony('a', 2019, 12, { storage: 'device_only' })

    expect(ids(findAnniversaryMatches([deviceOnly], NOW))).toEqual(['a'])
  })

  it('matches December in a year before this one', () => {
    const matches = findAnniversaryMatches(
      [testimony('dec-2019', 2019, 12), testimony('jan-2019', 2019, 1)],
      NOW,
    )

    expect(ids(matches)).toEqual(['dec-2019'])
  })

  it('orders the most recent past year first', () => {
    const matches = findAnniversaryMatches(
      [
        testimony('old', 2015, 12),
        testimony('recent', 2024, 12),
        testimony('middle', 2019, 12),
      ],
      NOW,
    )

    expect(ids(matches)).toEqual(['recent', 'middle', 'old'])
  })

  it('breaks a same-year tie with the newest written first', () => {
    const matches = findAnniversaryMatches(
      [
        testimony('earlier', 2019, 12, {
          createdAt: '2026-02-01T00:00:00.000Z',
        }),
        testimony('later', 2019, 12, { createdAt: '2026-09-01T00:00:00.000Z' }),
      ],
      NOW,
    )

    expect(ids(matches)).toEqual(['later', 'earlier'])
  })

  it('uses the device local month at a month boundary', () => {
    // Just after midnight on 1 January 2027 local time: January counts as this month, December does not.
    const newYearMorning = new Date(2027, 0, 1, 0, 30, 0)
    const matches = findAnniversaryMatches(
      [testimony('a', 2019, 1), testimony('b', 2019, 12)],
      newYearMorning,
    )

    expect(ids(matches)).toEqual(['a'])
  })

  it('returns an empty list when nothing matches', () => {
    expect(findAnniversaryMatches([], NOW)).toEqual([])
  })
})

describe('yearsAgoLabel', () => {
  it('uses the plural for more than one year', () => {
    expect(yearsAgoLabel(2019, NOW)).toBe('7 years ago')
  })

  it('uses the singular for one year', () => {
    expect(yearsAgoLabel(2025, NOW)).toBe('1 year ago')
  })
})

describe('anniversaryMonthKey', () => {
  it('pads the month so keys sort and compare by month', () => {
    expect(anniversaryMonthKey(new Date(2026, 0, 5))).toBe('2026-01')
    expect(anniversaryMonthKey(NOW)).toBe('2026-12')
  })
})

describe('anniversary card dismissal', () => {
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

  beforeEach(() => {
    installMemoryStorage()
  })

  it('is not dismissed before the user dismisses it', () => {
    expect(isAnniversaryCardDismissed(NOW)).toBe(false)
  })

  it('stays dismissed for the rest of the month', () => {
    dismissAnniversaryCard(NOW)

    expect(isAnniversaryCardDismissed(new Date(2026, 11, 31, 23, 0, 0))).toBe(
      true,
    )
  })

  it('shows again the next month', () => {
    dismissAnniversaryCard(NOW)

    expect(isAnniversaryCardDismissed(new Date(2027, 0, 1, 9, 0, 0))).toBe(
      false,
    )
  })
})

describe('buildAnniversaryReminders', () => {
  it('schedules the next month with a match at 9:00 local time on the 1st', () => {
    // Testimony from January 2019. NOW is 28 December 2026, so the next reminder is 1 January 2027.
    const reminders = buildAnniversaryReminders([testimony('a', 2019, 1)], NOW)

    expect(reminders).toHaveLength(1)
    expect(reminders[0].identifier).toBe('anniversary-2027-01')
    expect(reminders[0].count).toBe(1)
    expect(reminders[0].fireAt).toEqual(new Date(2027, 0, 1, 9, 0, 0))
  })

  it('skips the current month, whose 1st has already passed', () => {
    // The December 2019 testimony matches this December, but that 1st is past. It still matches December 2027.
    const reminders = buildAnniversaryReminders([testimony('a', 2019, 12)], NOW)

    expect(reminders.map(r => r.identifier)).not.toContain(
      'anniversary-2026-12',
    )
  })

  it('counts each month from its own matches', () => {
    const reminders = buildAnniversaryReminders(
      [
        testimony('jan-a', 2019, 1),
        testimony('jan-b', 2020, 1),
        testimony('feb', 2019, 2),
      ],
      NOW,
    )

    expect(reminders.map(r => [r.identifier, r.count])).toEqual([
      ['anniversary-2027-01', 2],
      ['anniversary-2027-02', 1],
    ])
  })

  it('never schedules a month that has no matches', () => {
    expect(buildAnniversaryReminders([], NOW)).toEqual([])
  })

  it('does not schedule a testimony from the same year as the reminder', () => {
    // A January 2027 testimony doesn't match the January 2027 reminder, which needs an earlier year.
    const reminders = buildAnniversaryReminders([testimony('a', 2027, 1)], NOW)

    expect(reminders).toEqual([])
  })

  it('reaches twelve months ahead and no further', () => {
    // A December testimony matches every later December. From December 2026, the window is the next 12 months,
    // January 2027 to December 2027. So December 2027 is in range, and the current December 2026 is skipped.
    const reminders = buildAnniversaryReminders([testimony('a', 2019, 12)], NOW)

    expect(reminders.map(r => r.identifier)).toEqual(['anniversary-2027-12'])
  })
})

describe('reminderBody', () => {
  it('uses the singular for one testimony', () => {
    expect(reminderBody(1)).toBe(
      'You have 1 testimony from this month in past years.',
    )
  })

  it('uses the plural and the count otherwise', () => {
    expect(reminderBody(3)).toBe(
      'You have 3 testimonies from this month in past years.',
    )
  })
})

describe('anniversaryHeadline', () => {
  // NOW is December 2026.
  it('gives the gap when every match is from one year', () => {
    expect(anniversaryHeadline([2024, 2024], NOW)).toBe(
      '2 years ago this month',
    )
  })

  it('gives the singular for a one-year gap', () => {
    expect(anniversaryHeadline([2025], NOW)).toBe('1 year ago this month')
  })

  it('counts the testimonies when they come from different years', () => {
    expect(anniversaryHeadline([2024, 2024, 2023], NOW)).toBe(
      '3 testimonies from this month',
    )
  })
})

describe('rotatingWindow', () => {
  const items = ['a', 'b', 'c', 'd', 'e']

  it('returns everything when there are no more items than the window', () => {
    expect(rotatingWindow(['a', 'b'], NOW, 3)).toEqual(['a', 'b'])
  })

  it('starts at the year modulo the count, and wraps around', () => {
    // 2026 % 5 = 1, so the window starts at 'b'.
    expect(rotatingWindow(items, NOW, 3)).toEqual(['b', 'c', 'd'])
    // 2027 % 5 = 2.
    expect(rotatingWindow(items, new Date(2027, 5, 1), 3)).toEqual([
      'c',
      'd',
      'e',
    ])
    // 2029 % 5 = 4, so the window wraps: 'e', 'a', 'b'.
    expect(rotatingWindow(items, new Date(2029, 5, 1), 3)).toEqual([
      'e',
      'a',
      'b',
    ])
  })

  it('shows every item over enough years', () => {
    const shown = new Set<string>()

    for (let year = 2026; year < 2026 + items.length; year += 1) {
      for (const item of rotatingWindow(items, new Date(year, 0, 1), 3)) {
        shown.add(item)
      }
    }

    expect([...shown].sort()).toEqual(items)
  })

  it('stays the same within a year', () => {
    expect(rotatingWindow(items, new Date(2026, 0, 1), 3)).toEqual(
      rotatingWindow(items, new Date(2026, 11, 28), 3),
    )
  })
})
