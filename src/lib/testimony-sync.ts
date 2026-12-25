import {
  deleteUnreferencedPhotoFiles,
  localPhotoFileNamesFor,
} from './testimony-local-files'
import type { TestimonyDb } from './testimony-types'

// Sync between the device database and the server copy of a user's testimonies.
// Nothing here imports the Supabase client. The caller passes a TestimonyRemote, so tests can use a fake.
//
// Order of a run:
// 1. Push deletes and device-only removals, so the server copies go first.
// 2. Pull tombstones (removals recorded by the server), so deletes and privacy changes from other devices
//    land before any local edit is pushed.
// 3. Push edits, remove replaced photos, upload new photos, pull changed rows, then pull and download photos.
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
  // Deletes the storage objects and the server photo rows that point at them.
  removeStoragePaths(paths: string[]): Promise<void>
  // Uploads a photo's bytes from the device's photo folder (by file name) to the storage path.
  // Overwrites, so retrying a failed run is safe.
  uploadPhoto(storagePath: string, fileName: string): Promise<void>
  // Records a photo row on the server. The testimony must already exist there, and only one photo per testimony.
  savePhoto(row: RemotePhotoWrite): Promise<void>
  // Every photo row the server has for this user. One per testimony for now.
  listPhotos(): Promise<RemotePhotoRow[]>
  // Downloads a photo into the device's photo folder and returns its file name. Each call makes a fresh signed URL.
  downloadPhoto(mediaId: string, storagePath: string): Promise<string>
}

export type RemotePhotoRow = {
  id: string
  testimonyId: string
  storagePath: string
  width: number | null
  height: number | null
  blurhash: string | null
  // Where the list crop sits, from 0 to 1 on each axis.
  focusX: number
  focusY: number
}

export type RemotePhotoWrite = {
  id: string
  testimonyId: string
  storagePath: string
  width: number | null
  height: number | null
  blurhash: string | null
  focusX: number
  focusY: number
}

// Thrown by the remote's uploadPhoto when the photo's file no longer exists on the device.
// The engine skips that photo and flags the testimony instead of stopping the run.
export class MissingPhotoFileError extends Error {
  constructor(fileName: string) {
    super(`Photo file is missing: ${fileName}`)
    this.name = 'MissingPhotoFileError'
  }
}

export type TestimonySyncResult = {
  pushed: number
  removedFromServer: number
  pulled: number
  photosUploaded: number
  // Photos whose file was missing on the device. Dropped locally, and the testimony is flagged.
  photosSkipped: number
  photosDownloaded: number
  // Synced copies that the server no longer has, with no tombstone to explain it. Flagged for review.
  needsReview: number
}

const PULL_PAGE_SIZE = 200
const TOMBSTONE_PAGE_SIZE = 200

// Failed runs in a row for one testimony before the user is told it isn't syncing.
// The runner retries at 30 seconds, then backs off, so the flag appears after a few minutes of failures.
export const PUSH_FAILURE_LIMIT = 3

// Tombstones are kept one year on the server. A device that hasn't synced for this long (with a margin
// before the year ends) can't rely on them, so it compares every server id instead.
export const STALE_AFTER_MS = 330 * 24 * 60 * 60 * 1000

const TOMBSTONE_CURSOR = 'tombstone_seq'
const LAST_SYNC = 'last_sync_at'
const PULL_CURSOR = 'pull_cursor'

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
  const deleteError = await pushDeletes(db, remote, userId)
  const removedFromServer = await pushDeviceOnlyRemovals(db, remote, userId)
  const needsReview = await reconcileIfStale(db, remote, userId, now)
  await pullTombstones(db, remote, userId)
  const pushed = await pushEdits(db, remote, userId)
  // Removals go before uploads, so a replaced photo's old server row is gone before the new one takes position 0.
  await removeMediaFromStorage(db, remote)
  const { uploaded: photosUploaded, skipped: photosSkipped } = await pushPhotos(
    db,
    remote,
    userId,
  )
  await pushFocusChanges(db, remote, userId)
  const pulled = await pullChanges(db, remote, userId)
  const photosDownloaded = await pullPhotos(db, remote, userId)

  // The run counts as failed, so the caller retries, but only after the rest of it has run.
  if (deleteError !== null) {
    throw deleteError
  }

  await writeState(db, stateKey(userId, LAST_SYNC), now.toISOString())

  return {
    pushed,
    removedFromServer,
    pulled,
    photosUploaded,
    photosSkipped,
    photosDownloaded,
    needsReview,
  }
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
// Returns the first error instead of throwing, so the rest of the run still goes ahead. The caller throws it at the end.
async function pushDeletes(
  db: TestimonyDb,
  remote: TestimonyRemote,
  userId: string,
): Promise<unknown> {
  const rows = await db.getAllAsync<{
    id: string
    storage: string
    server_remove_pending: number
  }>(
    `SELECT id, storage, server_remove_pending FROM testimonies
      WHERE user_id = ? AND deleted_at IS NOT NULL AND dirty = 1`,
    [userId],
  )

  let firstError: unknown = null

  for (const row of rows) {
    try {
      // A device-only testimony with a pending removal may still have a server copy, so it's removed too.
      if (row.storage === 'synced' || row.server_remove_pending === 1) {
        await remote.deleteCopy(row.id, 'deleted')
      }
    } catch (error) {
      if (firstError === null) {
        firstError = error
      }

      // The row stays dirty and pending, so the next run retries this delete.
      await recordPushFailure(db, row.id)
      continue
    }

    await deleteLocal(db, row.id)
  }

  return firstError
}

async function deleteLocal(db: TestimonyDb, id: string): Promise<void> {
  const fileNames = await localPhotoFileNamesFor(db, id)

  await db.runAsync('DELETE FROM testimony_media WHERE testimony_id = ?', [id])
  await db.runAsync('DELETE FROM testimonies WHERE id = ?', [id])
  await deleteUnreferencedPhotoFiles(db, fileNames)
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
    await markPhotosForUpload(db, row.id)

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
    await markPhotosForUpload(db, row.id)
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
  await markPhotosForUpload(db, tombstone.testimonyId)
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
  // One failed row doesn't stop the others. The first error is thrown at the end, so the run still counts as failed.
  let firstError: unknown = null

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
    try {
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
    } catch (error) {
      if (firstError === null) {
        firstError = error
      }

      await recordPushFailure(db, row.id)
      continue
    }

    // updated_at is the guard. If the user edited the row during the request, it stays dirty.
    // A save that goes through clears the failure count and the 'push_failed' flag.
    await db.runAsync(
      `UPDATE testimonies
          SET dirty = 0, server_updated_at = ?, push_failures = 0,
              sync_error = CASE WHEN sync_error = 'push_failed' THEN NULL ELSE sync_error END
        WHERE id = ? AND updated_at = ?`,
      [serverUpdatedAt, row.id, row.updated_at],
    )
    pushed += 1
  }

  if (firstError !== null) {
    throw firstError
  }

  return pushed
}

// Counts a failed save for a testimony. The row stays dirty, so the next run retries it.
// At PUSH_FAILURE_LIMIT the testimony is flagged. A photo flag already set is kept, since the user needs that message to fix it.
async function recordPushFailure(
  db: TestimonyDb,
  testimonyId: string,
): Promise<void> {
  await db.runAsync(
    `UPDATE testimonies
        SET push_failures = push_failures + 1,
            sync_error = CASE
              WHEN push_failures + 1 >= ? AND sync_error IS NULL THEN 'push_failed'
              ELSE sync_error
            END
      WHERE id = ?`,
    [PUSH_FAILURE_LIMIT, testimonyId],
  )
}

// A photo or save went through, so the testimony is no longer failing.
async function clearPushFailure(
  db: TestimonyDb,
  testimonyId: string,
): Promise<void> {
  await db.runAsync(
    `UPDATE testimonies
        SET push_failures = 0,
            sync_error = CASE WHEN sync_error = 'push_failed' THEN NULL ELSE sync_error END
      WHERE id = ?`,
    [testimonyId],
  )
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

// Uploads photos that are still waiting on a synced testimony the server already has.
// Device-only testimonies never upload. A failed upload leaves the row dirty, so the next run retries it.
// A photo whose file is gone from the device can never upload, so it is dropped and the testimony is flagged.
// The rest of the testimony still syncs, and the user is told to add the photo again.
async function pushPhotos(
  db: TestimonyDb,
  remote: TestimonyRemote,
  userId: string,
): Promise<{ uploaded: number; skipped: number }> {
  const rows = await db.getAllAsync<{
    id: string
    testimony_id: string
    local_file_name: string
    width: number | null
    height: number | null
    blurhash: string | null
    focus_x: number
    focus_y: number
  }>(
    `SELECT m.id, m.testimony_id, m.local_file_name, m.width, m.height, m.blurhash, m.focus_x, m.focus_y
       FROM testimony_media m
       JOIN testimonies t ON t.id = m.testimony_id
      WHERE t.user_id = ? AND t.storage = 'synced' AND t.dirty = 0
        AND t.deleted_at IS NULL AND t.server_updated_at IS NOT NULL
        AND m.dirty = 1 AND m.storage_path IS NULL`,
    [userId],
  )

  let skipped = 0
  // Like pushEdits: a failed upload doesn't stop the other photos, and the first error is thrown at the end.
  let firstError: unknown = null

  for (const row of rows) {
    // The path must match the server's rule: <user id>/<testimony id>/<photo id>.jpg
    const storagePath = `${userId}/${row.testimony_id}/${row.id}.jpg`

    try {
      await remote.uploadPhoto(storagePath, row.local_file_name)
    } catch (error) {
      if (!(error instanceof MissingPhotoFileError)) {
        if (firstError === null) {
          firstError = error
        }

        await recordPushFailure(db, row.testimony_id)
        continue
      }

      // Skip and flag: drop the row (its file is gone), and mark the testimony so the user can see why.
      await db.runAsync(
        'DELETE FROM testimony_media WHERE id = ? AND dirty = 1',
        [row.id],
      )
      await db.runAsync(
        "UPDATE testimonies SET sync_error = 'photo_missing' WHERE id = ?",
        [row.testimony_id],
      )
      skipped += 1
      continue
    }

    try {
      await remote.savePhoto({
        id: row.id,
        testimonyId: row.testimony_id,
        storagePath,
        width: row.width,
        height: row.height,
        blurhash: row.blurhash,
        focusX: row.focus_x,
        focusY: row.focus_y,
      })
    } catch (error) {
      if (firstError === null) {
        firstError = error
      }

      await recordPushFailure(db, row.testimony_id)
      continue
    }

    // A crop moved while the upload ran is still pending, so only clear the flag if the crop is the one that was sent.
    await db.runAsync(
      `UPDATE testimony_media
          SET storage_path = ?, dirty = 0,
              focus_dirty = CASE WHEN focus_x = ? AND focus_y = ? THEN 0 ELSE focus_dirty END
        WHERE id = ? AND dirty = 1`,
      [storagePath, row.focus_x, row.focus_y, row.id],
    )
    await clearPushFailure(db, row.testimony_id)
  }

  if (firstError !== null) {
    throw firstError
  }

  return { uploaded: rows.length - skipped, skipped }
}

// Sends list crops that moved on a photo the server already has. The photo file is not sent again, only the crop.
// A crop that moves while this runs stays flagged, so the next run sends it.
async function pushFocusChanges(
  db: TestimonyDb,
  remote: TestimonyRemote,
  userId: string,
): Promise<void> {
  const rows = await db.getAllAsync<{
    id: string
    testimony_id: string
    storage_path: string
    width: number | null
    height: number | null
    blurhash: string | null
    focus_x: number
    focus_y: number
  }>(
    `SELECT m.id, m.testimony_id, m.storage_path, m.width, m.height, m.blurhash, m.focus_x, m.focus_y
       FROM testimony_media m
       JOIN testimonies t ON t.id = m.testimony_id
      WHERE t.user_id = ? AND t.storage = 'synced' AND t.dirty = 0
        AND t.deleted_at IS NULL AND t.server_updated_at IS NOT NULL
        AND m.focus_dirty = 1 AND m.dirty = 0 AND m.storage_path IS NOT NULL`,
    [userId],
  )

  let firstError: unknown = null

  for (const row of rows) {
    try {
      await remote.savePhoto({
        id: row.id,
        testimonyId: row.testimony_id,
        storagePath: row.storage_path,
        width: row.width,
        height: row.height,
        blurhash: row.blurhash,
        focusX: row.focus_x,
        focusY: row.focus_y,
      })
    } catch (error) {
      if (firstError === null) {
        firstError = error
      }

      await recordPushFailure(db, row.testimony_id)
      continue
    }

    await db.runAsync(
      'UPDATE testimony_media SET focus_dirty = 0 WHERE id = ? AND focus_x = ? AND focus_y = ?',
      [row.id, row.focus_x, row.focus_y],
    )
    await clearPushFailure(db, row.testimony_id)
  }

  if (firstError !== null) {
    throw firstError
  }
}

// The server copy and its photos are gone when a testimony goes device-only, so the next upload must send them again.
async function markPhotosForUpload(
  db: TestimonyDb,
  testimonyId: string,
): Promise<void> {
  await db.runAsync(
    'UPDATE testimony_media SET storage_path = NULL, dirty = 1 WHERE testimony_id = ?',
    [testimonyId],
  )
}

// Brings in photos from the server: a photo added or replaced on another device, and photos removed there.
// Local photos still waiting to upload are left alone. Photos are downloaded once and kept on the device,
// so they still show offline. Returns how many photos were downloaded.
async function pullPhotos(
  db: TestimonyDb,
  remote: TestimonyRemote,
  userId: string,
): Promise<number> {
  const serverPhotos = await remote.listPhotos()
  const serverIds = new Set(serverPhotos.map(photo => photo.id))

  for (const photo of serverPhotos) {
    const testimony = await db.getFirstAsync<{ id: string }>(
      `SELECT id FROM testimonies
        WHERE id = ? AND user_id = ? AND storage = 'synced' AND dirty = 0 AND deleted_at IS NULL`,
      [photo.testimonyId, userId],
    )

    if (testimony === null) {
      continue
    }

    // This device has a photo waiting to upload for the testimony. Its photo wins until it has been sent.
    const pending = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM testimony_media WHERE testimony_id = ? AND dirty = 1',
      [photo.testimonyId],
    )

    if (pending !== null) {
      continue
    }

    const known = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM testimony_media WHERE id = ?',
      [photo.id],
    )

    if (known !== null) {
      // The same photo, possibly moved on another device. This device's own unsent crop change wins.
      await db.runAsync(
        `UPDATE testimony_media SET focus_x = ?, focus_y = ?
          WHERE id = ? AND focus_dirty = 0 AND dirty = 0`,
        [photo.focusX, photo.focusY, photo.id],
      )
      continue
    }

    // Another device replaced the photo. Drop this device's copy and take the new one. Its file is fetched below.
    const replacedFileNames = await localPhotoFileNamesFor(
      db,
      photo.testimonyId,
    )

    await db.runAsync(
      'DELETE FROM testimony_media WHERE testimony_id = ? AND dirty = 0',
      [photo.testimonyId],
    )
    await db.runAsync(
      `INSERT INTO testimony_media (id, testimony_id, position, local_file_name, storage_path, width, height, blurhash, focus_x, focus_y, dirty)
       VALUES (?, ?, 0, '', ?, ?, ?, ?, ?, ?, 0)`,
      [
        photo.id,
        photo.testimonyId,
        photo.storagePath,
        photo.width,
        photo.height,
        photo.blurhash,
        photo.focusX,
        photo.focusY,
      ],
    )
    await deleteUnreferencedPhotoFiles(db, replacedFileNames)
  }

  // Photos this device still has that the server no longer lists were removed on another device.
  const local = await db.getAllAsync<{ id: string; local_file_name: string }>(
    `SELECT m.id, m.local_file_name FROM testimony_media m
       JOIN testimonies t ON t.id = m.testimony_id
      WHERE t.user_id = ? AND m.dirty = 0 AND m.storage_path IS NOT NULL`,
    [userId],
  )

  const removedFileNames: string[] = []

  for (const row of local) {
    if (!serverIds.has(row.id)) {
      await db.runAsync('DELETE FROM testimony_media WHERE id = ?', [row.id])
      removedFileNames.push(row.local_file_name)
    }
  }

  await deleteUnreferencedPhotoFiles(db, removedFileNames)

  const missing = await db.getAllAsync<{
    id: string
    testimony_id: string
    storage_path: string
  }>(
    `SELECT m.id, m.testimony_id, m.storage_path FROM testimony_media m
       JOIN testimonies t ON t.id = m.testimony_id
      WHERE t.user_id = ? AND m.local_file_name = '' AND m.storage_path IS NOT NULL`,
    [userId],
  )

  let downloaded = 0

  for (const row of missing) {
    try {
      const fileName = await remote.downloadPhoto(row.id, row.storage_path)

      await db.runAsync(
        "UPDATE testimony_media SET local_file_name = ? WHERE id = ? AND local_file_name = ''",
        [fileName, row.id],
      )
      // A download that worked clears an earlier download failure for this testimony.
      await db.runAsync(
        "UPDATE testimonies SET sync_error = NULL WHERE id = ? AND sync_error = 'photo_download_failed'",
        [row.testimony_id],
      )
      downloaded += 1
    } catch {
      // A failed download leaves the photo without a file, and the next run tries again.
      // It doesn't fail the whole sync, so the testimonies still sync while the photo waits.
      // The flag tells the user why the photo is not showing.
      await db.runAsync(
        "UPDATE testimonies SET sync_error = 'photo_download_failed' WHERE id = ? AND sync_error IS NULL",
        [row.testimony_id],
      )
    }
  }

  return downloaded
}

// The pull cursor is stored on its own. It must not be read from local rows: a push can carry a newer
// server time than another device's earlier write, and that write would then be skipped for good.
// updated_at is set to the start time of the server transaction, so a write can commit after a newer one
// and carry an older updated_at. The pull re-reads this much history before the saved cursor, so those rows are still found.
// Re-reading a row that's already here is harmless: it's rewritten with the same values, and dirty rows are skipped.
const PULL_OVERLAP_MS = 10 * 60 * 1000

async function pullChanges(
  db: TestimonyDb,
  remote: TestimonyRemote,
  userId: string,
): Promise<number> {
  const cursorKey = stateKey(userId, PULL_CURSOR)
  const saved = await readState(db, cursorKey)
  let since =
    saved === null
      ? null
      : new Date(Date.parse(saved) - PULL_OVERLAP_MS).toISOString()
  // The newest row pulled so far. Starts at the saved cursor, so the cursor never moves backwards.
  let newest: string | null = saved
  let applied = 0

  for (;;) {
    const page = await remote.listChanged(since, PULL_PAGE_SIZE)

    for (const row of page) {
      if (await applyRemoteRow(db, remote, userId, row)) {
        applied += 1
      }
    }

    if (page.length === 0) {
      break
    }

    const last = page[page.length - 1].updated_at

    if (newest === null || last > newest) {
      newest = last
    }

    if (page.length < PULL_PAGE_SIZE) {
      break
    }

    // Guard against a page that doesn't move the cursor, so the loop always ends.
    if (last === since) {
      break
    }

    since = last
  }

  if (newest !== null) {
    await writeState(db, cursorKey, newest)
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
