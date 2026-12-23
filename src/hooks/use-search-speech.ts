import * as Sentry from '@sentry/react-native'
import { useFocusEffect } from 'expo-router'
import * as Speech from 'expo-speech'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, AppState, Platform } from 'react-native'

import type { SearchOutcome } from '../lib/bible-search'
import {
  buildSpeechSegments,
  buildSpeechUtterances,
  pickSpeechVoice,
  speechStatusLabel,
  type SpeechSegment,
} from '../lib/search-speech'

// Matches the voice search language, so both features expect the same kind of speech.
const SPEECH_LANGUAGE = 'en-US'
// Slightly slower than the default 1.0. Scripture reads more clearly at this pace.
const SPEECH_RATE = 0.85

export type SearchSpeech = {
  isSpeaking: boolean
  // What the player says while it is speaking, such as "Reading passage 2 of 5".
  statusLabel: string
  canPlay: boolean
  // iPhones keep the speaker silent while the silent switch is on, and the app cannot read
  // that switch. So the player always shows a hint on iOS.
  showSilentHint: boolean
  play: () => void
  stop: () => void
}

type Options = {
  outcome: SearchOutcome | null
  // The account setting. When on, results are read as soon as they arrive.
  autoPlay: boolean
}

// Reading state is tied to the outcome it was started for. A new search means the old
// reading no longer applies, so it is ignored without a state update.
type Playing = {
  outcome: SearchOutcome
  segmentIndex: number
}

// Reads the search results aloud. One session at a time: a new session, a stop, or a new
// search ends the old one, and its late callbacks are ignored.
export function useSearchSpeech({ outcome, autoPlay }: Options): SearchSpeech {
  const [playing, setPlaying] = useState<Playing | null>(null)
  const [screenReaderOn, setScreenReaderOn] = useState(false)
  const sessionRef = useRef(0)
  // The device's best English voice. Set once the voice list loads; undefined uses the system default.
  const voiceRef = useRef<string | undefined>(undefined)

  // Read by the autoplay effect when results arrive, so it never sees stale settings.
  const autoPlayRef = useRef(autoPlay)
  const screenReaderRef = useRef(screenReaderOn)

  // Voice identifiers are per device, so the choice is made each launch, not saved.
  useEffect(() => {
    let active = true
    Speech.getAvailableVoicesAsync()
      .then(voices => {
        if (active) {
          voiceRef.current = pickSpeechVoice(voices)
        }
      })
      .catch(() => {
        // Keeps the system default voice.
      })

    return () => {
      active = false
    }
  }, [])

  // Speaks every segment of a successful result. Only calls the speech engine; the state
  // changes come from its callbacks, so this is safe to call from an effect.
  const speakResult = useCallback((source: SearchOutcome) => {
    sessionRef.current += 1
    const session = sessionRef.current
    Speech.stop()

    if (!source.ok) {
      return
    }
    const segments: SpeechSegment[] = buildSpeechSegments(source.data)
    const utterances = buildSpeechUtterances(segments)
    const lastIndex = utterances.length - 1

    utterances.forEach((utterance, index) => {
      Speech.speak(utterance.text, {
        language: SPEECH_LANGUAGE,
        rate: SPEECH_RATE,
        voice: voiceRef.current,
        onStart: () => {
          if (session === sessionRef.current) {
            setPlaying({
              outcome: source,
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
          Sentry.captureException(error, { tags: { feature: 'search-speech' } })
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

  // A new search, or a cleared one, ends the old reading. Results that arrive with the setting on start reading.
  useEffect(() => {
    sessionRef.current += 1
    Speech.stop()
    if (outcome?.ok && autoPlayRef.current && !screenReaderRef.current) {
      speakResult(outcome)
    }
  }, [outcome, speakResult])

  // Stops when the app leaves the foreground, so speech never continues in the background.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') {
        stopSpeech()
      }
    })

    return () => {
      subscription.remove()
      stopSpeech()
    }
  }, [stopSpeech])

  // Stops when the search tab loses focus, such as when another tab opens.
  useFocusEffect(
    useCallback(() => {
      return () => stopSpeech()
    }, [stopSpeech]),
  )

  const current = playing?.outcome === outcome ? playing : null
  const segments = outcome?.ok ? buildSpeechSegments(outcome.data) : []
  const passageTotal = segments.filter(
    segment => segment.passageNumber !== undefined,
  ).length
  const isSpeaking = current !== null

  return {
    isSpeaking,
    statusLabel: speechStatusLabel(
      current ? segments[current.segmentIndex] : undefined,
      passageTotal,
    ),
    canPlay: segments.length > 0,
    showSilentHint: Platform.OS === 'ios',
    play: () => {
      if (outcome === null || !outcome.ok) {
        return
      }
      speakResult(outcome)
      setPlaying({ outcome, segmentIndex: 0 })
    },
    stop: stopSpeech,
  }
}
