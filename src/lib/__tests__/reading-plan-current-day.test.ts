import { createTestDb } from '../../test-utils/testimony-test-db'
import {
  clearPlanProgress,
  getCurrentDay,
  saveResumePoint,
  setDayCompleted,
  startPlan,
  stopPlan,
} from '../reading-plan-repository'
import {
  migrateReadingPlanDatabase,
  type ReadingPlanDb,
} from '../reading-plan-schema'

const USER = 'user-1'
const PLAN = 'bible-1-year'

async function freshDb(): Promise<ReadingPlanDb> {
  const { db } = createTestDb()
  await migrateReadingPlanDatabase(db)
  return db
}

const at = (minute: number) => new Date(Date.UTC(2027, 0, 1, 12, minute))

describe('current day pointer', () => {
  it('is empty until a day is checked or unchecked', async () => {
    const db = await freshDb()
    expect(await getCurrentDay(db, { userId: USER, planId: PLAN })).toBeNull()
  })

  it('moves to the most recently checked day, even if it is out of order', async () => {
    const db = await freshDb()
    await setDayCompleted(db, {
      userId: USER,
      planId: PLAN,
      day: 3,
      completed: true,
      now: at(1),
    })
    await setDayCompleted(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      completed: true,
      now: at(2),
    })
    expect(await getCurrentDay(db, { userId: USER, planId: PLAN })).toBe(1)
  })

  it('moves to a day when it is unchecked', async () => {
    const db = await freshDb()
    await setDayCompleted(db, {
      userId: USER,
      planId: PLAN,
      day: 21,
      completed: true,
      now: at(1),
    })
    await setDayCompleted(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      completed: true,
      now: at(2),
    })
    await setDayCompleted(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      completed: false,
      now: at(3),
    })
    expect(await getCurrentDay(db, { userId: USER, planId: PLAN })).toBe(1)
  })

  it('marks the row dirty so the change syncs', async () => {
    const db = await freshDb()
    await setDayCompleted(db, {
      userId: USER,
      planId: PLAN,
      day: 4,
      completed: true,
      now: at(1),
    })
    const row = await db.getFirstAsync<{
      dirty: number
      current_at: string | null
    }>(
      'SELECT dirty, current_at FROM reading_progress WHERE user_id = ? AND day = 4',
      [USER],
    )
    expect(row?.dirty).toBe(1)
    expect(row?.current_at).toBe(at(1).toISOString())
  })

  it('is cleared when the plan starts again, and check-offs are kept', async () => {
    const db = await freshDb()
    await startPlan(db, { userId: USER, planId: PLAN, startDate: '2027-01-01' })
    await setDayCompleted(db, {
      userId: USER,
      planId: PLAN,
      day: 2,
      completed: true,
      now: at(1),
    })
    expect(await getCurrentDay(db, { userId: USER, planId: PLAN })).toBe(2)

    await startPlan(db, { userId: USER, planId: PLAN, startDate: '2027-02-01' })

    expect(await getCurrentDay(db, { userId: USER, planId: PLAN })).toBeNull()
    const row = await db.getFirstAsync<{
      completed_at: string | null
      dirty: number
    }>(
      'SELECT completed_at, dirty FROM reading_progress WHERE user_id = ? AND day = 2',
      [USER],
    )
    expect(row?.completed_at).not.toBeNull()
    expect(row?.dirty).toBe(1)
  })
})

describe('stopping the plan', () => {
  it('clears check-offs and resume points, and marks the rows dirty', async () => {
    const db = await freshDb()
    await startPlan(db, { userId: USER, planId: PLAN, startDate: '2027-01-01' })
    await setDayCompleted(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      completed: true,
      now: at(1),
    })
    await saveResumePoint(db, {
      userId: USER,
      planId: PLAN,
      day: 2,
      chapter: 4,
      verse: 9,
    })

    await stopPlan(db, { userId: USER })

    const day2 = await db.getFirstAsync<{
      resume_chapter: number | null
      resume_verse: number | null
      dirty: number
    }>(
      'SELECT resume_chapter, resume_verse, dirty FROM reading_progress WHERE user_id = ? AND day = 2',
      [USER],
    )
    expect(day2).toEqual({ resume_chapter: null, resume_verse: null, dirty: 1 })
    const day1 = await db.getFirstAsync<{
      completed_at: string | null
      dirty: number
    }>(
      'SELECT completed_at, dirty FROM reading_progress WHERE user_id = ? AND day = 1',
      [USER],
    )
    expect(day1).toEqual({ completed_at: null, dirty: 1 })
  })
})

describe('clearing progress', () => {
  it('unchecks every day of the plan and marks the rows dirty', async () => {
    const db = await freshDb()
    await setDayCompleted(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      completed: true,
      now: at(1),
    })
    await saveResumePoint(db, {
      userId: USER,
      planId: PLAN,
      day: 2,
      chapter: 3,
      verse: 4,
    })

    await clearPlanProgress(db, { userId: USER, planId: PLAN })

    expect(await getCurrentDay(db, { userId: USER, planId: PLAN })).toBeNull()
    const rows = await db.getAllAsync<{
      dirty: number
      completed_at: string | null
      resume_chapter: number | null
    }>(
      'SELECT dirty, completed_at, resume_chapter FROM reading_progress WHERE user_id = ?',
      [USER],
    )
    expect(
      rows.every(
        row =>
          row.dirty === 1 &&
          row.completed_at === null &&
          row.resume_chapter === null,
      ),
    ).toBe(true)
  })
})
