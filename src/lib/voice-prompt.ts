import 'expo-sqlite/localStorage/install'

// Remembers when the user has said "Not now" to the better-voice prompt, one answer per language.
// Kept in the expo-sqlite localStorage shim on this device, like the other device preferences.
// Not synced: a voice is installed per device, so the question is per device too.
const STORAGE_KEY = 'voice-prompt-dismissed-languages'

function readDismissedLanguages(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === null) {
      return []
    }
    const value = JSON.parse(raw) as unknown
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string')
      : []
  } catch {
    // Unreadable storage counts as nothing dismissed, so the prompt can show again.
    return []
  }
}

// True when the user chose "Not now" for this language on this device.
export function isVoicePromptDismissed(language: string): boolean {
  return readDismissedLanguages().includes(language)
}

// Records "Not now" for this language. Saving is best effort: if it fails, the prompt may show again.
export function dismissVoicePrompt(language: string): void {
  const languages = readDismissedLanguages()
  if (languages.includes(language)) {
    return
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...languages, language]))
  } catch {
    // Storage is unavailable. The prompt can show again next time.
  }
}
