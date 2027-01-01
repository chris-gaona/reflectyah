import 'expo-sqlite/localStorage/install'
import { AppState, type EventSubscription } from 'react-native'

import type { SearchPassage } from './bible-search'
import { forgetPinHistory, recordPinInHistory } from './pinned-passage-history'

// The verse each signed-in user has pinned on this device. Kept in the expo-sqlite localStorage shim,
// so it works offline and survives restarts. Not synced yet. Each user has their own pin.
const STORAGE_PREFIX = 'pinned-passage:'

// savedAt is when the verse was pinned. A pin expires at the start of the next local day,
// so it is only kept while savedAt falls on today's date.
export type PinnedPassage = SearchPassage & { savedAt: string }

type Listener = () => void

const listeners = new Set<Listener>()
// Keyed by user id. A user's entry is filled on their first read from the device, and is the same
// object between reads, which useSyncExternalStore needs to avoid needless re-renders.
const cache = new Map<string, PinnedPassage | null>()
// Fires at local midnight to drop pins that were saved the day before.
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

function storageKey(userId: string): string {
  return STORAGE_PREFIX + userId
}

function readFromStorage(userId: string): PinnedPassage | null {
  try {
    const raw = localStorage.getItem(storageKey(userId))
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

function removeFromStorage(userId: string) {
  try {
    localStorage.removeItem(storageKey(userId))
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

// Loads this user's pin into the cache on first use, and returns it.
function loadPin(userId: string): PinnedPassage | null {
  if (!cache.has(userId)) {
    cache.set(userId, readFromStorage(userId))
  }
  return cache.get(userId) ?? null
}

// Drops the user's pin when it was saved on an earlier day. Returns true when it dropped one.
// Does not notify listeners, so it is safe to call while React is reading the value.
function clearIfExpired(userId: string, now: Date): boolean {
  const pin = loadPin(userId)
  if (pin !== null && !isSameLocalDay(pin.savedAt, now)) {
    cache.set(userId, null)
    removeFromStorage(userId)
    return true
  }
  return false
}

function notify() {
  for (const listener of listeners) {
    listener()
  }
}

// Drops expired pins and tells listeners, so the start screen updates without a restart.
function refreshPinnedPassages() {
  const now = new Date()
  let changed = false
  for (const userId of cache.keys()) {
    if (clearIfExpired(userId, now)) {
      changed = true
    }
  }
  if (changed) {
    notify()
  }
}

// Sets a timer for local midnight, when today's pins expire. Replaces any timer already set.
function scheduleExpiry() {
  if (expiryTimer !== null) {
    clearTimeout(expiryTimer)
    expiryTimer = null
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
    refreshPinnedPassages()
    scheduleExpiry()
  }, delay)
}

// Returns the user's pinned verse for today, or null when none is pinned, the pin is from an earlier day,
// or there is no user (anonymous and signed-out users can't pin).
export function getPinnedPassage(userId: string | null): PinnedPassage | null {
  if (userId === null) {
    return null
  }
  clearIfExpired(userId, new Date())
  return loadPin(userId)
}

// Replaces the user's earlier pin. Only one verse is pinned at a time. The pin lasts until the next local midnight.
// The verse is also added to the user's pin history, which keeps the last 15 pinned verses.
export function pinPassage(userId: string, passage: SearchPassage): void {
  const pin: PinnedPassage = {
    reference: passage.reference,
    text: passage.text,
    translation: passage.translation,
    credit: passage.credit,
    savedAt: new Date().toISOString(),
  }
  cache.set(userId, pin)
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(pin))
  } catch {
    // Saving is best effort. The pin still shows for this session.
  }
  recordPinInHistory(userId, pin)
  notify()
}

// Removes the user's current pin. The verse stays in their pin history.
export function unpinPassage(userId: string): void {
  cache.set(userId, null)
  removeFromStorage(userId)
  notify()
}

// Removes the user's pin and pin history from this device. Call when they sign out or delete the account.
export function forgetPinnedPassages(userId: string): void {
  cache.set(userId, null)
  removeFromStorage(userId)
  forgetPinHistory(userId)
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
  // Coming back to the app after midnight should clear yesterday's pins, even if no timer ran while it was closed.
  if (appStateSubscription === null) {
    appStateSubscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        refreshPinnedPassages()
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
