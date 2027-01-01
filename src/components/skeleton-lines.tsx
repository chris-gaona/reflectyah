import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'

// One full pulse, up and back. Slow enough to read as calm, not as a flicker.
const PULSE_HALF_MS = 700
const RESTING_OPACITY = 0.5

// Each bar sits in a row as tall as the real text line it stands in for, so the layout
// keeps about the same height as the content that replaces it.
export type LineMetrics = { lineHeight: number; barHeight: number }
export const BODY: LineMetrics = { lineHeight: 24, barHeight: 14 } // body text, 16 pt
export const TITLE: LineMetrics = { lineHeight: 22, barHeight: 16 } // titles, 17 pt
export const SMALL: LineMetrics = { lineHeight: 18, barHeight: 12 } // captions, 13 pt

type LinesProps = {
  widths: readonly string[]
  metrics: LineMetrics
  color: string
}

// A stack of rounded bars, one per line of text. Each bar is a little shorter than its line.
export function Lines({ widths, metrics, color }: LinesProps) {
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

// Pulsing opacity for a placeholder. Holds still when reduce-motion is on.
export function useSkeletonPulse() {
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

  return useAnimatedStyle(() => ({ opacity: pulse.value }))
}

const styles = StyleSheet.create({
  lineRow: {
    width: '100%',
    justifyContent: 'center',
  },
})
