import * as Notifications from 'expo-notifications'
import { router } from 'expo-router'
import { useEffect, useRef } from 'react'
import { Platform } from 'react-native'

import { getActivePlan, getTodayDay } from '../lib/reading-plan-repository'
import { READING_ROUTE } from '../lib/reading-reminders'
import { BIBLE_PLAN_ID, PLAN_DAYS } from '../lib/reading-today'
import { useAuth } from './use-auth'
import { getReadingPlanDb } from './use-reading-plan-db'

// Opens today's reading when the daily reminder is tapped, both while the app is open and when the tap launched it.
// The reminder is about today's reading, so the day is looked up at tap time, not when the reminder was scheduled.
export function useReadingReminderTap(): void {
  const { isReady, user, isAnonymous } = useAuth()
  const userId = isReady && !isAnonymous ? (user?.id ?? null) : null
  // The signed-in user, read by the listener. A tap that arrives before sign-in is ready waits in `pending`.
  const userIdRef = useRef<string | null>(userId)
  const pending = useRef(false)
  // The last tap seen. A launch tap can be reported twice (once on start, once on the listener), so it opens once.
  const seen = useRef<string | null>(null)

  useEffect(() => {
    userIdRef.current = userId

    if (userId !== null && pending.current) {
      pending.current = false
      void openTodayReading(userId)
    }
  }, [userId])

  useEffect(() => {
    if (Platform.OS === 'web') {
      return
    }

    const receive = (response: Notifications.NotificationResponse | null) => {
      if (
        response?.notification.request.content.data?.route !== READING_ROUTE
      ) {
        return
      }

      const key = `${response.notification.request.identifier}:${response.notification.date}`

      if (seen.current === key) {
        return
      }

      seen.current = key
      const currentUser = userIdRef.current

      if (currentUser === null) {
        pending.current = true
        return
      }

      void openTodayReading(currentUser)
    }

    receive(Notifications.getLastNotificationResponse())

    const subscription =
      Notifications.addNotificationResponseReceivedListener(receive)

    return () => {
      subscription.remove()
    }
  }, [])
}

// Opens today's day in the plan. With no active plan, or when every day is checked off, it opens the plan screen.
async function openTodayReading(userId: string): Promise<void> {
  const db = await getReadingPlanDb()
  const active = await getActivePlan(db, { userId })

  if (active === null) {
    router.navigate('/reading-plan')
    return
  }

  const day = await getTodayDay(db, {
    userId,
    planId: BIBLE_PLAN_ID,
    totalDays: PLAN_DAYS,
  })

  if (day === null) {
    router.navigate('/reading-plan')
    return
  }

  router.navigate({ pathname: '/reading-day', params: { day: String(day) } })
}
