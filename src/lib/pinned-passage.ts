import 'expo-sqlite/localStorage/install'
import { AppState, type EventSubscription } from 'react-native'

import type { SearchPassage } from './bible-search'

// The one verse a user has pinned on this device. Kept in the expo-sqlite localStorage shim,
// so it works offline and survives restarts. Not synced yet.
const STORAGE_KEY = 'pinned-passage'

// savedAt is when the verse was pinned. A pin expires at the start of the next local day,
// so it is only kept while savedAt falls on today's date.
export type PinnedPassage = SearchPassage & { savedAt: string }

type Listener = () => void

const listeners = new Set<Listener>()
// Undefined until the first read, so the device copy is loaded once. Kept as the same object
// between reads, which useSyncExternalStore needs to avoid needless re-renders.
let cached: PinnedPassage | null | undefined
// Fires at local midnight to drop a pin that was saved the day before.
let expiryTimer: ReturnType<typeof setTimeout> | null = null
let appStateSubscription: EventSubscription | null = null

function looksLikePinnedPassage(value: unknown): value is PinnedPassage {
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

function readFromStorage(): PinnedPassage | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === null) {
      return null
    }
    const value = JSON.parse(raw) as unknown
    return looksLikePinnedPassage(value) ? value : null
  } catch {
    // Unreadable storage means nothing is pinned. The next pin overwrites it.
    return null
  }
}

function removeFromStorage() {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Nothing to remove if storage is unavailable.
  }
}

// True when the saved time falls on the same calendar day as now, on this device's clock.
// A saved time that can't be read counts as a different day, so the pin is dropped.
function isSameLocalDay(savedAt: string, now: Date): boolean {
  const saved = new Date(savedAt)
  if (Number.isNaN(saved.getTime())) {
    return false
  }
  return (
    saved.getFullYear() === now.getFullYear() &&
    saved.getMonth() === now.getMonth() &&
    saved.getDate() === now.getDate()
  )
}

// Drops the cached pin when it was saved on an earlier day. Returns true when it dropped one.
// Does not notify listeners, so it is safe to call while React is reading the value.
function clearIfExpired(now: Date): boolean {
  if (cached === undefined) {
    cached = readFromStorage()
  }
  if (cached !== null && !isSameLocalDay(cached.savedAt, now)) {
    cached = null
    removeFromStorage()
    return true
  }
  return false
}

function notify() {
  for (const listener of listeners) {
    listener()
  }
}

// Drops an expired pin and tells listeners, so the start screen updates without a restart.
function refreshPinnedPassage() {
  if (clearIfExpired(new Date())) {
    notify()
  }
}

// Sets a timer for local midnight, when today's pin expires. Replaces any timer already set.
function scheduleExpiry() {
  if (expiryTimer !== null) {
    clearTimeout(expiryTimer)
    expiryTimer = null
  }
  if (getPinnedPassage() === null) {
    return
  }
  const now = new Date()
  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
  )
  // A second past midnight, so the clock has moved onto the new day when the timer runs.
  const delay = nextMidnight.getTime() - now.getTime() + 1000
  expiryTimer = setTimeout(() => {
    expiryTimer = null
    refreshPinnedPassage()
    scheduleExpiry()
  }, delay)
}

// Returns the pinned verse for today, or null when none is pinned or the pin is from an earlier day.
export function getPinnedPassage(): PinnedPassage | null {
  clearIfExpired(new Date())
  return cached ?? null
}

// Replaces any earlier pin. Only one verse is pinned at a time. The pin lasts until the next local midnight.
export function pinPassage(passage: SearchPassage): void {
  const pin: PinnedPassage = {
    reference: passage.reference,
    text: passage.text,
    translation: passage.translation,
    credit: passage.credit,
    savedAt: new Date().toISOString(),
  }
  cached = pin
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(pin))
  } catch {
    // Saving is best effort. The pin still shows for this session.
  }
  scheduleExpiry()
  notify()
}

export function unpinPassage(): void {
  cached = null
  removeFromStorage()
  scheduleExpiry()
  notify()
}

// True when the pin is this same verse. A verse is the same when its reference and translation match.
export function isPinnedPassage(
  passage: SearchPassage,
  pin: PinnedPassage | null,
): boolean {
  return (
    pin !== null &&
    pin.reference === passage.reference &&
    pin.translation === passage.translation
  )
}

export function subscribeToPinnedPassage(listener: Listener): () => void {
  listeners.add(listener)
  scheduleExpiry()
  // Coming back to the app after midnight should clear yesterday's pin, even if no timer ran while it was closed.
  if (appStateSubscription === null) {
    appStateSubscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        refreshPinnedPassage()
      }
    })
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && appStateSubscription !== null) {
      appStateSubscription.remove()
      appStateSubscription = null
    }
  }
}
