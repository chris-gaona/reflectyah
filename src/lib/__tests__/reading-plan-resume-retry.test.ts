import { createTestDb } from '../../test-utils/testimony-test-db'
import { saveResumePoint } from '../reading-plan-repository'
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

// Makes the first `failures` writes fail the way SQLite does when another write holds the file.
function failWrites(
  db: ReadingPlanDb,
  failures: number,
): { calls: () => number } {
  const original = db.runAsync.bind(db) as (
    ...args: unknown[]
  ) => Promise<unknown>
  let calls = 0
  ;(db as unknown as { runAsync: unknown }).runAsync = (...args: unknown[]) => {
    calls += 1
    if (calls <= failures) {
      return Promise.reject(new Error('Error code 5: database is locked'))
    }
    return original(...args)
  }
  return { calls: () => calls }
}

describe('saveResumePoint lock handling', () => {
  it('retries a write that hits a locked database, then saves', async () => {
    const db = await freshDb()
    const writes = failWrites(db, 2)

    await saveResumePoint(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      chapter: 3,
      verse: 5,
    })

    expect(writes.calls()).toBe(3)
    const row = await db.getFirstAsync<{
      resume_chapter: number
      resume_verse: number
    }>(
      'SELECT resume_chapter, resume_verse FROM reading_progress WHERE user_id = ? AND day = ?',
      [USER, 1],
    )
    expect(row).toEqual({ resume_chapter: 3, resume_verse: 5 })
  })

  it('gives up after the retries and rethrows the lock error', async () => {
    const db = await freshDb()
    const writes = failWrites(db, 10)

    await expect(
      saveResumePoint(db, {
        userId: USER,
        planId: PLAN,
        day: 1,
        chapter: 3,
        verse: 5,
      }),
    ).rejects.toThrow('database is locked')
    expect(writes.calls()).toBe(4)
  })

  it('does not retry errors that are not locks', async () => {
    const db = await freshDb()
    const original = db.runAsync.bind(db) as (
      ...args: unknown[]
    ) => Promise<unknown>
    let calls = 0
    ;(db as unknown as { runAsync: unknown }).runAsync = (
      ...args: unknown[]
    ) => {
      calls += 1
      if (calls === 1) {
        return Promise.reject(new Error('disk I/O error'))
      }
      return original(...args)
    }

    await expect(
      saveResumePoint(db, {
        userId: USER,
        planId: PLAN,
        day: 1,
        chapter: 3,
        verse: 5,
      }),
    ).rejects.toThrow('disk I/O error')
    expect(calls).toBe(1)
  })
})
