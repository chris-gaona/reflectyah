import 'expo-sqlite/localStorage/install'

// The read-aloud voice the user picked on this device, by voice identifier. Absent means
// "System default". Kept in the expo-sqlite localStorage shim like the other device preferences.
// Not synced: a voice is installed per device, so the choice is per device too.
const STORAGE_KEY = 'read-aloud-voice-identifier'

// The saved identifier, or null when the user kept the system default or nothing is saved.
export function getStoredVoiceIdentifier(): string | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw === null || raw === '' ? null : raw
  } catch {
    // Unreadable storage counts as the system default.
    return null
  }
}

// Saves the picked voice, or clears it with null for the system default. Best effort: if saving
// fails, the previous choice stays in effect.
export function setStoredVoiceIdentifier(identifier: string | null): void {
  try {
    if (identifier === null) {
      localStorage.removeItem(STORAGE_KEY)
    } else {
      localStorage.setItem(STORAGE_KEY, identifier)
    }
  } catch {
    // Storage is unavailable. The choice will not persist.
  }
}
