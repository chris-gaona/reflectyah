import { createTestDb } from '../../test-utils/testimony-test-db'
import {
  NotSignedInError,
  runReadingPlanSync,
  type ProgressWrite,
  type ReadingPlanRemote,
  type RemoteChoice,
  type RemoteProgress,
} from '../reading-plan-sync'
import {
  getActivePlan,
  listProgress,
  setDayCompleted,
  startPlan,
  stopPlan,
} from '../reading-plan-repository'
import {
  migrateReadingPlanDatabase,
  type ReadingPlanDb,
} from '../reading-plan-schema'

const USER = 'user-1'
const NOW = new Date('2027-01-05T12:00:00.000Z')

// A fake server shared by two device databases. Each write gets a later timestamp.
class FakeServer {
  choice: RemoteChoice | null = null
  progress = new Map<string, RemoteProgress>()
  private clock = Date.parse('2027-01-01T00:00:00.000Z')
  failNextWrite = false
  onWriteProgress: (() => Promise<void>) | null = null
  onFetchProgress: (() => Promise<void>) | null = null
  onWriteChoice: (() => Promise<void>) | null = null

  tick(): string {
    this.clock += 1000
    return new Date(this.clock).toISOString()
  }

  remote(): ReadingPlanRemote {
    return {
      fetchChoice: async () => (this.choice ? { ...this.choice } : null),
      writeChoice: async (_userId, choice) => {
        if (this.onWriteChoice) await this.onWriteChoice()
        this.failIfRequested()
        const updatedAt = this.tick()
        this.choice = {
          planId: choice?.planId ?? null,
          startDate: choice?.startDate ?? null,
          updatedAt,
        }
        return { updatedAt }
      },
      writeProgress: async (_userId, rows: ProgressWrite[]) => {
        this.failIfRequested()
        const acks = rows.map(row => {
          const updatedAt = this.tick()
          this.progress.set(`${row.planId}|${row.day}`, { ...row, updatedAt })
          return { planId: row.planId, day: row.day, updatedAt }
        })
        if (this.onWriteProgress) await this.onWriteProgress()
        return acks
      },
      fetchProgressSince: async (_userId, since) => {
        if (this.onFetchProgress) await this.onFetchProgress()
        return [...this.progress.values()]
          .filter(
            row =>
              since === null || Date.parse(row.updatedAt) >= Date.parse(since),
          )
          .map(row => ({ ...row }))
      },
    }
  }

  private failIfRequested(): void {
    if (this.failNextWrite) {
      this.failNextWrite = false
      throw new Error('network down')
    }
  }
}

async function newDevice(): Promise<ReadingPlanDb> {
  const { db } = createTestDb()
  await migrateReadingPlanDatabase(db)
  return db
}

async function dirtyFlags(db: ReadingPlanDb, planId: string, day: number) {
  const row = await db.getFirstAsync<{ dirty: number }>(
    'SELECT dirty FROM reading_progress WHERE user_id = ? AND plan_id = ? AND day = ?',
    [USER, planId, day],
  )
  return row?.dirty
}

async function choiceDirty(db: ReadingPlanDb): Promise<string | undefined> {
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM reading_sync_state WHERE user_id = ? AND key = 'choice_dirty'",
    [USER],
  )
  return row?.value
}

describe('runReadingPlanSync', () => {
  test('is deferred when no user is signed in', async () => {
    const db = await newDevice()
    const server = new FakeServer()
    await setDayCompleted(db, {
      userId: USER,
      planId: 'one-year',
      day: 1,
      completed: true,
      now: NOW,
    })

    const result = await runReadingPlanSync(db, {
      userId: null,
      remote: server.remote(),
    })

    expect(result.status).toBe('deferred')
    expect(server.progress.size).toBe(0)
    expect(await dirtyFlags(db, 'one-year', 1)).toBe(1)
  })

  test('defers when the remote reports the user is not signed in', async () => {
    const db = await newDevice()
    const remote = new FakeServer().remote()
    remote.fetchChoice = async () => {
      throw new NotSignedInError()
    }

    const result = await runReadingPlanSync(db, { userId: USER, remote })

    expect(result.status).toBe('deferred')
  })

  test('pushes an offline check-off and marks it clean', async () => {
    const db = await newDevice()
    const server = new FakeServer()
    await setDayCompleted(db, {
      userId: USER,
      planId: 'one-year',
      day: 1,
      completed: true,
      now: NOW,
    })

    const result = await runReadingPlanSync(db, {
      userId: USER,
      remote: server.remote(),
    })

    expect(result.status).toBe('synced')
    expect(result.progressPushed).toBe(1)
    expect(server.progress.get('one-year|1')?.completedAt).toBe(
      NOW.toISOString(),
    )
    expect(await dirtyFlags(db, 'one-year', 1)).toBe(0)
  })

  test('a second sync with no changes does nothing', async () => {
    const db = await newDevice()
    const server = new FakeServer()
    await setDayCompleted(db, {
      userId: USER,
      planId: 'one-year',
      day: 1,
      completed: true,
      now: NOW,
    })
    await runReadingPlanSync(db, { userId: USER, remote: server.remote() })

    const result = await runReadingPlanSync(db, {
      userId: USER,
      remote: server.remote(),
    })

    // The pull re-reads the boundary row (see reading-plan-sync-remote.ts), but applying it
    // changes nothing: no uploads, no choice change, and the row stays clean.
    expect(result.progressPushed).toBe(0)
    expect(result.choicePulled).toBe(false)
    expect(await dirtyFlags(db, 'one-year', 1)).toBe(0)
    expect(server.progress.size).toBe(1)
  })

  test('a check-off on one device reaches the other', async () => {
    const deviceA = await newDevice()
    const deviceB = await newDevice()
    const server = new FakeServer()
    await setDayCompleted(deviceA, {
      userId: USER,
      planId: 'one-year',
      day: 1,
      completed: true,
      now: NOW,
    })
    await runReadingPlanSync(deviceA, { userId: USER, remote: server.remote() })

    const result = await runReadingPlanSync(deviceB, {
      userId: USER,
      remote: server.remote(),
    })

    expect(result.progressPulled).toBe(1)
    const progress = await listProgress(deviceB, {
      userId: USER,
      planId: 'one-year',
    })
    expect(progress.find(row => row.day === 1)?.completedAt).toBe(
      NOW.toISOString(),
    )
  })

  test('a later uncheck on another device clears the check-off', async () => {
    const deviceA = await newDevice()
    const deviceB = await newDevice()
    const server = new FakeServer()
    const remote = server.remote()
    await setDayCompleted(deviceA, {
      userId: USER,
      planId: 'one-year',
      day: 2,
      completed: true,
      now: NOW,
    })
    await runReadingPlanSync(deviceA, { userId: USER, remote })
    await runReadingPlanSync(deviceB, { userId: USER, remote })

    await setDayCompleted(deviceB, {
      userId: USER,
      planId: 'one-year',
      day: 2,
      completed: false,
      now: NOW,
    })
    await runReadingPlanSync(deviceB, { userId: USER, remote })
    await runReadingPlanSync(deviceA, { userId: USER, remote })

    const progress = await listProgress(deviceA, {
      userId: USER,
      planId: 'one-year',
    })
    expect(progress.find(row => row.day === 2)?.completedAt).toBeNull()
  })

  test('a remote change does not overwrite a row with an unsent local change', async () => {
    const device = await newDevice()
    const server = new FakeServer()
    const remote = server.remote()
    await setDayCompleted(device, {
      userId: USER,
      planId: 'one-year',
      day: 5,
      completed: true,
      now: NOW,
    })
    await runReadingPlanSync(device, { userId: USER, remote })

    // The other device unchecks day 5. This device checks it again during the pull.
    server.progress.set('one-year|5', {
      planId: 'one-year',
      day: 5,
      completedAt: null,
      resumeChapter: null,
      resumeVerse: null,
      currentAt: null,
      updatedAt: server.tick(),
    })
    server.onFetchProgress = async () => {
      await setDayCompleted(device, {
        userId: USER,
        planId: 'one-year',
        day: 5,
        completed: true,
        now: NOW,
      })
    }
    await runReadingPlanSync(device, { userId: USER, remote })

    const progress = await listProgress(device, {
      userId: USER,
      planId: 'one-year',
    })
    expect(progress.find(row => row.day === 5)?.completedAt).toBe(
      NOW.toISOString(),
    )
    expect(await dirtyFlags(device, 'one-year', 5)).toBe(1)
  })

  test('a check-off made during the upload stays dirty', async () => {
    const device = await newDevice()
    const server = new FakeServer()
    await setDayCompleted(device, {
      userId: USER,
      planId: 'one-year',
      day: 3,
      completed: true,
      now: NOW,
    })
    server.onWriteProgress = async () => {
      await setDayCompleted(device, {
        userId: USER,
        planId: 'one-year',
        day: 3,
        completed: false,
        now: NOW,
      })
    }

    await runReadingPlanSync(device, {
      userId: USER,
      remote: server.remote(),
    })

    expect(await dirtyFlags(device, 'one-year', 3)).toBe(1)
  })

  test('a failed upload leaves rows dirty and the next sync sends them', async () => {
    const device = await newDevice()
    const server = new FakeServer()
    const remote = server.remote()
    await setDayCompleted(device, {
      userId: USER,
      planId: 'one-year',
      day: 4,
      completed: true,
      now: NOW,
    })
    server.failNextWrite = true

    const failed = await runReadingPlanSync(device, { userId: USER, remote })
    expect(failed.status).toBe('partial')
    expect(await dirtyFlags(device, 'one-year', 4)).toBe(1)

    const retried = await runReadingPlanSync(device, { userId: USER, remote })
    expect(retried.status).toBe('synced')
    expect(await dirtyFlags(device, 'one-year', 4)).toBe(0)
  })

  test('starting a plan on one device makes it active on another', async () => {
    const deviceA = await newDevice()
    const deviceB = await newDevice()
    const server = new FakeServer()
    const remote = server.remote()
    await startPlan(deviceA, {
      userId: USER,
      planId: 'attributes',
      startDate: '2027-01-05',
    })
    await runReadingPlanSync(deviceA, { userId: USER, remote })

    const result = await runReadingPlanSync(deviceB, { userId: USER, remote })

    expect(result.choicePulled).toBe(true)
    expect(await getActivePlan(deviceB, { userId: USER })).toEqual({
      planId: 'attributes',
      startDate: '2027-01-05',
    })
  })

  test('switching plans elsewhere replaces the active plan but keeps progress', async () => {
    const deviceA = await newDevice()
    const deviceB = await newDevice()
    const server = new FakeServer()
    const remote = server.remote()
    await startPlan(deviceA, {
      userId: USER,
      planId: 'one-year',
      startDate: '2027-01-01',
    })
    await setDayCompleted(deviceA, {
      userId: USER,
      planId: 'one-year',
      day: 1,
      completed: true,
      now: NOW,
    })
    await runReadingPlanSync(deviceA, { userId: USER, remote })
    await runReadingPlanSync(deviceB, { userId: USER, remote })

    await startPlan(deviceB, {
      userId: USER,
      planId: 'attributes',
      startDate: '2027-02-01',
    })
    await runReadingPlanSync(deviceB, { userId: USER, remote })
    await runReadingPlanSync(deviceA, { userId: USER, remote })

    expect((await getActivePlan(deviceA, { userId: USER }))?.planId).toBe(
      'attributes',
    )
    const oneYear = await listProgress(deviceA, {
      userId: USER,
      planId: 'one-year',
    })
    expect(oneYear.find(row => row.day === 1)?.completedAt).toBe(
      NOW.toISOString(),
    )
  })

  test('stopping a plan pushes an empty choice', async () => {
    const deviceA = await newDevice()
    const deviceB = await newDevice()
    const server = new FakeServer()
    const remote = server.remote()
    await startPlan(deviceA, {
      userId: USER,
      planId: 'one-year',
      startDate: '2027-01-01',
    })
    await runReadingPlanSync(deviceA, { userId: USER, remote })
    await runReadingPlanSync(deviceB, { userId: USER, remote })

    await stopPlan(deviceB, { userId: USER })
    await runReadingPlanSync(deviceB, { userId: USER, remote })
    await runReadingPlanSync(deviceA, { userId: USER, remote })

    expect(server.choice?.planId).toBeNull()
    expect(await getActivePlan(deviceA, { userId: USER })).toBeNull()
  })

  test('a plan change made during the choice upload stays dirty', async () => {
    const device = await newDevice()
    const server = new FakeServer()
    await startPlan(device, {
      userId: USER,
      planId: 'one-year',
      startDate: '2027-01-01',
    })
    server.onWriteChoice = async () => {
      await startPlan(device, {
        userId: USER,
        planId: 'attributes',
        startDate: '2027-01-02',
      })
    }

    await runReadingPlanSync(device, { userId: USER, remote: server.remote() })

    expect(await choiceDirty(device)).toBe('1')
  })
})
