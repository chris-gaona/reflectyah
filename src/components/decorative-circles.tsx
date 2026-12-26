import { useEffect } from 'react'
import {
  Platform,
  StyleSheet,
  View,
  useColorScheme,
  type DimensionValue,
} from 'react-native'
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'

import { circleTints, glowBoost, type CircleTint } from '../theme/colors'

type Circle = {
  size: number
  tint: number
  top?: DimensionValue
  bottom?: DimensionValue
  left?: DimensionValue
  right?: DimensionValue
  // How far the circle drifts (in dp) and how long one way takes (in ms).
  drift: { x: number; y: number; duration: number }
  // How long one brightness pulse of the glow takes (in ms).
  glowDuration: number
}

// Placed at varied spots; percentages keep them balanced across phone sizes.
const circles: Circle[] = [
  {
    size: 280,
    tint: 0,
    top: -90,
    left: -110,
    drift: { x: 18, y: 14, duration: 9000 },
    glowDuration: 4200,
  },
  {
    size: 200,
    tint: 1,
    top: '28%',
    right: -80,
    drift: { x: -14, y: 18, duration: 11000 },
    glowDuration: 5100,
  },
  {
    size: 130,
    tint: 2,
    top: '52%',
    left: -30,
    drift: { x: 12, y: -16, duration: 8000 },
    glowDuration: 3600,
  },
  {
    size: 240,
    tint: 2,
    bottom: -110,
    right: -70,
    drift: { x: -16, y: -12, duration: 12000 },
    glowDuration: 4800,
  },
  {
    size: 90,
    tint: 0,
    bottom: '18%',
    left: '12%',
    drift: { x: 10, y: 10, duration: 7000 },
    glowDuration: 3000,
  },
]

// Soft halo rings, largest first. Each is faint, so stacking them gives a fade-out
// edge instead of a hard one. This is an approximation of blur, which React Native
// doesn't provide natively.
const glowRings = [
  { scale: 2.6, opacity: 0.05 },
  { scale: 2.1, opacity: 0.08 },
  { scale: 1.7, opacity: 0.12 },
  { scale: 1.35, opacity: 0.18 },
]

// Core is kept lighter than the palette value so the circle doesn't read as a hard disc.
const coreOpacityFactor = 0.55

type GlowRingProps = {
  size: number
  scale: number
  color: string
  opacity: number
  glow: SharedValue<number>
}

// One halo ring. It breathes with the shared glow value, between 75% and 100% of its opacity.
function GlowRing({ size, scale, color, opacity, glow }: GlowRingProps) {
  const ringSize = size * scale
  const offset = (size - ringSize) / 2

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity * interpolate(glow.value, [0, 1], [0.75, 1]),
  }))

  return (
    <Animated.View
      style={[
        styles.absolute,
        {
          width: ringSize,
          height: ringSize,
          borderRadius: ringSize / 2,
          left: offset,
          top: offset,
          backgroundColor: color,
        },
        animatedStyle,
      ]}
    />
  )
}

type DriftingCircleProps = {
  circle: Circle
  tint: CircleTint
  reduceMotion: boolean
  glowMultiplier: number
}

function DriftingCircle({
  circle,
  tint,
  reduceMotion,
  glowMultiplier,
}: DriftingCircleProps) {
  const drift = useSharedValue(0)
  const glow = useSharedValue(0)

  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(drift)
      cancelAnimation(glow)
      drift.value = 0
      glow.value = 1
      return
    }

    // One timing from 0 to 1, reversed on each repeat. This ping-pongs continuously,
    // so the position never jumps back to the start between legs.
    drift.value = withRepeat(
      withTiming(1, {
        duration: circle.drift.duration,
        easing: Easing.inOut(Easing.ease),
      }),
      -1,
      true,
    )

    glow.value = withRepeat(
      withTiming(1, {
        duration: circle.glowDuration,
        easing: Easing.inOut(Easing.ease),
      }),
      -1,
      true,
    )

    return () => {
      cancelAnimation(drift)
      cancelAnimation(glow)
    }
  }, [circle, drift, glow, reduceMotion])

  const driftStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: interpolate(
          drift.value,
          [0, 1],
          [-circle.drift.x, circle.drift.x],
        ),
      },
      {
        translateY: interpolate(
          drift.value,
          [0, 1],
          [-circle.drift.y, circle.drift.y],
        ),
      },
    ],
  }))

  const { size } = circle

  return (
    <Animated.View
      style={[
        styles.absolute,
        {
          width: size,
          height: size,
          top: circle.top,
          bottom: circle.bottom,
          left: circle.left,
          right: circle.right,
        },
        driftStyle,
      ]}
    >
      {glowRings.map(ring => (
        <GlowRing
          key={ring.scale}
          size={size}
          scale={ring.scale}
          color={tint.color}
          opacity={tint.opacity * ring.opacity * glowMultiplier}
          glow={glow}
        />
      ))}
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: tint.color,
          opacity: tint.opacity * coreOpacityFactor,
        }}
      />
    </Animated.View>
  )
}

// Large soft circles that drift and glow behind the screen content.
// Hidden from screen readers. Motion stops when Reduce Motion is on.
export function DecorativeCircles() {
  const isDark = useColorScheme() === 'dark'
  const tints = isDark ? circleTints.dark : circleTints.light
  const reduceMotion = useReducedMotion()
  // Web has a wide, mostly empty page, so the glow is a little stronger there. Native is unchanged.
  const webBoost = Platform.OS === 'web' ? 1.5 : 1
  const glowMultiplier = (isDark ? glowBoost.dark : glowBoost.light) * webBoost

  return (
    <View
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}
    >
      {circles.map((circle, index) => (
        <DriftingCircle
          key={index}
          circle={circle}
          tint={tints[circle.tint]}
          reduceMotion={reduceMotion}
          glowMultiplier={glowMultiplier}
        />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  absolute: {
    position: 'absolute',
  },
})
