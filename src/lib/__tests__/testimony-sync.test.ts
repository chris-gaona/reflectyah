import { DatabaseSync } from 'node:sqlite'

import { migrateTestimonyDatabase } from '../testimony-schema'
import {
  createTestimony,
  setTestimonyStorage,
  softDeleteTestimony,
  updateTestimony,
} from '../testimony-repository'
import {
  syncTestimonies,
  type RemoteTestimonyRow,
  type RemoteTestimonyWrite,
  type TestimonyRemote,
  type TestimonyUpdateOutcome,
} from '../testimony-sync'
import type { SqlParam, TestimonyDb } from '../testimony-types'

// Same approach as testimony-repository.test.ts: real SQL on in-memory SQLite.
function createTestDb(): { db: TestimonyDb; raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:')

  const db: TestimonyDb = {
    async execAsync(sql) {
      raw.exec(sql)
    },
    async runAsync(sql, params: SqlParam[] = []) {
      const result = raw.prepare(sql).run(...params)
      return { changes: Number(result.changes) }
    },
    async getAllAsync<T>(sql: string, params: SqlParam[] = []) {
      return raw.prepare(sql).all(...params) as T[]
    },
    async getFirstAsync<T>(sql: string, params: SqlParam[] = []) {
      const row = raw.prepare(sql).get(...params)
      return (row ?? null) as T | null
    },
    async withExclusiveTransactionAsync(task) {
      raw.exec('BEGIN')

      try {
        await task(db)
        raw.exec('COMMIT')
      } catch (error) {
        raw.exec('ROLLBACK')
        throw error
      }
    },
  }

  return { db, raw }
}

// In-memory stand-in for the server. Timestamps advance on every write, like the server trigger.
class FakeRemote implements TestimonyRemote {
  rows = new Map<string, RemoteTestimonyRow>()
  storageRemoved: string[] = []
  clock = 0
  failNext = false

  private tick(): string {
    this.clock += 1
    return new Date(Date.UTC(2026, 11, 22, 10, 0, this.clock)).toISOString()
  }

  private maybeFail(): void {
    if (this.failNext) {
      this.failNext = false
      throw new Error('network down')
    }
  }

  async upsert(row: RemoteTestimonyWrite): Promise<string> {
    this.maybeFail()
    const updated = this.tick()
    const existing = this.rows.get(row.id)

    this.rows.set(row.id, {
      id: row.id,
      title: row.title,
      body: row.body,
      occurred_year: row.occurred_year,
      occurred_month: row.occurred_month,
      created_at: existing?.created_at ?? row.created_at,
      updated_at: updated,
      deleted_at: null,
    })

    return updated
  }

  async update(row: RemoteTestimonyWrite): Promise<TestimonyUpdateOutcome> {
    this.maybeFail()
    const existing = this.rows.get(row.id)

    if (existing === undefined) {
      return { status: 'missing' }
    }

    const updated = this.tick()
    this.rows.set(row.id, {
      ...existing,
      title: row.title,
      body: row.body,
      occurred_year: row.occurred_year,
      occurred_month: row.occurred_month,
      updated_at: updated,
    })

    if (existing.deleted_at !== null) {
      return { status: 'deleted' }
    }

    return { status: 'updated', updatedAt: updated }
  }

  async softDelete(id: string, deletedAt: string): Promise<void> {
    this.maybeFail()
    const existing = this.rows.get(id)

    if (existing !== undefined) {
      this.rows.set(id, {
        ...existing,
        deleted_at: deletedAt,
        updated_at: this.tick(),
      })
    }
  }

  async deleteCopy(id: string): Promise<void> {
    this.maybeFail()
    this.rows.delete(id)
  }

  async listIds(): Promise<string[]> {
    this.maybeFail()
    return [...this.rows.keys()]
  }

  async listChanged(
    since: string | null,
    limit: number,
  ): Promise<RemoteTestimonyRow[]> {
    this.maybeFail()
    return [...this.rows.values()]
      .filter(row => since === null || row.updated_at > since)
      .sort((a, b) => (a.updated_at < b.updated_at ? -1 : 1))
      .slice(0, limit)
  }

  async removeStoragePaths(paths: string[]): Promise<void> {
    this.maybeFail()
    this.storageRemoved.push(...paths)
  }

  // Simulates another device editing the server copy.
  serverEdit(id: string, body: string): void {
    const existing = this.rows.get(id)

    if (existing !== undefined) {
      this.rows.set(id, { ...existing, body, updated_at: this.tick() })
    }
  }
}

const USER = 'user-1'
const NOW = '2026-12-22T10:00:00.000Z'
const LATER = '2026-12-22T11:00:00.000Z'

function input(body: string) {
  return { title: null, body, occurredYear: null, occurredMonth: null }
}

async function localRow(db: TestimonyDb, id: string) {
  return db.getFirstAsync<{
    storage: string
    dirty: number
    body: string
    deleted_at: string | null
    server_updated_at: string | null
    server_remove_pending: number
  }>(
    `SELECT storage, dirty, body, deleted_at, server_updated_at, server_remove_pending
       FROM testimonies WHERE id = ?`,
    [id],
  )
}

describe('syncTestimonies', () => {
  let db: TestimonyDb
  let raw: DatabaseSync
  let remote: FakeRemote

  beforeEach(async () => {
    ;({ db, raw } = createTestDb())
    await migrateTestimonyDatabase(db)
    remote = new FakeRemote()
  })

  afterEach(() => {
    raw.close()
  })

  it('pushes a new synced testimony and marks it clean', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Story one'),
      storage: 'synced',
      now: NOW,
    })

    const result = await syncTestimonies(db, remote, USER)

    expect(result.pushed).toBe(1)
    expect(remote.rows.get('t1')?.body).toBe('Story one')

    const row = await localRow(db, 't1')
    expect(row?.dirty).toBe(0)
    expect(row?.server_updated_at).not.toBeNull()
  })

  it('pushes a local edit to an already-synced testimony', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('First'),
      storage: 'synced',
      now: NOW,
    })
    await syncTestimonies(db, remote, USER)

    await updateTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Second'),
      now: LATER,
    })
    await syncTestimonies(db, remote, USER)

    expect(remote.rows.get('t1')?.body).toBe('Second')
    expect((await localRow(db, 't1'))?.dirty).toBe(0)
  })

  it('pulls testimonies created on another device', async () => {
    remote.rows.set('remote-1', {
      id: 'remote-1',
      title: 'From phone',
      body: 'Written elsewhere',
      occurred_year: 2024,
      occurred_month: 3,
      created_at: NOW,
      updated_at: LATER,
      deleted_at: null,
    })

    const result = await syncTestimonies(db, remote, USER)

    expect(result.pulled).toBe(1)
    const row = await localRow(db, 'remote-1')
    expect(row?.storage).toBe('synced')
    expect(row?.dirty).toBe(0)
    expect(row?.body).toBe('Written elsewhere')
  })

  it('keeps a pending local edit instead of overwriting it with a pull', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Original'),
      storage: 'synced',
      now: NOW,
    })
    await syncTestimonies(db, remote, USER)

    // Edit locally, then the server changes too. The push goes first, so the local edit wins
    // as the newest write.
    await updateTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Local edit'),
      now: LATER,
    })
    remote.serverEdit('t1', 'Server edit')

    await syncTestimonies(db, remote, USER)

    expect(remote.rows.get('t1')?.body).toBe('Local edit')
    expect((await localRow(db, 't1'))?.body).toBe('Local edit')
  })

  it('pushes a soft delete and then removes the local row', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Gone soon'),
      storage: 'synced',
      now: NOW,
    })
    await syncTestimonies(db, remote, USER)

    await softDeleteTestimony(db, { id: 't1', userId: USER, now: LATER })
    await syncTestimonies(db, remote, USER)

    expect(remote.rows.get('t1')?.deleted_at).not.toBeNull()
    expect(await localRow(db, 't1')).toBeNull()
  })

  it('does not bring back a testimony that another device deleted', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Shared'),
      storage: 'synced',
      now: NOW,
    })
    await syncTestimonies(db, remote, USER)

    // Another device soft-deletes it, then edits it.
    remote.rows.set('t1', {
      ...remote.rows.get('t1')!,
      deleted_at: LATER,
      updated_at: LATER,
    })
    await updateTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Local edit'),
      now: LATER,
    })

    await syncTestimonies(db, remote, USER)

    // Delete wins over edit, so the local row is gone and the server copy stays deleted.
    expect(await localRow(db, 't1')).toBeNull()
    expect(remote.rows.get('t1')?.deleted_at).toBe(LATER)
  })

  it('removes the server copy when a testimony moves to device-only', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Private now'),
      storage: 'synced',
      now: NOW,
    })
    await syncTestimonies(db, remote, USER)

    await setTestimonyStorage(db, {
      id: 't1',
      userId: USER,
      storage: 'device_only',
      now: LATER,
    })
    const result = await syncTestimonies(db, remote, USER)

    expect(result.removedFromServer).toBe(1)
    expect(remote.rows.has('t1')).toBe(false)

    const row = await localRow(db, 't1')
    expect(row?.storage).toBe('device_only')
    expect(row?.dirty).toBe(0)
    expect(row?.server_remove_pending).toBe(0)
  })

  it('re-uploads a testimony moved back to synced before the removal ran', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Toggled'),
      storage: 'synced',
      now: NOW,
    })
    await syncTestimonies(db, remote, USER)

    await setTestimonyStorage(db, {
      id: 't1',
      userId: USER,
      storage: 'device_only',
      now: LATER,
    })
    await setTestimonyStorage(db, {
      id: 't1',
      userId: USER,
      storage: 'synced',
      now: LATER,
    })
    await syncTestimonies(db, remote, USER)

    expect(remote.rows.get('t1')?.body).toBe('Toggled')
    expect((await localRow(db, 't1'))?.storage).toBe('synced')
  })

  it('keeps a device-only copy when another device has made it private', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Shared then private'),
      storage: 'synced',
      now: NOW,
    })
    await syncTestimonies(db, remote, USER)

    // Another device removes the server copy (it moved to device-only).
    remote.rows.delete('t1')

    // This device edits its copy before syncing. The edit must not go back to the server.
    await updateTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Local edit'),
      now: LATER,
    })
    await syncTestimonies(db, remote, USER)

    expect(remote.rows.has('t1')).toBe(false)
    const row = await localRow(db, 't1')
    expect(row?.storage).toBe('device_only')
    expect(row?.body).toBe('Local edit')
  })

  it('demotes a synced copy to device-only when the server copy disappears', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Kept here'),
      storage: 'synced',
      now: NOW,
    })
    await syncTestimonies(db, remote, USER)

    remote.rows.delete('t1')
    await syncTestimonies(db, remote, USER)

    const row = await localRow(db, 't1')
    expect(row?.storage).toBe('device_only')
    expect(row?.body).toBe('Kept here')
  })

  it('leaves dirty rows in place when a push fails, and retries them', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Retry me'),
      storage: 'synced',
      now: NOW,
    })

    remote.failNext = true
    await expect(syncTestimonies(db, remote, USER)).rejects.toThrow(
      'network down',
    )
    expect((await localRow(db, 't1'))?.dirty).toBe(1)

    await syncTestimonies(db, remote, USER)
    expect(remote.rows.get('t1')?.body).toBe('Retry me')
    expect((await localRow(db, 't1'))?.dirty).toBe(0)
  })

  it('ignores another user’s local testimonies', async () => {
    await createTestimony(db, {
      id: 't-other',
      userId: 'user-2',
      input: input('Not mine'),
      storage: 'synced',
      now: NOW,
    })

    const result = await syncTestimonies(db, remote, USER)

    expect(result.pushed).toBe(0)
    expect(remote.rows.has('t-other')).toBe(false)
  })

  it('removes orphaned storage paths and forgets them', async () => {
    raw.exec(
      `INSERT INTO testimony_media_removals (storage_path, removed_at)
       VALUES ('user-1/t1/m1.jpg', '${NOW}')`,
    )

    await syncTestimonies(db, remote, USER)

    expect(remote.storageRemoved).toEqual(['user-1/t1/m1.jpg'])
    const left = await db.getAllAsync(
      'SELECT * FROM testimony_media_removals',
      [],
    )
    expect(left).toEqual([])
  })
})
