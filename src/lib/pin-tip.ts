import 'expo-sqlite/localStorage/install'

// Remembers that the pinned-verse tip is finished on this device: the user used Meditate, or tapped "Got it".
// Kept in the expo-sqlite localStorage shim, like the other device preferences. Not synced, since the tip is about this device's start screen.
const STORAGE_KEY = 'pin-tip-done'

type Listener = () => void

const listeners = new Set<Listener>()
// Undefined until the first read, so the stored value is loaded once.
let cached: boolean | undefined

function readFromStorage(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true'
  } catch {
    // Unreadable storage counts as not done, so the tip can show again.
    return false
  }
}

// True once the user has used Meditate on a pinned verse, or dismissed the tip.
export function isPinTipDone(): boolean {
  if (cached === undefined) {
    cached = readFromStorage()
  }
  return cached
}

// Marks the tip done for good. Saving is best effort: if it fails, the tip may show again.
export function markPinTipDone(): void {
  if (isPinTipDone()) {
    return
  }
  cached = true
  try {
    localStorage.setItem(STORAGE_KEY, 'true')
  } catch {
    // Storage is unavailable. The tip can show again next time.
  }
  for (const listener of listeners) {
    listener()
  }
}

// For useSyncExternalStore. Calls the listener when the tip is marked done.
export function subscribeToPinTip(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
