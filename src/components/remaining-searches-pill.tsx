import { StyleSheet, Text } from 'react-native'

import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Above the composer, the count shows only when this many or fewer searches are left.
const LOW_REMAINING_THRESHOLD = 3

// Returns the count line, or null when the count is unknown or still high.
export function remainingSearchesMessage(
  remaining: number | undefined,
): string | null {
  if (remaining === undefined) {
    return null
  }
  if (remaining > LOW_REMAINING_THRESHOLD) {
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
  // 'start' is the plain line on the start screen. 'floating' is the pill above the search input.
  // Both show only once the count is low.
  placement: 'start' | 'floating'
}

export function RemainingSearchesPill({
  remaining,
  placement,
}: RemainingSearchesPillProps) {
  const colors = useThemeColors()
  const isStart = placement === 'start'
  const message = remainingSearchesMessage(remaining)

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

  // A surface card with a light muted outline and a shadow, so it reads as a note rather than a tappable button.
  return (
    <Text
      accessibilityLiveRegion="polite"
      style={[
        styles.floatingText,
        {
          color: isOut ? colors.dangerText : colors.text,
          backgroundColor: colors.surface,
          borderColor: isOut ? colors.dangerText : colors.border,
        },
      ]}
    >
      {message}
    </Text>
  )
}

const styles = StyleSheet.create({
  startText: {
    fontFamily: fontFamily.body,
    fontSize: 15,
    textAlign: 'center',
  },
  // In normal layout above the input, so it is never clipped or covered by the input.
  floatingText: {
    alignSelf: 'center',
    fontFamily: fontFamily.body,
    fontSize: 15,
    textAlign: 'center',
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    // Lifts the note off the page on both platforms. Overflow stays visible so the iOS shadow isn't clipped.
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
})
