import { StyleSheet, Text, View } from 'react-native'

import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Above the composer, the count shows only when this many or fewer searches are left.
const LOW_REMAINING_THRESHOLD = 3

// Returns the count line, or null when the count is unknown. With showAll, the line
// shows at any count. Otherwise it shows only once the count is low.
export function remainingSearchesMessage(
  remaining: number | undefined,
  showAll = false,
): string | null {
  if (remaining === undefined) {
    return null
  }
  if (!showAll && remaining > LOW_REMAINING_THRESHOLD) {
    return null
  }
  if (remaining <= 0) {
    return 'No searches left today.'
  }
  if (remaining === 1) {
    return '1 search left today.'
  }
  return `${remaining} searches left today.`
}

type RemainingSearchesPillProps = {
  remaining: number | undefined
  // 'start' is the plain line on the start screen, always shown when the count is known.
  // 'floating' is the pill above the search input, shown once the count is low.
  placement: 'start' | 'floating'
}

export function RemainingSearchesPill({
  remaining,
  placement,
}: RemainingSearchesPillProps) {
  const colors = useThemeColors()
  const isStart = placement === 'start'
  const message = remainingSearchesMessage(remaining, isStart)

  if (message === null) {
    return null
  }

  const isOut = remaining !== undefined && remaining <= 0

  if (isStart) {
    return (
      <Text
        accessibilityLiveRegion="polite"
        style={[
          styles.startText,
          { color: isOut ? colors.dangerText : colors.textMuted },
        ]}
      >
        {message}
      </Text>
    )
  }

  return (
    <View
      accessibilityLiveRegion="polite"
      style={[
        styles.pill,
        { backgroundColor: isOut ? colors.danger : colors.accent },
      ]}
    >
      <Text
        style={[
          styles.text,
          { color: isOut ? colors.onDanger : colors.onAccent },
        ]}
      >
        {message}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  startText: {
    fontFamily: fontFamily.body,
    fontSize: 15,
    textAlign: 'center',
  },
  // In normal layout above the input, so it is never clipped or covered by the input.
  pill: {
    alignSelf: 'center',
    marginBottom: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 24,
    // Lifts the pill off the results behind it on both platforms.
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  text: {
    fontFamily: fontFamily.title,
    fontSize: 15,
    textAlign: 'center',
  },
})
