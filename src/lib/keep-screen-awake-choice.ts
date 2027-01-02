import 'expo-sqlite/localStorage/install'

// Whether the screen stays on while the reading day is open, on this device. Off by default
// because keeping the screen on drains the battery. Not synced: how a phone or tablet is held
// while reading is a per-device choice.
const STORAGE_KEY = 'reading-day-keep-screen-awake'

const listeners = new Set<() => void>()

// True only when the user turned it on here. Unreadable storage counts as off.
export function getStoredKeepScreenAwake(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

// Saves the choice and tells open screens so both controls stay in step. Best effort: if saving
// fails, the previous choice stays in effect.
export function setStoredKeepScreenAwake(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? 'true' : 'false')
  } catch {
    // Storage is unavailable. The choice will not persist.
  }
  listeners.forEach(listener => listener())
}

// Calls the listener after any save, from either the account screen or the reading day.
export function subscribeToKeepScreenAwakeChanges(
  listener: () => void,
): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
