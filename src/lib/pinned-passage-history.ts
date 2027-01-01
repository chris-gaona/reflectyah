import 'expo-sqlite/localStorage/install'

import type { PinnedPassage } from './pinned-passage'

// The verses a signed-in user has pinned on this device, newest first. Kept in the expo-sqlite
// localStorage shim, so it works offline. Not synced yet. Entries never expire: the daily pin
// expiry in pinned-passage.ts only drops the current pin, not this list.

// How many distinct verses are kept. The oldest drop off when a new one is pinned past the limit.
export const PIN_HISTORY_LIMIT = 15

const STORAGE_PREFIX = 'pinned-passage-history:'

// The same verse in the same translation is one entry, so pinning it again moves it to the top.
export function pinHistoryKey(
  pin: Pick<PinnedPassage, 'reference' | 'translation'>,
): string {
  return JSON.stringify([pin.reference, pin.translation])
}

// Checks the stored shape. Anything that doesn't match is dropped, one entry at a time.
function looksLikeStoredPin(value: unknown): value is PinnedPassage {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const candidate = value as Partial<PinnedPassage>
  return (
    typeof candidate.reference === 'string' &&
    typeof candidate.text === 'string' &&
    typeof candidate.translation === 'string' &&
    typeof candidate.credit === 'string' &&
    typeof candidate.savedAt === 'string'
  )
}

// Returns a new list with the pin first. A repeat of the same verse is removed from its old place.
// The list is capped at PIN_HISTORY_LIMIT, dropping the oldest.
export function addToPinHistory(
  list: readonly PinnedPassage[],
  pin: PinnedPassage,
): PinnedPassage[] {
  const key = pinHistoryKey(pin)
  const rest = list.filter(entry => pinHistoryKey(entry) !== key)
  return [pin, ...rest].slice(0, PIN_HISTORY_LIMIT)
}

// Returns a new list without the entry. Matches by reference and translation.
export function removeFromPinHistory(
  list: readonly PinnedPassage[],
  pin: Pick<PinnedPassage, 'reference' | 'translation'>,
): PinnedPassage[] {
  const key = pinHistoryKey(pin)
  return list.filter(entry => pinHistoryKey(entry) !== key)
}

// Reads the saved JSON. Malformed entries are dropped one by one, so one bad item doesn't lose the rest.
export function parsePinHistory(raw: string | null): PinnedPassage[] {
  if (raw === null) {
    return []
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) {
    return []
  }
  const seen = new Set<string>()
  const unique: PinnedPassage[] = []
  for (const item of parsed) {
    if (!looksLikeStoredPin(item)) {
      continue
    }
    const key = pinHistoryKey(item)
    // Keeps the first (newest) entry if the saved list has the same verse twice.
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    unique.push(item)
  }
  return unique.slice(0, PIN_HISTORY_LIMIT)
}

// Reads this user's pin history from the device. Returns an empty list when nothing is saved.
export function readPinHistory(userId: string): PinnedPassage[] {
  try {
    return parsePinHistory(localStorage.getItem(STORAGE_PREFIX + userId))
  } catch {
    return []
  }
}

// Saves this user's pin history on the device. Saving is best effort.
export function savePinHistory(userId: string, list: readonly PinnedPassage[]) {
  try {
    localStorage.setItem(STORAGE_PREFIX + userId, JSON.stringify(list))
  } catch {
    // The list still shows for this session if the device can't save it.
  }
}

// Adds a pin to this user's history on the device. Called when a verse is pinned.
export function recordPinInHistory(userId: string, pin: PinnedPassage) {
  savePinHistory(userId, addToPinHistory(readPinHistory(userId), pin))
}

// Call when the user signs out or deletes the account, so their verses aren't left on a shared device.
export function forgetPinHistory(userId: string) {
  try {
    localStorage.removeItem(STORAGE_PREFIX + userId)
  } catch {
    // Nothing to remove if storage is unavailable.
  }
}
