import { StyleSheet, Text } from 'react-native'
import Animated, {
  FadeIn,
  FadeOut,
  useReducedMotion,
} from 'react-native-reanimated'

import type { ToastVariant } from '../hooks/use-toast'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

const TOAST_FADE_MS = 200

type ToastPlacement =
  // Distance from the bottom of the screen, set just above the bottom tabs.
  | { bottomOffset: number; topOffset?: never }
  // Distance from the top of the screen, for messages that show on any screen.
  | { topOffset: number; bottomOffset?: never }

type ToastProps = ToastPlacement & {
  message: string
  variant?: ToastVariant
}

type ToastColors = ReturnType<typeof useThemeColors>

// Neutral is the page's text colour, inverted, so it stands out from the background without implying good or bad news.
function variantStyle(variant: ToastVariant, colors: ToastColors) {
  switch (variant) {
    case 'success':
      return { background: colors.success, text: colors.onSuccess, border: 0 }
    case 'neutral':
      return { background: colors.text, text: colors.background, border: 0 }
    default:
      return { background: colors.danger, text: colors.onDanger, border: 0 }
  }
}

// Short, non-blocking message. It never takes touches, so controls underneath still work.
export function Toast({
  message,
  variant = 'danger',
  bottomOffset,
  topOffset,
}: ToastProps) {
  const colors = useThemeColors()
  const reduceMotion = useReducedMotion()
  const palette = variantStyle(variant, colors)
  const placement =
    topOffset !== undefined ? { top: topOffset } : { bottom: bottomOffset }

  return (
    <Animated.View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      pointerEvents="none"
      entering={reduceMotion ? undefined : FadeIn.duration(TOAST_FADE_MS)}
      exiting={reduceMotion ? undefined : FadeOut.duration(TOAST_FADE_MS)}
      style={[
        styles.toast,
        placement,
        {
          backgroundColor: palette.background,
          borderColor: colors.border,
          borderWidth: palette.border,
        },
      ]}
    >
      <Text style={[styles.text, { color: palette.text }]}>{message}</Text>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: 20,
    right: 20,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
  },
  text: {
    fontFamily: fontFamily.body,
    fontSize: 15,
    textAlign: 'center',
  },
})
