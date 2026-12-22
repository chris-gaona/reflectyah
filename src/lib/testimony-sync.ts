import type { TestimonyDb } from './testimony-types'

// Sync between the device database and the server copy of a user's testimonies.
// Nothing here imports the Supabase client. The caller passes a TestimonyRemote, so tests can use a fake.
//
// Order of a run:
// 1. Push deletes and device-only removals, so the server copies go first.
// 2. Pull tombstones (removals recorded by the server), so deletes and privacy changes from other devices
//    land before any local edit is pushed.
// 3. Push edits, pull changed rows.
//
// Rules (see docs/testimonies-plan.md, "Sync"):
// - Last edit wins: whichever write reaches the server last.
// - Delete always wins over an edit, so a deleted testimony can't come back.
// - Privacy beats edit: a testimony moved to "Only on this device" stays device-only on every device,
//   and a device that still has a synced copy drops its pending edit instead of pushing it.

// Timestamps are ISO strings with millisecond precision, as produced by the remote adapter.
export type RemoteTestimonyRow = {
  id: string
  title: string | null
  body: string
  occurred_year: number | null
  occurred_month: number | null
  created_at: string
  updated_at: string
}

export type RemoteTestimonyWrite = Pick<
  RemoteTestimonyRow,
  'id' | 'title' | 'body' | 'occurred_year' | 'occurred_month' | 'created_at'
>

// 'deleted': the user deleted the testimony. 'device_only': the user moved it to "Only on this device".
export type TombstoneReason = 'deleted' | 'device_only'

export type RemoteTombstone = {
  seq: number
  testimonyId: string
  reason: TombstoneReason
}

export type TestimonyUpdateOutcome =
  { status: 'updated'; updatedAt: string } | { status: 'missing' }

export interface TestimonyRemote {
  // Inserts the testimony, or replaces the server copy if the id already exists. Returns the server updated_at.
  upsert(row: RemoteTestimonyWrite): Promise<string>
  // Updates an existing server copy. Reports 'missing' when there is no copy (it was removed on the server).
  update(row: RemoteTestimonyWrite): Promise<TestimonyUpdateOutcome>
  // Removes the server copy with its photo rows and storage objects, and records a tombstone with `reason`.
  // No-op if there is no copy.
  deleteCopy(id: string, reason: TombstoneReason): Promise<void>
  // Every testimony id the server has for this user. Only used when the device has been offline too long for tombstones.
  listIds(): Promise<string[]>
  // Tombstones with seq greater than `afterSeq`, oldest first, at most `limit`.
  listTombstones(afterSeq: number, limit: number): Promise<RemoteTombstone[]>
  // Rows changed after `since` (or all rows when null), oldest first, at most `limit`.
  listChanged(
    since: string | null,
    limit: number,
  ): Promise<RemoteTestimonyRow[]>
  removeStoragePaths(paths: string[]): Promise<void>
}

export type TestimonySyncResult = {
  pushed: number
  removedFromServer: number
  pulled: number
  // Synced copies that the server no longer has, with no tombstone to explain it. Flagged for review.
  needsReview: number
}

const PULL_PAGE_SIZE = 200
const TOMBSTONE_PAGE_SIZE = 200

// Tombstones are kept one year on the server. A device that hasn't synced for this long (with a margin
// before the year ends) can't rely on them, so it compares every server id instead.
export const STALE_AFTER_MS = 330 * 24 * 60 * 60 * 1000

const TOMBSTONE_CURSOR = 'tombstone_seq'
const LAST_SYNC = 'last_sync_at'

type LocalRow = {
  id: string
  title: string | null
  body: string
  occurred_year: number | null
  occurred_month: number | null
  created_at: string
  updated_at: string
  server_updated_at: string | null
}

// Runs one full sync for one user. Throws on the first failed request. Rows that were not
// confirmed stay dirty, so the next run retries them.
export async function syncTestimonies(
  db: TestimonyDb,
  remote: TestimonyRemote,
  userId: string,
  now: Date = new Date(),
): Promise<TestimonySyncResult> {
  await pushDeletes(db, remote, userId)
  const removedFromServer = await pushDeviceOnlyRemovals(db, remote, userId)
  const needsReview = await reconcileIfStale(db, remote, userId, now)
  await pullTombstones(db, remote, userId)
  const pushed = await pushEdits(db, remote, userId)
  await removeMediaFromStorage(db, remote)
  const pulled = await pullChanges(db, remote, userId)

  await writeState(db, stateKey(userId, LAST_SYNC), now.toISOString())

  return { pushed, removedFromServer, pulled, needsReview }
}

function stateKey(userId: string, name: string): string {
  return `${userId}:${name}`
}

async function readState(db: TestimonyDb, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM testimony_sync_state WHERE key = ?',
    [key],
  )

  return row?.value ?? null
}

async function writeState(
  db: TestimonyDb,
  key: string,
  value: string,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO testimony_sync_state (key, value) VALUES (?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
    [key, value],
  )
}

// Deletes made on this device: tell the server, then drop the local row once the server has it.
async function pushDeletes(
  db: TestimonyDb,
  remote: TestimonyRemote,
  userId: string,
): Promise<void> {
  const rows = await db.getAllAsync<{
    id: string
    storage: string
    server_remove_pending: number
  }>(
    `SELECT id, storage, server_remove_pending FROM testimonies
      WHERE user_id = ? AND deleted_at IS NOT NULL AND dirty = 1`,
    [userId],
  )

  for (const row of rows) {
    // A device-only testimony with a pending removal may still have a server copy, so it's removed too.
    if (row.storage === 'synced' || row.server_remove_pending === 1) {
      await remote.deleteCopy(row.id, 'deleted')
    }

    await deleteLocal(db, row.id)
  }
}

async function deleteLocal(db: TestimonyDb, id: string): Promise<void> {
  await db.runAsync('DELETE FROM testimony_media WHERE testimony_id = ?', [id])
  await db.runAsync('DELETE FROM testimonies WHERE id = ?', [id])
}

// Moved to "Only on this device" and still has a server copy: remove the copy.
async function pushDeviceOnlyRemovals(
  db: TestimonyDb,
  remote: TestimonyRemote,
  userId: string,
): Promise<number> {
  const rows = await db.getAllAsync<{ id: string }>(
    `SELECT id FROM testimonies
      WHERE user_id = ? AND storage = 'device_only' AND server_remove_pending = 1 AND deleted_at IS NULL`,
    [userId],
  )

  for (const row of rows) {
    await remote.deleteCopy(row.id, 'device_only')

    // The guard means a change made during the request (moving back to synced) is not overwritten.
    await db.runAsync(
      `UPDATE testimonies SET server_remove_pending = 0, server_updated_at = NULL, dirty = 0
        WHERE id = ? AND server_remove_pending = 1`,
      [row.id],
    )
  }

  // Device-only edits have nothing to send, so they are clean as soon as they're saved.
  await db.runAsync(
    `UPDATE testimonies SET dirty = 0
      WHERE user_id = ? AND storage = 'device_only' AND server_remove_pending = 0 AND dirty = 1`,
    [userId],
  )

  return rows.length
}

// Only when the last sync is older than STALE_AFTER_MS: compare every server id with the synced copies here.
// A synced copy the server no longer has is kept as device-only and flagged, not silently dropped.
async function reconcileIfStale(
  db: TestimonyDb,
  remote: TestimonyRemote,
  userId: string,
  now: Date,
): Promise<number> {
  const last = await readState(db, stateKey(userId, LAST_SYNC))

  if (last === null || now.getTime() - Date.parse(last) < STALE_AFTER_MS) {
    return 0
  }

  const serverIds = new Set(await remote.listIds())

  const local = await db.getAllAsync<{ id: string }>(
    `SELECT id FROM testimonies
      WHERE user_id = ? AND storage = 'synced' AND dirty = 0 AND deleted_at IS NULL AND server_updated_at IS NOT NULL`,
    [userId],
  )

  let flagged = 0

  for (const row of local) {
    if (serverIds.has(row.id)) {
      continue
    }

    await db.runAsync(
      `UPDATE testimonies SET storage = 'device_only', server_updated_at = NULL, needs_review = 1
        WHERE id = ? AND dirty = 0`,
      [row.id],
    )
    flagged += 1
  }

  return flagged
}

// Applies tombstones after the saved cursor. The cursor is saved page by page, so a failed run resumes where it stopped.
async function pullTombstones(
  db: TestimonyDb,
  remote: TestimonyRemote,
  userId: string,
): Promise<number> {
  const key = stateKey(userId, TOMBSTONE_CURSOR)
  const stored = await readState(db, key)
  let cursor = stored === null ? 0 : Number(stored)
  let applied = 0

  for (;;) {
    const page = await remote.listTombstones(cursor, TOMBSTONE_PAGE_SIZE)

    if (page.length === 0) {
      break
    }

    for (const tombstone of page) {
      if (await applyTombstone(db, userId, tombstone)) {
        applied += 1
      }
    }

    cursor = page[page.length - 1].seq
    await writeState(db, key, String(cursor))

    if (page.length < TOMBSTONE_PAGE_SIZE) {
      break
    }
  }

  return applied
}

// Only synced local copies are affected. A device-only copy has nothing on the server to follow.
// Returns true when the local database changed.
async function applyTombstone(
  db: TestimonyDb,
  userId: string,
  tombstone: RemoteTombstone,
): Promise<boolean> {
  const local = await db.getFirstAsync<{
    storage: string
    server_updated_at: string | null
  }>(
    'SELECT storage, server_updated_at FROM testimonies WHERE id = ? AND user_id = ?',
    [tombstone.testimonyId, userId],
  )

  if (local === null || local.storage !== 'synced') {
    return false
  }

  if (tombstone.reason === 'deleted') {
    // Delete wins over any pending edit.
    await deleteLocal(db, tombstone.testimonyId)
    return true
  }

  // No server_updated_at means this device moved the testimony back to synced and hasn't uploaded it yet.
  // That move is newer than the old device-only tombstone, which this device may still be reading
  // (for example, its own earlier move). The upload below replaces the server copy, so skip the tombstone.
  if (local.server_updated_at === null) {
    return false
  }

  // Another device made it private. Keep the local copy as device-only and drop any pending edit,
  // so it is never pushed back up.
  await db.runAsync(
    `UPDATE testimonies
        SET storage = 'device_only', server_updated_at = NULL, server_remove_pending = 0, dirty = 0, needs_review = 0
      WHERE id = ? AND user_id = ? AND storage = 'synced'`,
    [tombstone.testimonyId, userId],
  )
  return true
}

// Creates or updates synced testimonies that have local changes.
async function pushEdits(
  db: TestimonyDb,
  remote: TestimonyRemote,
  userId: string,
): Promise<number> {
  const rows = await db.getAllAsync<LocalRow>(
    `SELECT id, title, body, occurred_year, occurred_month, created_at, updated_at, server_updated_at
       FROM testimonies
      WHERE user_id = ? AND storage = 'synced' AND dirty = 1 AND deleted_at IS NULL`,
    [userId],
  )

  let pushed = 0

  for (const row of rows) {
    const write: RemoteTestimonyWrite = {
      id: row.id,
      title: row.title,
      body: row.body,
      occurred_year: row.occurred_year,
      occurred_month: row.occurred_month,
      created_at: row.created_at,
    }

    let serverUpdatedAt: string
    if (row.server_updated_at === null) {
      serverUpdatedAt = await remote.upsert(write)
    } else {
      const outcome = await remote.update(write)

      // No server copy. The tombstone that explains it arrives on the next run's pull, which resolves the row,
      // so it stays dirty here and isn't pushed again.
      if (outcome.status === 'missing') {
        continue
      }

      serverUpdatedAt = outcome.updatedAt
    }

    // updated_at is the guard. If the user edited the row during the request, it stays dirty.
    await db.runAsync(
      `UPDATE testimonies SET dirty = 0, server_updated_at = ?
        WHERE id = ? AND updated_at = ?`,
      [serverUpdatedAt, row.id, row.updated_at],
    )
    pushed += 1
  }

  return pushed
}

// Deletes files from storage for photos that were replaced or removed locally, then forgets them.
async function removeMediaFromStorage(
  db: TestimonyDb,
  remote: TestimonyRemote,
): Promise<void> {
  const rows = await db.getAllAsync<{ storage_path: string }>(
    'SELECT storage_path FROM testimony_media_removals',
    [],
  )

  if (rows.length === 0) {
    return
  }

  await remote.removeStoragePaths(rows.map(row => row.storage_path))

  for (const row of rows) {
    await db.runAsync(
      'DELETE FROM testimony_media_removals WHERE storage_path = ?',
      [row.storage_path],
    )
  }
}

async function pullChanges(
  db: TestimonyDb,
  remote: TestimonyRemote,
  userId: string,
): Promise<number> {
  const cursor = await db.getFirstAsync<{ since: string | null }>(
    'SELECT MAX(server_updated_at) AS since FROM testimonies WHERE user_id = ?',
    [userId],
  )

  let since = cursor?.since ?? null
  let applied = 0

  for (;;) {
    const page = await remote.listChanged(since, PULL_PAGE_SIZE)

    for (const row of page) {
      if (await applyRemoteRow(db, remote, userId, row)) {
        applied += 1
      }
    }

    if (page.length < PULL_PAGE_SIZE) {
      break
    }

    const last = page[page.length - 1].updated_at

    // Guard against a page that doesn't move the cursor, so the loop always ends.
    if (last === since) {
      break
    }

    since = last
  }

  return applied
}

// Returns true when the local database changed.
async function applyRemoteRow(
  db: TestimonyDb,
  remote: TestimonyRemote,
  userId: string,
  row: RemoteTestimonyRow,
): Promise<boolean> {
  const local = await db.getFirstAsync<{
    storage: string
    dirty: number
  }>('SELECT storage, dirty FROM testimonies WHERE id = ? AND user_id = ?', [
    row.id,
    userId,
  ])

  // A device-only copy with a server row means another device uploaded it again after it was made device-only here.
  // This device's own move to device-only already removed the server copy earlier in the run, so the newer upload wins,
  // and the copy is taken back as synced below.

  if (local === null) {
    await db.runAsync(
      `INSERT INTO testimonies
         (id, user_id, title, body, occurred_year, occurred_month, storage,
          created_at, updated_at, deleted_at, server_updated_at, server_remove_pending, dirty)
       VALUES (?, ?, ?, ?, ?, ?, 'synced', ?, ?, NULL, ?, 0, 0)`,
      [
        row.id,
        userId,
        row.title,
        row.body,
        row.occurred_year,
        row.occurred_month,
        row.created_at,
        row.updated_at,
        row.updated_at,
      ],
    )
    return true
  }

  // A local edit is still waiting to push. It goes up on the next run, and the pull doesn't overwrite it.
  if (local.dirty === 1) {
    return false
  }

  await db.runAsync(
    `UPDATE testimonies
        SET title = ?, body = ?, occurred_year = ?, occurred_month = ?, created_at = ?,
            updated_at = ?, server_updated_at = ?, storage = 'synced', needs_review = 0
      WHERE id = ? AND dirty = 0`,
    [
      row.title,
      row.body,
      row.occurred_year,
      row.occurred_month,
      row.created_at,
      row.updated_at,
      row.updated_at,
      row.id,
    ],
  )

  return true
}
