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
import { useAppToast } from '../components/app-toast-provider'
import { ReadingPlanSignedOut } from '../components/reading-plan-signed-out'
import { ReadingReminderSheet } from '../components/reading-reminder-sheet'
import {
  enableReadingReminders,
  takeReadingReminderOffer,
} from '../lib/reading-reminders'
import { useAuth } from '../hooks/use-auth'
import { useIsOnline } from '../hooks/use-is-online'
import { useReadingPlanDb } from '../hooks/use-reading-plan-db'
import {
  notifyReadingPlanChanged,
  subscribeToReadingPlanChanges,
} from '../hooks/use-reading-plan-sync'
import { createDayDeps } from '../lib/reading-day-deps'
import { saveDayForOffline, saveResultMessage } from '../lib/reading-day'
import {
  getActivePlan,
  getCurrentDay,
  getTodayDay,
  listProgress,
  listSavedDays,
  removeSavedDay,
  setDayCompleted,
  startPlan,
  stopPlan,
  type ActivePlan,
  type ReadingProgressRow,
} from '../lib/reading-plan-repository'
import type { ReadingPlanDb } from '../lib/reading-plan-schema'
import {
  BIBLE_PLAN_ID,
  countDaysRead,
  dayPassageIds,
  dayReference,
  localDateString,
  PLAN_DAYS,
} from '../lib/reading-today'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

// The reading plan screen: start the plan, see every day, and stop it. Stopping clears its progress.
// Switching plans will appear once a second plan exists. Only one plan is active at a time.

const DAYS = Array.from({ length: PLAN_DAYS }, (_, index) => index + 1)

type PlanState = {
  plan: ActivePlan | null
  progress: ReadingProgressRow[]
  today: number | null
  // Days of this plan saved for offline reading on this device.
  savedDays: Set<number>
}

async function loadPlanScreenState(
  database: ReadingPlanDb,
  owner: string,
): Promise<PlanState> {
  const plan = await getActivePlan(database, { userId: owner })
  if (plan === null) {
    return { plan: null, progress: [], today: null, savedDays: new Set() }
  }
  const progress = await listProgress(database, {
    userId: owner,
    planId: plan.planId,
  })
  // Same rule as the Search screen's Today row: stay on the day last checked or unchecked, and
  // only fall back to the first unchecked day when nothing has been touched yet.
  const today =
    (await getCurrentDay(database, {
      userId: owner,
      planId: plan.planId,
    })) ??
    (await getTodayDay(database, {
      userId: owner,
      planId: plan.planId,
      totalDays: PLAN_DAYS,
    }))
  const saved = await listSavedDays(database, {
    userId: owner,
    now: new Date(),
  })
  const savedDays = new Set(
    saved.filter(row => row.planId === plan.planId).map(row => row.day),
  )
  return { plan, progress, today, savedDays }
}

export default function ReadingPlanScreen() {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const { height: windowHeight } = useWindowDimensions()
  // About a third of the screen, capped so large tablets don't get a huge image.
  const artHeight = Math.min(windowHeight * 0.35, 320)
  const { isReady, user, isAnonymous } = useAuth()
  const { db } = useReadingPlanDb()
  const userId = isReady && !isAnonymous ? (user?.id ?? null) : null

  const showAppToast = useAppToast()
  const isOnline = useIsOnline()
  const [state, setState] = useState<PlanState | null>(null)
  const [busy, setBusy] = useState(false)
  // The daily reminder offer, shown once after a plan starts on this device.
  const [reminderOffer, setReminderOffer] = useState(false)
  // The day whose text is being saved for offline, so its button can show progress.
  const [savingDay, setSavingDay] = useState<number | null>(null)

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
    // The offer comes after the plan is on screen, so the sheet opens over the list.
    setReminderOffer(await takeReadingReminderOffer().catch(() => false))
  }

  // "Remind me each evening": turns the reminder on, asking the phone for permission if needed.
  const remindMe = async () => {
    setReminderOffer(false)

    try {
      const on = await enableReadingReminders(db, userId)

      if (!on) {
        showAppToast(
          'Notifications are off for ReflectYah. Turn them on in your phone settings to get reminders.',
          'neutral',
        )
      }
    } catch {
      showAppToast("We couldn't turn on reminders. Try again.", 'danger')
    }
  }

  // Same rule as the day screen's check-off. The list reloads through the change notification.
  const toggleDay = async (planId: string, day: number, done: boolean) => {
    try {
      await setDayCompleted(db, {
        userId,
        planId,
        day,
        completed: !done,
        now: new Date(),
      })
    } catch {
      showAppToast("We couldn't update that day. Try again.", 'danger')
      return
    }
    notifyReadingPlanChanged()
  }

  // Removing a saved copy only deletes this device's text. It can be saved again, so the confirmation is short.
  const removeSaved = async (planId: string, day: number) => {
    try {
      await removeSavedDay(db, { userId, planId, day })
    } catch {
      showAppToast("We couldn't remove the saved copy. Try again.", 'danger')
      return
    }
    showAppToast('Saved copy removed.', 'neutral')
    notifyReadingPlanChanged()
  }

  const confirmRemoveSaved = (planId: string, day: number) => {
    Alert.alert(
      'Remove saved copy?',
      "This day's text will no longer be saved on this device. You can save it again later.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => void removeSaved(planId, day),
        },
      ],
    )
  }

  // Same rule as the day screen's "Save for offline". Only one save runs at a time.
  const saveDay = async (planId: string, day: number) => {
    if (savingDay !== null) {
      return
    }
    setSavingDay(day)
    const deps = createDayDeps(db, { userId, planId })
    const result = await saveDayForOffline(deps, {
      day,
      passageIds: dayPassageIds(day),
    })
    setSavingDay(null)
    showAppToast(
      saveResultMessage(result),
      result.status === 'saved' || result.status === 'already_saved'
        ? 'neutral'
        : 'danger',
    )
    notifyReadingPlanChanged()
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
        <View style={styles.titleRow}>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <FontAwesome6 name="book-bible" size={22} color={colors.text} />
          </View>
          <Text
            accessibilityRole="header"
            style={[styles.title, styles.titleText, { color: colors.text }]}
          >
            1 year reading plan
          </Text>
        </View>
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
        // Pads past the Android navigation bar and the iPhone home indicator, so the last day isn't under them.
        contentContainerStyle={{ paddingBottom: insets.bottom }}
        keyExtractor={day => String(day)}
        renderItem={({ item: day }) => {
          const done = completedDays.has(day)
          const saved = state.savedDays.has(day)
          const label = dayReference(day) ?? ''
          return (
            <View
              style={[
                styles.row,
                { borderColor: colors.border },
                // The last day has nothing under it, so no line.
                day === PLAN_DAYS ? styles.rowLast : null,
              ]}
            >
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
                  styles.rowMain,
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Text style={[styles.dayNumber, { color: colors.textMuted }]}>
                  {day}
                </Text>
                <Text style={[styles.rowLabel, { color: colors.text }]}>
                  {label}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: done }}
                accessibilityLabel={`Mark day ${day}, ${label}, as read`}
                onPress={() => void toggleDay(plan.planId, day, done)}
                style={styles.rowAction}
              >
                {done ? (
                  <FontAwesome6
                    name="circle-check"
                    size={24}
                    color={colors.success}
                  />
                ) : (
                  <View
                    style={[
                      styles.emptyCheck,
                      { borderColor: colors.textMuted },
                    ]}
                  />
                )}
              </Pressable>
              {saved ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Day ${day}, ${label}, is saved for offline`}
                  accessibilityHint="Removes the saved copy from this device"
                  onPress={() => confirmRemoveSaved(plan.planId, day)}
                  style={({ pressed }) => [
                    styles.rowAction,
                    { opacity: pressed ? 0.6 : 1 },
                  ]}
                >
                  <View style={styles.savedIcon}>
                    <FontAwesome6
                      name="cloud"
                      size={20}
                      color={colors.success}
                    />
                    <View
                      style={[
                        styles.savedBadge,
                        {
                          backgroundColor: colors.success,
                          borderColor: colors.background,
                        },
                      ]}
                    >
                      <FontAwesome6
                        name="check"
                        size={7}
                        color={colors.onSuccess}
                      />
                    </View>
                  </View>
                </Pressable>
              ) : isOnline ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Save day ${day}, ${label}, for offline`}
                  accessibilityHint="Keeps this day's text on this device for 14 days"
                  accessibilityState={{ disabled: savingDay !== null }}
                  disabled={savingDay !== null}
                  onPress={() => void saveDay(plan.planId, day)}
                  style={styles.rowAction}
                >
                  {savingDay === day ? (
                    <ActivityIndicator color={colors.textMuted} />
                  ) : (
                    <FontAwesome6
                      name="cloud-arrow-down"
                      size={18}
                      color={colors.textMuted}
                    />
                  )}
                </Pressable>
              ) : null}
            </View>
          )
        }}
      />

      <ReadingReminderSheet
        open={reminderOffer}
        onRemind={() => void remindMe()}
        onClose={() => setReminderOffer(false)}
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
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  titleText: {
    flexShrink: 1,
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
  rowLast: {
    borderBottomWidth: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 24,
    paddingRight: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  // The day's number and reference. Taking up the rest of the row, so the tap opens the day.
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    paddingVertical: 10,
  },
  // Check and download. The 48 pt box is the touch target.
  rowAction: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // A cloud with a small check badge in its corner, for days saved on this device.
  savedIcon: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savedBadge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCheck: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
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
