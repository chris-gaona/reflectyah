import { StyleSheet, Text, View } from 'react-native'
import Animated from 'react-native-reanimated'

import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'
import { BODY, Lines, SMALL, TITLE, useSkeletonPulse } from './skeleton-lines'

// Same height as the passage action row (48 dp).
const ACTION_ROW_HEIGHT = 48

type SearchSkeletonProps = {
  // The question being searched. Shown for real, so the card already reads as this search.
  question: string
}

// Placeholder for the results card while a search runs. Its layout follows the real card:
// the question, commentary with disclaimer, passages, then the credit. Pulses unless reduce-motion is on.
export function SearchSkeleton({ question }: SearchSkeletonProps) {
  const colors = useThemeColors()
  const pulseStyle = useSkeletonPulse()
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
})
