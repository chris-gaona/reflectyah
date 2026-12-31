import { FontAwesome6 } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import { useAuth } from '../hooks/use-auth'
import { useReadingPlanDb } from '../hooks/use-reading-plan-db'
import {
  notifyReadingPlanChanged,
  subscribeToReadingPlanChanges,
} from '../hooks/use-reading-plan-sync'
import {
  getActivePlan,
  getCurrentDay,
  getTodayDay,
  listProgress,
  setDayCompleted,
  type ActivePlan,
} from '../lib/reading-plan-repository'
import type { ReadingPlanDb } from '../lib/reading-plan-schema'
import { dayReference, PLAN_DAYS } from '../lib/reading-today'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

type TodayState = {
  plan: ActivePlan
  today: number | null
  label: string | null
  completed: boolean
}

async function loadTodayState(
  database: ReadingPlanDb,
  owner: string,
): Promise<TodayState | 'none'> {
  const plan = await getActivePlan(database, { userId: owner })
  if (plan === null) {
    return 'none'
  }
  // The day the reader last checked or unchecked, or the first unchecked day if none has been touched.
  const today =
    (await getCurrentDay(database, { userId: owner, planId: plan.planId })) ??
    (await getTodayDay(database, {
      userId: owner,
      planId: plan.planId,
      totalDays: PLAN_DAYS,
    }))
  const progress = await listProgress(database, {
    userId: owner,
    planId: plan.planId,
  })
  const row = progress.find(item => item.day === today)
  return {
    plan,
    today,
    label: today === null ? null : dayReference(today),
    completed: row !== undefined && row.completedAt !== null,
  }
}

// The Today card on the Search tab. It shows the next unread day, opens that day, and checks it off.
// Signed-out and anonymous users see nothing. The parent decides when it's hidden (results or keyboard).
export function ReadingTodayRow() {
  const colors = useThemeColors()
  const { isReady, user, isAnonymous } = useAuth()
  const { db } = useReadingPlanDb()
  const userId = isReady && !isAnonymous ? (user?.id ?? null) : null

  const [state, setState] = useState<TodayState | 'none' | null>(null)

  useEffect(() => {
    if (db === null || userId === null) {
      return
    }

    let active = true
    const refresh = () => {
      void loadTodayState(db, userId).then(next => {
        if (active) {
          setState(next)
        }
      })
    }
    refresh()
    const unsubscribe = subscribeToReadingPlanChanges(refresh)

    return () => {
      active = false
      unsubscribe()
    }
  }, [db, userId])

  if (userId === null || state === null) {
    return null
  }

  if (state === 'none') {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Start a reading plan"
        accessibilityHint="Opens the 1 year reading plan"
        onPress={() => router.push('/reading-plan')}
        style={({ pressed }) => [
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            opacity: pressed ? 0.6 : 1,
          },
        ]}
      >
        <Text style={[styles.title, { color: colors.text }]}>
          Start a reading plan
        </Text>
        <FontAwesome6 name="chevron-right" size={12} color={colors.textMuted} />
      </Pressable>
    )
  }

  // Nothing left to read: every day is checked off.
  if (
    state.today === null ||
    state.label === null ||
    db === null ||
    userId === null
  ) {
    return null
  }

  const { today, label, plan, completed } = state
  // Marks or unmarks the day on the card. The card stays on this day either way.
  const toggleRead = async () => {
    await setDayCompleted(db, {
      userId,
      planId: plan.planId,
      day: today,
      completed: !completed,
      now: new Date(),
    })
    notifyReadingPlanChanged()
  }

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Today's reading: day ${today}, ${label}`}
        accessibilityHint="Opens today's passage"
        onPress={() =>
          router.push({
            pathname: '/reading-day',
            params: { day: String(today) },
          })
        }
        style={({ pressed }) => [styles.body, { opacity: pressed ? 0.6 : 1 }]}
      >
        <Text style={[styles.eyebrow, { color: colors.textMuted }]}>
          Today’s reading
        </Text>
        <Text numberOfLines={1} style={[styles.title, { color: colors.text }]}>
          {label}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Reading plan"
        accessibilityHint="Opens the 1 year reading plan"
        onPress={() => router.push('/reading-plan')}
        style={({ pressed }) => [
          styles.planButton,
          { opacity: pressed ? 0.6 : 1 },
        ]}
      >
        <Text style={[styles.planText, { color: colors.text }]}>Plan</Text>
      </Pressable>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: completed }}
        accessibilityLabel={`Mark ${label} as read`}
        onPress={() => void toggleRead()}
        style={({ pressed }) => [
          styles.check,
          completed
            ? { backgroundColor: colors.success, borderColor: colors.success }
            : { borderColor: colors.border },
          { opacity: pressed ? 0.6 : 1 },
        ]}
      >
        <FontAwesome6
          name="check"
          size={16}
          color={completed ? colors.onSuccess : colors.text}
        />
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 0,
    paddingLeft: 16,
    paddingRight: 8,
    paddingVertical: 8,
    minHeight: 56,
  },
  planButton: {
    minHeight: 48,
    minWidth: 48,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  planText: {
    fontFamily: fontFamily.title,
    fontSize: 15,
  },
  body: {
    flex: 1,
    gap: 2,
    minHeight: 48,
    justifyContent: 'center',
  },
  eyebrow: {
    fontFamily: fontFamily.body,
    fontSize: 12,
  },
  title: {
    fontFamily: fontFamily.title,
    fontSize: 15,
  },
  check: {
    width: 48,
    height: 48,
    borderWidth: 1,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
