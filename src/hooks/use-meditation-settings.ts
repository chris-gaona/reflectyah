import { useSyncExternalStore } from 'react'

import {
  getMeditationSettings,
  subscribeToMeditationSettings,
  updateMeditationSettings,
  type MeditationSettings,
} from '../lib/meditation-settings'

// The device-stored meditation settings. Changes from any screen show everywhere at once.
export function useMeditationSettings(): [
  MeditationSettings,
  (change: Partial<MeditationSettings>) => void,
] {
  const settings = useSyncExternalStore(
    subscribeToMeditationSettings,
    getMeditationSettings,
  )

  return [settings, updateMeditationSettings]
}
