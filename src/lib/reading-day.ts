import type {
  DayPayload,
  PassageResult,
  PassagePayload,
} from './reading-passage-result'
import { parseStoredDay, toPayload } from './reading-passage-result'
import {
  SAVE_LIMIT,
  type SaveOutcome,
  type SaveSource,
} from './reading-plan-repository'

// Rules for getting one day's text onto the screen, and for saving it for offline reading.
// The database and the network are passed in, so tests can use fakes.
// Rules come from docs/bible-reading-plan.md ("Offline use").
//
// A day is one or two contiguous runs of the Bible. Each run is one passage request, so a day's
// text is a list of passages, one per run, in reading order.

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

export type UnavailableReason = Exclude<PassageResult['status'], 'ok'>

// What the day screen shows. A saved copy and a fresh fetch both carry the full day.
export type DayText =
  | { source: 'saved'; passages: DayPayload; savedUntil: string }
  // saveOutcome says whether the fresh text was kept. 'not_saved_full' means the set is full of chosen saves.
  | { source: 'network'; passages: DayPayload; saveOutcome: SaveOutcome }
  // The reference still shows on the screen, so the reader can use a printed Bible.
  | { source: 'unavailable'; reason: UnavailableReason }

// Fetches every run in order. Stops at the first failure, so a partly loaded day is never saved.
async function fetchRuns(
  deps: DayDeps,
  passageIds: readonly string[],
): Promise<
  | { ok: true; passages: PassagePayload[] }
  | { ok: false; reason: UnavailableReason }
> {
  const now = deps.now()
  const passages: PassagePayload[] = []
  for (const passageId of passageIds) {
    const result = await deps.fetchPassage(passageId)
    if (result.status !== 'ok') {
      return { ok: false, reason: result.status }
    }
    passages.push(toPayload(result, now))
  }
  return { ok: true, passages }
}

// Opening a day: use the saved copy if there is one, otherwise fetch every run. A successful read is
// saved as an opened day, so it works offline for 14 days at no extra request.
export async function readDayText(
  deps: DayDeps,
  { day, passageIds }: { day: number; passageIds: readonly string[] },
): Promise<DayText> {
  const saved = await deps.getSavedPayload(day)
  if (saved) {
    const passages = parseStoredDay(saved.payload)
    if (passages) {
      return { source: 'saved', passages, savedUntil: saved.savedUntil }
    }
  }

  const fetched = await fetchRuns(deps, passageIds)
  if (!fetched.ok) {
    return { source: 'unavailable', reason: fetched.reason }
  }

  const saveOutcome = await deps.saveDay({
    day,
    passageId: passageIds.join(','),
    payload: JSON.stringify(fetched.passages),
    source: 'opened',
    now: deps.now(),
  })
  return { source: 'network', passages: fetched.passages, saveOutcome }
}

export type ChosenSaveResult =
  | { status: 'saved' }
  | { status: 'already_saved' }
  // All 14 slots are in use. Nothing was fetched. The reader frees a slot by removing a saved day in the reading plan.
  | { status: 'full' }
  | { status: 'unavailable'; reason: UnavailableReason }

export const UNAVAILABLE_MESSAGES: Record<UnavailableReason, string> = {
  offline:
    "Connect to the internet to read today's passage. Marking it as read still works.",
  anonymous: 'Sign in to read this passage.',
  quota: "You've reached today's limit for passages. Try again tomorrow.",
  not_found: "We couldn't find this passage.",
  error: "We couldn't load this passage. Try again.",
}

// The line shown after "Save for offline", on the day screen and in the plan list.
export function saveResultMessage(result: ChosenSaveResult): string {
  switch (result.status) {
    case 'saved':
      return 'Saved for offline. It stays on this device for 14 days.'
    case 'already_saved':
      return 'This day is already saved for offline.'
    case 'full':
      return 'You have 14 days saved for offline. Remove one in the reading plan to make room.'
    case 'unavailable':
      return UNAVAILABLE_MESSAGES[result.reason] ?? UNAVAILABLE_MESSAGES.error
  }
}

// "Save for offline" on a chosen day. The full check comes first, so a full set doesn't spend a request.
export async function saveDayForOffline(
  deps: DayDeps,
  { day, passageIds }: { day: number; passageIds: readonly string[] },
): Promise<ChosenSaveResult> {
  if (await deps.getSavedPayload(day)) {
    return { status: 'already_saved' }
  }
  if ((await deps.savedCount()) >= SAVE_LIMIT) {
    return { status: 'full' }
  }

  const fetched = await fetchRuns(deps, passageIds)
  if (!fetched.ok) {
    return { status: 'unavailable', reason: fetched.reason }
  }

  const outcome = await deps.saveDay({
    day,
    passageId: passageIds.join(','),
    payload: JSON.stringify(fetched.passages),
    source: 'chosen',
    now: deps.now(),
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

// The translation's abbreviation, shown after a verse reference when it is copied, shared, or pinned.
// NLT (New Living Translation), per the developer. It must match the translation behind API_BIBLE_ID.
export const READING_TRANSLATION = 'NLT'
