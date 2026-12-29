import * as Notifications from 'expo-notifications'
import { router } from 'expo-router'
import { useEffect, useRef } from 'react'
import { Platform } from 'react-native'

import { ANNIVERSARY_ROUTE } from '../lib/anniversary-notifications'
import { clearAnniversaryCardDismissal } from '../lib/anniversary-prompts'

// Opens the testimonies list when a monthly reminder is tapped, both while the app is open and when the tap launched it.
// The list reads the "anniversary" param and shows the card.
export function useAnniversaryNotificationTap(): void {
  // The last tap handled. A launch tap can be reported twice (once on start, once on the listener), so it opens once.
  const handled = useRef<string | null>(null)

  useEffect(() => {
    if (Platform.OS === 'web') {
      return
    }

    const open = (response: Notifications.NotificationResponse | null) => {
      if (
        response?.notification.request.content.data?.route !== ANNIVERSARY_ROUTE
      ) {
        return
      }

      const key = `${response.notification.request.identifier}:${response.notification.date}`

      if (handled.current === key) {
        return
      }

      handled.current = key
      // A tap always shows the card, even if it was dismissed this month.
      clearAnniversaryCardDismissal()
      router.navigate({
        pathname: '/testimonies',
        params: { anniversary: String(Date.now()) },
      })
    }

    open(Notifications.getLastNotificationResponse())

    const subscription =
      Notifications.addNotificationResponseReceivedListener(open)

    return () => {
      subscription.remove()
    }
  }, [])
}
