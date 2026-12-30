import type { PassageResult, PassagePayload } from './reading-passage-result'
import { parseStoredPayload, toPayload } from './reading-passage-result'
import {
  SAVE_LIMIT,
  type SaveOutcome,
  type SaveSource,
} from './reading-plan-repository'

// Rules for getting one day's text onto the screen, and for saving it for offline reading.
// The database and the network are passed in, so tests can use fakes.
// Rules come from docs/bible-reading-plan.md ("Offline use").

export type DayDeps = {
  now: () => Date
  // The saved copy for this day, or null if it isn't saved or has expired. Returns the raw payload text.
  getSavedPayload: (
    day: number,
  ) => Promise<{ payload: string; savedUntil: string } | null>
  // How many days the device holds, across all users and plans.
  savedCount: () => Promise<number>
  fetchPassage: (passageId: string) => Promise<PassageResult>
  saveDay: (input: {
    day: number
    passageId: string
    payload: string
    source: SaveSource
    now: Date
  }) => Promise<SaveOutcome>
}

// What the day screen shows. A saved copy and a fresh fetch both carry the full passage.
export type DayText =
  | { source: 'saved'; passage: PassagePayload; savedUntil: string }
  // saveOutcome says whether the fresh text was kept. 'not_saved_full' means the set is full of chosen saves.
  | { source: 'network'; passage: PassagePayload; saveOutcome: SaveOutcome }
  // The reference still shows on the screen, so the reader can use a printed Bible.
  | { source: 'unavailable'; reason: Exclude<PassageResult['status'], 'ok'> }

// Opening a day: use the saved copy if there is one, otherwise fetch it. A successful fetch is saved
// as an opened day, so it works offline for 14 days at no extra request.
export async function readDayText(
  deps: DayDeps,
  { day, passageId }: { day: number; passageId: string },
): Promise<DayText> {
  const saved = await deps.getSavedPayload(day)
  if (saved) {
    const passage = parseStoredPayload(saved.payload)
    if (passage) {
      return { source: 'saved', passage, savedUntil: saved.savedUntil }
    }
  }

  const now = deps.now()
  const result = await deps.fetchPassage(passageId)
  if (result.status !== 'ok') {
    return { source: 'unavailable', reason: result.status }
  }

  const passage = toPayload(result, now)
  const saveOutcome = await deps.saveDay({
    day,
    passageId,
    payload: JSON.stringify(passage),
    source: 'opened',
    now,
  })
  return { source: 'network', passage, saveOutcome }
}

export type ChosenSaveResult =
  | { status: 'saved' }
  | { status: 'already_saved' }
  // All 14 slots are in use. Nothing was fetched. The UI shows the remove sheet.
  | { status: 'full' }
  | { status: 'unavailable'; reason: Exclude<PassageResult['status'], 'ok'> }

// "Save for offline" on a chosen day. The full check comes first, so a full set doesn't spend a request.
export async function saveDayForOffline(
  deps: DayDeps,
  { day, passageId }: { day: number; passageId: string },
): Promise<ChosenSaveResult> {
  if (await deps.getSavedPayload(day)) {
    return { status: 'already_saved' }
  }
  if ((await deps.savedCount()) >= SAVE_LIMIT) {
    return { status: 'full' }
  }

  const now = deps.now()
  const result = await deps.fetchPassage(passageId)
  if (result.status !== 'ok') {
    return { status: 'unavailable', reason: result.status }
  }

  const outcome = await deps.saveDay({
    day,
    passageId,
    payload: JSON.stringify(toPayload(result, now)),
    source: 'chosen',
    now,
  })

  switch (outcome.status) {
    case 'saved':
      return { status: 'saved' }
    case 'already_saved':
      return { status: 'already_saved' }
    case 'full':
    case 'not_saved_full':
      return { status: 'full' }
  }
}
