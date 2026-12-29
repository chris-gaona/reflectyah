import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert } from 'react-native'
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from 'expo-speech-recognition'

import { SEARCH_MAX_LENGTH } from '../components/search-field'

// How long the speaker must be silent before the search is submitted.
// Short enough to feel responsive, long enough not to cut off a pause mid-sentence.
export const VOICE_SILENCE_SUBMIT_MS = 1500

// Which explainer to show before the OS permission prompt. Null means no explainer.
export type VoicePermissionPrompt = 'ask' | 'settings' | null

type UseVoiceSearchOptions = {
  // Receives the latest transcript for the current session. Interim results
  // replace earlier ones until the session ends.
  onTranscript: (transcript: string) => void
  // Receives the final transcript once the session ends after silence or a manual stop.
  onSubmit: (transcript: string) => void
}

// Speech-to-text for the search field. Permissions are requested on first use.
// Each recognized update restarts a silence timer. When it fires, recognition stops
// and the transcript is submitted once the recognizer reports it has ended.
export function useVoiceSearch({
  onTranscript,
  onSubmit,
}: UseVoiceSearchOptions) {
  const [isListening, setIsListening] = useState(false)
  const [permissionPrompt, setPermissionPrompt] =
    useState<VoicePermissionPrompt>(null)

  // Event listeners are registered once, so they read the latest callbacks through refs.
  const onTranscriptRef = useRef(onTranscript)
  const onSubmitRef = useRef(onSubmit)
  const latestTranscriptRef = useRef('')
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Set by cancel(), so the session's final end event does not submit.
  const discardRef = useRef(false)

  useEffect(() => {
    onTranscriptRef.current = onTranscript
    onSubmitRef.current = onSubmit
  })

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      clearTimeout(silenceTimerRef.current)
      silenceTimerRef.current = null
    }
  }, [])

  useSpeechRecognitionEvent('start', () => {
    discardRef.current = false
    latestTranscriptRef.current = ''
    setIsListening(true)
  })

  useSpeechRecognitionEvent('end', () => {
    clearSilenceTimer()
    setIsListening(false)

    const transcript = latestTranscriptRef.current.trim()
    latestTranscriptRef.current = ''
    if (discardRef.current || !transcript) {
      discardRef.current = false
      return
    }
    onSubmitRef.current(transcript)
  })

  useSpeechRecognitionEvent('result', event => {
    const transcript = event.results[0]?.transcript
    if (!transcript) {
      return
    }
    latestTranscriptRef.current = transcript
    onTranscriptRef.current(transcript)

    // Debounce: wait for a pause in speech, then stop. The end event submits.
    clearSilenceTimer()
    silenceTimerRef.current = setTimeout(() => {
      silenceTimerRef.current = null
      ExpoSpeechRecognitionModule.stop()
    }, VOICE_SILENCE_SUBMIT_MS)
  })

  useSpeechRecognitionEvent('error', event => {
    // Stopping on purpose and silence are normal outcomes, not failures.
    if (event.error === 'aborted' || event.error === 'no-speech') {
      return
    }
    if (event.error === 'not-allowed') {
      showPermissionAlert()
      return
    }
    Alert.alert(
      "Couldn't finish voice search",
      'Please try again, or type your search.',
    )
  })

  // Stop recording and drop the session if the screen goes away mid-session.
  useEffect(() => {
    return () => {
      clearSilenceTimer()
      discardRef.current = true
      ExpoSpeechRecognitionModule.abort()
    }
  }, [clearSilenceTimer])

  // Ends the session and drops any pending transcript, unlike stop(), which submits it.
  const cancel = useCallback(() => {
    clearSilenceTimer()
    discardRef.current = true
    ExpoSpeechRecognitionModule.abort()
  }, [clearSilenceTimer])

  const beginSession = useCallback(() => {
    discardRef.current = false
    latestTranscriptRef.current = ''
    ExpoSpeechRecognitionModule.start({
      lang: 'en-US',
      interimResults: true,
      continuous: false,
      iosTaskHint: 'search',
    })
  }, [])

  // Checks permission without prompting. When it isn't granted, the screen shows an explainer
  // first: 'ask' if the OS can still prompt, 'settings' if the user has already refused.
  const start = useCallback(async () => {
    if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
      Alert.alert(
        'Voice search unavailable',
        "This device can't turn speech into text right now.",
      )
      return
    }

    const current = await ExpoSpeechRecognitionModule.getPermissionsAsync()
    if (current.granted) {
      beginSession()
      return
    }
    setPermissionPrompt(current.canAskAgain ? 'ask' : 'settings')
  }, [beginSession])

  // Runs from the explainer's Continue: shows the OS prompt, then starts if allowed.
  const continuePermission = useCallback(async () => {
    setPermissionPrompt(null)
    const response = await ExpoSpeechRecognitionModule.requestPermissionsAsync()
    if (response.granted) {
      beginSession()
      return
    }
    showPermissionAlert()
  }, [beginSession])

  const dismissPermissionPrompt = useCallback(() => {
    setPermissionPrompt(null)
  }, [])

  // Manual stop submits what was said, the same as a pause would.
  const stop = useCallback(() => {
    clearSilenceTimer()
    ExpoSpeechRecognitionModule.stop()
  }, [clearSilenceTimer])

  return {
    isListening,
    start,
    stop,
    cancel,
    permissionPrompt,
    continuePermission,
    dismissPermissionPrompt,
  }
}

// Joins spoken text after whatever the user had already typed, within the field's length limit.
export function joinVoiceText(typed: string, spoken: string) {
  const base = typed.trimEnd()
  const joined = base ? `${base} ${spoken.trim()}` : spoken.trim()
  return joined.slice(0, SEARCH_MAX_LENGTH)
}

function showPermissionAlert() {
  Alert.alert(
    'Voice search is off',
    'Allow microphone and speech recognition access in Settings to search by voice.',
  )
}
