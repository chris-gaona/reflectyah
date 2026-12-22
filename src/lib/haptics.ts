import * as Haptics from 'expo-haptics'

// Haptics are a nice extra, never a requirement. A failed call (no vibration hardware,
// Low Power Mode, or the web without vibration) is ignored so it never breaks the action.

// Tap for a control the user pressed: show more, voice search, send, stop.
export function lightTap() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})
}

export function successHaptic() {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
    () => {},
  )
}

export function errorHaptic() {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
    () => {},
  )
}
