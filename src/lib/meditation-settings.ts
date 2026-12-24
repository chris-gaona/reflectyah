import 'expo-sqlite/localStorage/install'

// Meditation settings for this device. Kept in the expo-sqlite localStorage shim, so they work
// offline and survive restarts. Not synced to the account or other devices. The session length is
// the last one picked in the pinned verse sheet, and it's the default the next time.
const STORAGE_KEY = 'meditation-settings'

export const SESSION_MINUTES = [2, 5, 10, 20] as const
export type SessionMinutes = (typeof SESSION_MINUTES)[number]

export type MeditationSettings = {
  sessionMinutes: SessionMinutes
}

export const defaultMeditationSettings: MeditationSettings = {
  sessionMinutes: 10,
}

type Listener = () => void

const listeners = new Set<Listener>()
// Undefined until the first read, so the device copy is loaded once. The same object is kept
// between reads, which useSyncExternalStore needs to avoid needless re-renders.
let cached: MeditationSettings | undefined

function isSessionMinutes(value: unknown): value is SessionMinutes {
  return (SESSION_MINUTES as readonly unknown[]).includes(value)
}

function readFromStorage(): MeditationSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === null) {
      return defaultMeditationSettings
    }
    const value = JSON.parse(raw) as Partial<MeditationSettings>
    return {
      sessionMinutes: isSessionMinutes(value.sessionMinutes)
        ? value.sessionMinutes
        : defaultMeditationSettings.sessionMinutes,
    }
  } catch {
    // Unreadable storage falls back to the defaults. The next change overwrites it.
    return defaultMeditationSettings
  }
}

function notify() {
  for (const listener of listeners) {
    listener()
  }
}

export function getMeditationSettings(): MeditationSettings {
  if (cached === undefined) {
    cached = readFromStorage()
  }
  return cached
}

export function updateMeditationSettings(
  change: Partial<MeditationSettings>,
): void {
  const next = { ...getMeditationSettings(), ...change }
  cached = next
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Saving is best effort. The change still applies for this session.
  }
  notify()
}

export function subscribeToMeditationSettings(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
