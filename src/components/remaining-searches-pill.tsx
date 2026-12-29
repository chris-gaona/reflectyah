import { Pressable, StyleSheet, Text } from 'react-native'

import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

import { openSignUpSheet } from './sign-up-sheet'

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
  // Anonymous and signed-out users. Adds the account benefit in the same card, and the card opens the sign-up explanation.
  signUp?: boolean
}

export function RemainingSearchesPill({
  remaining,
  placement,
  signUp = false,
}: RemainingSearchesPillProps) {
  const colors = useThemeColors()
  const isStart = placement === 'start'
  const message = remainingSearchesMessage(remaining)

  if (message === null) {
    return null
  }

  const isOut = remaining !== undefined && remaining <= 0
  const countColor = isOut ? colors.dangerText : colors.text

  if (signUp) {
    // One card for the count and the account benefit. Tapping it explains what an account adds.
    const benefit = isOut
      ? 'Create an account for more searches today.'
      : 'Create an account for 20 searches a day.'

    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${message} ${benefit}`}
        accessibilityHint="Explains what an account adds, then opens sign-up"
        onPress={() => openSignUpSheet('searches')}
        style={({ pressed }) => [
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: isOut ? colors.dangerText : colors.border,
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.cardCount, { color: countColor }]}
        >
          {message}
        </Text>
        <Text style={[styles.cardBenefit, { color: colors.text }]}>
          {benefit}
        </Text>
      </Pressable>
    )
  }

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
          color: countColor,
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
  // The merged card: the count on top, the account benefit below. 48 dp minimum tap target.
  card: {
    alignSelf: 'center',
    minHeight: 48,
    maxWidth: '100%',
    marginBottom: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 2,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  cardCount: {
    fontFamily: fontFamily.body,
    fontSize: 15,
    textAlign: 'center',
  },
  cardBenefit: {
    fontFamily: fontFamily.title,
    fontSize: 15,
    textAlign: 'center',
  },
})
