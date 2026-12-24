import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'

import { useReduceMotion } from '../hooks/use-reduce-motion'
import { useThemeColors } from '../theme/use-theme-colors'

const DOT_SIZE = 8
const ACTIVE_WIDTH = 24
const GAP = 8
const MOVE_MS = 300
const INACTIVE_OPACITY = 0.4

type ProgressDotsProps = {
  count: number
  current: number
}

// One dot per section. The current section's dot stretches into a pill, and the change animates.
// Decorative to screen readers: the prompt's label carries "Prompt 2 of 5" instead.
export function ProgressDots({ count, current }: ProgressDotsProps) {
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={styles.row}
    >
      {Array.from({ length: count }, (_, index) => (
        <Dot key={index} active={index === current} />
      ))}
    </View>
  )
}

type DotProps = {
  active: boolean
}

// One dot. The width and opacity move between the inactive and active states.
function Dot({ active }: DotProps) {
  const colors = useThemeColors()
  const reduceMotion = useReduceMotion()
  const progress = useSharedValue(active ? 1 : 0)

  useEffect(() => {
    const target = active ? 1 : 0
    progress.value = reduceMotion
      ? target
      : withTiming(target, { duration: MOVE_MS })
  }, [active, reduceMotion, progress])

  const dotStyle = useAnimatedStyle(() => ({
    width: DOT_SIZE + (ACTIVE_WIDTH - DOT_SIZE) * progress.value,
    opacity: INACTIVE_OPACITY + (1 - INACTIVE_OPACITY) * progress.value,
  }))

  return (
    <Animated.View
      style={[styles.dot, { backgroundColor: colors.accent }, dotStyle]}
    />
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: GAP,
  },
  dot: {
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
  },
})
