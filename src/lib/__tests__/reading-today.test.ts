import { isCanonPassageId } from '../../../supabase/functions/reading-passage/handler'
import { BOOK_CHAPTER_COUNTS } from '../../../supabase/functions/_shared/bible-references'
import { CANONICAL_BOOK_CODES } from '../bible-book-order'
import {
  countDaysRead,
  dayPassageIds,
  dayReference,
  dayRuns,
  localDateString,
  neighbourDay,
  PLAN_DAYS,
  scheduleDay,
} from '../reading-today'

describe('book order', () => {
  it('matches the server book table, in the same order', () => {
    expect(Object.keys(BOOK_CHAPTER_COUNTS)).toEqual(CANONICAL_BOOK_CODES)
  })
})

describe('schedule accessors', () => {
  it('has 365 days, and rejects days outside the plan', () => {
    expect(PLAN_DAYS).toBe(365)
    expect(scheduleDay(0)).toBeNull()
    expect(scheduleDay(366)).toBeNull()
    expect(scheduleDay(1.5)).toBeNull()
    expect(scheduleDay(1)?.day).toBe(1)
  })

  it('splits day 1 into two runs: Genesis 1 to 3, and Matthew 1', () => {
    expect(dayPassageIds(1)).toEqual(['GEN.1.1-GEN.3.24', 'MAT.1.1-MAT.1.25'])
    expect(dayRuns(1)).toHaveLength(2)
    expect(dayReference(1)).toBe('Genesis 1–3; Matthew 1')
  })

  it('gives every day one or two runs, each a valid passage ID the server accepts', () => {
    for (let day = 1; day <= PLAN_DAYS; day += 1) {
      const ids = dayPassageIds(day)
      expect(ids.length).toBeGreaterThanOrEqual(1)
      expect(ids.length).toBeLessThanOrEqual(2)
      for (const id of ids) {
        expect(isCanonPassageId(id)).toBe(true)
      }
    }
  })

  it('covers every unit of the day exactly once across its runs', () => {
    for (let day = 1; day <= PLAN_DAYS; day += 1) {
      const unitCount = scheduleDay(day)!.units.length
      const runUnits = dayRuns(day).flat().length
      expect(runUnits).toBe(unitCount)
    }
  })
})

describe('day helpers', () => {
  it('moves to the neighbouring day and stops at the ends of the plan', () => {
    expect(neighbourDay(1, -1)).toBeNull()
    expect(neighbourDay(1, 1)).toBe(2)
    expect(neighbourDay(PLAN_DAYS, 1)).toBeNull()
    expect(neighbourDay(PLAN_DAYS, -1)).toBe(PLAN_DAYS - 1)
  })

  it('counts only checked-off days', () => {
    expect(
      countDaysRead([
        { completedAt: '2027-01-01T00:00:00.000Z' },
        { completedAt: null },
        { completedAt: '2027-01-02T00:00:00.000Z' },
      ]),
    ).toBe(2)
    expect(countDaysRead([])).toBe(0)
  })

  it('gives the local calendar date, not the UTC date', () => {
    const evening = new Date(2027, 0, 5, 23, 30)
    expect(localDateString(evening)).toBe('2027-01-05')
  })
})
