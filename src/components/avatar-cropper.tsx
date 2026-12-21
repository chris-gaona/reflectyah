import { Ionicons } from '@expo/vector-icons'
import {
  forwardRef,
  useImperativeHandle,
  useMemo,
  type ComponentProps,
} from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import {
  clampTransform,
  coverScale,
  cropRect,
  zoomAtFocal,
  type CropRect,
  type CropTransform,
  type SourceSize,
} from '../lib/avatar-crop'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

export type CropSource = {
  uri: string
  width: number
  height: number
}

export type AvatarCropperHandle = {
  // The square crop in source pixels, for the current position and zoom.
  getCropRect: () => CropRect
}

type AvatarCropperProps = {
  source: CropSource
  // Side of the square viewport in dp.
  size: number
}

// Shared values that hold a transform. Kept as a group so helpers can read and write it together.
type TransformValues = {
  zoom: SharedValue<number>
  offsetX: SharedValue<number>
  offsetY: SharedValue<number>
}

const ZOOM_BUTTON_STEP = 0.5
// The photo outside the guide circle is always dimmed. Only the circle shows full brightness.
const DIM_COLOR = 'rgba(0, 0, 0, 0.55)'

// The writes live in these helpers, outside the component, so gesture callbacks only
// read values and call them. They run on the UI thread, so they are worklets.
function readTransform(values: TransformValues): CropTransform {
  'worklet'
  return {
    zoom: values.zoom.value,
    offsetX: values.offsetX.value,
    offsetY: values.offsetY.value,
  }
}

function writeTransform(values: TransformValues, next: CropTransform) {
  'worklet'
  values.zoom.value = next.zoom
  values.offsetX.value = next.offsetX
  values.offsetY.value = next.offsetY
}

function recordStartZoom(
  startZoom: SharedValue<number>,
  zoom: SharedValue<number>,
) {
  'worklet'
  startZoom.value = zoom.value
}

// Saves the stage center (in stage coordinates) so pinch focal points can be measured from it.
function setStageCenter(
  centerX: SharedValue<number>,
  centerY: SharedValue<number>,
  width: number,
  height: number,
) {
  'worklet'
  centerX.value = width / 2
  centerY.value = height / 2
}

// Shows the photo in a square viewport with a circular guide. Pan and pinch move it.
// The zoom and reset buttons do the same job for screen reader and switch users.
export const AvatarCropper = forwardRef<
  AvatarCropperHandle,
  AvatarCropperProps
>(function AvatarCropper({ source, size }, ref) {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()

  // Transform state lives on the UI thread so gestures stay smooth.
  const zoom = useSharedValue(1)
  const offsetX = useSharedValue(0)
  const offsetY = useSharedValue(0)
  // Zoom when the pinch began. Pinch scale is measured from this value.
  const startZoom = useSharedValue(1)
  // Center of the gesture stage, filled in on layout.
  const stageCenterX = useSharedValue(0)
  const stageCenterY = useSharedValue(0)

  // Shared values keep their identity across renders, so this group is stable too.
  const transform = useMemo<TransformValues>(
    () => ({ zoom, offsetX, offsetY }),
    [zoom, offsetX, offsetY],
  )

  const sourceSize = useMemo<SourceSize>(
    () => ({ width: source.width, height: source.height }),
    [source.width, source.height],
  )
  const baseScale = coverScale(sourceSize, size)

  // Pan uses onChange, which reports the change since the last update. That way, a pinch
  // running at the same time can't be overwritten by a stale pan start position.
  const pan = useMemo(
    () =>
      Gesture.Pan().onChange(event => {
        const now = readTransform(transform)
        writeTransform(
          transform,
          clampTransform(
            {
              zoom: now.zoom,
              offsetX: now.offsetX + (event.changeX ?? 0),
              offsetY: now.offsetY + (event.changeY ?? 0),
            },
            sourceSize,
            size,
          ),
        )
      }),
    [transform, sourceSize, size],
  )

  // Pinch zooms around the fingers. The focal point comes in stage coordinates, with the
  // origin at the top left, so it is shifted by the stage center to be relative to the
  // viewport center (the viewport is centered in the stage).
  const pinch = useMemo(
    () =>
      Gesture.Pinch()
        .onStart(() => {
          recordStartZoom(startZoom, zoom)
        })
        .onUpdate(event => {
          const now = readTransform(transform)
          writeTransform(
            transform,
            zoomAtFocal(
              now,
              startZoom.value * event.scale,
              {
                x: event.focalX - stageCenterX.value,
                y: event.focalY - stageCenterY.value,
              },
              sourceSize,
              size,
            ),
          )
        }),
    [transform, startZoom, zoom, stageCenterX, stageCenterY, sourceSize, size],
  )

  const gesture = useMemo(() => Gesture.Simultaneous(pan, pinch), [pan, pinch])

  // Position is computed from the zoom and offset, so the image never shows an empty edge.
  const imageStyle = useAnimatedStyle(() => {
    const scale = baseScale * zoom.value
    const width = sourceSize.width * scale
    const height = sourceSize.height * scale
    return {
      width,
      height,
      left: (size - width) / 2 + offsetX.value,
      top: (size - height) / 2 + offsetY.value,
    }
  })

  useImperativeHandle(
    ref,
    () => ({
      getCropRect: () => cropRect(readTransform(transform), sourceSize, size),
    }),
    [transform, size, sourceSize],
  )

  // Buttons zoom around the center, so the focal point is (0, 0).
  function zoomBy(delta: number) {
    const now = readTransform(transform)
    writeTransform(
      transform,
      zoomAtFocal(now, now.zoom + delta, { x: 0, y: 0 }, sourceSize, size),
    )
  }

  function reset() {
    writeTransform(transform, { zoom: 1, offsetX: 0, offsetY: 0 })
  }

  return (
    <View style={styles.wrapper}>
      {/* The whole stage is touchable, not only the square, so the target is easier to hit. */}
      <GestureDetector gesture={gesture}>
        <View
          style={styles.stage}
          onLayout={event =>
            setStageCenter(
              stageCenterX,
              stageCenterY,
              event.nativeEvent.layout.width,
              event.nativeEvent.layout.height,
            )
          }
        >
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel="Photo crop area"
            accessibilityHint="Drag to move the photo. Pinch to zoom, or use the zoom buttons below."
            style={[
              styles.viewport,
              {
                width: size,
                height: size,
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <Animated.Image
              source={{ uri: source.uri }}
              accessible={false}
              importantForAccessibility="no"
              style={[styles.image, imageStyle]}
              resizeMode="cover"
            />
            {/* A ring that covers everything outside the guide circle. Its inner edge is the circle. */}
            <View
              pointerEvents="none"
              style={[
                styles.dimRing,
                {
                  width: size * 2,
                  height: size * 2,
                  left: -size / 2,
                  top: -size / 2,
                  borderRadius: size,
                  borderWidth: size / 2,
                  borderColor: DIM_COLOR,
                },
              ]}
            />
            <View
              pointerEvents="none"
              style={[styles.guide, { borderColor: colors.text }]}
            />
          </View>
        </View>
      </GestureDetector>

      {/* Keeps the buttons clear of the home indicator and the Android navigation bar. */}
      <View style={[styles.controls, { paddingBottom: insets.bottom }]}>
        {/* Zoom limits are enforced by clampTransform, so the buttons never need a disabled state. */}
        <ControlButton
          label="Zoom out"
          icon="remove-outline"
          onPress={() => zoomBy(-ZOOM_BUTTON_STEP)}
        />
        <ControlButton
          label="Zoom in"
          icon="add-outline"
          onPress={() => zoomBy(ZOOM_BUTTON_STEP)}
        />
        <ControlButton
          label="Reset position"
          icon="refresh-outline"
          onPress={reset}
        />
      </View>
    </View>
  )
})

type ControlButtonProps = {
  label: string
  icon: ComponentProps<typeof Ionicons>['name']
  onPress: () => void
}

// At least 48 dp tall, which meets the touch target minimum on both platforms.
function ControlButton({ label, icon, onPress }: ControlButtonProps) {
  const colors = useThemeColors()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.controlButton,
        {
          borderColor: colors.border,
          backgroundColor: colors.surface,
          opacity: pressed ? 0.6 : 1,
        },
      ]}
    >
      <Ionicons name={icon} size={24} color={colors.text} />
      <Text style={[styles.controlLabel, { color: colors.textMuted }]}>
        {label}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  // Takes the space the route gives it. The stage above fills it, and the buttons sit below.
  wrapper: {
    flex: 1,
    alignSelf: 'stretch',
    gap: 24,
  },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewport: {
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
  },
  image: {
    position: 'absolute',
  },
  dimRing: {
    position: 'absolute',
  },
  // Circle guide: the saved avatar is square, but it is shown in a circle.
  guide: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 9999,
    borderWidth: 2,
  },
  // Centered under the stage. The bottom padding (from the safe area) is added in the component.
  controls: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
  },
  controlButton: {
    minWidth: 96,
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlLabel: {
    fontFamily: fontFamily.body,
    fontSize: 12,
    marginTop: 2,
  },
})
