import { createTestDb } from '../../test-utils/testimony-test-db'
import {
  clearReadingPlanData,
  expiryFor,
  getActivePlan,
  getSavedDay,
  getTodayDay,
  listProgress,
  listSavedDays,
  nextUncheckedDay,
  removeAllSavedDays,
  removeSavedDay,
  saveDay,
  saveResumePoint,
  setDayCompleted,
  SAVE_LIMIT,
  startPlan,
  stopPlan,
} from '../reading-plan-repository'
import {
  migrateReadingPlanDatabase,
  READING_PLAN_SCHEMA_VERSION,
  type ReadingPlanDb,
} from '../reading-plan-schema'

const USER = 'user-1'
const OTHER_USER = 'user-2'
const PLAN = 'bible-1-year'
const OTHER_PLAN = 'attributes-26-week'
const TOTAL_DAYS = 365
const DAY_MS = 24 * 60 * 60 * 1000

const T0 = new Date('2027-01-01T20:00:00.000Z')

function at(offsetMs: number): Date {
  return new Date(T0.getTime() + offsetMs)
}

async function freshDb(): Promise<ReadingPlanDb> {
  const { db } = createTestDb()
  await migrateReadingPlanDatabase(db)
  return db
}

// Saves a day with a short placeholder payload. The store doesn't read the payload, so it can be anything.
function save(
  db: ReadingPlanDb,
  day: number,
  source: 'opened' | 'chosen',
  now: Date,
  userId = USER,
) {
  return saveDay(db, {
    userId,
    planId: PLAN,
    day,
    passageId: `GEN.${day}.1-GEN.${day}.5`,
    payload: JSON.stringify({ day }),
    source,
    now,
  })
}

describe('reading plan schema', () => {
  it('builds the schema on an empty database and records the version', async () => {
    const { db, raw } = createTestDb()
    await migrateReadingPlanDatabase(db)

    const version = raw.prepare('PRAGMA user_version').get() as {
      user_version: number
    }
    expect(version.user_version).toBe(READING_PLAN_SCHEMA_VERSION)

    const tables = raw
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
      )
      .all()
      .map(row => (row as { name: string }).name)
    expect(tables).toEqual(
      expect.arrayContaining([
        'reading_plan',
        'reading_progress',
        'reading_saved_day',
      ]),
    )
  })

  it('does nothing when run again', async () => {
    const { db, raw } = createTestDb()
    await migrateReadingPlanDatabase(db)
    await migrateReadingPlanDatabase(db)

    const version = raw.prepare('PRAGMA user_version').get() as {
      user_version: number
    }
    expect(version.user_version).toBe(READING_PLAN_SCHEMA_VERSION)
  })
})

describe('queue rule', () => {
  it('returns the lowest unchecked day', () => {
    expect(nextUncheckedDay(new Set(), TOTAL_DAYS)).toBe(1)
    expect(nextUncheckedDay(new Set([1, 2, 3]), TOTAL_DAYS)).toBe(4)
  })

  it('skips out-of-order check-offs and returns the gap', () => {
    expect(nextUncheckedDay(new Set([1, 3, 4, 5]), TOTAL_DAYS)).toBe(2)
  })

  it('returns null when every day is checked off', () => {
    const all = new Set(Array.from({ length: TOTAL_DAYS }, (_, i) => i + 1))
    expect(nextUncheckedDay(all, TOTAL_DAYS)).toBeNull()
  })
})

describe('plan choice', () => {
  it('keeps one active plan per user, and switching keeps the other plan progress', async () => {
    const db = await freshDb()
    await startPlan(db, { userId: USER, planId: PLAN, startDate: '2027-01-01' })
    await setDayCompleted(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      completed: true,
      now: T0,
    })

    await startPlan(db, {
      userId: USER,
      planId: OTHER_PLAN,
      startDate: '2027-02-01',
    })

    expect(await getActivePlan(db, { userId: USER })).toEqual({
      planId: OTHER_PLAN,
      startDate: '2027-02-01',
    })
    const progress = await listProgress(db, { userId: USER, planId: PLAN })
    expect(progress.map(row => row.day)).toEqual([1])

    await startPlan(db, { userId: USER, planId: PLAN, startDate: '2027-01-01' })
    expect(await getActivePlan(db, { userId: USER })).toEqual({
      planId: PLAN,
      startDate: '2027-01-01',
    })
  })

  it('stopping clears check-offs, so a later start begins unchecked', async () => {
    const db = await freshDb()
    await startPlan(db, { userId: USER, planId: PLAN, startDate: '2027-01-01' })
    await setDayCompleted(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      completed: true,
      now: T0,
    })

    await stopPlan(db, { userId: USER })
    expect(await getActivePlan(db, { userId: USER })).toBeNull()

    await startPlan(db, { userId: USER, planId: PLAN, startDate: '2027-03-01' })
    const day1 = await db.getFirstAsync<{ completed_at: string | null }>(
      'SELECT completed_at FROM reading_progress WHERE user_id = ? AND day = 1',
      [USER],
    )
    expect(day1?.completed_at).toBeNull()
    // Day 1 is unchecked again, so it is the first day to read.
    expect(
      await getTodayDay(db, {
        userId: USER,
        planId: PLAN,
        totalDays: TOTAL_DAYS,
      }),
    ).toBe(1)
  })

  it('a plan started on a later date still begins at day 1', async () => {
    const db = await freshDb()
    await startPlan(db, { userId: USER, planId: PLAN, startDate: '2027-06-15' })
    expect(
      await getTodayDay(db, {
        userId: USER,
        planId: PLAN,
        totalDays: TOTAL_DAYS,
      }),
    ).toBe(1)
  })
})

describe('check-off, uncheck, and resume', () => {
  it('moves today to the next unchecked day as days are checked off', async () => {
    const db = await freshDb()
    await startPlan(db, { userId: USER, planId: PLAN, startDate: '2027-01-01' })

    await setDayCompleted(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      completed: true,
      now: T0,
    })
    await setDayCompleted(db, {
      userId: USER,
      planId: PLAN,
      day: 3,
      completed: true,
      now: T0,
    })
    expect(
      await getTodayDay(db, {
        userId: USER,
        planId: PLAN,
        totalDays: TOTAL_DAYS,
      }),
    ).toBe(2)
  })

  it('unchecking a day brings it back as today', async () => {
    const db = await freshDb()
    await startPlan(db, { userId: USER, planId: PLAN, startDate: '2027-01-01' })
    await setDayCompleted(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      completed: true,
      now: T0,
    })
    await setDayCompleted(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      completed: false,
      now: T0,
    })

    expect(
      await getTodayDay(db, {
        userId: USER,
        planId: PLAN,
        totalDays: TOTAL_DAYS,
      }),
    ).toBe(1)
  })

  it('unchecking a day clears its resume point', async () => {
    const db = await freshDb()
    await startPlan(db, { userId: USER, planId: PLAN, startDate: '2027-01-01' })
    await setDayCompleted(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      completed: true,
      now: T0,
    })
    await saveResumePoint(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      chapter: 2,
      verse: 5,
    })

    await setDayCompleted(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      completed: false,
      now: T0,
    })

    const row = await db.getFirstAsync<{
      resume_chapter: number | null
      resume_verse: number | null
    }>(
      'SELECT resume_chapter, resume_verse FROM reading_progress WHERE user_id = ? AND day = 1',
      [USER],
    )
    expect(row).toEqual({ resume_chapter: null, resume_verse: null })
  })

  it('a resume point does not check the day off or move the queue', async () => {
    const db = await freshDb()
    await startPlan(db, { userId: USER, planId: PLAN, startDate: '2027-01-01' })
    await saveResumePoint(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      chapter: 2,
      verse: 14,
    })

    expect(
      await getTodayDay(db, {
        userId: USER,
        planId: PLAN,
        totalDays: TOTAL_DAYS,
      }),
    ).toBe(1)
    const [row] = await listProgress(db, { userId: USER, planId: PLAN })
    expect(row).toMatchObject({
      day: 1,
      completedAt: null,
      resumeChapter: 2,
      resumeVerse: 14,
    })
  })

  it('checking the day off clears its resume point', async () => {
    const db = await freshDb()
    await startPlan(db, { userId: USER, planId: PLAN, startDate: '2027-01-01' })
    await saveResumePoint(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      chapter: 2,
      verse: 14,
    })
    await setDayCompleted(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      completed: true,
      now: T0,
    })

    const [row] = await listProgress(db, { userId: USER, planId: PLAN })
    expect(row).toMatchObject({
      completedAt: T0.toISOString(),
      resumeChapter: null,
      resumeVerse: null,
    })
  })

  it('keeps progress separate between users', async () => {
    const db = await freshDb()
    await startPlan(db, { userId: USER, planId: PLAN, startDate: '2027-01-01' })
    await startPlan(db, {
      userId: OTHER_USER,
      planId: PLAN,
      startDate: '2027-01-01',
    })
    await setDayCompleted(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      completed: true,
      now: T0,
    })

    expect(
      await getTodayDay(db, {
        userId: OTHER_USER,
        planId: PLAN,
        totalDays: TOTAL_DAYS,
      }),
    ).toBe(1)
  })
})

describe('saved days', () => {
  it('saves an opened day for 14 days', async () => {
    const db = await freshDb()
    const outcome = await save(db, 1, 'opened', T0)

    expect(outcome).toEqual({ status: 'saved', replacedDay: null })
    const saved = await getSavedDay(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      now: at(DAY_MS),
    })
    expect(saved?.expiresAt).toBe(expiryFor(T0))
    expect(saved?.expiresAt).toBe(
      new Date(T0.getTime() + 14 * DAY_MS).toISOString(),
    )
  })

  it('a saved day is gone once it expires, and frees its slot', async () => {
    const db = await freshDb()
    await save(db, 1, 'chosen', T0)

    expect(
      await getSavedDay(db, {
        userId: USER,
        planId: PLAN,
        day: 1,
        now: at(13 * DAY_MS),
      }),
    ).not.toBeNull()
    expect(
      await getSavedDay(db, {
        userId: USER,
        planId: PLAN,
        day: 1,
        now: at(14 * DAY_MS),
      }),
    ).toBeNull()
    expect(
      await listSavedDays(db, { userId: USER, now: at(14 * DAY_MS) }),
    ).toEqual([])
  })

  it('a chosen save is refused when the 14 slots are full', async () => {
    const db = await freshDb()
    for (let day = 1; day <= SAVE_LIMIT; day += 1) {
      await save(db, day, 'chosen', T0)
    }

    expect(await save(db, 15, 'chosen', T0)).toEqual({ status: 'full' })
    expect(
      await getSavedDay(db, { userId: USER, planId: PLAN, day: 15, now: T0 }),
    ).toBeNull()
  })

  it('an opened day replaces the oldest opened day when the slots are full', async () => {
    const db = await freshDb()
    for (let day = 1; day <= SAVE_LIMIT; day += 1) {
      await save(db, day, 'opened', at(day * 1000))
    }

    const outcome = await save(db, 20, 'opened', at(60_000))
    expect(outcome).toEqual({ status: 'saved', replacedDay: 1 })
    expect(
      await getSavedDay(db, {
        userId: USER,
        planId: PLAN,
        day: 1,
        now: at(60_000),
      }),
    ).toBeNull()
    expect(
      await getSavedDay(db, {
        userId: USER,
        planId: PLAN,
        day: 20,
        now: at(60_000),
      }),
    ).not.toBeNull()
  })

  it('an opened day is not saved when every slot holds a chosen save', async () => {
    const db = await freshDb()
    for (let day = 1; day <= SAVE_LIMIT; day += 1) {
      await save(db, day, 'chosen', T0)
    }

    expect(await save(db, 20, 'opened', T0)).toEqual({
      status: 'not_saved_full',
    })
    expect(
      await getSavedDay(db, { userId: USER, planId: PLAN, day: 1, now: T0 }),
    ).not.toBeNull()
  })

  it('chosen saves are never replaced automatically', async () => {
    const db = await freshDb()
    await save(db, 1, 'chosen', at(0))
    for (let day = 2; day <= SAVE_LIMIT; day += 1) {
      await save(db, day, 'opened', at(day * 1000))
    }

    await save(db, 20, 'opened', at(60_000))
    expect(
      await getSavedDay(db, {
        userId: USER,
        planId: PLAN,
        day: 1,
        now: at(60_000),
      }),
    ).not.toBeNull()
  })

  it('saving a day that is already saved changes nothing, except an opened day becoming chosen', async () => {
    const db = await freshDb()
    await save(db, 1, 'opened', T0)
    const before = await getSavedDay(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      now: T0,
    })

    expect(await save(db, 1, 'opened', at(DAY_MS))).toEqual({
      status: 'already_saved',
    })
    expect(await save(db, 1, 'chosen', at(DAY_MS))).toEqual({
      status: 'already_saved',
    })

    const after = await getSavedDay(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      now: T0,
    })
    expect(after?.source).toBe('chosen')
    expect(after?.expiresAt).toBe(before?.expiresAt)
  })

  it('the limit counts saved days across plans and users on the device', async () => {
    const db = await freshDb()
    for (let day = 1; day <= SAVE_LIMIT; day += 1) {
      await saveDay(db, {
        userId: day % 2 === 0 ? USER : OTHER_USER,
        planId: day % 3 === 0 ? OTHER_PLAN : PLAN,
        day,
        passageId: 'GEN.1.1-GEN.1.5',
        payload: '{}',
        source: 'chosen',
        now: T0,
      })
    }

    expect(await save(db, 99, 'chosen', T0)).toEqual({ status: 'full' })
  })

  it('removing a saved day frees its slot', async () => {
    const db = await freshDb()
    for (let day = 1; day <= SAVE_LIMIT; day += 1) {
      await save(db, day, 'chosen', T0)
    }

    await removeSavedDay(db, { userId: USER, planId: PLAN, day: 5 })
    expect(await save(db, 20, 'chosen', T0)).toEqual({
      status: 'saved',
      replacedDay: null,
    })
  })

  it('removing all saved days clears the list', async () => {
    const db = await freshDb()
    await save(db, 1, 'chosen', T0)
    await save(db, 2, 'opened', T0)

    await removeAllSavedDays(db, { userId: USER })
    expect(await listSavedDays(db, { userId: USER, now: T0 })).toEqual([])
  })

  it('lists saved days in order, ignoring other users', async () => {
    const db = await freshDb()
    await save(db, 3, 'chosen', T0)
    await save(db, 1, 'opened', T0)
    await save(db, 2, 'chosen', T0, OTHER_USER)

    const days = (await listSavedDays(db, { userId: USER, now: T0 })).map(
      row => row.day,
    )
    expect(days).toEqual([1, 3])
  })
})

describe('sign-out and account deletion', () => {
  it('clears plan, progress, and saved days for the user, and leaves other users alone', async () => {
    const db = await freshDb()
    await startPlan(db, { userId: USER, planId: PLAN, startDate: '2027-01-01' })
    await setDayCompleted(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      completed: true,
      now: T0,
    })
    await save(db, 1, 'chosen', T0)
    await startPlan(db, {
      userId: OTHER_USER,
      planId: PLAN,
      startDate: '2027-01-01',
    })
    await save(db, 2, 'chosen', T0, OTHER_USER)

    await clearReadingPlanData(db, { userId: USER })

    expect(await getActivePlan(db, { userId: USER })).toBeNull()
    expect(await listProgress(db, { userId: USER, planId: PLAN })).toEqual([])
    expect(await listSavedDays(db, { userId: USER, now: T0 })).toEqual([])
    expect(await getActivePlan(db, { userId: OTHER_USER })).not.toBeNull()
    expect(
      await listSavedDays(db, { userId: OTHER_USER, now: T0 }),
    ).toHaveLength(1)
  })
})
