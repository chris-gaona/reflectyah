import { Ionicons } from '@expo/vector-icons'
import { useEffect, useMemo, useState } from 'react'
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'

import {
  clampFocus,
  cropWindow,
  focusAfterDrag,
  focusRange,
  windowOffset,
} from '../lib/photo-focus'
import { fitSize, type Size } from '../lib/photo-viewer-math'
import type { TestimonyPhoto } from '../lib/testimony-types'
import { useThemeColors } from '../theme/use-theme-colors'
import { TestimonyPhotoImage } from './testimony-image'

// Used when the photo's size isn't known. Matches the 4:3 fallback elsewhere in the app.
const FALLBACK_SIZE: Size = { width: 4, height: 3 }

// The tallest the preview gets, so a portrait photo doesn't fill the form.
const MAX_PREVIEW_HEIGHT = 300

// How far the window nudges on first open, in points, and how long each leg takes.
const NUDGE_DISTANCE = 12
const NUDGE_LEG_MS = 180

// Each arrow button moves the focal point this far.
const STEP = 0.1

// The focal point and the hint icon's opacity. Grouped like the avatar cropper's transform, so the worklets get one object.
type FocusValues = {
  x: SharedValue<number>
  y: SharedValue<number>
  hint: SharedValue<number>
}

// Writes the focal point. Runs on the UI thread from the gesture, and from the buttons.
function writeFocus(values: FocusValues, x: number, y: number) {
  'worklet'
  values.x.value = x
  values.y.value = y
}

// Moves the focal point by a drag, the way the window follows the finger.
function panFocus(values: FocusValues, range: Size, dx: number, dy: number) {
  'worklet'
  values.x.value = focusAfterDrag(values.x.value, dx, range.width)
  values.y.value = focusAfterDrag(values.y.value, dy, range.height)
}

// Once the user has moved the window, the hint icon goes away.
function hideHint(values: FocusValues) {
  'worklet'
  values.hint.value = 0
}

// Where the window's near edge sits on one axis, kept inside the preview while the nudge runs.
function placeWindow(
  focus: number,
  range: number,
  nudgeOffset: number,
  frameSize: number,
  windowSize: number,
): number {
  'worklet'
  const edge = windowOffset(focus, range) + nudgeOffset

  return Math.min(Math.max(0, edge), Math.max(0, frameSize - windowSize))
}

type PhotoFocusPickerProps = {
  photo: Pick<TestimonyPhoto, 'localUri' | 'width' | 'height' | 'blurhash'>
  focusX: number
  focusY: number
  onChange: (focusX: number, focusY: number) => void
  // True when the one-time nudge should play. The form turns this off after the first open.
  playNudge: boolean
  onNudged: () => void
}

// Shows the whole photo with the 16:9 window the list will show. The parts outside the window are dimmed.
// Dragging the window moves it. The Move and Center buttons do the same for screen reader and switch users.
// The form remounts this when the photo changes, so the animated values start from the new photo's focal point.
export function PhotoFocusPicker({
  photo,
  focusX,
  focusY,
  onChange,
  playNudge,
  onNudged,
}: PhotoFocusPickerProps) {
  const colors = useThemeColors()
  const [boxWidth, setBoxWidth] = useState(0)

  const source = useMemo<Size>(
    () =>
      photo.width !== null && photo.height !== null
        ? { width: photo.width, height: photo.height }
        : FALLBACK_SIZE,
    [photo.width, photo.height],
  )
  const frame = useMemo<Size>(
    () =>
      boxWidth > 0
        ? fitSize(source, { width: boxWidth, height: MAX_PREVIEW_HEIGHT })
        : { width: 0, height: 0 },
    [source, boxWidth],
  )

  // The window and its room to move, scaled from the photo's units to the preview's.
  const scale = source.width > 0 ? frame.width / source.width : 0
  const windowSize = useMemo<Size>(() => {
    const crop = cropWindow(source)

    return { width: crop.width * scale, height: crop.height * scale }
  }, [source, scale])
  const range = focusRange(frame, windowSize)
  // A 16:9 window overflows on one axis at most. A photo that fits on both axes can't be moved at all.
  const canMoveX = range.width > 0
  const canMoveY = range.height > 0

  const focusXValue = useSharedValue(focusX)
  const focusYValue = useSharedValue(focusY)
  const hint = useSharedValue(1)
  const nudge = useSharedValue(0)
  const values = useMemo<FocusValues>(
    () => ({ x: focusXValue, y: focusYValue, hint }),
    [focusXValue, focusYValue, hint],
  )

  // Plays the nudge once: the window slides a little to show it can move, then settles. Skipped with reduce motion.
  useEffect(() => {
    if (!playNudge || (!canMoveX && !canMoveY)) {
      return
    }

    let active = true

    AccessibilityInfo.isReduceMotionEnabled().then(reduceMotion => {
      if (!active || reduceMotion) {
        return
      }

      nudge.value = withSequence(
        withTiming(NUDGE_DISTANCE, { duration: NUDGE_LEG_MS }),
        withTiming(-NUDGE_DISTANCE, { duration: NUDGE_LEG_MS * 2 }),
        withTiming(0, { duration: NUDGE_LEG_MS }),
      )
      onNudged()
    })

    return () => {
      active = false
    }
  }, [playNudge, canMoveX, canMoveY, nudge, onNudged])

  // The nudge moves the window along the axis that can move. Falls back to vertical when only that one can.
  const axisX = canMoveX ? 1 : 0
  const axisY = canMoveX ? 0 : 1

  const pan = usePanGesture({
    onUpdate: event => {
      panFocus(values, range, event.changeX, event.changeY)
    },
    onDeactivate: () => {
      hideHint(values)
      runOnJS(onChange)(values.x.value, values.y.value)
    },
  })

  const windowStyle = useAnimatedStyle(() => ({
    left: placeWindow(
      focusXValue.value,
      range.width,
      nudge.value * axisX,
      frame.width,
      windowSize.width,
    ),
    top: placeWindow(
      focusYValue.value,
      range.height,
      nudge.value * axisY,
      frame.height,
      windowSize.height,
    ),
  }))

  // Dimming covers the photo outside the window. Each piece follows the window's position.
  const dimTopStyle = useAnimatedStyle(() => {
    const top = placeWindow(
      focusYValue.value,
      range.height,
      nudge.value * axisY,
      frame.height,
      windowSize.height,
    )

    return { top: 0, left: 0, width: frame.width, height: top }
  })
  const dimBottomStyle = useAnimatedStyle(() => {
    const top = placeWindow(
      focusYValue.value,
      range.height,
      nudge.value * axisY,
      frame.height,
      windowSize.height,
    )

    return {
      left: 0,
      top: top + windowSize.height,
      width: frame.width,
      height: Math.max(0, frame.height - top - windowSize.height),
    }
  })
  const dimLeftStyle = useAnimatedStyle(() => {
    const left = placeWindow(
      focusXValue.value,
      range.width,
      nudge.value * axisX,
      frame.width,
      windowSize.width,
    )
    const top = placeWindow(
      focusYValue.value,
      range.height,
      nudge.value * axisY,
      frame.height,
      windowSize.height,
    )

    return { left: 0, top, width: left, height: windowSize.height }
  })
  const dimRightStyle = useAnimatedStyle(() => {
    const left = placeWindow(
      focusXValue.value,
      range.width,
      nudge.value * axisX,
      frame.width,
      windowSize.width,
    )
    const top = placeWindow(
      focusYValue.value,
      range.height,
      nudge.value * axisY,
      frame.height,
      windowSize.height,
    )

    return {
      left: left + windowSize.width,
      top,
      width: Math.max(0, frame.width - left - windowSize.width),
      height: windowSize.height,
    }
  })

  const hintStyle = useAnimatedStyle(() => ({ opacity: values.hint.value }))

  // Moves the focal point to a new value from a button, and tells the form. Axes that can't move keep their value.
  function moveTo(nextX: number, nextY: number) {
    const x = canMoveX ? clampFocus(nextX) : focusX
    const y = canMoveY ? clampFocus(nextY) : focusY

    writeFocus(values, x, y)
    hideHint(values)
    onChange(x, y)
  }

  function onLayout(event: LayoutChangeEvent) {
    setBoxWidth(event.nativeEvent.layout.width)
  }

  return (
    <View>
      <View style={styles.stageBox} onLayout={onLayout}>
        <View
          style={[styles.stage, { width: frame.width, height: frame.height }]}
        >
          <TestimonyPhotoImage
            photo={{ ...photo, focusX, focusY }}
            contentFit="contain"
            style={StyleSheet.absoluteFill}
          />
          <Animated.View
            pointerEvents="none"
            style={[styles.dim, dimTopStyle]}
          />
          <Animated.View
            pointerEvents="none"
            style={[styles.dim, dimBottomStyle]}
          />
          <Animated.View
            pointerEvents="none"
            style={[styles.dim, dimLeftStyle]}
          />
          <Animated.View
            pointerEvents="none"
            style={[styles.dim, dimRightStyle]}
          />
          <GestureDetector gesture={pan}>
            <Animated.View
              accessible={false}
              style={[
                styles.window,
                { borderColor: colors.accent },
                { width: windowSize.width, height: windowSize.height },
                windowStyle,
              ]}
            >
              <Animated.View style={[styles.hint, hintStyle]}>
                <Ionicons
                  name="move-outline"
                  size={22}
                  color="#FFFFFF"
                  importantForAccessibility="no"
                  accessibilityElementsHidden
                />
              </Animated.View>
            </Animated.View>
          </GestureDetector>
        </View>
      </View>

      <View style={styles.moves}>
        <MoveButton
          label="Move photo left"
          icon="arrow-back-outline"
          disabled={!canMoveX || focusX <= 0}
          onPress={() => {
            moveTo(focusX - STEP, focusY)
          }}
        />
        <MoveButton
          label="Move photo up"
          icon="arrow-up-outline"
          disabled={!canMoveY || focusY <= 0}
          onPress={() => {
            moveTo(focusX, focusY - STEP)
          }}
        />
        <MoveButton
          label="Move photo down"
          icon="arrow-down-outline"
          disabled={!canMoveY || focusY >= 1}
          onPress={() => {
            moveTo(focusX, focusY + STEP)
          }}
        />
        <MoveButton
          label="Move photo right"
          icon="arrow-forward-outline"
          disabled={!canMoveX || focusX >= 1}
          onPress={() => {
            moveTo(focusX + STEP, focusY)
          }}
        />
        <MoveButton
          label="Center photo"
          icon="locate-outline"
          disabled={!canMoveX && !canMoveY}
          onPress={() => {
            moveTo(0.5, 0.5)
          }}
        />
      </View>
    </View>
  )
}

type MoveButtonProps = {
  label: string
  icon:
    | 'arrow-back-outline'
    | 'arrow-up-outline'
    | 'arrow-down-outline'
    | 'arrow-forward-outline'
    | 'locate-outline'
  disabled: boolean
  onPress: () => void
}

// A control at least 44 pt across. Disabled when the photo can't move that way.
function MoveButton({ label, icon, disabled, onPress }: MoveButtonProps) {
  const colors = useThemeColors()

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        styles.moveButton,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: disabled ? 0.4 : pressed ? 0.6 : 1,
        },
      ]}
    >
      <Ionicons
        name={icon}
        size={20}
        color={colors.text}
        importantForAccessibility="no"
        accessibilityElementsHidden
      />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  stageBox: {
    width: '100%',
  },
  stage: {
    alignSelf: 'center',
    overflow: 'hidden',
    borderRadius: 8,
  },
  dim: {
    position: 'absolute',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  window: {
    position: 'absolute',
    borderWidth: 2,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hint: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  moves: {
    flexDirection: 'row',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  moveButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 22,
  },
})
