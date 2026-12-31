import * as Sentry from '@sentry/react-native'
import { useFocusEffect } from 'expo-router'
import * as Speech from 'expo-speech'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, Platform } from 'react-native'

import {
  buildSpeechUtterances,
  SPEECH_LANGUAGE,
  type SpeechSegment,
} from '../lib/read-aloud'
import {
  allowSpeechInSilentMode,
  releaseSpeechAudioSession,
} from '../lib/speech-audio-mode'

import { useScreenReaderOn } from './use-screen-reader-on'
import { useSpeechVoice } from './use-speech-voice'

export type ReadAloud = {
  // Playback is active, whether it is speaking or paused.
  isSpeaking: boolean
  // Paused by the user. Only meaningful while isSpeaking is true.
  isPaused: boolean
  // What the player says while it is speaking, such as "Reading passage 2 of 5".
  statusLabel: string
  canPlay: boolean
  // VoiceOver or TalkBack is on. The screen reader reads the results, so playback is off.
  screenReaderOn: boolean
  // Whether the device has an Enhanced US English voice. Null until the voice list has loaded.
  hasEnhancedVoice: boolean | null
  // The name of the voice that will be used, or "System default". Null until the voice list has loaded.
  voiceName: string | null
  // Reads the voice list again, so a voice installed in system settings is picked up.
  // Resolves to whether an Enhanced voice is now installed, or null if the list couldn't be read.
  refreshVoices: () => Promise<boolean | null>
  play: () => void
  pause: () => void
  resume: () => void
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
  // The utterance being spoken, or the one to speak again on resume.
  utteranceIndex: number
  paused: boolean
}

// Android's speech engine has no pause. Its pause stops speech, and resume starts again from the
// utterance that was being spoken. iOS and web pause and resume where they stopped.
const NATIVE_PAUSE = Platform.OS !== 'android'

// Reads text aloud one segment at a time. One session at a time: a new session, a stop, or
// new content ends the old one, and its late callbacks are ignored.
export function useReadAloud({ segments, autoPlay }: Options): ReadAloud {
  const [playing, setPlaying] = useState<Playing | null>(null)
  const screenReaderOn = useScreenReaderOn()
  const sessionRef = useRef(0)
  const { hasEnhancedVoice, voiceName, refreshVoices, voiceRef } =
    useSpeechVoice()

  // Read by the autoplay effect when content arrives, so it never sees stale settings.
  const autoPlayRef = useRef(autoPlay)
  const screenReaderRef = useRef(screenReaderOn)

  // Speaks the utterances in the list, from the given utterance on. Only calls the speech engine;
  // the state changes come from its callbacks, so this is safe to call from an effect.
  const speakSegments = useCallback(
    (list: SpeechSegment[], fromUtterance = 0) => {
      sessionRef.current += 1
      const session = sessionRef.current
      Speech.stop()

      const utterances = buildSpeechUtterances(list)
      const lastIndex = utterances.length - 1

      const speakFrom = () =>
        utterances.forEach((utterance, index) => {
          if (index < fromUtterance) {
            return
          }
          // No rate is set, so reading plays at the same speed as the preview in system settings.
          Speech.speak(utterance.text, {
            language: SPEECH_LANGUAGE,
            voice: voiceRef.current,
            useApplicationAudioSession: true,
            onStart: () => {
              if (session === sessionRef.current) {
                setPlaying({
                  segments: list,
                  segmentIndex: utterance.segmentIndex,
                  utteranceIndex: index,
                  paused: false,
                })
              }
            },
            onDone: () => {
              if (session === sessionRef.current && index === lastIndex) {
                setPlaying(null)
                releaseSpeechAudioSession()
              }
            },
            onError: error => {
              if (session === sessionRef.current) {
                setPlaying(null)
                releaseSpeechAudioSession()
              }
              Sentry.captureException(error, {
                tags: { feature: 'read-aloud' },
              })
            },
          })
        })

      // Read-aloud plays with the silent switch on. The audio mode has to be set before speech starts.
      void allowSpeechInSilentMode().then(() => {
        if (session === sessionRef.current) {
          speakFrom()
        }
      })
    },
    [voiceRef],
  )

  // Ends any reading now. Event handlers and the app or screen lifecycle call this.
  const stopSpeech = useCallback(() => {
    sessionRef.current += 1
    Speech.stop()
    setPlaying(null)
    releaseSpeechAudioSession()
  }, [])

  useEffect(() => {
    autoPlayRef.current = autoPlay
    screenReaderRef.current = screenReaderOn
  })

  // VoiceOver or TalkBack is reading the screen. Its own voice would overlap with ours, so any
  // reading in progress stops as soon as one is turned on, paused or not.
  useEffect(() => {
    if (screenReaderOn) {
      sessionRef.current += 1
      Speech.stop()
    }
  }, [screenReaderOn])

  // Clears reading state while the screen reader is on, so a paused session can't resume after it.
  // Done during render, which React allows for resetting state from a prop, not in an effect.
  if (screenReaderOn && playing !== null) {
    setPlaying(null)
  }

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

  // Stops when the screen loses focus, such as when another tab or screen opens.
  useFocusEffect(
    useCallback(() => {
      return () => stopSpeech()
    }, [stopSpeech]),
  )

  // With a screen reader on, nothing counts as reading, even if a stopped session left its state set.
  const current =
    !screenReaderOn && playing?.segments === segments ? playing : null

  const reportSpeechError = (error: unknown) => {
    Sentry.captureException(error, { tags: { feature: 'read-aloud' } })
  }

  const pause = () => {
    if (!current || current.paused || screenReaderOn) {
      return
    }
    if (NATIVE_PAUSE) {
      Speech.pause().catch(reportSpeechError)
    } else {
      // Stops speech and ignores its late callbacks. The utterance that was speaking is kept.
      sessionRef.current += 1
      Speech.stop()
    }
    setPlaying({ ...current, paused: true })
  }

  const resume = () => {
    if (!current || !current.paused || screenReaderOn) {
      return
    }
    if (NATIVE_PAUSE) {
      Speech.resume().catch(reportSpeechError)
      setPlaying({ ...current, paused: false })
    } else {
      setPlaying({ ...current, paused: false })
      speakSegments(current.segments, current.utteranceIndex)
    }
  }

  return {
    isSpeaking: current !== null,
    isPaused: current?.paused ?? false,
    statusLabel:
      (current && current.segments[current.segmentIndex]?.statusLabel) ||
      'Read aloud',
    canPlay: segments.length > 0 && !screenReaderOn,
    screenReaderOn,
    hasEnhancedVoice,
    voiceName,
    refreshVoices,
    play: () => {
      if (segments.length === 0 || screenReaderOn) {
        return
      }
      speakSegments(segments)
      setPlaying({
        segments,
        segmentIndex: 0,
        utteranceIndex: 0,
        paused: false,
      })
    },
    pause,
    resume,
    stop: stopSpeech,
  }
}
