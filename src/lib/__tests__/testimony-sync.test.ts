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
  type RemoteTombstone,
  type TestimonyRemote,
  type TestimonyUpdateOutcome,
  type TombstoneReason,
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
// Removals write a tombstone, like the server's delete trigger.
class FakeRemote implements TestimonyRemote {
  rows = new Map<string, RemoteTestimonyRow>()
  tombstones: RemoteTombstone[] = []
  storageRemoved: string[] = []
  clock = 0
  failNext = false
  // Fails only the tombstone read, so a test can stop a run after the removal but before the cursor moves.
  failTombstones = false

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

    return { status: 'updated', updatedAt: updated }
  }

  async deleteCopy(id: string, reason: TombstoneReason): Promise<void> {
    this.maybeFail()

    if (this.rows.delete(id)) {
      this.tombstones.push({
        seq: this.tombstones.length + 1,
        testimonyId: id,
        reason,
      })
    }
  }

  async listIds(): Promise<string[]> {
    this.maybeFail()
    return [...this.rows.keys()]
  }

  async listTombstones(
    afterSeq: number,
    limit: number,
  ): Promise<RemoteTombstone[]> {
    this.maybeFail()

    if (this.failTombstones) {
      throw new Error('network down')
    }

    return this.tombstones.filter(t => t.seq > afterSeq).slice(0, limit)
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
const LONG_AGO = '2025-01-01T00:00:00.000Z'
const LATER_STILL = '2026-12-22T12:00:00.000Z'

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
    needs_review: number
  }>(
    `SELECT storage, dirty, body, deleted_at, server_updated_at, server_remove_pending, needs_review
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

  it('deletes on the server, leaves a deleted tombstone, and removes the local row', async () => {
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

    expect(remote.rows.has('t1')).toBe(false)
    expect(remote.tombstones).toEqual([
      { seq: 1, testimonyId: 't1', reason: 'deleted' },
    ])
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

    // Another device deletes it, while this device edits its copy.
    await remote.deleteCopy('t1', 'deleted')
    await updateTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Local edit'),
      now: LATER,
    })

    await syncTestimonies(db, remote, USER)

    // Delete wins over edit: the local copy goes, and nothing is written back to the server.
    expect(await localRow(db, 't1')).toBeNull()
    expect(remote.rows.has('t1')).toBe(false)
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
    expect(remote.tombstones).toEqual([
      { seq: 1, testimonyId: 't1', reason: 'device_only' },
    ])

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

    // Another device moves it to device-only, which removes the server copy and leaves a tombstone.
    await remote.deleteCopy('t1', 'device_only')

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
    expect(row?.dirty).toBe(0)
    expect(row?.body).toBe('Local edit')
  })

  it('applies a device-only tombstone once, then only new tombstones', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Kept here'),
      storage: 'synced',
      now: NOW,
    })
    await syncTestimonies(db, remote, USER)

    await remote.deleteCopy('t1', 'device_only')
    await syncTestimonies(db, remote, USER)

    expect((await localRow(db, 't1'))?.storage).toBe('device_only')
    expect(
      raw
        .prepare(`SELECT value FROM testimony_sync_state WHERE key = ?`)
        .get(`${USER}:tombstone_seq`),
    ).toEqual({ value: '1' })
  })

  it('flags a synced copy the server lost when the device was offline past the tombstone retention', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Maybe purged'),
      storage: 'synced',
      now: NOW,
    })
    await syncTestimonies(db, remote, USER, new Date(NOW))

    // The server copy is gone with no tombstone, and the last sync was over a year ago.
    remote.rows.delete('t1')
    raw.exec(
      `UPDATE testimony_sync_state SET value = '${LONG_AGO}' WHERE key = '${USER}:last_sync_at'`,
    )

    const result = await syncTestimonies(db, remote, USER, new Date(NOW))

    expect(result.needsReview).toBe(1)
    const row = await localRow(db, 't1')
    expect(row?.storage).toBe('device_only')
    expect(row?.needs_review).toBe(1)
    expect(row?.body).toBe('Maybe purged')
  })

  it('does not check every server id on a recently synced device', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Still here'),
      storage: 'synced',
      now: NOW,
    })
    await syncTestimonies(db, remote, USER, new Date(NOW))

    remote.rows.delete('t1')
    const result = await syncTestimonies(db, remote, USER, new Date(LATER))

    expect(result.needsReview).toBe(0)
    expect((await localRow(db, 't1'))?.storage).toBe('synced')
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

  it('takes a testimony back as synced when another device uploads it again', async () => {
    const other = createTestDb()
    await migrateTestimonyDatabase(other.db)

    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Moved away and back'),
      storage: 'synced',
      now: NOW,
    })
    await syncTestimonies(db, remote, USER, new Date(NOW))
    await syncTestimonies(other.db, remote, USER, new Date(NOW))

    // Device A makes it private. Device B sees the tombstone and demotes its copy.
    await setTestimonyStorage(db, {
      id: 't1',
      userId: USER,
      storage: 'device_only',
      now: LATER,
    })
    await syncTestimonies(db, remote, USER, new Date(LATER))
    await syncTestimonies(other.db, remote, USER, new Date(LATER))
    expect((await localRow(other.db, 't1'))?.storage).toBe('device_only')

    // Device A moves it back to synced. Device B must take the new upload and must not delete it.
    await setTestimonyStorage(db, {
      id: 't1',
      userId: USER,
      storage: 'synced',
      now: LATER_STILL,
    })
    await syncTestimonies(db, remote, USER, new Date(LATER_STILL))
    await syncTestimonies(other.db, remote, USER, new Date(LATER_STILL))

    expect(remote.rows.has('t1')).toBe(true)
    const row = await localRow(other.db, 't1')
    expect(row?.storage).toBe('synced')
    expect(row?.body).toBe('Moved away and back')

    other.raw.close()
  })

  it('keeps a testimony moved back to synced when its own earlier removal was not read yet', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Kept'),
      storage: 'synced',
      now: NOW,
    })
    await syncTestimonies(db, remote, USER, new Date(NOW))

    await setTestimonyStorage(db, {
      id: 't1',
      userId: USER,
      storage: 'device_only',
      now: LATER,
    })

    // The removal and its tombstone go through, but the run fails before this device reads the tombstone.
    remote.failTombstones = true
    await expect(
      syncTestimonies(db, remote, USER, new Date(LATER)),
    ).rejects.toThrow('network down')
    remote.failTombstones = false

    await setTestimonyStorage(db, {
      id: 't1',
      userId: USER,
      storage: 'synced',
      now: LATER_STILL,
    })
    await syncTestimonies(db, remote, USER, new Date(LATER_STILL))

    // The old tombstone is still unread, but the newer move back to synced wins.
    expect((await localRow(db, 't1'))?.storage).toBe('synced')
    expect(remote.rows.get('t1')?.body).toBe('Kept')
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
