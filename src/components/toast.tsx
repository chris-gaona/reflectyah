import { StyleSheet, Text } from 'react-native'
import Animated, {
  FadeIn,
  FadeOut,
  useReducedMotion,
} from 'react-native-reanimated'

import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

const TOAST_FADE_MS = 200

type ToastProps = {
  message: string
  // Distance from the bottom of the screen, set just above the bottom tabs.
  bottomOffset: number
}

// Short, non-blocking message. It never takes touches, so controls underneath still work.
export function Toast({ message, bottomOffset }: ToastProps) {
  const colors = useThemeColors()
  const reduceMotion = useReducedMotion()

  return (
    <Animated.View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      pointerEvents="none"
      entering={reduceMotion ? undefined : FadeIn.duration(TOAST_FADE_MS)}
      exiting={reduceMotion ? undefined : FadeOut.duration(TOAST_FADE_MS)}
      style={[
        styles.toast,
        { bottom: bottomOffset, backgroundColor: colors.danger },
      ]}
    >
      <Text style={[styles.text, { color: colors.onDanger }]}>{message}</Text>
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
