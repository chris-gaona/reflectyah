import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'

// Shows a notification as a banner even while the app is open. Without this, a reminder that fires during use is silent.
// Sound stays off, so a reminder never startles someone who is already in the app.
export function showNotificationsWhileOpen(): void {
  if (Platform.OS === 'web') {
    return
  }

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  })
}
