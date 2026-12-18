import { useEffect } from 'react'
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native'
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'

const PULSE_DURATION_MS = 1400
const PULSE_MAX_SCALE = 1.45
const PULSE_OPACITY = 0.4

type ListeningPulseProps = {
  active: boolean
  size: number
  color: string
  // Placement only. The caller positions the pulse so it centers on the button.
  style?: StyleProp<ViewStyle>
}

// Decorative ring that expands and fades behind a button while voice input runs.
// Skipped under Reduce Motion; the button's icon and label still show the state.
export function ListeningPulse({
  active,
  size,
  color,
  style,
}: ListeningPulseProps) {
  const reduceMotion = useReducedMotion()

  // 0 = small and visible, 1 = fully expanded and invisible. Idle sits at 1 so nothing shows.
  const progress = useSharedValue(1)

  useEffect(() => {
    if (!active || reduceMotion) {
      cancelAnimation(progress)
      progress.value = 1
      return
    }

    progress.value = 0
    progress.value = withRepeat(
      withTiming(1, {
        duration: PULSE_DURATION_MS,
        easing: Easing.out(Easing.ease),
      }),
      -1,
      false,
    )

    return () => {
      cancelAnimation(progress)
    }
  }, [active, reduceMotion, progress])

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + progress.value * (PULSE_MAX_SCALE - 1) }],
    opacity: PULSE_OPACITY * (1 - progress.value),
  }))

  return (
    <Animated.View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[
        styles.pulse,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
        },
        pulseStyle,
        style,
      ]}
    />
  )
}

const styles = StyleSheet.create({
  pulse: {
    position: 'absolute',
  },
})
