import type { TestimonyDb } from './testimony-types'

// Sync between the device database and the server copy of a user's testimonies.
// Nothing here imports the Supabase client. The caller passes a TestimonyRemote, so tests can use a fake.
//
// Order of a run: push local changes, reconcile removals, then pull. Pushing first means a pull
// never overwrites a local edit that was already on its way to the server.
//
// Rules (see docs/testimonies-plan.md, "Sync"):
// - A local edit is pushed as the newest write. Whichever write reaches the server last wins.
// - A soft delete always wins over an edit, so a deleted testimony can't come back.
// - "Only on this device" is the user's explicit choice. When another device has moved a testimony
//   to device-only, this device keeps its copy and doesn't push it back.

// Timestamps are ISO strings with millisecond precision, as produced by the remote adapter.
export type RemoteTestimonyRow = {
  id: string
  title: string | null
  body: string
  occurred_year: number | null
  occurred_month: number | null
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export type RemoteTestimonyWrite = Pick<
  RemoteTestimonyRow,
  'id' | 'title' | 'body' | 'occurred_year' | 'occurred_month' | 'created_at'
>

export type TestimonyUpdateOutcome =
  | { status: 'updated'; updatedAt: string }
  | { status: 'deleted' }
  | { status: 'missing' }

export interface TestimonyRemote {
  // Inserts the testimony, or replaces the server copy if the id already exists. Returns the server updated_at.
  upsert(row: RemoteTestimonyWrite): Promise<string>
  // Updates an existing server copy. Reports 'deleted' if another device soft-deleted it, and 'missing'
  // if the server has no copy at all.
  update(row: RemoteTestimonyWrite): Promise<TestimonyUpdateOutcome>
  softDelete(id: string, deletedAt: string): Promise<void>
  // Removes the server copy along with its photo rows and storage objects. No-op if there is no copy.
  deleteCopy(id: string): Promise<void>
  // Every testimony id the server has for this user, soft-deleted rows included.
  listIds(): Promise<string[]>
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
}

const PULL_PAGE_SIZE = 200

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
): Promise<TestimonySyncResult> {
  await pushDeletes(db, remote, userId)
  const removedFromServer = await pushDeviceOnlyRemovals(db, remote, userId)
  const pushed = await pushEdits(db, remote, userId)
  await removeMediaFromStorage(db, remote)
  await reconcileServerRemovals(db, remote, userId)
  const pulled = await pullChanges(db, remote, userId)

  return { pushed, removedFromServer, pulled }
}

// Soft deletes: tell the server, then drop the local row once the server has it.
async function pushDeletes(
  db: TestimonyDb,
  remote: TestimonyRemote,
  userId: string,
): Promise<void> {
  const rows = await db.getAllAsync<{
    id: string
    storage: string
    deleted_at: string
  }>(
    `SELECT id, storage, deleted_at FROM testimonies
      WHERE user_id = ? AND deleted_at IS NOT NULL AND dirty = 1`,
    [userId],
  )

  for (const row of rows) {
    if (row.storage === 'synced') {
      await remote.softDelete(row.id, row.deleted_at)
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
    await remote.deleteCopy(row.id)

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

    // A testimony that was confirmed on the server before but has no server copy now was removed
    // by another device (moved to "Only on this device"). Keep the local copy as device-only.
    let serverUpdatedAt: string
    if (row.server_updated_at === null) {
      serverUpdatedAt = await remote.upsert(write)
    } else {
      const outcome = await remote.update(write)

      if (outcome.status === 'deleted') {
        // A delete wins over an edit. Drop the local copy, as a pull of a deleted row would.
        await deleteLocal(db, row.id)
        continue
      }

      if (outcome.status === 'missing') {
        await db.runAsync(
          `UPDATE testimonies SET storage = 'device_only', server_updated_at = NULL, dirty = 0
            WHERE id = ? AND updated_at = ?`,
          [row.id, row.updated_at],
        )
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

// Hard deletes (a move to device-only on another device, or a purge) don't show up in a pull.
// Compare the server's ids with the synced copies on this device, and demote any that are gone.
async function reconcileServerRemovals(
  db: TestimonyDb,
  remote: TestimonyRemote,
  userId: string,
): Promise<void> {
  const serverIds = new Set(await remote.listIds())

  const local = await db.getAllAsync<{ id: string }>(
    `SELECT id FROM testimonies
      WHERE user_id = ? AND storage = 'synced' AND dirty = 0 AND deleted_at IS NULL AND server_updated_at IS NOT NULL`,
    [userId],
  )

  for (const row of local) {
    if (!serverIds.has(row.id)) {
      await db.runAsync(
        `UPDATE testimonies SET storage = 'device_only', server_updated_at = NULL
          WHERE id = ? AND dirty = 0`,
        [row.id],
      )
    }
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
    updated_at: string
  }>(
    'SELECT storage, dirty, updated_at FROM testimonies WHERE id = ? AND user_id = ?',
    [row.id, userId],
  )

  // The user chose "Only on this device" here, so the server copy goes, even if another device edited it.
  if (local !== null && local.storage === 'device_only') {
    await remote.deleteCopy(row.id)
    return true
  }

  if (row.deleted_at !== null) {
    if (local !== null) {
      await deleteLocal(db, row.id)
      return true
    }

    return false
  }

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
            updated_at = ?, server_updated_at = ?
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
