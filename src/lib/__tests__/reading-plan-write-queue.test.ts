import { createTestDb } from '../../test-utils/testimony-test-db'
import { saveResumePoint } from '../reading-plan-repository'
import {
  migrateReadingPlanDatabase,
  type ReadingPlanDb,
} from '../reading-plan-schema'
import { queueReadingPlanWrite } from '../reading-plan-write-queue'

const USER = 'user-1'
const PLAN = 'bible-1-year'

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => undefined
  const promise = new Promise<void>(done => {
    resolve = done
  })
  return { promise, resolve }
}

function waitForQueue(): Promise<void> {
  return new Promise(done => setTimeout(done, 0))
}

async function freshDb(): Promise<ReadingPlanDb> {
  const { db } = createTestDb()
  await migrateReadingPlanDatabase(db)
  return db
}

describe('queueReadingPlanWrite', () => {
  it('runs one write at a time, in the order they were queued', async () => {
    const events: string[] = []
    const gate = deferred()

    const first = queueReadingPlanWrite(async () => {
      events.push('first start')
      await gate.promise
      events.push('first end')
    })
    const second = queueReadingPlanWrite(async () => {
      events.push('second start')
    })

    await waitForQueue()
    expect(events).toEqual(['first start'])

    gate.resolve()
    await Promise.all([first, second])
    expect(events).toEqual(['first start', 'first end', 'second start'])
  })

  it('keeps running later writes after one fails, and gives the failure to its caller', async () => {
    const failed = queueReadingPlanWrite(() =>
      Promise.reject(new Error('disk I/O error')),
    )
    const next = queueReadingPlanWrite(async () => 'saved')

    await expect(failed).rejects.toThrow('disk I/O error')
    await expect(next).resolves.toBe('saved')
  })
})

describe('saveResumePoint while another write is queued', () => {
  it('waits for the queued write, then saves', async () => {
    const db = await freshDb()
    const gate = deferred()
    const blocker = queueReadingPlanWrite(() => gate.promise)

    const saved = saveResumePoint(db, {
      userId: USER,
      planId: PLAN,
      day: 1,
      chapter: 3,
      verse: 5,
    })

    await waitForQueue()
    const before = await db.getFirstAsync<{ resume_chapter: number }>(
      'SELECT resume_chapter FROM reading_progress WHERE user_id = ? AND day = ?',
      [USER, 1],
    )
    expect(before).toBeNull()

    gate.resolve()
    await blocker
    await saved

    const after = await db.getFirstAsync<{
      resume_chapter: number
      resume_verse: number
    }>(
      'SELECT resume_chapter, resume_verse FROM reading_progress WHERE user_id = ? AND day = ?',
      [USER, 1],
    )
    expect(after).toEqual({ resume_chapter: 3, resume_verse: 5 })
  })
})
