import { DatabaseSync } from 'node:sqlite'

import { migrateTestimonyDatabase } from '../testimony-schema'
import {
  createTestimony,
  setTestimonyPhoto,
  setTestimonyPhotoFocus,
  setTestimonyStorage,
  softDeleteTestimony,
  updateTestimony,
} from '../testimony-repository'
import {
  MissingPhotoFileError,
  PUSH_FAILURE_LIMIT,
  syncTestimonies,
  type RemotePhotoWrite,
  type RemotePhotoRow,
  type RemoteTestimonyRow,
  type RemoteTestimonyWrite,
  type RemoteTombstone,
  type TestimonyRemote,
  type TestimonyUpdateOutcome,
  type TombstoneReason,
} from '../testimony-sync'
import {
  deletedFiles,
  fakeFiles,
  resetFakeFiles,
} from '../../test-utils/fake-expo-file-system'
import type { SqlParam, TestimonyDb } from '../testimony-types'

jest.mock('expo-file-system', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy require inside a hoisted jest.mock factory
  require('../../test-utils/fake-expo-file-system'),
)

// Where the photo files live in the fake file system: the photo folder plus the file name.
const PHOTO_DIR = 'file:///docs/testimony-media'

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
  // Fails only the next save of a testimony. failNext would hit the tombstone read first, which runs before pushes.
  failUpsertNext = false
  // Fails only the tombstone read, so a test can stop a run after the removal but before the cursor moves.
  failTombstones = false
  // Fails every delete of these testimony ids, so a test can keep one delete failing across runs.
  failDeleteFor = new Set<string>()
  // Applies the delete, then fails the reply, like a dropped connection. Clears itself after one use.
  loseDeleteReplyFor = new Set<string>()
  // Server photo rows by photo id, and the storage paths uploaded, in order.
  photoRows = new Map<
    string,
    {
      testimonyId: string
      storagePath: string
      width: number | null
      height: number | null
      blurhash: string | null
      focusX?: number
      focusY?: number
    }
  >()
  uploads: string[] = []
  // Fails the next upload only, so a test can check the retry.
  failUploadNext = false
  // Local photo files that no longer exist on the device.
  missingLocalUris = new Set<string>()
  // Photo ids downloaded, in order. Fails the next download only.
  downloads: string[] = []
  failDownloadNext = false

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
    if (this.failUpsertNext) {
      this.failUpsertNext = false
      throw new Error('network down')
    }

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

    if (this.failDeleteFor.has(id)) {
      throw new Error('network down')
    }

    // Like the server, removing a testimony removes its photo rows.
    for (const [photoId, photo] of this.photoRows) {
      if (photo.testimonyId === id) {
        this.photoRows.delete(photoId)
      }
    }

    if (this.rows.delete(id)) {
      this.tombstones.push({
        seq: this.tombstones.length + 1,
        testimonyId: id,
        reason,
      })
    }

    if (this.loseDeleteReplyFor.delete(id)) {
      throw new Error('connection dropped')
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

    for (const [photoId, photo] of this.photoRows) {
      if (paths.includes(photo.storagePath)) {
        this.photoRows.delete(photoId)
      }
    }
  }

  async uploadPhoto(storagePath: string, fileName: string): Promise<void> {
    this.maybeFail()

    if (this.failUploadNext) {
      this.failUploadNext = false
      throw new Error('network down')
    }

    // Like the adapter: a file that is no longer on the device can't be read.
    if (this.missingLocalUris.has(fileName)) {
      throw new MissingPhotoFileError(fileName)
    }

    this.uploads.push(storagePath)
  }

  async savePhoto(row: RemotePhotoWrite): Promise<void> {
    this.maybeFail()

    // Mirrors the server's unique (testimony_id, position) rule, with every photo at position 0.
    for (const [photoId, photo] of this.photoRows) {
      if (photo.testimonyId === row.testimonyId && photoId !== row.id) {
        throw new Error('duplicate key value violates unique constraint')
      }
    }

    this.photoRows.set(row.id, {
      testimonyId: row.testimonyId,
      storagePath: row.storagePath,
      width: row.width,
      height: row.height,
      blurhash: row.blurhash,
      focusX: row.focusX,
      focusY: row.focusY,
    })
  }

  async listPhotos(): Promise<RemotePhotoRow[]> {
    this.maybeFail()

    return [...this.photoRows].map(([id, photo]) => ({
      id,
      testimonyId: photo.testimonyId,
      storagePath: photo.storagePath,
      width: photo.width,
      height: photo.height,
      blurhash: photo.blurhash,
      focusX: photo.focusX ?? 0.5,
      focusY: photo.focusY ?? 0.5,
    }))
  }

  async downloadPhoto(mediaId: string): Promise<string> {
    if (this.failDownloadNext) {
      this.failDownloadNext = false
      throw new Error('download failed')
    }

    this.downloads.push(mediaId)
    return `${mediaId}.jpg`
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

async function syncErrorOf(
  db: TestimonyDb,
  id: string,
): Promise<string | null> {
  const row = await db.getFirstAsync<{ sync_error: string | null }>(
    'SELECT sync_error FROM testimonies WHERE id = ?',
    [id],
  )

  return row?.sync_error ?? null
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
    resetFakeFiles()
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

  it('keeps syncing the rest when one delete fails, and retries that delete', async () => {
    for (const id of ['t1', 't2', 't3']) {
      await createTestimony(db, {
        id,
        userId: USER,
        input: input(id),
        storage: 'synced',
        now: NOW,
      })
    }
    await syncTestimonies(db, remote, USER)

    await softDeleteTestimony(db, { id: 't1', userId: USER, now: LATER })
    await softDeleteTestimony(db, { id: 't2', userId: USER, now: LATER })
    await updateTestimony(db, {
      id: 't3',
      userId: USER,
      input: input('t3 edited'),
      now: LATER,
    })

    remote.failDeleteFor.add('t1')
    await expect(syncTestimonies(db, remote, USER)).rejects.toThrow(
      'network down',
    )

    // The failed delete stays pending. The other delete and the edit still went through.
    expect(remote.rows.has('t1')).toBe(true)
    expect((await localRow(db, 't1'))?.dirty).toBe(1)
    expect(remote.rows.has('t2')).toBe(false)
    expect(await localRow(db, 't2')).toBeNull()
    expect(remote.rows.get('t3')?.body).toBe('t3 edited')

    remote.failDeleteFor.clear()
    await syncTestimonies(db, remote, USER)

    expect(remote.rows.has('t1')).toBe(false)
    expect(await localRow(db, 't1')).toBeNull()
  })

  it('retries a delete whose reply was lost, without a second tombstone or an error', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Gone'),
      storage: 'synced',
      now: NOW,
    })
    await syncTestimonies(db, remote, USER)

    await softDeleteTestimony(db, { id: 't1', userId: USER, now: LATER })
    remote.loseDeleteReplyFor.add('t1')
    await expect(syncTestimonies(db, remote, USER)).rejects.toThrow(
      'connection dropped',
    )

    // The server already removed the row and wrote its tombstone. The same run pulls that tombstone, so the local row goes too.
    expect(remote.rows.has('t1')).toBe(false)
    expect(await localRow(db, 't1')).toBeNull()

    // A later run finds nothing left to delete and doesn't fail or add a tombstone.
    await expect(syncTestimonies(db, remote, USER)).resolves.toBeDefined()

    expect(remote.tombstones).toEqual([
      { seq: 1, testimonyId: 't1', reason: 'deleted' },
    ])
    expect(await localRow(db, 't1')).toBeNull()
  })

  it('pulls a change another device made before this device last pushed', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('First'),
      storage: 'synced',
      now: NOW,
    })
    await syncTestimonies(db, remote, USER)

    // Another device saves t2 first. This device hasn't pulled it yet.
    await remote.upsert({
      id: 't2',
      title: null,
      body: 'From the other device',
      occurred_year: null,
      occurred_month: null,
      created_at: NOW,
    })

    // This device then creates t3 and syncs. Its push is newer than t2, so the pull must still get t2.
    await createTestimony(db, {
      id: 't3',
      userId: USER,
      input: input('Pushed here'),
      storage: 'synced',
      now: LATER,
    })
    await syncTestimonies(db, remote, USER)

    expect(await localRow(db, 't2')).toMatchObject({
      body: 'From the other device',
      storage: 'synced',
    })
  })

  it('pulls a row that committed late, with an updated_at older than this device’s cursor', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('First'),
      storage: 'synced',
      now: NOW,
    })
    await syncTestimonies(db, remote, USER)

    // The server sets updated_at to the start of the transaction. This write started a minute before this
    // device's cursor, but committed after it, so the pull has to look back a little to find it.
    remote.rows.set('t2', {
      id: 't2',
      title: null,
      body: 'Committed late',
      occurred_year: null,
      occurred_month: null,
      created_at: NOW,
      updated_at: '2026-12-22T09:59:00.000Z',
    })

    await syncTestimonies(db, remote, USER)

    expect(await localRow(db, 't2')).toMatchObject({
      body: 'Committed late',
      storage: 'synced',
    })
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

  it('flags a testimony as push failed after repeated failed runs, and keeps it dirty', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Keeps failing'),
      storage: 'synced',
      now: NOW,
    })

    for (let run = 1; run < PUSH_FAILURE_LIMIT; run++) {
      remote.failUpsertNext = true
      await expect(syncTestimonies(db, remote, USER)).rejects.toThrow(
        'network down',
      )
      expect(await syncErrorOf(db, 't1')).toBeNull()
    }

    remote.failUpsertNext = true
    await expect(syncTestimonies(db, remote, USER)).rejects.toThrow(
      'network down',
    )

    expect(await syncErrorOf(db, 't1')).toBe('push_failed')
    expect((await localRow(db, 't1'))?.dirty).toBe(1)
  })

  it('clears the push failure once a save goes through', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Eventually saves'),
      storage: 'synced',
      now: NOW,
    })

    for (let run = 0; run < PUSH_FAILURE_LIMIT; run++) {
      remote.failUpsertNext = true
      await expect(syncTestimonies(db, remote, USER)).rejects.toThrow()
    }
    expect(await syncErrorOf(db, 't1')).toBe('push_failed')

    await syncTestimonies(db, remote, USER)

    expect(await syncErrorOf(db, 't1')).toBeNull()
    expect(
      (
        await db.getFirstAsync<{ push_failures: number }>(
          'SELECT push_failures FROM testimonies WHERE id = ?',
          ['t1'],
        )
      )?.push_failures,
    ).toBe(0)
  })

  it('keeps syncing other testimonies when one save fails', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('First'),
      storage: 'synced',
      now: NOW,
    })
    await createTestimony(db, {
      id: 't2',
      userId: USER,
      input: input('Second'),
      storage: 'synced',
      now: NOW,
    })

    remote.failUpsertNext = true
    await expect(syncTestimonies(db, remote, USER)).rejects.toThrow(
      'network down',
    )

    expect(remote.rows.size).toBe(1)
  })

  it('flags a testimony whose photo keeps failing to upload, and clears the flag after it uploads', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Photo keeps failing'),
      storage: 'synced',
      now: NOW,
      photo: {
        mediaId: 'm1',
        localUri: 'file:///docs/m1.jpg',
        width: 800,
        height: 600,
        blurhash: null,
      },
    })

    // The first run saves the testimony, then every photo attempt fails.
    for (let run = 0; run < PUSH_FAILURE_LIMIT; run++) {
      remote.failUploadNext = true
      await expect(syncTestimonies(db, remote, USER)).rejects.toThrow(
        'network down',
      )
    }
    expect(await syncErrorOf(db, 't1')).toBe('push_failed')

    await syncTestimonies(db, remote, USER)

    expect(await syncErrorOf(db, 't1')).toBeNull()
    expect(remote.photoRows.size).toBe(1)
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

  it('uploads a photo for a synced testimony once the testimony is on the server', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('With photo'),
      storage: 'synced',
      now: NOW,
      photo: {
        mediaId: 'm1',
        localUri: 'file:///docs/m1.jpg',
        width: 800,
        height: 600,
        blurhash: null,
      },
    })

    const result = await syncTestimonies(db, remote, USER)

    expect(result.photosUploaded).toBe(1)
    expect(remote.uploads).toEqual(['user-1/t1/m1.jpg'])
    expect(remote.photoRows.get('m1')).toEqual({
      testimonyId: 't1',
      storagePath: 'user-1/t1/m1.jpg',
      width: 800,
      height: 600,
      blurhash: null,
      focusX: 0.5,
      focusY: 0.5,
    })

    const media = await db.getFirstAsync<{
      storage_path: string
      dirty: number
    }>('SELECT storage_path, dirty FROM testimony_media WHERE id = ?', ['m1'])
    expect(media).toEqual({ storage_path: 'user-1/t1/m1.jpg', dirty: 0 })
  })

  it('never uploads a photo for a device-only testimony', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Private'),
      storage: 'device_only',
      now: NOW,
      photo: {
        mediaId: 'm1',
        localUri: 'file:///docs/m1.jpg',
        width: 800,
        height: 600,
        blurhash: null,
      },
    })

    const result = await syncTestimonies(db, remote, USER)

    expect(result.photosUploaded).toBe(0)
    expect(remote.uploads).toEqual([])
    expect(remote.photoRows.size).toBe(0)
  })

  it('retries a failed photo upload and does not duplicate the photo', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Retry'),
      storage: 'synced',
      now: NOW,
      photo: {
        mediaId: 'm1',
        localUri: 'file:///docs/m1.jpg',
        width: 800,
        height: 600,
        blurhash: null,
      },
    })

    remote.failUploadNext = true
    await expect(syncTestimonies(db, remote, USER)).rejects.toThrow(
      'network down',
    )

    const result = await syncTestimonies(db, remote, USER)

    expect(result.photosUploaded).toBe(1)
    expect(remote.uploads).toEqual(['user-1/t1/m1.jpg'])
    expect(remote.photoRows.size).toBe(1)
  })

  it('replaces an uploaded photo, removing the old server row before the new one is saved', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Replace'),
      storage: 'synced',
      now: NOW,
      photo: {
        mediaId: 'm1',
        localUri: 'file:///docs/m1.jpg',
        width: 800,
        height: 600,
        blurhash: null,
      },
    })
    await syncTestimonies(db, remote, USER)

    await setTestimonyPhoto(db, {
      testimonyId: 't1',
      userId: USER,
      mediaId: 'm2',
      localUri: 'file:///docs/m2.jpg',
      width: 400,
      height: 300,
      blurhash: null,
      now: LATER,
    })
    const result = await syncTestimonies(db, remote, USER)

    expect(result.photosUploaded).toBe(1)
    expect(remote.storageRemoved).toEqual(['user-1/t1/m1.jpg'])
    expect([...remote.photoRows.keys()]).toEqual(['m2'])
    expect(remote.uploads).toEqual(['user-1/t1/m1.jpg', 'user-1/t1/m2.jpg'])
  })

  it('uploads the photo again after the testimony goes device-only and back to synced', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Round trip'),
      storage: 'synced',
      now: NOW,
      photo: {
        mediaId: 'm1',
        localUri: 'file:///docs/m1.jpg',
        width: 800,
        height: 600,
        blurhash: null,
      },
    })
    await syncTestimonies(db, remote, USER)

    await setTestimonyStorage(db, {
      id: 't1',
      userId: USER,
      storage: 'device_only',
      now: LATER,
    })
    await syncTestimonies(db, remote, USER)
    expect(remote.photoRows.size).toBe(0)

    await setTestimonyStorage(db, {
      id: 't1',
      userId: USER,
      storage: 'synced',
      now: LATER_STILL,
    })
    const result = await syncTestimonies(db, remote, USER)

    expect(result.photosUploaded).toBe(1)
    expect(remote.uploads).toEqual(['user-1/t1/m1.jpg', 'user-1/t1/m1.jpg'])
    expect(remote.photoRows.get('m1')?.storagePath).toBe('user-1/t1/m1.jpg')
  })

  it('downloads a photo that another device uploaded to a synced testimony', async () => {
    remote.rows.set('t1', {
      id: 't1',
      title: null,
      body: 'From another device',
      occurred_year: null,
      occurred_month: null,
      created_at: NOW,
      updated_at: LATER,
    })
    remote.photoRows.set('m9', {
      testimonyId: 't1',
      storagePath: 'user-1/t1/m9.jpg',
      width: 640,
      height: 480,
      blurhash: null,
    })

    const result = await syncTestimonies(db, remote, USER)

    expect(result.photosDownloaded).toBe(1)
    expect(remote.downloads).toEqual(['m9'])

    const media = await db.getFirstAsync(
      'SELECT local_file_name, storage_path, width, height FROM testimony_media WHERE id = ?',
      ['m9'],
    )
    expect(media).toEqual({
      local_file_name: 'm9.jpg',
      storage_path: 'user-1/t1/m9.jpg',
      width: 640,
      height: 480,
    })
  })

  it('replaces a local photo that another device replaced', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Replaced elsewhere'),
      storage: 'synced',
      now: NOW,
      photo: {
        mediaId: 'm1',
        localUri: 'file:///docs/m1.jpg',
        width: 800,
        height: 600,
        blurhash: null,
      },
    })
    await syncTestimonies(db, remote, USER)

    remote.photoRows.delete('m1')
    remote.photoRows.set('m2', {
      testimonyId: 't1',
      storagePath: 'user-1/t1/m2.jpg',
      width: null,
      height: null,
      blurhash: null,
    })
    await syncTestimonies(db, remote, USER)

    const media = await db.getAllAsync('SELECT id FROM testimony_media', [])
    expect(media).toEqual([{ id: 'm2' }])
    expect(remote.downloads).toEqual(['m2'])
  })

  it('keeps the testimony when a photo download fails, and downloads it on the next run', async () => {
    remote.rows.set('t1', {
      id: 't1',
      title: null,
      body: 'Download later',
      occurred_year: null,
      occurred_month: null,
      created_at: NOW,
      updated_at: LATER,
    })
    remote.photoRows.set('m9', {
      testimonyId: 't1',
      storagePath: 'user-1/t1/m9.jpg',
      width: null,
      height: null,
      blurhash: null,
    })
    remote.failDownloadNext = true

    const first = await syncTestimonies(db, remote, USER)

    expect(first.photosDownloaded).toBe(0)
    expect((await localRow(db, 't1'))?.body).toBe('Download later')
    expect(await syncErrorOf(db, 't1')).toBe('photo_download_failed')

    const second = await syncTestimonies(db, remote, USER)

    expect(second.photosDownloaded).toBe(1)
    expect(remote.downloads).toEqual(['m9'])
    expect(await syncErrorOf(db, 't1')).toBeNull()
  })

  it('deletes the local file of a photo that another device replaced', async () => {
    fakeFiles.add(`${PHOTO_DIR}/m1.jpg`)
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Replaced elsewhere'),
      storage: 'synced',
      now: NOW,
      photo: {
        mediaId: 'm1',
        localUri: 'file:///docs/m1.jpg',
        width: 800,
        height: 600,
        blurhash: null,
      },
    })
    await syncTestimonies(db, remote, USER)

    remote.photoRows.delete('m1')
    remote.photoRows.set('m2', {
      testimonyId: 't1',
      storagePath: 'user-1/t1/m2.jpg',
      width: null,
      height: null,
      blurhash: null,
    })
    await syncTestimonies(db, remote, USER)

    expect(deletedFiles).toEqual([`${PHOTO_DIR}/m1.jpg`])
  })

  it('deletes the local file of a photo that another device removed', async () => {
    fakeFiles.add(`${PHOTO_DIR}/m1.jpg`)
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Photo removed elsewhere'),
      storage: 'synced',
      now: NOW,
      photo: {
        mediaId: 'm1',
        localUri: 'file:///docs/m1.jpg',
        width: 800,
        height: 600,
        blurhash: null,
      },
    })
    await syncTestimonies(db, remote, USER)

    remote.photoRows.delete('m1')
    await syncTestimonies(db, remote, USER)

    const media = await db.getAllAsync('SELECT id FROM testimony_media', [])
    expect(media).toEqual([])
    expect(deletedFiles).toEqual([`${PHOTO_DIR}/m1.jpg`])
  })

  it('deletes the local photo file when another device deletes the testimony', async () => {
    fakeFiles.add(`${PHOTO_DIR}/m1.jpg`)
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Deleted elsewhere'),
      storage: 'synced',
      now: NOW,
      photo: {
        mediaId: 'm1',
        localUri: 'file:///docs/m1.jpg',
        width: 800,
        height: 600,
        blurhash: null,
      },
    })
    await syncTestimonies(db, remote, USER)

    await remote.deleteCopy('t1', 'deleted')
    await syncTestimonies(db, remote, USER)

    expect(await localRow(db, 't1')).toBeNull()
    expect(deletedFiles).toEqual([`${PHOTO_DIR}/m1.jpg`])
  })

  it('sends a moved list crop for an uploaded photo, without uploading the file again', async () => {
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Crop'),
      storage: 'synced',
      now: NOW,
      photo: {
        mediaId: 'm1',
        localUri: 'file:///docs/m1.jpg',
        width: 800,
        height: 600,
        blurhash: null,
      },
    })
    await syncTestimonies(db, remote, USER)

    await setTestimonyPhotoFocus(db, {
      testimonyId: 't1',
      userId: USER,
      focusX: 0.2,
      focusY: 0.9,
    })
    const result = await syncTestimonies(db, remote, USER)

    expect(result.photosUploaded).toBe(0)
    expect(remote.uploads).toEqual(['user-1/t1/m1.jpg'])
    expect(remote.photoRows.get('m1')).toMatchObject({
      focusX: 0.2,
      focusY: 0.9,
    })
    expect(
      await db.getFirstAsync(
        'SELECT focus_dirty FROM testimony_media WHERE id = ?',
        ['m1'],
      ),
    ).toEqual({ focus_dirty: 0 })
  })

  it('takes the list crop another device set on a photo this device already has', async () => {
    remote.rows.set('t1', {
      id: 't1',
      title: null,
      body: 'Shared',
      occurred_year: null,
      occurred_month: null,
      created_at: NOW,
      updated_at: LATER,
    })
    remote.photoRows.set('m9', {
      testimonyId: 't1',
      storagePath: 'user-1/t1/m9.jpg',
      width: 640,
      height: 480,
      blurhash: null,
      focusX: 0.3,
      focusY: 0.7,
    })
    await syncTestimonies(db, remote, USER)

    remote.photoRows.set('m9', {
      ...remote.photoRows.get('m9')!,
      focusX: 0.1,
      focusY: 0.2,
    })
    await syncTestimonies(db, remote, USER)

    expect(
      await db.getFirstAsync(
        'SELECT focus_x, focus_y FROM testimony_media WHERE id = ?',
        ['m9'],
      ),
    ).toEqual({ focus_x: 0.1, focus_y: 0.2 })
  })

  it('downloads a photo with the list crop the server has for it', async () => {
    remote.rows.set('t1', {
      id: 't1',
      title: null,
      body: 'Cropped elsewhere',
      occurred_year: null,
      occurred_month: null,
      created_at: NOW,
      updated_at: LATER,
    })
    remote.photoRows.set('m8', {
      testimonyId: 't1',
      storagePath: 'user-1/t1/m8.jpg',
      width: 640,
      height: 480,
      blurhash: null,
      focusX: 0.25,
      focusY: 0.75,
    })

    await syncTestimonies(db, remote, USER)

    expect(
      await db.getFirstAsync(
        'SELECT focus_x, focus_y FROM testimony_media WHERE id = ?',
        ['m8'],
      ),
    ).toEqual({ focus_x: 0.25, focus_y: 0.75 })
  })

  it('skips a photo whose file is missing, flags the testimony, and keeps syncing the rest', async () => {
    remote.missingLocalUris.add('gone.jpg')
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Photo lost'),
      storage: 'synced',
      now: NOW,
      photo: {
        mediaId: 'm1',
        localUri: 'file:///docs/gone.jpg',
        width: null,
        height: null,
        blurhash: null,
      },
    })
    await createTestimony(db, {
      id: 't2',
      userId: USER,
      input: input('Still syncs'),
      storage: 'synced',
      now: NOW,
    })

    const result = await syncTestimonies(db, remote, USER)

    expect(result.photosSkipped).toBe(1)
    expect(result.photosUploaded).toBe(0)
    expect(remote.rows.get('t1')?.body).toBe('Photo lost')
    expect(remote.rows.get('t2')?.body).toBe('Still syncs')
    expect(remote.photoRows.size).toBe(0)
    expect(await db.getAllAsync('SELECT id FROM testimony_media', [])).toEqual(
      [],
    )

    const flagged = await db.getFirstAsync<{
      sync_error: string | null
      dirty: number
    }>('SELECT sync_error, dirty FROM testimonies WHERE id = ?', ['t1'])
    expect(flagged).toEqual({ sync_error: 'photo_missing', dirty: 0 })

    // The flag stays until the user adds a photo, and the next run has nothing left to skip.
    const again = await syncTestimonies(db, remote, USER)

    expect(again.photosSkipped).toBe(0)
    expect(
      (
        await db.getFirstAsync<{ sync_error: string | null }>(
          'SELECT sync_error FROM testimonies WHERE id = ?',
          ['t1'],
        )
      )?.sync_error,
    ).toBe('photo_missing')
  })

  it('carries the blurhash to the server and to another device', async () => {
    const hash = 'LKO2?U%2Tw=w'
    await createTestimony(db, {
      id: 't1',
      userId: USER,
      input: input('Hashed'),
      storage: 'synced',
      now: NOW,
      photo: {
        mediaId: 'm1',
        localUri: 'file:///docs/m1.jpg',
        width: 800,
        height: 600,
        blurhash: hash,
      },
    })
    await syncTestimonies(db, remote, USER)

    expect(remote.photoRows.get('m1')?.blurhash).toBe(hash)

    // Another device reads the same server copy and keeps the hash for its placeholder.
    const other = createTestDb()
    await migrateTestimonyDatabase(other.db)
    await syncTestimonies(other.db, remote, USER)

    const media = await other.db.getFirstAsync<{ blurhash: string | null }>(
      'SELECT blurhash FROM testimony_media WHERE id = ?',
      ['m1'],
    )
    expect(media).toEqual({ blurhash: hash })
    other.raw.close()
  })
})

// Wraps the fake so the call number `failAt` fails. 'before' means the request never reached the server.
// 'after' means the server applied it, but the reply was lost. Counts every remote call.
function flakyRemote(
  inner: FakeRemote,
  failAt: number | null,
  mode: 'before' | 'after',
): { remote: TestimonyRemote; calls: () => number } {
  let calls = 0

  const remote = new Proxy(inner, {
    get(target, prop) {
      const value: unknown = Reflect.get(target, prop)

      if (typeof value !== 'function') {
        return value
      }

      return async (...args: unknown[]) => {
        calls += 1
        const hit = calls === failAt

        if (hit && mode === 'before') {
          throw new Error('network down')
        }

        const result: unknown = await (
          value as (...fnArgs: unknown[]) => unknown
        ).apply(target, args)

        if (hit && mode === 'after') {
          throw new Error('network down')
        }

        return result
      }
    },
  })

  return { remote: remote as TestimonyRemote, calls: () => calls }
}

// A device and server with a mix of work pending: an edit, a delete, a create with a photo,
// a move to device-only, and changes from another device. Built with no faults.
async function syncedScenario(): Promise<{
  db: TestimonyDb
  raw: DatabaseSync
  remote: FakeRemote
}> {
  const { db, raw } = createTestDb()
  await migrateTestimonyDatabase(db)
  resetFakeFiles()
  const remote = new FakeRemote()

  for (const id of ['t1', 't2', 't4', 't5']) {
    await createTestimony(db, {
      id,
      userId: USER,
      input: input(id),
      storage: 'synced',
      now: NOW,
    })
  }
  await syncTestimonies(db, remote, USER)

  await updateTestimony(db, {
    id: 't1',
    userId: USER,
    input: input('t1 edited'),
    now: LATER,
  })
  await softDeleteTestimony(db, { id: 't2', userId: USER, now: LATER })
  await setTestimonyStorage(db, {
    id: 't4',
    userId: USER,
    storage: 'device_only',
    now: LATER,
  })
  await createTestimony(db, {
    id: 't3',
    userId: USER,
    input: input('t3'),
    storage: 'synced',
    now: LATER,
    photo: {
      mediaId: 'm3',
      localUri: 'file:///docs/m3.jpg',
      width: 800,
      height: 600,
      blurhash: null,
    },
  })

  remote.serverEdit('t5', 'from other device')
  await remote.upsert({
    id: 't6',
    title: null,
    body: 'from phone',
    occurred_year: null,
    occurred_month: null,
    created_at: NOW,
  })

  return { db, raw, remote }
}

// What a converged device and server must look like. Returns a description of each problem found.
async function convergenceProblems(
  db: TestimonyDb,
  remote: FakeRemote,
): Promise<string[]> {
  const problems: string[] = []

  const counts: [string, string][] = [
    [
      'testimonies still dirty',
      'SELECT COUNT(*) AS n FROM testimonies WHERE dirty = 1',
    ],
    [
      'photos still dirty',
      'SELECT COUNT(*) AS n FROM testimony_media WHERE dirty = 1',
    ],
    [
      'pending deletes left',
      'SELECT COUNT(*) AS n FROM testimonies WHERE deleted_at IS NOT NULL',
    ],
    [
      'rows with a sync error',
      'SELECT COUNT(*) AS n FROM testimonies WHERE sync_error IS NOT NULL',
    ],
  ]

  for (const [label, sql] of counts) {
    const row = await db.getFirstAsync<{ n: number }>(sql, [])

    if ((row?.n ?? 0) > 0) {
      problems.push(`${row?.n} ${label}`)
    }
  }

  const local = await db.getAllAsync<{
    id: string
    body: string
    storage: string
  }>('SELECT id, body, storage FROM testimonies', [])
  const localById = new Map(local.map(row => [row.id, row]))

  for (const row of local) {
    if (row.storage === 'synced') {
      const server = remote.rows.get(row.id)

      if (server === undefined) {
        problems.push(`${row.id} is synced here but missing on the server`)
      } else if (server.body !== row.body) {
        problems.push(`${row.id} body differs from the server`)
      }
    }
  }

  for (const id of remote.rows.keys()) {
    if (localById.get(id)?.storage !== 'synced') {
      problems.push(`${id} is on the server but not synced here`)
    }
  }

  const expectations: [string, boolean][] = [
    ['t1 has the edit', remote.rows.get('t1')?.body === 't1 edited'],
    ['t2 is gone everywhere', !remote.rows.has('t2') && !localById.has('t2')],
    ['t3 is on the server', remote.rows.has('t3')],
    [
      't3 photo is on the server',
      remote.photoRows.get('m3')?.testimonyId === 't3',
    ],
    [
      't4 is device-only and off the server',
      localById.get('t4')?.storage === 'device_only' && !remote.rows.has('t4'),
    ],
    [
      't5 has the other device edit',
      localById.get('t5')?.body === 'from other device',
    ],
    ['t6 was pulled', localById.has('t6')],
  ]

  for (const [label, ok] of expectations) {
    if (!ok) {
      problems.push(`expected: ${label}`)
    }
  }

  const keys = remote.tombstones.map(t => `${t.testimonyId}:${t.reason}`)

  if (new Set(keys).size !== keys.length) {
    problems.push('duplicate tombstones')
  }

  const photosPerTestimony = new Map<string, number>()

  for (const photo of remote.photoRows.values()) {
    photosPerTestimony.set(
      photo.testimonyId,
      (photosPerTestimony.get(photo.testimonyId) ?? 0) + 1,
    )
  }

  for (const [testimonyId, count] of photosPerTestimony) {
    if (count > 1) {
      problems.push(`${count} photos on the server for ${testimonyId}`)
    }
  }

  return problems
}

describe('sync converges after a failure at any point', () => {
  it('reaches the same state whichever remote call fails, and whether the request landed', async () => {
    // A run with no faults, to count how many remote calls a sync makes.
    const reference = await syncedScenario()
    const counter = flakyRemote(reference.remote, null, 'before')
    await syncTestimonies(reference.db, counter.remote, USER)
    const total = counter.calls()
    reference.raw.close()

    expect(total).toBeGreaterThan(0)

    const violations: string[] = []

    for (let failAt = 1; failAt <= total; failAt += 1) {
      for (const mode of ['before', 'after'] as const) {
        const { db, raw, remote } = await syncedScenario()
        const flaky = flakyRemote(remote, failAt, mode)

        // The failed run may throw. That is expected, so only the state afterwards is checked.
        await syncTestimonies(db, flaky.remote, USER).catch(() => undefined)

        try {
          // Clean runs afterwards. Each one must finish without error.
          for (let run = 0; run < 3; run += 1) {
            await syncTestimonies(db, remote, USER)
          }

          const problems = await convergenceProblems(db, remote)

          if (problems.length > 0) {
            violations.push(`${mode} call ${failAt}: ${problems.join('; ')}`)
          }
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : String(error)
          violations.push(`${mode} call ${failAt}: clean run threw: ${message}`)
        } finally {
          raw.close()
        }
      }
    }

    expect(violations).toEqual([])
  })
})
