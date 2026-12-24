import {
  Blur,
  Canvas,
  Circle,
  Fill,
  Group,
  Paint,
  useClock,
} from '@shopify/react-native-skia'
import { StyleSheet, useColorScheme, useWindowDimensions } from 'react-native'
import { type SharedValue, useDerivedValue } from 'react-native-reanimated'

import { useReduceMotion } from '../hooks/use-reduce-motion'
import { brand } from '../theme/colors'
import { useThemeColors } from '../theme/use-theme-colors'

// Soft colour blobs that drift slowly behind the meditation screen, like a mesh gradient.
// Positions are fractions of the screen. Each blob drifts on its own period, so they never line up.
type BlobSpec = {
  x: number
  y: number
  radius: number
  drift: number
  period: number
  phase: number
}

const BLOBS: readonly BlobSpec[] = [
  { x: 0.2, y: 0.22, radius: 0.5, drift: 0.2, period: 11000, phase: 0 },
  { x: 0.82, y: 0.38, radius: 0.46, drift: 0.18, period: 13000, phase: 2 },
  { x: 0.4, y: 0.8, radius: 0.55, drift: 0.22, period: 15000, phase: 4 },
]

// Colours for each blob, per scheme. Brand colours at strengths that show against the page
// background. Light: sun and warm cream on cream. Dark: sun and a lighter navy on navy.
const MESH_TINTS = {
  light: [
    { color: brand.sun, opacity: 0.55 },
    { color: '#F6C978', opacity: 0.6 },
    { color: brand.navy, opacity: 0.22 },
  ],
  dark: [
    { color: brand.sun, opacity: 0.32 },
    { color: '#2A4A78', opacity: 0.85 },
    { color: '#22406A', opacity: 0.7 },
  ],
} as const

// Blur in pixels. Large enough that each blob reads as a soft glow, not a shape.
const BLUR = 60

// Skia's clock runs in milliseconds.
const TWO_PI = Math.PI * 2

// The animated background. Native only: the meditation screen is not available on web.
export function MeshBackground() {
  const reduceMotion = useReduceMotion()
  return <MeshCanvas reduceMotion={reduceMotion} />
}

type MeshCanvasProps = {
  reduceMotion: boolean
}

function MeshCanvas({ reduceMotion }: MeshCanvasProps) {
  const colors = useThemeColors()
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light'
  const tints = MESH_TINTS[scheme]
  const { width, height } = useWindowDimensions()
  const clock = useClock()

  return (
    <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
      <Fill color={colors.background} />
      {BLOBS.map((spec, index) => {
        const tint = tints[index % tints.length]
        return (
          <Blob
            key={index}
            spec={spec}
            color={tint.color}
            opacity={tint.opacity}
            width={width}
            height={height}
            clock={clock}
            reduceMotion={reduceMotion}
          />
        )
      })}
    </Canvas>
  )
}

type BlobProps = {
  spec: BlobSpec
  color: string
  opacity: number
  width: number
  height: number
  clock: SharedValue<number>
  reduceMotion: boolean
}

// One blurred circle. With reduce motion on, it stays where it starts.
function Blob({
  spec,
  color,
  opacity,
  width,
  height,
  clock,
  reduceMotion,
}: BlobProps) {
  const cx = useDerivedValue(() => {
    const wobble = reduceMotion
      ? 0
      : spec.drift * Math.sin((TWO_PI * clock.value) / spec.period + spec.phase)
    return width * (spec.x + wobble)
  })
  const cy = useDerivedValue(() => {
    const wobble = reduceMotion
      ? 0
      : spec.drift * Math.cos((TWO_PI * clock.value) / spec.period + spec.phase)
    return height * (spec.y + wobble)
  })
  const radius = Math.min(width, height) * spec.radius

  return (
    <Group
      layer={
        <Paint>
          <Blur blur={BLUR} />
        </Paint>
      }
      opacity={opacity}
    >
      <Circle cx={cx} cy={cy} r={radius} color={color} />
    </Group>
  )
}
