import { FontAwesome6 } from '@expo/vector-icons'
import { FlashList } from '@shopify/flash-list'
import { router } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import { AuthButton } from '../components/auth-form'
import { ReadingPlanSignedOut } from '../components/reading-plan-signed-out'
import { useAuth } from '../hooks/use-auth'
import { useReadingPlanDb } from '../hooks/use-reading-plan-db'
import {
  notifyReadingPlanChanged,
  subscribeToReadingPlanChanges,
} from '../hooks/use-reading-plan-sync'
import {
  getActivePlan,
  getTodayDay,
  listProgress,
  startPlan,
  stopPlan,
  type ActivePlan,
  type ReadingProgressRow,
} from '../lib/reading-plan-repository'
import type { ReadingPlanDb } from '../lib/reading-plan-schema'
import {
  BIBLE_PLAN_ID,
  countDaysRead,
  dayReference,
  localDateString,
  PLAN_DAYS,
} from '../lib/reading-today'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// The reading plan screen: start the plan, see every day, and stop it. Stopping clears its progress.
// Switching plans will appear once a second plan exists. Only one plan is active at a time.

const DAYS = Array.from({ length: PLAN_DAYS }, (_, index) => index + 1)

type PlanState = {
  plan: ActivePlan | null
  progress: ReadingProgressRow[]
  today: number | null
}

async function loadPlanScreenState(
  database: ReadingPlanDb,
  owner: string,
): Promise<PlanState> {
  const plan = await getActivePlan(database, { userId: owner })
  if (plan === null) {
    return { plan: null, progress: [], today: null }
  }
  const progress = await listProgress(database, {
    userId: owner,
    planId: plan.planId,
  })
  const today = await getTodayDay(database, {
    userId: owner,
    planId: plan.planId,
    totalDays: PLAN_DAYS,
  })
  return { plan, progress, today }
}

export default function ReadingPlanScreen() {
  const colors = useThemeColors()
  const { height: windowHeight } = useWindowDimensions()
  // About a third of the screen, capped so large tablets don't get a huge image.
  const artHeight = Math.min(windowHeight * 0.35, 320)
  const { isReady, user, isAnonymous } = useAuth()
  const { db } = useReadingPlanDb()
  const userId = isReady && !isAnonymous ? (user?.id ?? null) : null

  const [state, setState] = useState<PlanState | null>(null)
  const [busy, setBusy] = useState(false)

  // Reloads after a start or stop, from a tap. The effect below loads the first time.
  const reload = async (database: ReadingPlanDb, owner: string) => {
    setState(await loadPlanScreenState(database, owner))
  }

  useEffect(() => {
    if (db === null || userId === null) {
      return
    }

    let active = true
    void loadPlanScreenState(db, userId).then(next => {
      if (active) {
        setState(next)
      }
    })

    return () => {
      active = false
    }
  }, [db, userId])

  // The list stays mounted while a day is open, so it must reload when a check-off changes there.
  useEffect(() => {
    if (db === null || userId === null) {
      return
    }

    let active = true
    const refresh = () => {
      void loadPlanScreenState(db, userId).then(next => {
        if (active) {
          setState(next)
        }
      })
    }
    const unsubscribe = subscribeToReadingPlanChanges(refresh)

    return () => {
      active = false
      unsubscribe()
    }
  }, [db, userId])

  const completedDays = useMemo(() => {
    const done = new Set<number>()
    for (const row of state?.progress ?? []) {
      if (row.completedAt !== null) {
        done.add(row.day)
      }
    }
    return done
  }, [state])

  if (userId === null) {
    return <ReadingPlanSignedOut />
  }

  if (db === null || state === null) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.textMuted} />
      </View>
    )
  }

  const { plan, today } = state
  const daysRead = countDaysRead(state.progress)

  const start = async () => {
    setBusy(true)
    await startPlan(db, {
      userId,
      planId: BIBLE_PLAN_ID,
      startDate: localDateString(new Date()),
    })
    notifyReadingPlanChanged()
    await reload(db, userId)
    setBusy(false)
  }

  const confirmStop = () => {
    Alert.alert(
      'Stop this reading plan?',
      'Your check-offs for this plan will be cleared. Starting it again begins with every day unchecked.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Stop plan',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              await stopPlan(db, { userId })
              notifyReadingPlanChanged()
              await reload(db, userId)
            })()
          },
        },
      ],
    )
  }

  if (plan === null) {
    return (
      <View style={[styles.intro, { backgroundColor: colors.background }]}>
        <Image
          source={require('../../assets/book-sunrise-reading-plan.jpg')}
          resizeMode="cover"
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.art, { height: artHeight }]}
        />
        <View style={styles.introText}>
          <Text
            accessibilityRole="header"
            style={[styles.introTitle, { color: colors.text }]}
          >
            Read the whole Bible in a year
          </Text>
          <Text style={[styles.introBody, { color: colors.textMuted }]}>
            Each day has a short passage from across the Bible, starting today.
            Missed days roll forward, so there’s nothing to catch up on.
          </Text>
          <View style={styles.introAction}>
            <AuthButton
              label={busy ? 'Starting' : 'Start the plan'}
              onPress={() => void start()}
              disabled={busy}
              busy={busy}
              accessibilityHint="Starts the 1 year reading plan from today"
            />
          </View>
        </View>
      </View>
    )
  }

  const todayLabel = today === null ? null : dayReference(today)

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: colors.text }]}
        >
          1 year reading plan
        </Text>
        <Text style={[styles.body, { color: colors.textMuted }]}>
          {daysRead} of {PLAN_DAYS} days read.
        </Text>
        {today !== null && todayLabel !== null ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Today's reading: day ${today}, ${todayLabel}`}
            onPress={() =>
              router.push({
                pathname: '/reading-day',
                params: { day: String(today) },
              })
            }
            style={({ pressed }) => [
              styles.todayRow,
              { borderColor: colors.border, opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Text style={[styles.todayLabel, { color: colors.textMuted }]}>
              Today
            </Text>
            <Text style={[styles.todayText, { color: colors.text }]}>
              {todayLabel}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Stop reading plan"
          onPress={confirmStop}
          style={({ pressed }) => [styles.stop, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={[styles.stopText, { color: colors.dangerText }]}>
            Stop plan
          </Text>
        </Pressable>
      </View>

      <FlashList
        data={DAYS}
        keyExtractor={day => String(day)}
        renderItem={({ item: day }) => {
          const done = completedDays.has(day)
          const label = dayReference(day) ?? ''
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Day ${day}, ${label}, ${done ? 'read' : 'not read'}`}
              onPress={() =>
                router.push({
                  pathname: '/reading-day',
                  params: { day: String(day) },
                })
              }
              style={({ pressed }) => [
                styles.row,
                { borderColor: colors.border, opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Text style={[styles.dayNumber, { color: colors.textMuted }]}>
                {day}
              </Text>
              <Text
                numberOfLines={2}
                style={[styles.rowLabel, { color: colors.text }]}
              >
                {label}
              </Text>
              {done ? (
                <FontAwesome6 name="check" size={16} color={colors.success} />
              ) : null}
            </Pressable>
          )
        }}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    padding: 24,
    // Less space below, so the list starts closer to "Stop plan". The button keeps its 48pt touch target.
    paddingBottom: 8,
    gap: 8,
  },
  center: {
    flex: 1,
    padding: 24,
    justifyContent: 'center',
    gap: 12,
  },
  // The no-plan start screen. The image runs edge to edge at the top, and the text is grouped below it.
  intro: {
    flex: 1,
  },
  // Decorative. The image is 864x1152, so it's cropped to fill the width and the height set in the screen.
  art: {
    width: '100%',
  },
  introText: {
    paddingHorizontal: 24,
    paddingTop: 24,
  },
  introTitle: {
    fontFamily: fontFamily.title,
    fontSize: 22,
  },
  introBody: {
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 23,
    marginTop: 8,
  },
  introAction: {
    marginTop: 24,
  },
  title: {
    fontFamily: fontFamily.title,
    fontSize: 22,
  },
  body: {
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 23,
  },
  action: {
    marginTop: 8,
  },
  todayRow: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    minHeight: 48,
    gap: 4,
    marginTop: 8,
  },
  todayLabel: {
    fontFamily: fontFamily.body,
    fontSize: 13,
  },
  todayText: {
    fontFamily: fontFamily.title,
    fontSize: 16,
  },
  stop: {
    minHeight: 48,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  stopText: {
    fontFamily: fontFamily.title,
    fontSize: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dayNumber: {
    fontFamily: fontFamily.title,
    fontSize: 14,
    width: 36,
  },
  rowLabel: {
    flex: 1,
    fontFamily: fontFamily.body,
    fontSize: 15,
  },
})
