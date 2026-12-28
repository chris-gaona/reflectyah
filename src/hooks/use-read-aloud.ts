import * as Sentry from '@sentry/react-native'
import { useFocusEffect } from 'expo-router'
import * as Speech from 'expo-speech'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, AppState, Platform } from 'react-native'

import {
  buildSpeechUtterances,
  hasEnhancedUsEnglishVoice,
  pickSpeechVoice,
  type SpeechSegment,
  type SpeechVoiceOption,
} from '../lib/read-aloud'

// Matches the voice search language, so reading and voice search expect the same kind of speech.
const SPEECH_LANGUAGE = 'en-US'
// Slightly slower than the default 1.0. Reads more clearly at this pace.
const SPEECH_RATE = 0.85

export type ReadAloud = {
  isSpeaking: boolean
  // What the player says while it is speaking, such as "Reading passage 2 of 5".
  statusLabel: string
  canPlay: boolean
  // iPhones keep the speaker silent while the silent switch is on, and the app cannot read
  // that switch. So the player always shows a hint on iOS.
  showSilentHint: boolean
  // Whether the device has an Enhanced US English voice. Null until the voice list has loaded.
  hasEnhancedVoice: boolean | null
  // Reads the voice list again, so a voice installed in system settings is picked up.
  refreshVoices: () => Promise<void>
  play: () => void
  stop: () => void
}

type Options = {
  // What to read, in order. Pass a new list when the content changes; the same list keeps reading going.
  segments: SpeechSegment[]
  // Read as soon as a new list arrives. Off for screens where the user starts reading.
  autoPlay: boolean
}

// Reading state is tied to the segment list it was started for. A new list means the old
// reading no longer applies, so it is ignored without a state update.
type Playing = {
  segments: SpeechSegment[]
  segmentIndex: number
}

// Reads text aloud one segment at a time. One session at a time: a new session, a stop, or
// new content ends the old one, and its late callbacks are ignored.
export function useReadAloud({ segments, autoPlay }: Options): ReadAloud {
  const [playing, setPlaying] = useState<Playing | null>(null)
  const [screenReaderOn, setScreenReaderOn] = useState(false)
  const [hasEnhancedVoice, setHasEnhancedVoice] = useState<boolean | null>(null)
  const sessionRef = useRef(0)
  // An Enhanced US English voice, or undefined to use the system voice choice.
  const voiceRef = useRef<string | undefined>(undefined)
  // Counts voice-list requests, so an older response that arrives late is ignored.
  const voiceRequestRef = useRef(0)

  // Read by the autoplay effect when content arrives, so it never sees stale settings.
  const autoPlayRef = useRef(autoPlay)
  const screenReaderRef = useRef(screenReaderOn)

  // Voice identifiers are per device and can change when the user installs a voice, so the
  // list is read again on mount, on each return to the app, and when the player asks.
  const applyVoices = useCallback((voices: SpeechVoiceOption[]) => {
    voiceRef.current = pickSpeechVoice(voices)
    setHasEnhancedVoice(hasEnhancedUsEnglishVoice(voices))
  }, [])

  const refreshVoices = useCallback((): Promise<void> => {
    voiceRequestRef.current += 1
    const request = voiceRequestRef.current
    return Speech.getAvailableVoicesAsync()
      .then(voices => {
        if (request === voiceRequestRef.current) {
          applyVoices(voices)
        }
      })
      .catch(() => {
        // Keeps the last known voice, or the system default if none was found yet.
      })
  }, [applyVoices])

  useEffect(() => {
    refreshVoices()
  }, [refreshVoices])

  // Speaks every segment in the list. Only calls the speech engine; the state changes
  // come from its callbacks, so this is safe to call from an effect.
  const speakSegments = useCallback((list: SpeechSegment[]) => {
    sessionRef.current += 1
    const session = sessionRef.current
    Speech.stop()

    const utterances = buildSpeechUtterances(list)
    const lastIndex = utterances.length - 1

    utterances.forEach((utterance, index) => {
      Speech.speak(utterance.text, {
        language: SPEECH_LANGUAGE,
        rate: SPEECH_RATE,
        voice: voiceRef.current,
        onStart: () => {
          if (session === sessionRef.current) {
            setPlaying({
              segments: list,
              segmentIndex: utterance.segmentIndex,
            })
          }
        },
        onDone: () => {
          if (session === sessionRef.current && index === lastIndex) {
            setPlaying(null)
          }
        },
        onError: error => {
          if (session === sessionRef.current) {
            setPlaying(null)
          }
          Sentry.captureException(error, { tags: { feature: 'read-aloud' } })
        },
      })
    })
  }, [])

  // Ends any reading now. Event handlers and the app or screen lifecycle call this.
  const stopSpeech = useCallback(() => {
    sessionRef.current += 1
    Speech.stop()
    setPlaying(null)
  }, [])

  useEffect(() => {
    autoPlayRef.current = autoPlay
    screenReaderRef.current = screenReaderOn
  })

  // Tracks VoiceOver and TalkBack. Their own voice would overlap with ours, so autoplay stays off then.
  useEffect(() => {
    let active = true
    AccessibilityInfo.isScreenReaderEnabled()
      .then(enabled => {
        if (active) {
          setScreenReaderOn(enabled)
        }
      })
      .catch(() => {
        // Assume no screen reader if the check fails.
      })
    const subscription = AccessibilityInfo.addEventListener(
      'screenReaderChanged',
      enabled => setScreenReaderOn(enabled),
    )

    return () => {
      active = false
      subscription.remove()
    }
  }, [])

  // New content ends the old reading. With autoplay on, the new content starts reading.
  useEffect(() => {
    sessionRef.current += 1
    Speech.stop()
    if (
      segments.length > 0 &&
      autoPlayRef.current &&
      !screenReaderRef.current
    ) {
      speakSegments(segments)
    }
  }, [segments, speakSegments])

  // Stops when the app leaves the foreground, so speech never continues in the background.
  // Coming back to the app re-reads the voices, in case one was installed in system settings.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') {
        stopSpeech()
      } else {
        refreshVoices()
      }
    })

    return () => {
      subscription.remove()
      stopSpeech()
    }
  }, [stopSpeech, refreshVoices])

  // Stops when the screen loses focus, such as when another tab or screen opens.
  useFocusEffect(
    useCallback(() => {
      return () => stopSpeech()
    }, [stopSpeech]),
  )

  const current = playing?.segments === segments ? playing : null

  return {
    isSpeaking: current !== null,
    statusLabel:
      (current && current.segments[current.segmentIndex]?.statusLabel) ||
      'Read aloud',
    canPlay: segments.length > 0,
    showSilentHint: Platform.OS === 'ios',
    hasEnhancedVoice,
    refreshVoices,
    play: () => {
      if (segments.length === 0) {
        return
      }
      speakSegments(segments)
      setPlaying({ segments, segmentIndex: 0 })
    },
    stop: stopSpeech,
  }
}
