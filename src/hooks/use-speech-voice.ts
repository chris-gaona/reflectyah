import { useFocusEffect } from 'expo-router'
import * as Speech from 'expo-speech'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, Platform } from 'react-native'

import {
  hasEnhancedUsEnglishVoice,
  resolveSpeechVoice,
  speechVoiceName,
  type SpeechVoiceOption,
} from '../lib/read-aloud'
import { getStoredVoiceIdentifier } from '../lib/read-aloud-voice-choice'

export type SpeechVoice = {
  // Whether the device has an Enhanced US English voice. Null until the voice list has loaded.
  hasEnhancedVoice: boolean | null
  // The name of the voice that will be used, or "System default". Null until the voice list has loaded.
  voiceName: string | null
  // Reads the voice list again, so a voice installed in system settings is picked up.
  // Resolves to whether an Enhanced voice is now installed, or null if the list couldn't be read.
  refreshVoices: () => Promise<boolean | null>
  // The voice to speak with, or undefined to leave the choice to the system.
  voiceRef: { readonly current: string | undefined }
}

// Keeps track of the device's speech voices. The list is read on mount, on each return to the
// app or to the screen, and when a caller asks. The voice the user picked is used while it is
// installed. Otherwise iOS speaks with its best voice, and Android follows system settings.
export function useSpeechVoice(): SpeechVoice {
  const [hasEnhancedVoice, setHasEnhancedVoice] = useState<boolean | null>(null)
  const [voiceName, setVoiceName] = useState<string | null>(null)
  const voiceRef = useRef<string | undefined>(undefined)
  // Counts voice-list requests, so an older response that arrives late is ignored.
  const voiceRequestRef = useRef(0)

  const applyVoices = useCallback((voices: SpeechVoiceOption[]) => {
    const isIos = Platform.OS === 'ios'
    const chosen = getStoredVoiceIdentifier()
    voiceRef.current = resolveSpeechVoice(voices, chosen, isIos)
    setHasEnhancedVoice(hasEnhancedUsEnglishVoice(voices))
    setVoiceName(speechVoiceName(voices, chosen, isIos))
  }, [])

  const refreshVoices = useCallback((): Promise<boolean | null> => {
    voiceRequestRef.current += 1
    const request = voiceRequestRef.current
    return Speech.getAvailableVoicesAsync()
      .then(voices => {
        if (request !== voiceRequestRef.current) {
          return null
        }
        applyVoices(voices)
        return hasEnhancedUsEnglishVoice(voices)
      })
      .catch(() => {
        // Keeps the last known voice, or the system default if none was found yet.
        return null
      })
  }, [applyVoices])

  useEffect(() => {
    refreshVoices()
  }, [refreshVoices])

  // The picker may have changed the choice while this screen was in the background.
  useFocusEffect(
    useCallback(() => {
      refreshVoices()
    }, [refreshVoices]),
  )

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        refreshVoices()
      }
    })

    return () => {
      subscription.remove()
    }
  }, [refreshVoices])

  return { hasEnhancedVoice, voiceName, refreshVoices, voiceRef }
}
