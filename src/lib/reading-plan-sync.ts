import { applyPlanChoice, getActivePlan } from './reading-plan-repository'
import type { ReadingPlanDb } from './reading-plan-schema'
import { queueReadingPlanWrite } from './reading-plan-write-queue'

// The plan choice is one row per user. planId is null when no plan is active.
export type RemoteChoice = {
  planId: string | null
  startDate: string | null
  updatedAt: string
}

export type RemoteProgress = {
  planId: string
  day: number
  completedAt: string | null
  resumeChapter: number | null
  resumeVerse: number | null
  // When the reader last checked or unchecked this day. Null if never touched.
  currentAt: string | null
  updatedAt: string
}

export type ProgressWrite = Omit<RemoteProgress, 'updatedAt'>

export type ReadingPlanRemote = {
  fetchChoice(userId: string): Promise<RemoteChoice | null>
  writeChoice(
    userId: string,
    choice: { planId: string; startDate: string } | null,
  ): Promise<{ updatedAt: string }>
  writeProgress(
    userId: string,
    rows: ProgressWrite[],
  ): Promise<{ planId: string; day: number; updatedAt: string }[]>
  // Returns rows changed at or after `since`. A null `since` returns every row.
  fetchProgressSince(
    userId: string,
    since: string | null,
  ): Promise<RemoteProgress[]>
}

export class NotSignedInError extends Error {
  constructor() {
    super('Reading plan sync needs a signed-in account')
    this.name = 'NotSignedInError'
  }
}

export type ReadingPlanSyncResult = {
  status: 'synced' | 'partial' | 'deferred'
  choicePushed: boolean
  choicePulled: boolean
  progressPushed: number
  progressPulled: number
}

const CHOICE_DIRTY = 'choice_dirty'
const CHOICE_CURSOR = 'choice_cursor'
const PROGRESS_CURSOR = 'progress_cursor'

async function getSyncValue(
  db: ReadingPlanDb,
  userId: string,
  key: string,
): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM reading_sync_state WHERE user_id = ? AND key = ?',
    [userId, key],
  )
  return row ? row.value : null
}

async function setSyncValue(
  db: ReadingPlanDb,
  userId: string,
  key: string,
  value: string,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO reading_sync_state (user_id, key, value) VALUES (?, ?, ?)
     ON CONFLICT (user_id, key) DO UPDATE SET value = excluded.value`,
    [userId, key, value],
  )
}

// True when `candidate` is strictly later than `cursor`. A missing cursor counts as earlier.
function isNewer(candidate: string, cursor: string | null): boolean {
  return cursor === null || Date.parse(candidate) > Date.parse(cursor)
}

type LocalProgressRow = {
  plan_id: string
  day: number
  completed_at: string | null
  resume_chapter: number | null
  resume_verse: number | null
  current_at: string | null
}

// Pushes the local plan choice if it changed. The flag clears only when the local choice
// still matches what was sent, so a change made during the request stays dirty.
async function pushChoice(
  db: ReadingPlanDb,
  remote: ReadingPlanRemote,
  userId: string,
): Promise<boolean> {
  const active = await getActivePlan(db, { userId })
  const written = await remote.writeChoice(userId, active)

  await queueReadingPlanWrite(() =>
    db.withExclusiveTransactionAsync(async txn => {
      const current = await getActivePlan(txn, { userId })
      const unchanged =
        (current === null && active === null) ||
        (current !== null &&
          active !== null &&
          current.planId === active.planId &&
          current.startDate === active.startDate)
      if (unchanged) {
        await setSyncValue(txn, userId, CHOICE_DIRTY, '0')
      }
      await setSyncValue(txn, userId, CHOICE_CURSOR, written.updatedAt)
    }),
  )
  return true
}

// Applies a newer remote choice, unless this device has its own unsent change.
async function pullChoice(
  db: ReadingPlanDb,
  remote: ReadingPlanRemote,
  userId: string,
): Promise<boolean> {
  const remoteChoice = await remote.fetchChoice(userId)
  if (!remoteChoice) return false

  const cursor = await getSyncValue(db, userId, CHOICE_CURSOR)
  if (!isNewer(remoteChoice.updatedAt, cursor)) return false

  await applyPlanChoice(db, {
    userId,
    choice:
      remoteChoice.planId !== null && remoteChoice.startDate !== null
        ? { planId: remoteChoice.planId, startDate: remoteChoice.startDate }
        : null,
  })
  await queueReadingPlanWrite(() =>
    setSyncValue(db, userId, CHOICE_CURSOR, remoteChoice.updatedAt),
  )
  return true
}

// Sends dirty progress rows. A row is marked clean only if its values are the same as when
// it was sent, so a check-off made during the request is still sent next time.
async function pushProgress(
  db: ReadingPlanDb,
  remote: ReadingPlanRemote,
  userId: string,
): Promise<number> {
  const dirty = await db.getAllAsync<LocalProgressRow>(
    `SELECT plan_id, day, completed_at, resume_chapter, resume_verse, current_at
     FROM reading_progress WHERE user_id = ? AND dirty = 1`,
    [userId],
  )
  if (dirty.length === 0) return 0

  const written = await remote.writeProgress(
    userId,
    dirty.map(row => ({
      planId: row.plan_id,
      day: row.day,
      completedAt: row.completed_at,
      resumeChapter: row.resume_chapter,
      resumeVerse: row.resume_verse,
      currentAt: row.current_at,
    })),
  )

  const sentByKey = new Map(
    dirty.map(row => [`${row.plan_id}|${row.day}`, row]),
  )
  await queueReadingPlanWrite(() =>
    db.withExclusiveTransactionAsync(async txn => {
      for (const ack of written) {
        const sent = sentByKey.get(`${ack.planId}|${ack.day}`)
        if (!sent) continue
        await txn.runAsync(
          `UPDATE reading_progress
           SET dirty = 0, server_updated_at = ?
           WHERE user_id = ? AND plan_id = ? AND day = ? AND dirty = 1
             AND completed_at IS ? AND resume_chapter IS ? AND resume_verse IS ? AND current_at IS ?`,
          [
            ack.updatedAt,
            userId,
            sent.plan_id,
            sent.day,
            sent.completed_at,
            sent.resume_chapter,
            sent.resume_verse,
            sent.current_at,
          ],
        )
      }
    }),
  )
  return written.length
}

// Applies remote progress rows, skipping any row that has an unsent local change.
async function pullProgress(
  db: ReadingPlanDb,
  remote: ReadingPlanRemote,
  userId: string,
): Promise<number> {
  const since = await getSyncValue(db, userId, PROGRESS_CURSOR)
  const rows = await remote.fetchProgressSince(userId, since)
  if (rows.length === 0) return 0

  await queueReadingPlanWrite(() =>
    db.withExclusiveTransactionAsync(async txn => {
      for (const row of rows) {
        await txn.runAsync(
          `INSERT INTO reading_progress
             (user_id, plan_id, day, completed_at, resume_chapter, resume_verse, current_at, dirty, server_updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
           ON CONFLICT (user_id, plan_id, day) DO UPDATE SET
             completed_at = excluded.completed_at,
             resume_chapter = excluded.resume_chapter,
             resume_verse = excluded.resume_verse,
             current_at = excluded.current_at,
             server_updated_at = excluded.server_updated_at,
             dirty = 0
           WHERE reading_progress.dirty = 0`,
          [
            userId,
            row.planId,
            row.day,
            row.completedAt,
            row.resumeChapter,
            row.resumeVerse,
            row.currentAt,
            row.updatedAt,
          ],
        )
      }
    }),
  )

  const newest = rows.reduce(
    (latest, row) => (isNewer(row.updatedAt, latest) ? row.updatedAt : latest),
    since as string,
  )
  await queueReadingPlanWrite(() =>
    setSyncValue(db, userId, PROGRESS_CURSOR, newest),
  )
  return rows.length
}

// One sync pass: push the choice, pull the choice, push progress, pull progress.
// Runs must not overlap. The caller serialises them.
export async function runReadingPlanSync(
  db: ReadingPlanDb,
  { userId, remote }: { userId: string | null; remote: ReadingPlanRemote },
): Promise<ReadingPlanSyncResult> {
  const empty: ReadingPlanSyncResult = {
    status: 'deferred',
    choicePushed: false,
    choicePulled: false,
    progressPushed: 0,
    progressPulled: 0,
  }
  if (userId === null) return empty

  const result: ReadingPlanSyncResult = { ...empty, status: 'synced' }
  try {
    if ((await getSyncValue(db, userId, CHOICE_DIRTY)) === '1') {
      result.choicePushed = await pushChoice(db, remote, userId)
    }
    if ((await getSyncValue(db, userId, CHOICE_DIRTY)) !== '1') {
      result.choicePulled = await pullChoice(db, remote, userId)
    }
    result.progressPushed = await pushProgress(db, remote, userId)
    result.progressPulled = await pullProgress(db, remote, userId)
    return result
  } catch (error) {
    if (error instanceof NotSignedInError) {
      return { ...empty }
    }
    return { ...result, status: 'partial' }
  }
}
