import {
  router,
  Stack,
  useFocusEffect,
  useLocalSearchParams,
} from 'expo-router'
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake'
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ComponentRef,
} from 'react'
import {
  AccessibilityInfo,
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { FontAwesome6 } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { AuthButton } from '../components/auth-form'
import { useAppToast } from '../components/app-toast-provider'
import { PassageSkeleton } from '../components/passage-skeleton'
import { ReadingPlanSignedOut } from '../components/reading-plan-signed-out'
import { useAuth } from '../hooks/use-auth'
import {
  notifyReadingPlanChanged,
  subscribeToReadingPlanChanges,
} from '../hooks/use-reading-plan-sync'
import { useReadingPlanDb } from '../hooks/use-reading-plan-db'
import { useIsOnline } from '../hooks/use-is-online'
import { useKeepScreenAwake } from '../hooks/use-keep-screen-awake'
import { createDayDeps } from '../lib/reading-day-deps'
import {
  READING_TRANSLATION,
  readDayText,
  saveDayForOffline,
  saveResultMessage,
  UNAVAILABLE_MESSAGES,
  type DayText,
} from '../lib/reading-day'
import {
  anchorOf,
  parsePassageBlocks,
  verseSegments,
  verseUnits,
  type PassageBlock,
  type VerseSegment,
} from '../lib/passage-blocks'
import { copyPassage, sharePassage } from '../lib/passage-share'
import { pinPassage } from '../lib/pinned-passage'
import type { SearchPassage } from '../lib/bible-search'
import {
  getActivePlan,
  listProgress,
  saveResumePoint,
  setDayCompleted,
  type ActivePlan,
} from '../lib/reading-plan-repository'
import type { ReadingPlanDb } from '../lib/reading-plan-schema'
import {
  bookNameOf,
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

// Where the resume verse sits below the top of the screen after a restore. Saving reads the same offset
// back, so the restored verse is found again. The two must use the same value, or each visit saves one line higher.
const RESUME_INSET = 24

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

type ReadingVerse = {
  key: string
  book: string
  chapter: number
  verse: number
  text: string
  credit: string
}

// Joins verses into one passage for copy, share, and pin. One verse keeps the plain text. Several get their
// verse numbers before each text, and the reference lists each run of consecutive verses, such as
// "John 3:3, John 3:7–8", so a gap in the selection stays visible.
function combineVerses(verses: ReadingVerse[]): SearchPassage | null {
  const first = verses[0]
  if (first === undefined) {
    return null
  }
  const spans: { start: ReadingVerse; end: ReadingVerse }[] = []
  for (const verse of verses) {
    const last = spans[spans.length - 1]
    if (
      last !== undefined &&
      last.end.book === verse.book &&
      last.end.chapter === verse.chapter &&
      verse.verse === last.end.verse + 1
    ) {
      last.end = verse
    } else {
      spans.push({ start: verse, end: verse })
    }
  }
  const reference = spans
    .map(({ start, end }) => {
      const range =
        start === end ? `${start.verse}` : `${start.verse}–${end.verse}`
      return `${start.book} ${start.chapter}:${range}`.trim()
    })
    .join(', ')
  const text =
    verses.length === 1
      ? first.text
      : verses.map(verse => `${verse.verse} ${verse.text}`).join(' ')
  return {
    reference,
    text,
    translation: READING_TRANSLATION,
    credit: first.credit,
  }
}

// One block of passage text. Verse numbers have no brackets, titles are headings, and a chapter
// number stands on its own with extra space above.
function PassageBlockView({
  block,
  segments,
  selectedKeys,
  onSelectVerse,
  textColor,
  mutedColor,
  accentColor,
  selectedColor,
  followsChapter,
}: {
  block: PassageBlock
  // The verse segments of a line block. Empty for titles and chapter numbers.
  segments: VerseSegment[]
  selectedKeys: ReadonlySet<string>
  onSelectVerse: (key: string) => void
  textColor: string
  mutedColor: string
  accentColor: string
  selectedColor: string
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
    case 'line': {
      // Each part's position counts across the whole line, so the spacing before it matches the line's order.
      const firstPosition = segments.map((_, s) =>
        segments
          .slice(0, s)
          .reduce((count, segment) => count + segment.parts.length, 0),
      )
      return (
        <Text
          style={[
            styles.verses,
            block.breakBefore ? styles.paragraphStart : null,
            { color: textColor },
          ]}
        >
          {segments.map((segment, s) => {
            const children = segment.parts.map((part, p) => {
              const position = firstPosition[s] + p
              const lead = position > 0 ? ' ' : ''
              return part.kind === 'verse' ? (
                <Text
                  key={position}
                  style={[styles.verseNumber, { color: mutedColor }]}
                >
                  {lead}
                  {part.verse}{' '}
                </Text>
              ) : (
                <Text key={position}>
                  {lead}
                  {part.text}
                </Text>
              )
            })
            // Text before the run's first verse has no verse to select, so it stays plain.
            if (segment.key === null || segment.verse === null) {
              return <Fragment key={s}>{children}</Fragment>
            }
            const key = segment.key
            const selected = selectedKeys.has(key)
            return (
              <Text
                key={s}
                accessibilityRole="button"
                accessibilityLabel={`Verse ${segment.verse}`}
                accessibilityHint="Selects or deselects this verse"
                accessibilityState={{ selected }}
                onPress={() => onSelectVerse(key)}
                style={selected ? { backgroundColor: selectedColor } : null}
              >
                {children}
              </Text>
            )
          })}
        </Text>
      )
    }
  }
}

function ReadingDayView({ day }: { day: number }) {
  const colors = useThemeColors()
  const { isReady, user, isAnonymous } = useAuth()
  const { db } = useReadingPlanDb()
  const isOnline = useIsOnline()
  const userId = isReady && !isAnonymous ? (user?.id ?? null) : null
  const { enabled: keepScreenAwake, setEnabled: setKeepScreenAwake } =
    useKeepScreenAwake()

  // Only while this screen is focused, so a screen pushed on top of it can let the display sleep.
  useFocusEffect(
    useCallback(() => {
      if (!keepScreenAwake) {
        return
      }
      const tag = 'reading-day'
      // If the device refuses, the screen just sleeps as usual.
      activateKeepAwakeAsync(tag).catch(() => {})
      return () => {
        deactivateKeepAwake(tag).catch(() => {})
      }
    }, [keepScreenAwake]),
  )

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
  // The selected verses' keys (book, chapter, verse). Tapping a verse toggles it, so several can be selected.
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set())
  const showAppToast = useAppToast()
  const insets = useSafeAreaInsets()

  // Each run's blocks, in reading order. Recomputed only when the text changes.
  const runs = useMemo(() => {
    if (text === null || text.source === 'unavailable') {
      return null
    }
    return text.passages.map(passage => {
      const blocks = parsePassageBlocks(
        passage.content,
        passage.passageId,
        runChapters(day, passage.passageId),
      )
      return {
        passageId: passage.passageId,
        reference: passage.reference,
        copyright: passage.copyright,
        blocks,
        segments: verseSegments(blocks),
      }
    })
  }, [text, day])

  // Every verse of the day in reading order, with the book and text the copy, share, and pin actions use.
  const readingVerses = useMemo(
    () =>
      (runs ?? []).flatMap(run =>
        verseUnits(run.blocks).map(unit => ({
          key: unit.key,
          book: bookNameOf(unit.usfm) ?? '',
          chapter: unit.chapter,
          verse: unit.verse,
          text: unit.text,
          credit: run.copyright,
        })),
      ),
    [runs],
  )

  // The selected verses as one passage, in reading order. Null when nothing is selected.
  const selectedVerse = useMemo(
    () =>
      combineVerses(readingVerses.filter(verse => selectedKeys.has(verse.key))),
    [readingVerses, selectedKeys],
  )

  const selectVerse = (key: string) => {
    setSelectedKeys(current => {
      const next = new Set(current)
      if (next.has(key)) {
        next.delete(key)
      } else {
        next.add(key)
      }
      return next
    })
  }

  const clearSelection = () => setSelectedKeys(new Set())

  const selectedReference = selectedVerse?.reference ?? null

  // The actions bar sits at the bottom of the screen, so tell screen reader users when it appears.
  useEffect(() => {
    if (selectedReference !== null) {
      AccessibilityInfo.announceForAccessibility(
        `Actions for ${selectedReference}`,
      )
    }
  }, [selectedReference])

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
          y: Math.max(0, runTop + blockTop - RESUME_INSET),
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
        // A line counts as at the top when it starts within a small tolerance of the restore position.
        if (top <= offsetY + RESUME_INSET + 8 && top > foundTop) {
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
    setSaveNote(saveResultMessage(result))
    setSaving(false)
    if (result.status === 'saved') {
      retry()
    }
  }

  // Pin keeps the verse on the Search tab. Only one verse can be pinned, so this replaces any pin.
  const pinSelected = () => {
    // Pins belong to a signed-in user, so nothing is pinned without one.
    if (selectedVerse === null || userId === null) {
      return
    }
    pinPassage(userId, selectedVerse)
    clearSelection()
    showAppToast('Verse pinned', 'success')
  }

  const copySelected = async () => {
    if (selectedVerse === null) {
      return
    }
    const copied = await copyPassage(selectedVerse).catch(() => false)
    clearSelection()
    showAppToast(
      copied ? 'Verse copied' : "Couldn't copy the verse",
      copied ? 'success' : 'danger',
    )
  }

  const shareSelected = async () => {
    if (selectedVerse === null) {
      return
    }
    try {
      const outcome = await sharePassage(selectedVerse)
      if (outcome === 'dismissed') {
        // Keeps the selection, so the reader can share again or pick another action.
        return
      }
      if (outcome === 'unsupported') {
        // The browser has no share sheet, so copy instead, as the search results do.
        const copied = await copyPassage(selectedVerse).catch(() => false)
        showAppToast(
          copied ? 'Verse copied' : "Couldn't share the verse",
          copied ? 'success' : 'danger',
        )
      }
      clearSelection()
    } catch {
      showAppToast("Couldn't share the verse", 'danger')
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
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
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
        contentContainerStyle={[
          styles.content,
          // Room under the last verse, so the toolbar doesn't cover it.
          selectedVerse !== null
            ? { paddingBottom: 120 + insets.bottom }
            : null,
        ]}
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

        {text === null ? <PassageSkeleton /> : null}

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
                      segments={run.segments[b]}
                      selectedKeys={selectedKeys}
                      onSelectVerse={selectVerse}
                      textColor={colors.text}
                      mutedColor={colors.textMuted}
                      accentColor={colors.accent}
                      selectedColor={colors.selected}
                      followsChapter={run.blocks[b - 1]?.kind === 'chapter'}
                    />
                  </View>
                ))}
              </View>
            ))
          : null}

        {/* The same control as the one under the heading, so screen readers skip this copy. */}
        <View
          style={styles.markRow}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {markControl}
        </View>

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

      {selectedVerse !== null ? (
        <View
          accessibilityRole="toolbar"
          accessibilityLabel={`Actions for ${selectedVerse.reference}`}
          style={[
            styles.toolbar,
            { bottom: insets.bottom + 16, backgroundColor: colors.text },
          ]}
        >
          <ToolbarButton
            icon="thumbtack"
            label="Pin"
            accessibilityLabel={`Pin ${selectedVerse.reference}`}
            onPress={pinSelected}
          />
          <ToolbarButton
            icon="copy"
            label="Copy"
            accessibilityLabel={`Copy ${selectedVerse.reference}`}
            onPress={() => void copySelected()}
          />
          <ToolbarButton
            icon="share"
            label="Share"
            accessibilityLabel={`Share ${selectedVerse.reference}`}
            onPress={() => void shareSelected()}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Close actions for ${selectedVerse.reference}`}
            onPress={() => clearSelection()}
            style={({ pressed }) => [
              styles.toolbarClose,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <FontAwesome6 name="xmark" size={20} color={colors.background} />
          </Pressable>
        </View>
      ) : null}
    </View>
  )
}

// One action on the verse toolbar: an icon with a short label. The whole button is the touch target.
function ToolbarButton({
  icon,
  label,
  accessibilityLabel,
  onPress,
}: {
  icon: ComponentProps<typeof FontAwesome6>['name']
  label: string
  accessibilityLabel: string
  onPress: () => void
}) {
  const colors = useThemeColors()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [
        styles.toolbarButton,
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <FontAwesome6 name={icon} size={20} color={colors.background} />
      <Text style={[styles.toolbarLabel, { color: colors.background }]}>
        {label}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    padding: 24,
    gap: 12,
  },
  // Floating toolbar for the selected verse. Inverted from the page (page text as fill, page background as
  // text), the same as the search tip, so it stands out in both themes. Sits above the safe area.
  toolbar: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    paddingVertical: 4,
    paddingLeft: 8,
    paddingRight: 4,
    elevation: 10,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  // Close sits at the right end. Its 48 pt box is the touch target.
  toolbarClose: {
    width: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolbarButton: {
    flex: 1,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  toolbarLabel: {
    fontFamily: fontFamily.title,
    fontSize: 14,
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
