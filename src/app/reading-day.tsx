import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react'
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { FontAwesome6 } from '@expo/vector-icons'
import { AuthButton } from '../components/auth-form'
import { ReadingPlanSignedOut } from '../components/reading-plan-signed-out'
import { useAuth } from '../hooks/use-auth'
import {
  notifyReadingPlanChanged,
  subscribeToReadingPlanChanges,
} from '../hooks/use-reading-plan-sync'
import { useReadingPlanDb } from '../hooks/use-reading-plan-db'
import { useIsOnline } from '../hooks/use-is-online'
import { createDayDeps } from '../lib/reading-day-deps'
import {
  readDayText,
  saveDayForOffline,
  type ChosenSaveResult,
  type DayText,
  type UnavailableReason,
} from '../lib/reading-day'
import {
  anchorOf,
  parsePassageBlocks,
  type PassageBlock,
} from '../lib/passage-blocks'
import {
  getActivePlan,
  listProgress,
  saveResumePoint,
  setDayCompleted,
  type ActivePlan,
} from '../lib/reading-plan-repository'
import type { ReadingPlanDb } from '../lib/reading-plan-schema'
import {
  dayPassageIds,
  dayReference,
  neighbourDay,
  runChapters,
  PLAN_DAYS,
  scheduleDay,
} from '../lib/reading-today'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// One day of the reading plan: the reference, the text, check-off, previous and next, and saving for offline.
// Text comes from the saved copy when there is one, otherwise from the passage function.
// The reference always shows, so a reader with a printed Bible can keep going.

const UNAVAILABLE_MESSAGES: Record<UnavailableReason, string> = {
  offline:
    "Connect to the internet to read today's passage. Marking it as read still works.",
  anonymous: 'Sign in to read this passage.',
  quota: "You've reached today's limit for passages. Try again tomorrow.",
  not_found: "We couldn't find this passage.",
  error: "We couldn't load this passage. Try again.",
}

function saveMessage(result: ChosenSaveResult): string {
  switch (result.status) {
    case 'saved':
      return 'Saved for offline. It stays on this device for 14 days.'
    case 'already_saved':
      return 'This day is already saved for offline.'
    case 'full':
      return 'You have 14 days saved for offline. Remove one in the reading plan to make room.'
    case 'unavailable':
      return UNAVAILABLE_MESSAGES[result.reason] ?? UNAVAILABLE_MESSAGES.error
  }
}

// Remounts when the day changes. Previous and Next replace the route with a new day param, so React would
// otherwise reuse this view. Its state would carry over: the old day's text could show while the new day
// loads, and restoredRef would stay true, so the new day would never scroll to its resume point. The same
// applies to lastSavedRef and the runTops and blockTops layout maps. Only the key, set here, resets them.
// The key can't be set inside ReadingDayView, because a component can't reset its own state by key.
export default function ReadingDayScreen() {
  const params = useLocalSearchParams<{ day: string }>()
  const day = Number(params.day)
  return <ReadingDayView key={day} day={day} />
}

type Resume = { chapter: number; verse: number }

async function loadPlanState(
  db: ReadingPlanDb,
  userId: string,
  day: number,
): Promise<{
  plan: ActivePlan | null
  completed: boolean
  resume: Resume | null
}> {
  const plan = await getActivePlan(db, { userId })
  if (plan === null) {
    return { plan: null, completed: false, resume: null }
  }
  const rows = await listProgress(db, { userId, planId: plan.planId })
  const row = rows.find(item => item.day === day)
  const resume =
    row && row.resumeChapter !== null && row.resumeVerse !== null
      ? { chapter: row.resumeChapter, verse: row.resumeVerse }
      : null
  return {
    plan,
    completed: row !== undefined && row.completedAt !== null,
    resume,
  }
}

// One block of passage text. Verse numbers have no brackets, titles are headings, and a chapter
// number stands on its own with extra space above.
function PassageBlockView({
  block,
  textColor,
  mutedColor,
  accentColor,
  followsChapter,
}: {
  block: PassageBlock
  textColor: string
  mutedColor: string
  accentColor: string
  // True when a chapter number sits directly above. The section title then sits closer to it.
  followsChapter: boolean
}) {
  switch (block.kind) {
    case 'title':
      return (
        <Text
          accessibilityRole="header"
          style={[
            styles.sectionTitle,
            followsChapter ? styles.titleAfterChapter : null,
            { color: textColor },
          ]}
        >
          {block.text}
        </Text>
      )
    case 'chapter':
      return (
        <View
          style={[
            styles.chapterRow,
            block.bookStart ? styles.chapterBookStart : null,
          ]}
        >
          <View
            style={[styles.chapterRule, { backgroundColor: accentColor }]}
          />
          <Text
            accessibilityRole="header"
            accessibilityLabel={`Chapter ${block.chapter}`}
            style={[styles.chapterNumber, { color: textColor }]}
          >
            {block.chapter}
          </Text>
        </View>
      )
    case 'line':
      return (
        <Text
          style={[
            styles.verses,
            block.breakBefore ? styles.paragraphStart : null,
            { color: textColor },
          ]}
        >
          {block.parts.map((part, index) =>
            part.kind === 'verse' ? (
              <Text
                key={index}
                style={[styles.verseNumber, { color: mutedColor }]}
              >
                {index > 0 ? ' ' : ''}
                {part.verse}{' '}
              </Text>
            ) : (
              <Text key={index}>
                {index > 0 ? ' ' : ''}
                {part.text}
              </Text>
            ),
          )}
        </Text>
      )
  }
}

function ReadingDayView({ day }: { day: number }) {
  const colors = useThemeColors()
  const { isReady, user, isAnonymous } = useAuth()
  const { db } = useReadingPlanDb()
  const isOnline = useIsOnline()
  const userId = isReady && !isAnonymous ? (user?.id ?? null) : null

  const entry = scheduleDay(day)
  const reference = dayReference(day)
  const passageIds = useMemo(() => dayPassageIds(day), [day])

  const [plan, setPlan] = useState<ActivePlan | null>(null)
  const [planLoaded, setPlanLoaded] = useState(false)
  const [completed, setCompleted] = useState(false)
  const [text, setText] = useState<DayText | null>(null)
  // Bumped to load the text again (Try again, or after a save). Changed only from a tap, never from an effect.
  const [attempt, setAttempt] = useState(0)
  const [saveNote, setSaveNote] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [resume, setResume] = useState<Resume | null>(null)

  // Each run's blocks, in reading order. Recomputed only when the text changes.
  const runs = useMemo(() => {
    if (text === null || text.source === 'unavailable') {
      return null
    }
    return text.passages.map(passage => ({
      passageId: passage.passageId,
      reference: passage.reference,
      blocks: parsePassageBlocks(
        passage.content,
        passage.passageId,
        runChapters(day, passage.passageId),
      ),
    }))
  }, [text, day])

  // Positions from onLayout. A run's top is relative to the scroll content, and a block's top is relative to its run.
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null)
  const runTops = useRef<Record<number, number>>({})
  const blockTops = useRef<Record<string, number>>({})
  // Restores the resume point once per visit, and never after the reader has scrolled.
  const restoredRef = useRef(false)
  const lastSavedRef = useRef<string | null>(null)

  useEffect(() => {
    if (db === null || userId === null || entry === null) {
      return
    }

    let active = true
    void loadPlanState(db, userId, day).then(next => {
      if (active) {
        setPlan(next.plan)
        setCompleted(next.completed)
        setResume(next.resume)
        setPlanLoaded(true)
      }
    })

    return () => {
      active = false
    }
  }, [db, userId, entry, day])

  // Progress can change outside this screen (the Search card, or a sync). Re-read the saved check-off and resume point.
  useEffect(() => {
    if (db === null || userId === null || entry === null) {
      return
    }

    let active = true
    const refresh = () => {
      void loadPlanState(db, userId, day).then(next => {
        if (active && next.plan !== null) {
          setCompleted(next.completed)
          setResume(next.resume)
        }
      })
    }
    const unsubscribe = subscribeToReadingPlanChanges(refresh)

    return () => {
      active = false
      unsubscribe()
    }
  }, [db, userId, entry, day])

  // Scrolls to the resume point once the verse's position is known. Layout can finish before or after
  // the resume point loads, so this runs from both places.
  const tryRestore = () => {
    if (restoredRef.current || resume === null || runs === null) {
      return
    }
    for (let r = 0; r < runs.length; r += 1) {
      const runTop = runTops.current[r]
      const blocks = runs[r].blocks
      for (let b = 0; b < blocks.length; b += 1) {
        const anchor = anchorOf(blocks[b])
        if (
          anchor === null ||
          anchor.chapter !== resume.chapter ||
          anchor.verse !== resume.verse
        ) {
          continue
        }
        const blockTop = blockTops.current[`${r}:${b}`]
        if (runTop === undefined || blockTop === undefined) {
          return
        }
        restoredRef.current = true
        scrollRef.current?.scrollTo({
          y: Math.max(0, runTop + blockTop - 24),
          animated: false,
        })
        return
      }
    }
  }

  useEffect(() => {
    tryRestore()
    // tryRestore reads the current resume point and runs; it's called only when those change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resume, runs])

  // The verse at the top of the screen: the last verse line that starts above the given offset.
  const anchorAtOffset = (offsetY: number): Resume | null => {
    if (runs === null) {
      return null
    }
    let found: Resume | null = null
    let foundTop = -Infinity
    // The first verse of the day. Used when the reader is above every verse (the chapter and title sit above it).
    let firstAnchor: Resume | null = null
    let firstTop = Infinity
    for (let r = 0; r < runs.length; r += 1) {
      const runTop = runTops.current[r]
      const blocks = runs[r].blocks
      for (let b = 0; b < blocks.length; b += 1) {
        const anchor = anchorOf(blocks[b])
        const blockTop = blockTops.current[`${r}:${b}`]
        if (anchor === null || runTop === undefined || blockTop === undefined) {
          continue
        }
        const top = runTop + blockTop
        if (top < firstTop) {
          firstAnchor = anchor
          firstTop = top
        }
        if (top <= offsetY + 8 && top > foundTop) {
          found = anchor
          foundTop = top
        }
      }
    }
    return found ?? firstAnchor
  }

  const rememberPosition = (offsetY: number) => {
    // A reader who has scrolled is in control, so don't jump them to the saved point later.
    restoredRef.current = true
    if (completed || db === null || userId === null || plan === null) {
      return
    }
    const anchor = anchorAtOffset(offsetY)
    if (anchor === null) {
      return
    }
    const key = `${anchor.chapter}:${anchor.verse}`
    if (key === lastSavedRef.current) {
      return
    }
    lastSavedRef.current = key
    setResume(anchor)
    saveResumePoint(db, {
      userId,
      planId: plan.planId,
      day,
      chapter: anchor.chapter,
      verse: anchor.verse,
    })
      .then(() => notifyReadingPlanChanged())
      .catch(() => {
        // The resume point is a convenience. Forget this position so the next scroll saves it again,
        // rather than surfacing an error for a background write.
        lastSavedRef.current = null
      })
  }

  useEffect(() => {
    if (db === null || userId === null || plan === null || entry === null) {
      return
    }

    let active = true
    const deps = createDayDeps(db, { userId, planId: plan.planId })
    void readDayText(deps, { day, passageIds }).then(result => {
      if (active) {
        setText(result)
      }
    })

    return () => {
      active = false
    }
  }, [db, userId, plan, entry, day, passageIds, attempt])

  const retry = () => {
    setText(null)
    setAttempt(current => current + 1)
  }

  if (entry === null || reference === null) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <Text style={[styles.body, { color: colors.text }]}>
          That day isn’t in the reading plan.
        </Text>
      </View>
    )
  }

  if (userId === null) {
    return <ReadingPlanSignedOut />
  }

  if (!planLoaded || db === null) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.textMuted} />
      </View>
    )
  }

  if (plan === null) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <Text style={[styles.body, { color: colors.text }]}>
          You don’t have an active reading plan.
        </Text>
        <View style={styles.action}>
          <AuthButton
            label="Start a reading plan"
            onPress={() => router.replace('/reading-plan')}
            accessibilityHint="Opens the reading plan"
          />
        </View>
      </View>
    )
  }

  const previous = neighbourDay(day, -1)
  const next = neighbourDay(day, 1)
  const showRunReferences = passageIds.length > 1

  const toggleCompleted = async () => {
    try {
      await setDayCompleted(db, {
        userId,
        planId: plan.planId,
        day,
        completed: !completed,
        now: new Date(),
      })
    } catch {
      // The write failed, so the label keeps showing what is saved. The reader can try again.
      return
    }
    setCompleted(!completed)
    notifyReadingPlanChanged()
  }

  const saveForOffline = async () => {
    setSaving(true)
    const deps = createDayDeps(db, { userId, planId: plan.planId })
    const result = await saveDayForOffline(deps, { day, passageIds })
    setSaveNote(saveMessage(result))
    setSaving(false)
    if (result.status === 'saved') {
      retry()
    }
  }

  const passages =
    text?.source === 'unavailable' ? null : (text?.passages ?? null)
  const reason = text?.source === 'unavailable' ? text.reason : null

  // One look for both places it appears (beside the plan button and above Previous and Next).
  // Unmarked is outlined. Marked is filled in the success colour, with a check, so the two states are easy to tell apart.
  const markControl = (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: completed }}
      accessibilityLabel={`Mark ${reference} as read`}
      onPress={() => void toggleCompleted()}
      hitSlop={8}
      style={({ pressed }) => [
        styles.markButton,
        completed
          ? { backgroundColor: colors.success, borderColor: colors.success }
          : { backgroundColor: colors.background, borderColor: colors.text },
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      {completed ? (
        <FontAwesome6 name="circle-check" size={20} color={colors.onSuccess} />
      ) : null}
      <Text
        style={[
          styles.markButtonText,
          { color: completed ? colors.onSuccess : colors.text },
        ]}
      >
        {completed ? 'Marked as read' : 'Mark as read'}
      </Text>
    </Pressable>
  )

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Reading plan"
              accessibilityHint="Opens the reading plan overview"
              // dismissTo goes back to a plan screen already on the stack, so the plan isn't stacked twice.
              onPress={() => router.dismissTo('/reading-plan')}
              hitSlop={8}
              style={({ pressed }) => [
                styles.planButton,
                { opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Text style={[styles.planButtonText, { color: colors.text }]}>
                Plan
              </Text>
            </Pressable>
          ),
        }}
      />
      <ScrollView
        ref={scrollRef}
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
        onScrollEndDrag={event =>
          rememberPosition(event.nativeEvent.contentOffset.y)
        }
        onMomentumScrollEnd={event =>
          rememberPosition(event.nativeEvent.contentOffset.y)
        }
      >
        <View style={styles.header}>
          <Text
            accessibilityRole="header"
            style={[styles.heading, { color: colors.text }]}
          >
            {reference}
          </Text>
          <Text style={[styles.meta, { color: colors.textMuted }]}>
            Day {day} of {PLAN_DAYS}
          </Text>
          {resume !== null && !completed ? (
            <Text style={[styles.meta, { color: colors.textMuted }]}>
              Picking up at chapter {resume.chapter}, verse {resume.verse}.
            </Text>
          ) : null}
          <View style={styles.markRow}>{markControl}</View>
        </View>

        {text === null ? (
          <ActivityIndicator
            color={colors.textMuted}
            accessibilityLabel="Loading today's passage"
            style={styles.spacer}
          />
        ) : null}

        {reason !== null ? (
          <View style={styles.notice}>
            <Text style={[styles.body, { color: colors.textMuted }]}>
              {UNAVAILABLE_MESSAGES[reason] ?? UNAVAILABLE_MESSAGES.error}
            </Text>
            {reason === 'offline' ? null : (
              <View style={styles.action}>
                <AuthButton label="Try again" onPress={retry} />
              </View>
            )}
          </View>
        ) : null}

        {runs !== null
          ? runs.map((run, r) => (
              <View
                key={run.passageId}
                style={[styles.run, r > 0 ? styles.runGap : null]}
                onLayout={event => {
                  runTops.current[r] = event.nativeEvent.layout.y
                  tryRestore()
                }}
              >
                {showRunReferences ? (
                  <Text
                    accessibilityRole="header"
                    style={[styles.runHeading, { color: colors.text }]}
                  >
                    {run.reference}
                  </Text>
                ) : null}
                {run.blocks.map((block, b) => (
                  <View
                    key={b}
                    onLayout={event => {
                      blockTops.current[`${r}:${b}`] =
                        event.nativeEvent.layout.y
                      tryRestore()
                    }}
                  >
                    <PassageBlockView
                      block={block}
                      textColor={colors.text}
                      mutedColor={colors.textMuted}
                      accentColor={colors.accent}
                      followsChapter={run.blocks[b - 1]?.kind === 'chapter'}
                    />
                  </View>
                ))}
              </View>
            ))
          : null}

        <View style={styles.markRow}>{markControl}</View>

        <View style={styles.navRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous day"
            accessibilityState={{ disabled: previous === null }}
            disabled={previous === null}
            onPress={() =>
              router.replace({
                pathname: '/reading-day',
                params: { day: String(previous) },
              })
            }
            style={({ pressed }) => [
              styles.navButton,
              { opacity: pressed ? 0.6 : previous === null ? 0.4 : 1 },
            ]}
          >
            <Text style={[styles.navText, { color: colors.text }]}>
              Previous
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next day"
            accessibilityState={{ disabled: next === null }}
            disabled={next === null}
            onPress={() =>
              router.replace({
                pathname: '/reading-day',
                params: { day: String(next) },
              })
            }
            style={({ pressed }) => [
              styles.navButton,
              { opacity: pressed ? 0.6 : next === null ? 0.4 : 1 },
            ]}
          >
            <Text style={[styles.navText, { color: colors.text }]}>Next</Text>
          </Pressable>
        </View>

        {isOnline && text?.source !== 'saved' ? (
          <View style={styles.action}>
            <AuthButton
              label={saving ? 'Saving' : 'Save for offline'}
              onPress={() => void saveForOffline()}
              disabled={saving}
              busy={saving}
              variant="secondary"
              accessibilityHint="Keeps this day's text on this device for 14 days"
            />
          </View>
        ) : null}
        {saveNote !== null ? (
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.meta, { color: colors.textMuted }]}
          >
            {saveNote}
          </Text>
        ) : null}

        {passages !== null && passages.length > 0 && passages[0].copyright ? (
          <Text
            accessibilityLabel={`Copyright: ${passages[0].copyright}`}
            style={[styles.credit, { color: colors.textMuted }]}
          >
            {passages[0].copyright}
          </Text>
        ) : null}
      </ScrollView>
    </>
  )
}

const styles = StyleSheet.create({
  content: {
    padding: 24,
    gap: 12,
  },
  center: {
    flex: 1,
    padding: 24,
    justifyContent: 'center',
    gap: 12,
  },
  header: {
    gap: 4,
    // Space below the mark button where the divider used to be, plus the content gap below.
    paddingBottom: 24,
  },
  heading: {
    fontFamily: fontFamily.title,
    fontSize: 22,
  },
  meta: {
    fontFamily: fontFamily.body,
    fontSize: 14,
  },
  body: {
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 23,
  },
  notice: {
    gap: 12,
  },
  run: {
    gap: 0,
  },
  // Between two runs of one day: the reader has moved to a new passage.
  runGap: {
    marginTop: 32,
  },
  runHeading: {
    fontFamily: fontFamily.title,
    fontSize: 22,
    lineHeight: 28,
    marginTop: 8,
  },
  sectionTitle: {
    fontFamily: fontFamily.title,
    fontSize: 19,
    lineHeight: 26,
    marginTop: 24,
    marginBottom: 2,
  },
  chapterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 40,
    marginBottom: 4,
  },
  // A chapter that starts a new book inside a run gets more space above than a normal chapter.
  chapterBookStart: {
    marginTop: 64,
  },
  titleAfterChapter: {
    marginTop: 6,
  },
  chapterRule: {
    width: 4,
    height: 36,
    borderRadius: 2,
  },
  chapterNumber: {
    fontFamily: fontFamily.title,
    fontSize: 30,
    lineHeight: 38,
  },
  verses: {
    fontFamily: fontFamily.body,
    fontSize: 17,
    lineHeight: 26,
  },
  paragraphStart: {
    marginTop: 12,
  },
  verseNumber: {
    fontFamily: fontFamily.body,
    fontSize: 12,
  },
  spacer: {
    marginVertical: 16,
  },
  markRow: {
    marginTop: 12,
  },
  markButton: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
    gap: 8,
    borderWidth: 2,
    borderRadius: 12,
    paddingHorizontal: 18,
  },
  markButtonText: {
    fontFamily: fontFamily.title,
    fontSize: 17,
  },
  navRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  navButton: {
    minHeight: 48,
    minWidth: 48,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  navText: {
    fontFamily: fontFamily.title,
    fontSize: 16,
  },
  action: {
    marginTop: 8,
  },
  planButton: {
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  planButtonText: {
    fontFamily: fontFamily.title,
    fontSize: 17,
  },
  credit: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 16,
  },
})
