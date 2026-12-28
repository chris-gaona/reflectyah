import * as Sentry from '@sentry/react-native'
import { setAudioModeAsync } from 'expo-audio'

// Read-aloud plays with the iPhone's silent switch on, the way video and podcast playback does.
// This sets the audio mode for the whole app. Speech uses that mode because it is started with
// useApplicationAudioSession. Resolves even when the mode can't be set, so speech still happens.
export function allowSpeechInSilentMode(): Promise<void> {
  return setAudioModeAsync({ playsInSilentMode: true }).catch(error => {
    Sentry.captureException(error, { tags: { feature: 'read-aloud' } })
  })
}
