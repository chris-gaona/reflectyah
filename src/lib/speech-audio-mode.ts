import * as Sentry from '@sentry/react-native'
import { setAudioModeAsync, setIsAudioActiveAsync } from 'expo-audio'

// Read-aloud plays with the iPhone's silent switch on, the way video and podcast playback does.
// This sets the audio mode for the whole app. Speech uses that mode because it is started with
// useApplicationAudioSession. Speech doesn't activate the audio session itself, so it is activated
// here. Without an active session, the volume buttons change the ringer, not the speech volume.
// Resolves even when the mode can't be set or the session can't be activated, so speech still happens.
export async function allowSpeechInSilentMode(): Promise<void> {
  await setAudioModeAsync({ playsInSilentMode: true }).catch(error => {
    Sentry.captureException(error, { tags: { feature: 'read-aloud' } })
  })
  await setIsAudioActiveAsync(true).catch(error => {
    Sentry.captureException(error, { tags: { feature: 'read-aloud' } })
  })
}

// Deactivates the audio session once reading has stopped or finished, so other audio can resume.
export function releaseSpeechAudioSession(): void {
  setIsAudioActiveAsync(false).catch(error => {
    Sentry.captureException(error, { tags: { feature: 'read-aloud' } })
  })
}
