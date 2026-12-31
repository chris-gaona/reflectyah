import type { DayDeps } from './reading-day'
import { fetchReadingPassage } from './reading-passage-client'
import { countSavedDays, getSavedDay, saveDay } from './reading-plan-repository'
import type { ReadingPlanDb } from './reading-plan-schema'

// Connects the day logic to the device database and the passage function.
// The rules live in reading-day.ts, so this file only wires them together.
export function createDayDeps(
  db: ReadingPlanDb,
  { userId, planId }: { userId: string; planId: string },
): DayDeps {
  return {
    now: () => new Date(),
    getSavedPayload: async day => {
      const row = await getSavedDay(db, {
        userId,
        planId,
        day,
        now: new Date(),
      })
      return row ? { payload: row.payload, savedUntil: row.expiresAt } : null
    },
    savedCount: () => countSavedDays(db, { now: new Date() }),
    fetchPassage: passageId => fetchReadingPassage(passageId),
    saveDay: input =>
      saveDay(db, {
        userId,
        planId,
        day: input.day,
        passageId: input.passageId,
        payload: input.payload,
        source: input.source,
        now: input.now,
      }),
  }
}
