import {
  deleteUnreferencedPhotoFiles,
  fileNameOf,
  localPhotoFileNamesFor,
  photoFileUri,
} from './testimony-local-files'
import {
  hasTestimonyErrors,
  validateTestimonyInput,
  type TestimonyFieldErrors,
} from './testimony-validation'
import type {
  SqlParam,
  Testimony,
  TestimonyDb,
  TestimonyDraft,
  TestimonyInput,
  AnniversaryRow,
  TestimonyStorage,
  TestimonySyncError,
} from './testimony-types'
import { CENTERED as CENTERED_FOCUS } from './photo-focus'
import {
  HIGHLIGHT_END,
  HIGHLIGHT_START,
  parseHighlight,
  type HighlightSegment,
} from './testimony-highlight'

// Local CRUD for testimonies. Every write sets dirty = 1 so the sync engine pushes it later.
// Nothing here talks to the network.

export class TestimonyValidationError extends Error {
  readonly errors: TestimonyFieldErrors

  constructor(errors: TestimonyFieldErrors) {
    super('Testimony failed validation')
    this.name = 'TestimonyValidationError'
    this.errors = errors
  }
}

type TestimonyRow = {
  id: string
  user_id: string
  title: string | null
  body: string
  occurred_year: number | null
  occurred_month: number | null
  storage: TestimonyStorage
  created_at: string
  updated_at: string
  deleted_at: string | null
  dirty: number
  sync_error: TestimonySyncError | null
  needs_review: number
  has_draft: number
  photo_id: string | null
  photo_file_name: string | null
  photo_storage_path: string | null
  photo_width: number | null
  photo_height: number | null
  photo_blurhash: string | null
  photo_focus_x: number | null
  photo_focus_y: number | null
}

// Joins the first photo (position 0) so a list row can show its thumbnail in one query.
const SELECT_TESTIMONY = `
  SELECT
    t.id, t.user_id, t.title, t.body, t.occurred_year, t.occurred_month,
    t.storage, t.created_at, t.updated_at, t.deleted_at, t.dirty, t.sync_error, t.needs_review,
    EXISTS (
      SELECT 1 FROM testimony_drafts d
       WHERE d.user_id = t.user_id AND d.draft_key = t.id AND d.base_updated_at IS t.updated_at
    ) AS has_draft,
    m.id AS photo_id, m.local_file_name AS photo_file_name, m.storage_path AS photo_storage_path,
    m.width AS photo_width, m.height AS photo_height, m.blurhash AS photo_blurhash,
    m.focus_x AS photo_focus_x, m.focus_y AS photo_focus_y
  FROM testimonies t
  LEFT JOIN testimony_media m ON m.testimony_id = t.id AND m.position = 0
`

function rowToTestimony(row: TestimonyRow): Testimony {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    body: row.body,
    occurredYear: row.occurred_year,
    occurredMonth: row.occurred_month,
    storage: row.storage,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    dirty: row.dirty === 1,
    hasDraft: row.has_draft === 1,
    syncError: row.sync_error,
    needsReview: row.needs_review === 1,
    photo:
      row.photo_id === null || row.photo_file_name === null
        ? null
        : {
            id: row.photo_id,
            localUri: photoFileUri(row.photo_file_name),
            storagePath: row.photo_storage_path,
            width: row.photo_width,
            height: row.photo_height,
            blurhash: row.photo_blurhash,
            focusX: row.photo_focus_x ?? CENTERED_FOCUS,
            focusY: row.photo_focus_y ?? CENTERED_FOCUS,
          },
  }
}

function assertValid(input: TestimonyInput): void {
  const errors = validateTestimonyInput(input)

  if (hasTestimonyErrors(errors)) {
    throw new TestimonyValidationError(errors)
  }
}

export type CreateTestimonyParams = {
  id: string
  userId: string
  input: TestimonyInput
  storage: TestimonyStorage
  now: string
  // Saved in the same transaction as the testimony, so a failure never leaves a testimony without its photo.
  photo?: PreparedPhotoRow
}

export type PreparedPhotoRow = {
  mediaId: string
  localUri: string
  width: number | null
  height: number | null
  blurhash: string | null
  // Where the list crop sits. Defaults to centered, the same as the column default.
  focusX?: number
  focusY?: number
}

// Where the list crop sits when the user hasn't moved it. Matches the column default in the schema.

// Expects normalized input (see normalizeTestimonyInput). Throws TestimonyValidationError if invalid.
export async function createTestimony(
  db: TestimonyDb,
  params: CreateTestimonyParams,
): Promise<void> {
  assertValid(params.input)

  await db.withExclusiveTransactionAsync(async txn => {
    await txn.runAsync(
      `INSERT INTO testimonies
         (id, user_id, title, body, occurred_year, occurred_month, storage,
          created_at, updated_at, deleted_at, server_updated_at, server_remove_pending, dirty)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 0, 1)`,
      [
        params.id,
        params.userId,
        params.input.title,
        params.input.body,
        params.input.occurredYear,
        params.input.occurredMonth,
        params.storage,
        params.now,
        params.now,
      ],
    )

    if (params.photo !== undefined) {
      await txn.runAsync(
        `INSERT INTO testimony_media (id, testimony_id, position, local_file_name, storage_path, width, height, blurhash, focus_x, focus_y, dirty)
         VALUES (?, ?, 0, ?, NULL, ?, ?, ?, ?, ?, 1)`,
        [
          params.photo.mediaId,
          params.id,
          fileNameOf(params.photo.localUri),
          params.photo.width,
          params.photo.height,
          params.photo.blurhash,
          params.photo.focusX ?? CENTERED_FOCUS,
          params.photo.focusY ?? CENTERED_FOCUS,
        ],
      )
    }
  })
}

export type UpdateTestimonyParams = {
  id: string
  userId: string
  input: TestimonyInput
  now: string
}

// Returns false when no live testimony matches (missing, another user's, or deleted).
export async function updateTestimony(
  db: TestimonyDb,
  params: UpdateTestimonyParams,
): Promise<boolean> {
  assertValid(params.input)

  const result = await db.runAsync(
    `UPDATE testimonies
        SET title = ?, body = ?, occurred_year = ?, occurred_month = ?, updated_at = ?, dirty = 1,
            push_failures = 0,
            sync_error = CASE WHEN sync_error = 'push_failed' THEN NULL ELSE sync_error END
      WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
    [
      params.input.title,
      params.input.body,
      params.input.occurredYear,
      params.input.occurredMonth,
      params.now,
      params.id,
      params.userId,
    ],
  )

  return result.changes > 0
}

// Soft delete: the row stays with deleted_at set, so an older edit syncing later can't bring it back.
// A scheduled job purges it later. Returns false when no live testimony matches.
export async function softDeleteTestimony(
  db: TestimonyDb,
  params: { id: string; userId: string; now: string },
): Promise<boolean> {
  const result = await db.runAsync(
    `UPDATE testimonies
        SET deleted_at = ?, updated_at = ?, dirty = 1
      WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
    [params.now, params.now, params.id, params.userId],
  )

  return result.changes > 0
}

// Synced testimonies with changes the server doesn't have yet: new or edited, or with a photo
// still waiting to upload. Pending deletes are left out, since the user already chose to delete them.
export async function listUnsyncedTestimonyIds(
  db: TestimonyDb,
  userId: string,
): Promise<string[]> {
  const rows = await db.getAllAsync<{ id: string }>(
    `SELECT t.id FROM testimonies t
      WHERE t.user_id = ? AND t.storage = 'synced' AND t.deleted_at IS NULL
        AND (t.dirty = 1 OR EXISTS (
          SELECT 1 FROM testimony_media m
           WHERE m.testimony_id = t.id AND (m.dirty = 1 OR m.focus_dirty = 1)
        ))`,
    [userId],
  )

  return rows.map(row => row.id)
}

// Soft-deletes every unsynced testimony. The sync engine removes the server copies on the next sync,
// so they're removed once the user signs in again. Returns how many were deleted.
export async function deleteUnsyncedTestimonies(
  db: TestimonyDb,
  params: { userId: string; now: string },
): Promise<number> {
  const ids = await listUnsyncedTestimonyIds(db, params.userId)
  let deleted = 0

  for (const id of ids) {
    if (
      await softDeleteTestimony(db, {
        id,
        userId: params.userId,
        now: params.now,
      })
    ) {
      deleted += 1
    }
  }

  return deleted
}

// Removes everything this device holds for one account: its testimonies, photo rows and files, drafts,
// pending photo removals, and sync cursors. Used after the server has deleted the account, so nothing
// about the account stays on the device. Other accounts' data is left alone.
export async function deleteAllLocalTestimonyData(
  db: TestimonyDb,
  userId: string,
): Promise<void> {
  const files = await db.getAllAsync<{ local_file_name: string }>(
    `SELECT m.local_file_name FROM testimony_media m
     JOIN testimonies t ON t.id = m.testimony_id
     WHERE t.user_id = ? AND m.local_file_name <> ''`,
    [userId],
  )

  await db.withExclusiveTransactionAsync(async txn => {
    await txn.runAsync(
      'DELETE FROM testimony_media WHERE testimony_id IN (SELECT id FROM testimonies WHERE user_id = ?)',
      [userId],
    )
    await txn.runAsync('DELETE FROM testimonies WHERE user_id = ?', [userId])
    await txn.runAsync('DELETE FROM testimony_drafts WHERE user_id = ?', [
      userId,
    ])
    // Photo paths are stored as "<user id>/...", so this matches only this account's removals.
    await txn.runAsync(
      'DELETE FROM testimony_media_removals WHERE storage_path LIKE ?',
      [`${userId}/%`],
    )
    await txn.runAsync('DELETE FROM testimony_sync_state WHERE key LIKE ?', [
      `${userId}:%`,
    ])
  })

  // Files go only after their rows are gone, so a failed transaction never leaves rows pointing at deleted files.
  await deleteUnreferencedPhotoFiles(
    db,
    files.map(row => row.local_file_name),
  )
}

// The user chose to keep a stale testimony on this device. Clears the review flag and leaves it device-only.
export async function keepStaleTestimony(
  db: TestimonyDb,
  params: { id: string; userId: string },
): Promise<void> {
  await db.runAsync(
    'UPDATE testimonies SET needs_review = 0 WHERE id = ? AND user_id = ? AND needs_review = 1',
    [params.id, params.userId],
  )
}

// Switches between 'synced' and 'device_only'. Moving to device_only marks the server copy for removal.
// Moving back to synced clears that mark, and the next sync uploads the testimony and its photo.
// server_updated_at is cleared too: the sync engine then treats the row as new to the server, so
// it upserts instead of assuming another device removed it.
export async function setTestimonyStorage(
  db: TestimonyDb,
  params: {
    id: string
    userId: string
    storage: TestimonyStorage
    now: string
  },
): Promise<boolean> {
  const removeServerCopy = params.storage === 'device_only' ? 1 : 0

  const result = await db.runAsync(
    `UPDATE testimonies
        SET storage = ?, server_remove_pending = ?, server_updated_at = NULL, needs_review = 0, updated_at = ?, dirty = 1
      WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
    [params.storage, removeServerCopy, params.now, params.id, params.userId],
  )

  return result.changes > 0
}

// The storage choice the user last saved on a new testimony, kept per user on this device.
// It lives in testimony_sync_state, the device's per-user key/value table, so it needs no migration.
// Returns null when nothing was saved yet.
export async function getLastNewStorage(
  db: TestimonyDb,
  userId: string,
): Promise<TestimonyStorage | null> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM testimony_sync_state WHERE key = ?',
    [lastNewStorageKey(userId)],
  )

  return row?.value === 'synced' || row?.value === 'device_only'
    ? row.value
    : null
}

export async function setLastNewStorage(
  db: TestimonyDb,
  userId: string,
  storage: TestimonyStorage,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO testimony_sync_state (key, value) VALUES (?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
    [lastNewStorageKey(userId), storage],
  )
}

function lastNewStorageKey(userId: string): string {
  return `${userId}:last_new_storage`
}

// Draft keys: 'new' for a new testimony, or the testimony id for an edit.
export const NEW_DRAFT_KEY = 'new'

// Returns the saved draft, or null. A draft whose base_updated_at no longer matches the testimony's
// (the testimony changed since the edit started) is deleted and not returned.
export async function loadTestimonyDraft(
  db: TestimonyDb,
  params: { userId: string; draftKey: string; baseUpdatedAt: string | null },
): Promise<TestimonyDraft | null> {
  const row = await db.getFirstAsync<{
    base_updated_at: string | null
    title: string | null
    body: string
    occurred_year: number | null
    occurred_month: number | null
    storage: TestimonyStorage
  }>(
    `SELECT base_updated_at, title, body, occurred_year, occurred_month, storage
       FROM testimony_drafts WHERE user_id = ? AND draft_key = ?`,
    [params.userId, params.draftKey],
  )

  if (row === null) {
    return null
  }

  if (row.base_updated_at !== params.baseUpdatedAt) {
    await deleteTestimonyDraft(db, params)
    return null
  }

  return {
    title: row.title ?? '',
    body: row.body,
    occurredYear: row.occurred_year,
    occurredMonth: row.occurred_month,
    storage: row.storage,
  }
}

export async function saveTestimonyDraft(
  db: TestimonyDb,
  params: {
    userId: string
    draftKey: string
    baseUpdatedAt: string | null
    draft: TestimonyDraft
    now: string
  },
): Promise<void> {
  await db.runAsync(
    `INSERT INTO testimony_drafts
       (user_id, draft_key, base_updated_at, title, body, occurred_year, occurred_month, storage, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_id, draft_key) DO UPDATE SET
       base_updated_at = excluded.base_updated_at,
       title = excluded.title,
       body = excluded.body,
       occurred_year = excluded.occurred_year,
       occurred_month = excluded.occurred_month,
       storage = excluded.storage,
       updated_at = excluded.updated_at`,
    [
      params.userId,
      params.draftKey,
      params.baseUpdatedAt,
      params.draft.title === '' ? null : params.draft.title,
      params.draft.body,
      params.draft.occurredYear,
      params.draft.occurredMonth,
      params.draft.storage,
      params.now,
    ],
  )
}

export async function deleteTestimonyDraft(
  db: TestimonyDb,
  params: { userId: string; draftKey: string },
): Promise<void> {
  await db.runAsync(
    'DELETE FROM testimony_drafts WHERE user_id = ? AND draft_key = ?',
    [params.userId, params.draftKey],
  )
}

export type SetTestimonyPhotoParams = {
  testimonyId: string
  userId: string
  mediaId: string
  localUri: string
  width: number | null
  height: number | null
  blurhash: string | null
  // Defaults to centered when omitted.
  focusX?: number
  focusY?: number
  now: string
}

// Attaches the single photo, replacing any existing one. The old server path (if any) is recorded
// for removal by sync. Throws if the testimony doesn't exist or isn't the caller's.
export async function setTestimonyPhoto(
  db: TestimonyDb,
  params: SetTestimonyPhotoParams,
): Promise<void> {
  let replacedUris: string[] = []

  await db.withExclusiveTransactionAsync(async txn => {
    const owned = await txn.getFirstAsync<{ id: string }>(
      'SELECT id FROM testimonies WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
      [params.testimonyId, params.userId],
    )

    if (owned === null) {
      throw new Error('Testimony not found')
    }

    replacedUris = await localPhotoFileNamesFor(txn, params.testimonyId)

    await recordOldPhotosForRemoval(txn, params.testimonyId, params.now)

    await txn.runAsync('DELETE FROM testimony_media WHERE testimony_id = ?', [
      params.testimonyId,
    ])

    await txn.runAsync(
      `INSERT INTO testimony_media (id, testimony_id, position, local_file_name, storage_path, width, height, blurhash, focus_x, focus_y, dirty)
       VALUES (?, ?, 0, ?, NULL, ?, ?, ?, ?, ?, 1)`,
      [
        params.mediaId,
        params.testimonyId,
        fileNameOf(params.localUri),
        params.width,
        params.height,
        params.blurhash,
        params.focusX ?? CENTERED_FOCUS,
        params.focusY ?? CENTERED_FOCUS,
      ],
    )

    await txn.runAsync(
      // A new or removed photo resolves a missing-photo problem, so the flag is cleared here.
      'UPDATE testimonies SET updated_at = ?, dirty = 1, sync_error = NULL, push_failures = 0 WHERE id = ?',
      [params.now, params.testimonyId],
    )
  })

  // Only after the new row is saved, so a failed save never leaves a testimony pointing at a deleted file.
  await deleteUnreferencedPhotoFiles(db, replacedUris)
}

// Moves the list crop of the testimony's current photo. Only the crop changes: the photo file and its server
// path are left alone, so no photo is re-uploaded or removed. The crop is marked so sync sends it to the server.
// Returns false when the testimony has no photo or isn't the caller's.
export async function setTestimonyPhotoFocus(
  db: TestimonyDb,
  params: {
    testimonyId: string
    userId: string
    focusX: number
    focusY: number
  },
): Promise<boolean> {
  const result = await db.runAsync(
    `UPDATE testimony_media SET focus_x = ?, focus_y = ?, focus_dirty = 1
      WHERE testimony_id = ? AND position = 0
        AND testimony_id IN (SELECT id FROM testimonies WHERE id = ? AND user_id = ?)`,
    [
      params.focusX,
      params.focusY,
      params.testimonyId,
      params.testimonyId,
      params.userId,
    ],
  )

  return result.changes > 0
}

// Removes the photo from a testimony. Returns false if the testimony isn't the caller's.
export async function removeTestimonyPhoto(
  db: TestimonyDb,
  params: { testimonyId: string; userId: string; now: string },
): Promise<boolean> {
  let removed = false
  let removedUris: string[] = []

  await db.withExclusiveTransactionAsync(async txn => {
    const owned = await txn.getFirstAsync<{ id: string }>(
      'SELECT id FROM testimonies WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
      [params.testimonyId, params.userId],
    )

    if (owned === null) {
      return
    }

    removedUris = await localPhotoFileNamesFor(txn, params.testimonyId)

    await recordOldPhotosForRemoval(txn, params.testimonyId, params.now)

    await txn.runAsync('DELETE FROM testimony_media WHERE testimony_id = ?', [
      params.testimonyId,
    ])

    await txn.runAsync(
      // A new or removed photo resolves a missing-photo problem, so the flag is cleared here.
      'UPDATE testimonies SET updated_at = ?, dirty = 1, sync_error = NULL, push_failures = 0 WHERE id = ?',
      [params.now, params.testimonyId],
    )

    removed = true
  })

  await deleteUnreferencedPhotoFiles(db, removedUris)

  return removed
}

async function recordOldPhotosForRemoval(
  txn: TestimonyDb,
  testimonyId: string,
  now: string,
): Promise<void> {
  const old = await txn.getAllAsync<{ storage_path: string }>(
    'SELECT storage_path FROM testimony_media WHERE testimony_id = ? AND storage_path IS NOT NULL',
    [testimonyId],
  )

  for (const { storage_path } of old) {
    await txn.runAsync(
      'INSERT OR IGNORE INTO testimony_media_removals (storage_path, removed_at) VALUES (?, ?)',
      [storage_path, now],
    )
  }
}

export type ListTestimoniesOptions = {
  // 'happened' (default): by happened date, newest first, undated last, then created date.
  // 'created': by created date, newest first.
  sort?: 'happened' | 'created'
  // A happened year, or 'undated' for testimonies with no happened date.
  year?: number | 'undated'
  // Free text matched against title and body. Blank means no search.
  search?: string
}

// Common words that match almost every testimony. Dropped from a search when it has other words, so "the goodness of God" searches for "goodness" and "God".
const SEARCH_STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'but',
  'by',
  'for',
  'from',
  'had',
  'has',
  'have',
  'he',
  'her',
  'his',
  'i',
  'if',
  'in',
  'into',
  'is',
  'it',
  'its',
  'me',
  'my',
  'of',
  'on',
  'or',
  'our',
  'she',
  'so',
  'that',
  'the',
  'their',
  'them',
  'then',
  'there',
  'these',
  'they',
  'this',
  'to',
  'us',
  'was',
  'we',
  'were',
  'what',
  'when',
  'which',
  'who',
  'will',
  'with',
  'you',
  'your',
])

// Turns free text into an FTS5 query. Every word must match. Stop words are dropped when other words remain,
// and only the last word is a prefix, so the search narrows as the user types. Quotes are removed, and words with
// no letters or digits are dropped, so user input can't break the query syntax.
export function buildSearchQuery(search: string): string | null {
  const words = search
    .replace(/"/g, ' ')
    .split(/\s+/)
    .filter(word => /[\p{L}\p{N}]/u.test(word))

  if (words.length === 0) {
    return null
  }

  const meaningful = words.filter(
    word => !SEARCH_STOP_WORDS.has(word.toLowerCase()),
  )
  const terms = meaningful.length > 0 ? meaningful : words

  return terms
    .map((term, index) =>
      index === terms.length - 1 ? `"${term}"*` : `"${term}"`,
    )
    .join(' ')
}

// Live testimonies for one user, in the requested order. Soft-deleted rows are excluded.
export async function listTestimonies(
  db: TestimonyDb,
  userId: string,
  { sort = 'happened', year, search }: ListTestimoniesOptions = {},
): Promise<Testimony[]> {
  const conditions = ['t.user_id = ?', 't.deleted_at IS NULL']
  const params: SqlParam[] = [userId]

  if (year === 'undated') {
    conditions.push('t.occurred_year IS NULL')
  } else if (year !== undefined) {
    conditions.push('t.occurred_year = ?')
    params.push(year)
  }

  const ftsQuery = search === undefined ? null : buildSearchQuery(search)
  if (ftsQuery !== null) {
    conditions.push(
      't.id IN (SELECT id FROM testimonies_fts WHERE testimonies_fts MATCH ?)',
    )
    params.push(ftsQuery)
  }

  const order =
    sort === 'created'
      ? 't.created_at DESC'
      : 't.occurred_year DESC, t.occurred_month DESC, t.created_at DESC'

  const rows = await db.getAllAsync<TestimonyRow>(
    `${SELECT_TESTIMONY}
     WHERE ${conditions.join(' AND ')}
     ORDER BY ${order}`,
    params,
  )

  return rows.map(rowToTestimony)
}

// The rows that can match an anniversary: live, with a month and year. Reads only the fields the reminders need, so the
// reminders can resync on every app open without loading every testimony's body.
export async function listAnniversaryRows(
  db: TestimonyDb,
  userId: string,
): Promise<AnniversaryRow[]> {
  const rows = await db.getAllAsync<{
    id: string
    occurred_year: number
    occurred_month: number
    created_at: string
  }>(
    `SELECT id, occurred_year, occurred_month, created_at
       FROM testimonies
      WHERE user_id = ? AND deleted_at IS NULL
        AND occurred_year IS NOT NULL AND occurred_month IS NOT NULL`,
    [userId],
  )

  return rows.map(row => ({
    id: row.id,
    occurredYear: row.occurred_year,
    occurredMonth: row.occurred_month,
    createdAt: row.created_at,
    deletedAt: null,
  }))
}

export type TestimonyHighlights = {
  // Null when the search didn't match in that field.
  title: HighlightSegment[] | null
  body: HighlightSegment[] | null
}

// The matched parts of each testimony's title and body, for the search results. Uses the same query as listTestimonies,
// so every id here is also in the list. Blank search returns an empty map.
export async function searchHighlights(
  db: TestimonyDb,
  userId: string,
  search: string,
): Promise<Map<string, TestimonyHighlights>> {
  const ftsQuery = buildSearchQuery(search)
  const highlights = new Map<string, TestimonyHighlights>()

  if (ftsQuery === null) {
    return highlights
  }

  // Column 1 is the title and column 2 the body. Title snippets are long enough to show the whole title.
  const rows = await db.getAllAsync<{
    id: string
    title_snippet: string | null
    body_snippet: string | null
  }>(
    `SELECT testimonies_fts.id AS id,
            snippet(testimonies_fts, 1, ?, ?, '…', 64) AS title_snippet,
            snippet(testimonies_fts, 2, ?, ?, '…', 16) AS body_snippet
       FROM testimonies_fts
       JOIN testimonies t ON t.id = testimonies_fts.id
      WHERE testimonies_fts MATCH ? AND t.user_id = ? AND t.deleted_at IS NULL`,
    [
      HIGHLIGHT_START,
      HIGHLIGHT_END,
      HIGHLIGHT_START,
      HIGHLIGHT_END,
      ftsQuery,
      userId,
    ],
  )

  for (const row of rows) {
    highlights.set(row.id, {
      title: parseHighlight(row.title_snippet),
      body: parseHighlight(row.body_snippet),
    })
  }

  return highlights
}

export type TestimonyDateCount = {
  // Null for undated testimonies.
  year: number | null
  // Null when only the year is known, or the testimony is undated.
  month: number | null
  count: number
}

// Live testimony counts per happened month, newest first, undated last. Feeds the year chips, the section headers, and the jump-to sheet.
export async function countTestimoniesByDate(
  db: TestimonyDb,
  userId: string,
): Promise<TestimonyDateCount[]> {
  return db.getAllAsync<TestimonyDateCount>(
    `SELECT t.occurred_year AS year, t.occurred_month AS month, COUNT(*) AS count
       FROM testimonies t
      WHERE t.user_id = ? AND t.deleted_at IS NULL
      GROUP BY t.occurred_year, t.occurred_month
      ORDER BY t.occurred_year DESC, t.occurred_month DESC`,
    [userId],
  )
}

// A single live testimony for one user, or null.
export async function getTestimony(
  db: TestimonyDb,
  userId: string,
  id: string,
): Promise<Testimony | null> {
  const row = await db.getFirstAsync<TestimonyRow>(
    `${SELECT_TESTIMONY}
     WHERE t.id = ? AND t.user_id = ? AND t.deleted_at IS NULL`,
    [id, userId],
  )

  return row === null ? null : rowToTestimony(row)
}
