import { useEffect } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'

import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// One full pulse, up and back. Slow enough to read as calm, not as a flicker.
const PULSE_HALF_MS = 700
const RESTING_OPACITY = 0.5

// Each bar sits in a row as tall as the real text line it stands in for, so the card
// keeps about the same height as the results that replace it.
type LineMetrics = { lineHeight: number; barHeight: number }
const BODY: LineMetrics = { lineHeight: 24, barHeight: 14 } // commentary and passage text, 16 pt
const TITLE: LineMetrics = { lineHeight: 22, barHeight: 16 } // passage references, 17 pt
const SMALL: LineMetrics = { lineHeight: 18, barHeight: 12 } // disclaimer and credit, 13 pt
// Same height as the passage action row (48 dp).
const ACTION_ROW_HEIGHT = 48

type LinesProps = {
  widths: readonly string[]
  metrics: LineMetrics
  color: string
}

// A stack of rounded bars, one per line of text. Each bar is a little shorter than its line.
function Lines({ widths, metrics, color }: LinesProps) {
  return widths.map((width, index) => (
    <View key={index} style={[styles.lineRow, { height: metrics.lineHeight }]}>
      <View
        style={{
          width: width as `${number}%`,
          height: metrics.barHeight,
          borderRadius: metrics.barHeight / 2,
          backgroundColor: color,
        }}
      />
    </View>
  ))
}

type SearchSkeletonProps = {
  // The question being searched. Shown for real, so the card already reads as this search.
  question: string
}

// Placeholder for the results card while a search runs. Its layout follows the real card:
// the question, commentary with disclaimer, passages, then the credit. Pulses unless reduce-motion is on.
export function SearchSkeleton({ question }: SearchSkeletonProps) {
  const colors = useThemeColors()
  const reduceMotion = useReducedMotion()
  const pulse = useSharedValue(RESTING_OPACITY)

  useEffect(() => {
    if (reduceMotion) {
      pulse.value = RESTING_OPACITY
    } else {
      pulse.value = withRepeat(
        withTiming(1, { duration: PULSE_HALF_MS }),
        -1,
        true,
      )
    }
    return () => cancelAnimation(pulse)
  }, [pulse, reduceMotion])

  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulse.value }))
  const bar = colors.border

  return (
    // Grouped as one element, so a screen reader hears the search once, not every placeholder bar.
    <View
      accessible
      accessibilityLabel={`Searching for ${question}`}
      accessibilityLiveRegion="polite"
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.question}>
        <Text style={[styles.questionLabel, { color: colors.textMuted }]}>
          Your question
        </Text>
        <Text style={[styles.questionText, { color: colors.text }]}>
          {question}
        </Text>
      </View>

      <View style={[styles.rule, { backgroundColor: colors.border }]} />

      <View style={styles.commentary}>
        <Animated.View style={pulseStyle}>
          <Lines
            widths={['100%', '100%', '100%', '60%']}
            metrics={BODY}
            color={bar}
          />
        </Animated.View>
        <Animated.View style={pulseStyle}>
          <Lines widths={['100%', '75%']} metrics={SMALL} color={bar} />
        </Animated.View>
      </View>

      <View style={styles.passagesSection}>
        <View style={[styles.rule, { backgroundColor: colors.border }]} />
        <Text style={[styles.sectionHeader, { color: colors.text }]}>
          Passages
        </Text>
        <View style={styles.passages}>
          {[0, 1].map(index => (
            <Animated.View key={index} style={[styles.passage, pulseStyle]}>
              <Lines widths={['40%']} metrics={TITLE} color={bar} />
              <Lines
                widths={['100%', '100%', '70%']}
                metrics={BODY}
                color={bar}
              />
              <View style={{ height: ACTION_ROW_HEIGHT }} />
            </Animated.View>
          ))}
        </View>
      </View>

      <Animated.View style={pulseStyle}>
        <Lines widths={['50%']} metrics={SMALL} color={bar} />
      </Animated.View>
    </View>
  )
}

// Sizes and gaps match SearchResults, so the card doesn't jump when results replace it.
const styles = StyleSheet.create({
  card: {
    width: '100%',
    padding: 16,
    gap: 16,
    borderWidth: 1,
    borderRadius: 16,
  },
  question: {
    gap: 4,
  },
  questionLabel: {
    fontFamily: fontFamily.body,
    fontSize: 13,
  },
  questionText: {
    fontFamily: fontFamily.title,
    fontSize: 17,
  },
  rule: {
    height: StyleSheet.hairlineWidth,
  },
  commentary: {
    gap: 8,
  },
  passagesSection: {
    gap: 12,
  },
  sectionHeader: {
    fontFamily: fontFamily.title,
    fontSize: 17,
  },
  passages: {
    gap: 20,
  },
  passage: {
    gap: 6,
  },
  lineRow: {
    width: '100%',
    justifyContent: 'center',
  },
})
