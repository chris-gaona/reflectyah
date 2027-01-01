import type { ReadingPlanDb } from './reading-plan-schema'
import { queueReadingPlanWrite } from './reading-plan-write-queue'

// Local store for the reading plan: plan choice, check-offs, resume points, and saved days.
// Pure rules (the queue, the expiry window, the replacement order) sit next to the queries that use them.

// The first release's saved-day limit, per device. Each saved day lasts 14 days.
export const SAVE_LIMIT = 14
export const SAVE_DAYS = 14
const DAY_MS = 24 * 60 * 60 * 1000

export type SaveSource = 'opened' | 'chosen'

export type SaveOutcome =
  // Saved. replacedDay is the oldest opened day that made room, if one did.
  | { status: 'saved'; replacedDay: number | null }
  // The day was already saved. A chosen save upgrades an opened one and keeps its expiry.
  | { status: 'already_saved' }
  // A chosen save with all 14 slots in use. The UI asks the reader to remove one first.
  | { status: 'full' }
  // An opened day with all 14 slots in use by chosen saves. Nothing is saved.
  | { status: 'not_saved_full' }

export type ActivePlan = { planId: string; startDate: string }

export type ReadingProgressRow = {
  day: number
  completedAt: string | null
  resumeChapter: number | null
  resumeVerse: number | null
}

export type SavedDayRow = {
  planId: string
  day: number
  passageId: string
  payload: string
  savedAt: string
  expiresAt: string
  source: SaveSource
}

// The queue: today's reading is the lowest day number not yet checked off.
// Returns null when every day is checked off.
export function nextUncheckedDay(
  completedDays: ReadonlySet<number>,
  totalDays: number,
): number | null {
  for (let day = 1; day <= totalDays; day += 1) {
    if (!completedDays.has(day)) {
      return day
    }
  }
  return null
}

// The expiry time for a save made at `now`.
export function expiryFor(now: Date): string {
  return new Date(now.getTime() + SAVE_DAYS * DAY_MS).toISOString()
}

// Marks the plan choice as changed on this device, so the next sync pushes it.
export async function markChoiceDirty(
  db: ReadingPlanDb,
  { userId }: { userId: string },
): Promise<void> {
  await queueReadingPlanWrite(() =>
    db.runAsync(
      `INSERT INTO reading_sync_state (user_id, key, value) VALUES (?, 'choice_dirty', '1')
       ON CONFLICT (user_id, key) DO UPDATE SET value = '1'`,
      [userId],
    ),
  )
}

// Sets the local plan choice without marking it dirty. Sync uses this to apply a choice from
// another device. `null` means no plan is active. Progress for every plan is kept.
export async function applyPlanChoice(
  db: ReadingPlanDb,
  {
    userId,
    choice,
  }: { userId: string; choice: { planId: string; startDate: string } | null },
): Promise<void> {
  await queueReadingPlanWrite(() =>
    db.withExclusiveTransactionAsync(async txn => {
      await txn.runAsync(
        'UPDATE reading_plan SET is_active = 0 WHERE user_id = ? AND is_active = 1',
        [userId],
      )
      if (choice) {
        await txn.runAsync(
          `INSERT INTO reading_plan (user_id, plan_id, start_date, is_active)
           VALUES (?, ?, ?, 1)
           ON CONFLICT (user_id, plan_id) DO UPDATE SET is_active = 1`,
          [userId, choice.planId, choice.startDate],
        )
      }
    }),
  )
}

// Unchecks every day of the plan and clears its resume points and card day. Rows are marked dirty, so
// the cleared values sync to the other devices. Rows are kept rather than deleted, since sync has no deletes.
export async function clearPlanProgress(
  db: ReadingPlanDb,
  { userId, planId }: { userId: string; planId: string },
): Promise<void> {
  await queueReadingPlanWrite(() =>
    db.runAsync(
      `UPDATE reading_progress
       SET completed_at = NULL, resume_chapter = NULL, resume_verse = NULL, current_at = NULL, dirty = 1
       WHERE user_id = ? AND plan_id = ?`,
      [userId, planId],
    ),
  )
}

// Makes `planId` the user's only active plan. Progress for every plan is kept.
export async function startPlan(
  db: ReadingPlanDb,
  {
    userId,
    planId,
    startDate,
  }: { userId: string; planId: string; startDate: string },
): Promise<void> {
  await applyPlanChoice(db, { userId, choice: { planId, startDate } })
  await markChoiceDirty(db, { userId })
  // A new start clears the card's day, so it shows the first unchecked day again. Check-offs stay.
  // The rows are marked dirty so the cleared value syncs to the other devices.
  await queueReadingPlanWrite(() =>
    db.runAsync(
      `UPDATE reading_progress SET current_at = NULL, dirty = 1
       WHERE user_id = ? AND plan_id = ? AND current_at IS NOT NULL`,
      [userId, planId],
    ),
  )
}

// Stops the active plan and clears its progress: check-offs, resume points and card day. Starting it
// again begins with every day unchecked. Only the plan being stopped is cleared.
export async function stopPlan(
  db: ReadingPlanDb,
  { userId }: { userId: string },
): Promise<void> {
  const active = await getActivePlan(db, { userId })
  await applyPlanChoice(db, { userId, choice: null })
  await markChoiceDirty(db, { userId })
  if (active !== null) {
    await clearPlanProgress(db, { userId, planId: active.planId })
  }
}

export async function getActivePlan(
  db: ReadingPlanDb,
  { userId }: { userId: string },
): Promise<ActivePlan | null> {
  const row = await db.getFirstAsync<{ plan_id: string; start_date: string }>(
    'SELECT plan_id, start_date FROM reading_plan WHERE user_id = ? AND is_active = 1',
    [userId],
  )
  return row ? { planId: row.plan_id, startDate: row.start_date } : null
}

export async function listProgress(
  db: ReadingPlanDb,
  { userId, planId }: { userId: string; planId: string },
): Promise<ReadingProgressRow[]> {
  const rows = await db.getAllAsync<{
    day: number
    completed_at: string | null
    resume_chapter: number | null
    resume_verse: number | null
  }>(
    `SELECT day, completed_at, resume_chapter, resume_verse
     FROM reading_progress WHERE user_id = ? AND plan_id = ? ORDER BY day`,
    [userId, planId],
  )
  return rows.map(row => ({
    day: row.day,
    completedAt: row.completed_at,
    resumeChapter: row.resume_chapter,
    resumeVerse: row.resume_verse,
  }))
}

// Today's reading for the plan: the next unchecked day in the queue.
export async function getTodayDay(
  db: ReadingPlanDb,
  {
    userId,
    planId,
    totalDays,
  }: { userId: string; planId: string; totalDays: number },
): Promise<number | null> {
  const progress = await listProgress(db, { userId, planId })
  const completed = new Set(
    progress.filter(row => row.completedAt !== null).map(row => row.day),
  )
  return nextUncheckedDay(completed, totalDays)
}

// Returns the day the card should show: the day checked or unchecked most recently. Null if no day has
// been touched, so the caller falls back to the first unchecked day.
export async function getCurrentDay(
  db: ReadingPlanDb,
  { userId, planId }: { userId: string; planId: string },
): Promise<number | null> {
  const row = await db.getFirstAsync<{ day: number }>(
    `SELECT day FROM reading_progress
     WHERE user_id = ? AND plan_id = ? AND current_at IS NOT NULL
     ORDER BY current_at DESC LIMIT 1`,
    [userId, planId],
  )
  return row ? row.day : null
}

// Checks a day off, or unchecks it. Checking off clears the resume point, since the day is finished.
// Either way the day becomes the card's current day, so the card follows the reader's last change.
export async function setDayCompleted(
  db: ReadingPlanDb,
  {
    userId,
    planId,
    day,
    completed,
    now,
  }: {
    userId: string
    planId: string
    day: number
    completed: boolean
    now: Date
  },
): Promise<void> {
  const completedAt = completed ? now.toISOString() : null
  await queueReadingPlanWrite(() =>
    db.runAsync(
      `INSERT INTO reading_progress (user_id, plan_id, day, completed_at, resume_chapter, resume_verse, current_at, dirty)
       VALUES (?, ?, ?, ?, NULL, NULL, ?, 1)
       ON CONFLICT (user_id, plan_id, day) DO UPDATE SET
         completed_at = excluded.completed_at,
         resume_chapter = NULL,
         resume_verse = NULL,
         current_at = excluded.current_at,
         dirty = 1`,
      [userId, planId, day, completedAt, now.toISOString()],
    ),
  )
}

// Records where the reader stopped inside a day. Doesn't check the day off or move the queue.
export async function saveResumePoint(
  db: ReadingPlanDb,
  {
    userId,
    planId,
    day,
    chapter,
    verse,
  }: {
    userId: string
    planId: string
    day: number
    chapter: number
    verse: number
  },
): Promise<void> {
  // Scrolling saves often. The queue keeps this write from meeting another one on the same file.
  await queueReadingPlanWrite(() =>
    db.runAsync(
      `INSERT INTO reading_progress (user_id, plan_id, day, resume_chapter, resume_verse, dirty)
       VALUES (?, ?, ?, ?, ?, 1)
       ON CONFLICT (user_id, plan_id, day) DO UPDATE SET
         resume_chapter = excluded.resume_chapter,
         resume_verse = excluded.resume_verse,
         dirty = 1`,
      [userId, planId, day, chapter, verse],
    ),
  )
}

// Removes expired saved days. Runs inside a write, so it doesn't queue itself.
async function purgeExpired(db: ReadingPlanDb, nowIso: string): Promise<void> {
  await db.runAsync('DELETE FROM reading_saved_day WHERE expires_at <= ?', [
    nowIso,
  ])
}

// The read paths purge expired days first, and that purge is a write, so it goes through the queue.
async function purgeExpiredQueued(
  db: ReadingPlanDb,
  nowIso: string,
): Promise<void> {
  await queueReadingPlanWrite(() => purgeExpired(db, nowIso))
}

// Saves a day's passage for offline reading, following the rules in bible-reading-plan.md.
// Opened days replace the oldest opened day when the device is full. Chosen saves never do.
export async function saveDay(
  db: ReadingPlanDb,
  {
    userId,
    planId,
    day,
    passageId,
    payload,
    source,
    now,
  }: {
    userId: string
    planId: string
    day: number
    passageId: string
    payload: string
    source: SaveSource
    now: Date
  },
): Promise<SaveOutcome> {
  const nowIso = now.toISOString()
  let outcome: SaveOutcome | undefined

  await queueReadingPlanWrite(() =>
    db.withExclusiveTransactionAsync(async txn => {
      await purgeExpired(txn, nowIso)

      const existing = await txn.getFirstAsync<{ source: SaveSource }>(
        'SELECT source FROM reading_saved_day WHERE user_id = ? AND plan_id = ? AND day = ?',
        [userId, planId, day],
      )
      if (existing) {
        if (source === 'chosen' && existing.source === 'opened') {
          await txn.runAsync(
            "UPDATE reading_saved_day SET source = 'chosen' WHERE user_id = ? AND plan_id = ? AND day = ?",
            [userId, planId, day],
          )
        }
        outcome = { status: 'already_saved' }
        return
      }

      const countRow = await txn.getFirstAsync<{ n: number }>(
        'SELECT COUNT(*) AS n FROM reading_saved_day',
        [],
      )
      const count = countRow?.n ?? 0
      let replacedDay: number | null = null

      if (count >= SAVE_LIMIT) {
        if (source === 'chosen') {
          outcome = { status: 'full' }
          return
        }
        const oldestOpened = await txn.getFirstAsync<{
          user_id: string
          plan_id: string
          day: number
        }>(
          `SELECT user_id, plan_id, day FROM reading_saved_day
         WHERE source = 'opened' ORDER BY saved_at ASC LIMIT 1`,
          [],
        )
        if (!oldestOpened) {
          outcome = { status: 'not_saved_full' }
          return
        }
        await txn.runAsync(
          'DELETE FROM reading_saved_day WHERE user_id = ? AND plan_id = ? AND day = ?',
          [oldestOpened.user_id, oldestOpened.plan_id, oldestOpened.day],
        )
        replacedDay = oldestOpened.day
      }

      await txn.runAsync(
        `INSERT INTO reading_saved_day (user_id, plan_id, day, passage_id, payload, saved_at, expires_at, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          planId,
          day,
          passageId,
          payload,
          nowIso,
          expiryFor(now),
          source,
        ],
      )
      outcome = { status: 'saved', replacedDay }
    }),
  )

  return outcome ?? { status: 'not_saved_full' }
}

// Saved days that haven't expired, in day order.
export async function listSavedDays(
  db: ReadingPlanDb,
  { userId, now }: { userId: string; now: Date },
): Promise<SavedDayRow[]> {
  const nowIso = now.toISOString()
  await purgeExpiredQueued(db, nowIso)
  const rows = await db.getAllAsync<{
    plan_id: string
    day: number
    passage_id: string
    payload: string
    saved_at: string
    expires_at: string
    source: SaveSource
  }>(
    `SELECT plan_id, day, passage_id, payload, saved_at, expires_at, source
     FROM reading_saved_day WHERE user_id = ? ORDER BY plan_id, day`,
    [userId],
  )
  return rows.map(row => ({
    planId: row.plan_id,
    day: row.day,
    passageId: row.passage_id,
    payload: row.payload,
    savedAt: row.saved_at,
    expiresAt: row.expires_at,
    source: row.source,
  }))
}

// The saved copy for one day, or null if it isn't saved or has expired.
export async function getSavedDay(
  db: ReadingPlanDb,
  {
    userId,
    planId,
    day,
    now,
  }: { userId: string; planId: string; day: number; now: Date },
): Promise<SavedDayRow | null> {
  const nowIso = now.toISOString()
  await purgeExpiredQueued(db, nowIso)
  const row = await db.getFirstAsync<{
    passage_id: string
    payload: string
    saved_at: string
    expires_at: string
    source: SaveSource
  }>(
    `SELECT passage_id, payload, saved_at, expires_at, source
     FROM reading_saved_day WHERE user_id = ? AND plan_id = ? AND day = ?`,
    [userId, planId, day],
  )
  if (!row) {
    return null
  }
  return {
    planId,
    day,
    passageId: row.passage_id,
    payload: row.payload,
    savedAt: row.saved_at,
    expiresAt: row.expires_at,
    source: row.source,
  }
}

// How many saved days the device holds right now, across every user and plan. Expired days aren't counted.
export async function countSavedDays(
  db: ReadingPlanDb,
  { now }: { now: Date },
): Promise<number> {
  await purgeExpiredQueued(db, now.toISOString())
  const row = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM reading_saved_day',
    [],
  )
  return row?.n ?? 0
}

// Removes one saved day. The reader chose this, so it always works, even offline.
export async function removeSavedDay(
  db: ReadingPlanDb,
  { userId, planId, day }: { userId: string; planId: string; day: number },
): Promise<void> {
  await queueReadingPlanWrite(() =>
    db.runAsync(
      'DELETE FROM reading_saved_day WHERE user_id = ? AND plan_id = ? AND day = ?',
      [userId, planId, day],
    ),
  )
}

export async function removeAllSavedDays(
  db: ReadingPlanDb,
  { userId }: { userId: string },
): Promise<void> {
  await queueReadingPlanWrite(() =>
    db.runAsync('DELETE FROM reading_saved_day WHERE user_id = ?', [userId]),
  )
}

// Sign-out and account deletion: removes every reading-plan row on this device for the user.
export async function clearReadingPlanData(
  db: ReadingPlanDb,
  { userId }: { userId: string },
): Promise<void> {
  await queueReadingPlanWrite(() =>
    db.withExclusiveTransactionAsync(async txn => {
      await txn.runAsync('DELETE FROM reading_saved_day WHERE user_id = ?', [
        userId,
      ])
      await txn.runAsync('DELETE FROM reading_progress WHERE user_id = ?', [
        userId,
      ])
      await txn.runAsync('DELETE FROM reading_plan WHERE user_id = ?', [userId])
    }),
  )
}
