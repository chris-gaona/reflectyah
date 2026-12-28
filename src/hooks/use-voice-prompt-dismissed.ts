import { useCallback, useState } from 'react'

import { dismissVoicePrompt, isVoicePromptDismissed } from '../lib/voice-prompt'

// Whether the user has said "Not now" to the better-voice prompt for this language on this
// device, and a way to say it. Reads the saved answer once, then updates right away on dismiss.
export function useVoicePromptDismissed(language: string): {
  dismissed: boolean
  dismiss: () => void
} {
  const [dismissed, setDismissed] = useState(() =>
    isVoicePromptDismissed(language),
  )

  const dismiss = useCallback(() => {
    dismissVoicePrompt(language)
    setDismissed(true)
  }, [language])

  return { dismissed, dismiss }
}
