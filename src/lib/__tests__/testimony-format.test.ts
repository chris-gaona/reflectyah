import {
  formatOccurred,
  formatWrittenDate,
  isWaitingToSync,
  occurredYearOptions,
  storageLabel,
  storyExcerpt,
  syncStatusLabel,
} from '../testimony-format'

describe('formatOccurred', () => {
  it('formats a month and year', () => {
    expect(formatOccurred(2024, 3)).toBe('March 2024')
  })

  it('returns null unless both month and year are set', () => {
    expect(formatOccurred(2024, null)).toBeNull()
    expect(formatOccurred(null, 3)).toBeNull()
    expect(formatOccurred(null, null)).toBeNull()
  })

  it('returns null for a month outside 1 to 12', () => {
    expect(formatOccurred(2024, 13)).toBeNull()
  })
})

describe('occurredYearOptions', () => {
  it('runs newest first from the current year back to 1970', () => {
    const years = occurredYearOptions(new Date(2026, 5, 1))

    expect(years[0]).toBe(2026)
    expect(years[years.length - 1]).toBe(1970)
    expect(years).toHaveLength(2026 - 1970 + 1)
  })
})

describe('formatWrittenDate', () => {
  it('formats a short month, day, and year', () => {
    const date = new Date(2026, 11, 21, 12, 0, 0)

    expect(formatWrittenDate(date.toISOString())).toBe('Dec 21, 2026')
  })
})

describe('storageLabel', () => {
  it('uses the agreed labels', () => {
    expect(storageLabel('synced')).toBe('Saved to my account')
    expect(storageLabel('device_only')).toBe('Only on this device')
  })
})

describe('isWaitingToSync', () => {
  it('is true only for synced testimonies with pending changes', () => {
    expect(isWaitingToSync({ storage: 'synced', dirty: true })).toBe(true)
    expect(isWaitingToSync({ storage: 'synced', dirty: false })).toBe(false)
    expect(isWaitingToSync({ storage: 'device_only', dirty: true })).toBe(false)
  })
})

describe('syncStatusLabel', () => {
  it('says failed before waiting, and says nothing when the testimony is fine', () => {
    expect(
      syncStatusLabel({
        storage: 'synced',
        dirty: true,
        syncError: 'push_failed',
      }),
    ).toBe('Sync failed')
    expect(
      syncStatusLabel({ storage: 'synced', dirty: true, syncError: null }),
    ).toBe('Waiting to sync')
    expect(
      syncStatusLabel({ storage: 'synced', dirty: false, syncError: null }),
    ).toBeNull()
    expect(
      syncStatusLabel({
        storage: 'device_only',
        dirty: true,
        syncError: 'push_failed',
      }),
    ).toBeNull()
  })
})

describe('storyExcerpt', () => {
  it('keeps the first two lines', () => {
    expect(storyExcerpt('one\ntwo\nthree')).toBe('one\ntwo')
  })

  it('returns a single line unchanged', () => {
    expect(storyExcerpt('only line')).toBe('only line')
  })
})
