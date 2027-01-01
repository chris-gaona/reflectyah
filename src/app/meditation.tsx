import { FontAwesome6 } from '@expo/vector-icons'
import { router } from 'expo-router'
import * as Haptics from 'expo-haptics'
import { useKeepAwake } from 'expo-keep-awake'
import { useEffect, useState } from 'react'
import {
  AccessibilityInfo,
  AppState,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInUp,
  FadeOut,
  FadeOutDown,
  FadeOutUp,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ListeningPulse } from '../components/listening-pulse'
import { MeshBackground } from '../components/mesh-background'
import { PassageCredit } from '../components/passage-credit'
import { ProgressDots } from '../components/progress-dots'
import { useAuth } from '../hooks/use-auth'
import { useMeditationSettings } from '../hooks/use-meditation-settings'
import { usePinnedPassage } from '../hooks/use-pinned-passage'
import { useReduceMotion } from '../hooks/use-reduce-motion'
import { lightTap } from '../lib/haptics'
import { promptsForSession } from '../lib/meditation-prompts'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Full-screen meditation on the pinned verse. The session length is the one picked in the pinned sheet.
// The reader moves between prompts with Back and Next in the header, or a horizontal swipe. The
// total session time ends the session on a completion screen. Prompts never advance on a timer.
// Each prompt shows alone first. The passage fades in a few seconds later, or sooner on a tap.
export default function MeditationScreen() {
  const colors = useThemeColors()
  // The prompt box is a fixed height, so it grows with the same capped font scale as the prompt text.
  const { fontScale } = useWindowDimensions()
  const promptScale = Math.min(fontScale, PROMPT_MAX_FONT_SCALE)
  const insets = useSafeAreaInsets()
  const { isReady, user, isAnonymous } = useAuth()
  const pin = usePinnedPassage(
    isReady && !isAnonymous ? (user?.id ?? null) : null,
  )
  const [settings] = useMeditationSettings()
  const reduceMotion = useReduceMotion()
  const totalMs = settings.sessionMinutes * 60_000
  const prompts = promptsForSession(settings.sessionMinutes)

  // The screen stays on for the whole session, so the prompts don't go dark mid-session.
  // Live Activities may replace this later.
  useKeepAwake('meditation')

  // Read once on mount. The clock counts from here. Leaving the app ends the session, so the clock
  // never has to catch up after a background (see the AppState effect below).
  const [startedAt] = useState(() => Date.now())
  const [now, setNow] = useState(() => Date.now())
  const elapsed = Math.min(Math.max(now - startedAt, 0), totalMs)
  const finished = elapsed >= totalMs

  // The prompt on screen. Only the reader moves it, so a long passage is never cut short.
  const [step, setStep] = useState(0)
  const lastStep = prompts.length - 1
  const goBack = () => setStep(current => Math.max(0, current - 1))
  const goForward = () => setStep(current => Math.min(lastStep, current + 1))

  // The step whose passage the reader has revealed. Each new step starts hidden again. Screen
  // reader users always see the passage, because they can't tap a prompt they can't see.
  const [revealedStep, setRevealedStep] = useState<number | null>(null)
  const [screenReaderOn, setScreenReaderOn] = useState(false)
  const passageShown = screenReaderOn || revealedStep === step
  const showPassage = () => setRevealedStep(step)

  // The session is split into equal shares, one per prompt. The pace moves on past each share.
  // Behind pace means the reader is on an earlier prompt than the clock says they should be. It
  // nudges them forward and never moves the prompt on its own.
  const shareMs = totalMs / prompts.length
  const paceStep = Math.min(lastStep, Math.floor(elapsed / shareMs))
  const behindPace = !finished && step < paceStep
  // The pace step while behind, or -1 once the reader has caught up. The nudge runs when this changes.
  const nudgeKey = behindPace ? paceStep : -1
  const sessionProgress = (elapsed / totalMs) * 100

  // A horizontal swipe anywhere on the screen moves between prompts. It only starts on a mostly
  // sideways movement, so reading and scrolling the passage don't trigger it. Off once the session
  // has finished. The header arrows do the same job for screen reader users.
  const swipe = Gesture.Pan()
    .runOnJS(true)
    .enabled(!finished)
    .activeOffsetX([-SWIPE_START_PX, SWIPE_START_PX])
    .failOffsetY([-SWIPE_MAX_DRIFT_PX, SWIPE_MAX_DRIFT_PX])
    .onEnd(event => {
      if (event.translationX <= -SWIPE_DISTANCE_PX) {
        goForward()
      } else if (event.translationX >= SWIPE_DISTANCE_PX) {
        goBack()
      }
    })

  useEffect(() => {
    if (finished) {
      return
    }
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => {
      clearInterval(id)
    }
  }, [finished])

  // Leaving the app ends the session. There is no pause. A phone call, the lock screen, or switching
  // apps ends it on the spot. A brief inactive moment (a notification shade or Control Center) gets a
  // short grace period first, so a swipe doesn't end the session. Once the timer has finished, there
  // is nothing to end, so this stops listening.
  useEffect(() => {
    if (finished || Platform.OS === 'web') {
      return
    }
    let graceId: ReturnType<typeof setTimeout> | undefined
    const clearGrace = () => {
      if (graceId !== undefined) {
        clearTimeout(graceId)
        graceId = undefined
      }
    }
    const subscription = AppState.addEventListener('change', nextState => {
      if (nextState === 'active') {
        clearGrace()
      } else if (nextState === 'background') {
        clearGrace()
        router.back()
      } else if (nextState === 'inactive' && graceId === undefined) {
        graceId = setTimeout(() => router.back(), INACTIVE_GRACE_MS)
      }
    })
    return () => {
      clearGrace()
      subscription.remove()
    }
  }, [finished])

  // A gentle haptic and a spoken cue when the session ends. No sound in v1.
  useEffect(() => {
    if (!finished) {
      return
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {},
    )
    AccessibilityInfo.announceForAccessibility('Session complete')
  }, [finished])

  useEffect(() => {
    let active = true
    AccessibilityInfo.isScreenReaderEnabled().then(enabled => {
      if (active) {
        setScreenReaderOn(enabled)
      }
    })
    const subscription = AccessibilityInfo.addEventListener(
      'screenReaderChanged',
      setScreenReaderOn,
    )
    return () => {
      active = false
      subscription.remove()
    }
  }, [])

  // The passage appears on its own after a short pause, so the prompt can settle first.
  useEffect(() => {
    if (finished || passageShown) {
      return
    }
    const id = setTimeout(() => setRevealedStep(step), PASSAGE_REVEAL_DELAY_MS)
    return () => {
      clearTimeout(id)
    }
  }, [step, finished, passageShown])

  // When the passage shows, the large prompt leaves first. Only then do the smaller prompt and the
  // passage arrive, so the size and position change while nothing is on screen. Reduce motion skips
  // the wait. Step changes hide the passage again straight away.
  // The step whose large prompt has finished leaving. Tied to the step, so a new step starts over.
  const [swappedStep, setSwappedStep] = useState<number | null>(null)

  // Screen reader users and reduce motion get the passage without the wait.
  const instantPrompts = reduceMotion || screenReaderOn

  useEffect(() => {
    if (!passageShown || instantPrompts || swappedStep === step) {
      return
    }
    const id = setTimeout(() => setSwappedStep(step), PROMPT_LEAVE_MS)
    return () => {
      clearTimeout(id)
    }
  }, [passageShown, instantPrompts, step, swappedStep])

  // True once the small prompt and the passage are on screen. Until then the stage stays centred.
  const passageLayout = passageShown && (instantPrompts || swappedStep === step)

  // Behind pace: a light haptic and a spoken cue, once for each share the reader has fallen behind on.
  useEffect(() => {
    if (nudgeKey < 0) {
      return
    }
    lightTap()
    AccessibilityInfo.announceForAccessibility('Time for the next prompt')
  }, [nudgeKey])

  // Meditation is native only. A web link to this screen just says so.
  if (Platform.OS === 'web') {
    return (
      <View
        style={[
          styles.screen,
          {
            backgroundColor: colors.background,
            paddingTop: insets.top + 16,
            paddingBottom: insets.bottom + 16,
          },
        ]}
      >
        <CloseButton />
        <View style={styles.empty}>
          <Text style={[styles.emptyText, { color: colors.text }]}>
            Reflection is available in the app.
          </Text>
        </View>
      </View>
    )
  }

  if (pin === null) {
    return (
      <View
        style={[
          styles.screen,
          {
            backgroundColor: colors.background,
            paddingTop: insets.top + 16,
            paddingBottom: insets.bottom + 16,
          },
        ]}
      >
        <CloseButton />
        <View style={styles.empty}>
          <Text style={[styles.emptyText, { color: colors.text }]}>
            No verse is pinned for today.
          </Text>
        </View>
      </View>
    )
  }

  const remainingSeconds = Math.ceil((totalMs - elapsed) / 1000)
  const minutesLeft = Math.floor(remainingSeconds / 60)
  const secondsLeft = remainingSeconds % 60
  const clock = `${minutesLeft}:${String(secondsLeft).padStart(2, '0')}`
  const clockLabel = `${minutesLeft} ${minutesLeft === 1 ? 'minute' : 'minutes'} ${secondsLeft} ${secondsLeft === 1 ? 'second' : 'seconds'} left`

  const isFirstStep = step === 0
  const isLastStep = step === lastStep
  // The space above the hidden prompt: the screen's top padding, the header, the dots and their gaps.
  // The prompt stage starts below that space and runs to the screen's bottom edge. Adding the same
  // amount at its bottom centres the prompt on the full screen height.
  const aboveStageInset =
    insets.top +
    8 +
    TOP_BAR_HEIGHT +
    CONTENT_GAP +
    SESSION_BAR_HEIGHT +
    CONTENT_GAP +
    DOT_ROW_HEIGHT +
    CONTENT_GAP

  return (
    <GestureDetector gesture={swipe}>
      <View
        style={[
          styles.screen,
          {
            backgroundColor: colors.background,
            paddingTop: insets.top + 8,
          },
        ]}
      >
        {/* At the screen's own level, so it covers the whole screen, edge to edge, not just the padded area. */}
        <View style={StyleSheet.absoluteFill}>
          <MeshBackground />
        </View>

        <View style={styles.content}>
          {/* Header: close on the left, the countdown in the middle, and Back and Next on the right.
          Hidden on the completion screen, which has its own Done button. */}
          {finished ? null : (
            <View style={styles.topBar}>
              <View style={[styles.topSide, styles.topSideStart]}>
                <CloseButton />
              </View>
              <Text
                accessibilityLabel={clockLabel}
                style={[styles.clock, { color: colors.textMuted }]}
              >
                {clock}
              </Text>
              <View style={[styles.topSide, styles.topSideEnd]}>
                <ArrowButton
                  direction="back"
                  disabled={isFirstStep}
                  onPress={goBack}
                />
                <ArrowButton
                  direction="forward"
                  disabled={isLastStep}
                  highlighted={behindPace}
                  onPress={goForward}
                />
              </View>
            </View>
          )}

          {finished ? (
            <CompletionPanel />
          ) : (
            <>
              {/* The whole session at a glance. It fills as time runs. Decorative: the clock says the time. */}
              <SessionProgressBar progress={sessionProgress} />

              {/* The dots stay put at the top. Only the prompt text moves and fades. */}
              <ProgressDots count={prompts.length} current={step} />

              {/* The prompt comes first, centred while the passage is hidden, and moves to the top once
                  the passage shows. Tapping the prompt shows the passage early. */}
              <Pressable
                accessible={!passageShown}
                accessibilityRole={passageShown ? undefined : 'button'}
                accessibilityLabel={passageShown ? undefined : 'Show passage'}
                accessibilityHint={
                  passageShown ? undefined : 'Shows the passage for this prompt'
                }
                disabled={passageShown}
                onPress={showPassage}
                style={
                  passageShown
                    ? styles.stageShown
                    : [styles.stageHidden, { paddingBottom: aboveStageInset }]
                }
              >
                <Animated.View
                  layout={
                    reduceMotion
                      ? undefined
                      : LinearTransition.duration(PROMPT_FADE_MS)
                  }
                  style={styles.promptArea}
                >
                  {/* Room for three lines, so a long prompt doesn't push the dots or the passage. */}
                  <View
                    style={[
                      styles.promptBox,
                      {
                        minHeight: passageShown
                          ? PROMPT_LINES_WITH_PASSAGE *
                            PROMPT_LINE_HEIGHT_WITH_PASSAGE *
                            promptScale
                          : PROMPT_LINES *
                            PROMPT_LINE_HEIGHT_ALONE *
                            promptScale,
                      },
                    ]}
                  >
                    {/* Keyed by step. The old prompt fades up and out while the new one fades in from
                  below, both in the same frame, so the change reads as a crossfade. The exiting
                  prompt is hidden from screen readers; the live region announces the new one. */}
                    <Animated.View
                      key={step}
                      pointerEvents="none"
                      importantForAccessibility="no-hide-descendants"
                      accessibilityElementsHidden
                      entering={
                        reduceMotion
                          ? undefined
                          : FadeInDown.duration(PROMPT_FADE_MS)
                      }
                      exiting={
                        reduceMotion
                          ? undefined
                          : FadeOutUp.duration(PROMPT_FADE_MS)
                      }
                      style={styles.promptFrame}
                    >
                      {/* The large prompt, alone. When the passage is due it moves down and fades out,
                          the opposite of the step change. */}
                      {passageShown ? null : (
                        <Animated.View
                          key="alone"
                          pointerEvents="none"
                          exiting={
                            reduceMotion
                              ? undefined
                              : FadeOutDown.duration(PROMPT_FADE_MS)
                          }
                          style={styles.promptFrame}
                        >
                          <Text
                            accessibilityLiveRegion="polite"
                            accessibilityLabel={`Prompt ${step + 1} of ${prompts.length}: ${prompts[step]}`}
                            maxFontSizeMultiplier={PROMPT_MAX_FONT_SCALE}
                            style={[
                              styles.prompt,
                              {
                                fontSize: PROMPT_FONT_SIZE_ALONE,
                                lineHeight: PROMPT_LINE_HEIGHT_ALONE,
                                color: colors.text,
                              },
                            ]}
                          >
                            {prompts[step]}
                          </Text>
                        </Animated.View>
                      )}
                      {/* The smaller prompt, once the passage is on screen. It comes down from above,
                          the opposite of the step change. */}
                      {passageLayout ? (
                        <Animated.View
                          key="with-passage"
                          pointerEvents="none"
                          entering={
                            reduceMotion
                              ? undefined
                              : FadeInUp.duration(PROMPT_FADE_MS)
                          }
                          style={styles.promptFrame}
                        >
                          <Text
                            maxFontSizeMultiplier={PROMPT_MAX_FONT_SCALE}
                            style={[
                              styles.prompt,
                              {
                                fontSize: PROMPT_FONT_SIZE_WITH_PASSAGE,
                                lineHeight: PROMPT_LINE_HEIGHT_WITH_PASSAGE,
                                color: colors.text,
                              },
                            ]}
                          >
                            {prompts[step]}
                          </Text>
                        </Animated.View>
                      ) : null}
                    </Animated.View>
                  </View>
                </Animated.View>
              </Pressable>

              {/* The passage fades in and out with each prompt. Keyed by step, so a swipe fades the
                  old passage out before the next one fades in. */}
              {passageLayout ? (
                <Animated.View
                  key={step}
                  entering={
                    reduceMotion ? undefined : FadeIn.duration(PASSAGE_FADE_MS)
                  }
                  exiting={
                    reduceMotion ? undefined : FadeOut.duration(PASSAGE_EXIT_MS)
                  }
                  style={styles.verseArea}
                >
                  <ScrollView
                    style={styles.verseScroll}
                    contentContainerStyle={[
                      styles.verse,
                      { paddingBottom: insets.bottom + 16 },
                    ]}
                    showsVerticalScrollIndicator
                    persistentScrollbar
                  >
                    <Text style={[styles.text, { color: colors.text }]}>
                      {pin.text}
                    </Text>
                    {/* The reference sits after the passage, quietly, like a citation. */}
                    <Text
                      accessibilityRole="header"
                      style={[styles.reference, { color: colors.textMuted }]}
                    >
                      {pin.reference}
                    </Text>
                    {pin.credit.length > 0 ? (
                      <PassageCredit credit={pin.credit} />
                    ) : null}
                  </ScrollView>
                </Animated.View>
              ) : null}
            </>
          )}
        </View>
      </View>
    </GestureDetector>
  )
}

// The screen once the timer has run out. Fades in, with a short line and a Done button.
function CompletionPanel() {
  const colors = useThemeColors()
  const reduceMotion = useReduceMotion()

  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeIn.duration(600)}
      style={styles.completion}
    >
      <Text
        accessibilityRole="header"
        style={[styles.completionTitle, { color: colors.text }]}
      >
        Well done
      </Text>
      <Text style={[styles.completionText, { color: colors.textMuted }]}>
        Take a moment before you go. Carry this verse with you today.
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Done"
        accessibilityHint="Ends the session and returns to the pinned verse"
        onPress={() => router.back()}
        style={({ pressed }) => [
          styles.completionButton,
          { backgroundColor: colors.accent, opacity: pressed ? 0.6 : 1 },
        ]}
      >
        <Text style={[styles.completionButtonText, { color: colors.onAccent }]}>
          Done
        </Text>
      </Pressable>
    </Animated.View>
  )
}

type ArrowButtonProps = {
  direction: 'back' | 'forward'
  disabled: boolean
  // Set when the reader has fallen behind the session's pace. Shows the arrow as the suggested move.
  highlighted?: boolean
  onPress: () => void
}

// A header arrow. Dimmed and not pressable at the first or last prompt. Highlighted in accent when
// the session's pace suggests moving on.
function ArrowButton({
  direction,
  disabled,
  highlighted = false,
  onPress,
}: ArrowButtonProps) {
  const colors = useThemeColors()
  const isBack = direction === 'back'

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={isBack ? 'Previous prompt' : 'Next prompt'}
      accessibilityHint={
        highlighted ? 'Suggested now, to keep pace with the session' : undefined
      }
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.arrow,
        { opacity: disabled ? 0.35 : pressed ? 0.6 : 1 },
      ]}
    >
      {/* The same ring the record buttons use, behind the arrow. Only shows while highlighted. */}
      <ListeningPulse
        active={highlighted}
        size={ARROW_SIZE}
        color={colors.accent}
        style={styles.arrowPulse}
      />
      <FontAwesome6
        name={isBack ? 'chevron-left' : 'chevron-right'}
        size={18}
        color={highlighted ? colors.accent : colors.text}
      />
    </Pressable>
  )
}

type SessionProgressBarProps = {
  // 0 to 100.
  progress: number
}

// The thin line under the header. It glides to each new value rather than jumping once a second.
function SessionProgressBar({ progress }: SessionProgressBarProps) {
  const colors = useThemeColors()
  const reduceMotion = useReduceMotion()
  const fill = useSharedValue(progress)

  useEffect(() => {
    // The clock ticks once a second, so the glide lasts the same length, at a steady pace.
    fill.value = reduceMotion
      ? progress
      : withTiming(progress, { duration: 1000, easing: Easing.linear })
  }, [progress, reduceMotion, fill])

  const fillStyle = useAnimatedStyle(() => ({
    width: `${fill.value}%`,
  }))

  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.sessionTrack, { backgroundColor: colors.border }]}
    >
      <Animated.View
        style={[
          styles.sessionFill,
          { backgroundColor: colors.accent },
          fillStyle,
        ]}
      />
    </View>
  )
}

// Top-left close control. Ends the session at any point. 48 dp touch target.
function CloseButton() {
  const colors = useThemeColors()

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Close reflection"
      accessibilityHint="Ends the session and returns to the pinned verse"
      onPress={() => router.back()}
      style={({ pressed }) => [styles.close, { opacity: pressed ? 0.6 : 1 }]}
    >
      <FontAwesome6 name="xmark" size={22} color={colors.text} />
    </Pressable>
  )
}

// The screen's horizontal padding. The passage runs to the screen edges and keeps this padding
// inside it.
const SCREEN_PADDING = 20
// How long a prompt takes to fade out and the next one to fade in. Matches the search hint.
const PROMPT_FADE_MS = 350
// How long the large prompt takes to fade out before the smaller prompt and passage fade in together.
const PROMPT_LEAVE_MS = 250
// The passage appears this long after a prompt, so the prompt can settle first. A tap shows it sooner.
const PASSAGE_REVEAL_DELAY_MS = 5000
// How long the app can sit inactive (not yet in the background) before the session ends.
const INACTIVE_GRACE_MS = 10_000
// The passage fades in over this long, and fades out over the shorter exit time on a swipe.
const PASSAGE_FADE_MS = 500
const PASSAGE_EXIT_MS = 300
// Swipe tuning, in dp. A swipe starts after SWIPE_START_PX sideways and counts once it passes
// SWIPE_DISTANCE_PX. Vertical drift past SWIPE_MAX_DRIFT_PX cancels it, so scrolling wins.
const SWIPE_START_PX = 20
const SWIPE_DISTANCE_PX = 60
const SWIPE_MAX_DRIFT_PX = 15
// Layout heights and the gap between rows in the content column. The hidden prompt's centring
// offset is built from these, so change them together.
const TOP_BAR_HEIGHT = 48
// The header arrows' 48 dp touch target. Also the size of the pulse behind a highlighted arrow.
const ARROW_SIZE = 48
const SESSION_BAR_HEIGHT = 3
const DOT_ROW_HEIGHT = 8
const CONTENT_GAP = 12
// The prompt is capped at 1.5x so its box can grow with it. The box is sized for PROMPT_LINES lines
// at the larger size, so it fits both sizes without moving the dots or the passage.
const PROMPT_MAX_FONT_SCALE = 1.5
// Larger while the prompt is alone on screen, smaller once the passage shows at the top.
const PROMPT_FONT_SIZE_ALONE = 26
const PROMPT_LINE_HEIGHT_ALONE = 34
const PROMPT_FONT_SIZE_WITH_PASSAGE = 20
const PROMPT_LINE_HEIGHT_WITH_PASSAGE = 30
const PROMPT_LINES = 3
// Once the passage shows, the prompt box is only two lines tall. A longer prompt still grows it.
const PROMPT_LINES_WITH_PASSAGE = 2
// Space above and below the prompt once the passage shows. The bottom matches CONTENT_GAP. The top is
// a little larger, so the prompt has more air under the dots.
const PROMPT_GAP_ABOVE = 16
const PROMPT_GAP_BELOW = 12

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    paddingHorizontal: 20,
    gap: 12,
  },
  // The main content: the prompt, the dots and the passage.
  content: {
    flex: 1,
    gap: 12,
  },
  // The thin session progress line under the header. Its width is set per render.
  sessionTrack: {
    height: SESSION_BAR_HEIGHT,
    borderRadius: SESSION_BAR_HEIGHT / 2,
    overflow: 'hidden',
  },
  sessionFill: {
    height: '100%',
    borderRadius: SESSION_BAR_HEIGHT / 2,
  },
  // Three columns: the close control, the countdown, and the arrows. The side columns have the
  // same width, so the countdown stays centred.
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: TOP_BAR_HEIGHT,
  },
  topSide: {
    width: 96,
    flexDirection: 'row',
    alignItems: 'center',
  },
  topSideStart: {
    justifyContent: 'flex-start',
  },
  topSideEnd: {
    justifyContent: 'flex-end',
  },
  clock: {
    flex: 1,
    fontFamily: fontFamily.body,
    fontSize: 15,
    textAlign: 'center',
  },
  close: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrow: {
    width: ARROW_SIZE,
    height: ARROW_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Centres the pulse on the arrow. The pulse is the same size as the arrow's 48 dp touch target.
  arrowPulse: {
    top: 0,
    left: 0,
  },
  // While the passage is hidden, the prompt takes the space and sits in the middle.
  stageHidden: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  // Once the passage shows, the prompt sits at the top and the passage takes the rest. The gaps
  // around it are the shared CONTENT_GAP, pulled in to the tighter prompt gaps.
  stageShown: {
    flexGrow: 0,
    justifyContent: 'flex-start',
    marginTop: PROMPT_GAP_ABOVE - CONTENT_GAP,
    marginBottom: PROMPT_GAP_BELOW - CONTENT_GAP,
  },
  promptArea: {
    alignItems: 'center',
  },
  // Room for PROMPT_LINES lines, so the longest prompt doesn't move the layout below it.
  // minHeight is set inline from the font scale.
  promptBox: {
    width: '100%',
  },
  // Fills the box and centres the prompt vertically. Both the leaving and the arriving prompt use it.
  promptFrame: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'center',
  },
  // Size is set inline in the render, from whether the passage is showing.
  prompt: {
    fontFamily: fontFamily.title,
    textAlign: 'center',
  },
  // The passage takes the space the prompts don't. It runs to the screen edges, so the scrollbar
  // sits on the edge, and the text keeps the screen's padding inside it.
  verseArea: {
    flex: 1,
    marginHorizontal: -SCREEN_PADDING,
  },
  verseScroll: {
    flex: 1,
  },
  verse: {
    gap: 12,
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: 18,
  },
  text: {
    fontFamily: fontFamily.body,
    fontSize: 20,
    lineHeight: 28,
  },
  reference: {
    fontFamily: fontFamily.title,
    fontSize: 14,
  },
  completion: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingHorizontal: 8,
  },
  completionTitle: {
    fontFamily: fontFamily.title,
    fontSize: 28,
    textAlign: 'center',
  },
  completionText: {
    fontFamily: fontFamily.body,
    fontSize: 17,
    lineHeight: 26,
    textAlign: 'center',
  },
  completionButton: {
    minHeight: 52,
    minWidth: 160,
    marginTop: 8,
    paddingHorizontal: 32,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  completionButtonText: {
    fontFamily: fontFamily.title,
    fontSize: 17,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontFamily: fontFamily.body,
    fontSize: 17,
    textAlign: 'center',
  },
})
