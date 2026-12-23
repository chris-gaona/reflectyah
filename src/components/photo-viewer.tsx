import { Ionicons } from '@expo/vector-icons'
import { useEffect, useMemo } from 'react'
import {
  Modal,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native'
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
} from 'react-native-gesture-handler'
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useReduceMotion } from '../hooks/use-reduce-motion'
import {
  clampPan,
  clampViewerZoom,
  fitSize,
  maxPan,
  rubberBandOffset,
  rubberBandZoom,
  type Size,
} from '../lib/photo-viewer-math'
import type { TestimonyPhoto } from '../lib/testimony-types'
import { TestimonyPhotoImage } from './testimony-image'

// Used when the photo's size isn't known yet. Matches the 4:3 fallback elsewhere in the app.
const FALLBACK_SIZE: Size = { width: 4, height: 3 }

// How much one zoom button press changes the zoom.
const ZOOM_STEP = 0.5

type ViewerTransform = {
  zoom: SharedValue<number>
  offsetX: SharedValue<number>
  offsetY: SharedValue<number>
}

// Writes the zoom and keeps the pan inside the edges at that zoom. Runs on the UI thread from the gestures and the buttons.
function setZoom(
  values: ViewerTransform,
  fitted: Size,
  box: Size,
  nextZoom: number,
) {
  'worklet'
  const zoom = clampViewerZoom(nextZoom)
  const limit = maxPan(fitted, box, zoom)

  values.zoom.value = zoom
  values.offsetX.value = clampPan(values.offsetX.value, limit.width)
  values.offsetY.value = clampPan(values.offsetY.value, limit.height)
}

// The transform when a pinch began. Each pinch update is measured from here.
// Zooms about the fingers the same way the avatar cropper does: the photo point under the focal point stays
// under it. It is measured from the current transform on every update, so a pan running alongside isn't overwritten.
function pinchAbout(
  values: ViewerTransform,
  fitted: Size,
  box: Size,
  targetZoom: number,
  focalX: number,
  focalY: number,
) {
  'worklet'
  const nextZoom = rubberBandZoom(targetZoom)
  const ratio = nextZoom / values.zoom.value
  const limit = maxPan(fitted, box, clampViewerZoom(nextZoom))

  values.offsetX.value = rubberBandOffset(
    focalX - (focalX - values.offsetX.value) * ratio,
    limit.width,
  )
  values.offsetY.value = rubberBandOffset(
    focalY - (focalY - values.offsetY.value) * ratio,
    limit.height,
  )
  values.zoom.value = nextZoom
}

// When a gesture ends, the photo springs back inside its limits: zoom to the range, and pan to the edges.
// With reduce motion on, it jumps there instead.
function settle(
  values: ViewerTransform,
  fitted: Size,
  box: Size,
  animate: boolean,
) {
  'worklet'
  const zoom = clampViewerZoom(values.zoom.value)
  const limit = maxPan(fitted, box, zoom)
  const offsetX = clampPan(values.offsetX.value, limit.width)
  const offsetY = clampPan(values.offsetY.value, limit.height)

  values.zoom.value = animate ? withSpring(zoom) : zoom
  values.offsetX.value = animate ? withSpring(offsetX) : offsetX
  values.offsetY.value = animate ? withSpring(offsetY) : offsetY
}

// Moves the photo by a change in pan, clamped to the edges at the current zoom.
function panBy(
  values: ViewerTransform,
  fitted: Size,
  box: Size,
  dx: number,
  dy: number,
) {
  'worklet'
  const limit = maxPan(fitted, box, values.zoom.value)

  values.offsetX.value = rubberBandOffset(
    values.offsetX.value + dx,
    limit.width,
  )
  values.offsetY.value = rubberBandOffset(
    values.offsetY.value + dy,
    limit.height,
  )
}

// Puts the photo back at its fitted size and centered.
function resetTransform(values: ViewerTransform) {
  'worklet'
  values.zoom.value = 1
  values.offsetX.value = 0
  values.offsetY.value = 0
}

type PhotoViewerProps = {
  // The photo to show. Null hides the viewer.
  photo: TestimonyPhoto | null
  onClose: () => void
}

// Shows one photo full screen. Pinch and drag move it, and the zoom buttons do the same job for screen reader and switch users.
export function PhotoViewer({ photo, onClose }: PhotoViewerProps) {
  const insets = useSafeAreaInsets()
  const reduceMotion = useReduceMotion()
  const dimensions = useWindowDimensions()
  const box = useMemo<Size>(
    () => ({ width: dimensions.width, height: dimensions.height }),
    [dimensions.width, dimensions.height],
  )
  const source = useMemo<Size>(
    () =>
      photo !== null && photo.width !== null && photo.height !== null
        ? { width: photo.width, height: photo.height }
        : FALLBACK_SIZE,
    [photo],
  )
  const fitted = useMemo(() => fitSize(source, box), [source, box])

  const zoom = useSharedValue(1)
  const offsetX = useSharedValue(0)
  const offsetY = useSharedValue(0)
  // Zoom when the pinch began. Pinch scale is measured from this value.
  const pinchStartZoom = useSharedValue(1)

  // Shared values keep their identity across renders, so this group is stable too.
  const transform = useMemo<ViewerTransform>(
    () => ({ zoom, offsetX, offsetY }),
    [zoom, offsetX, offsetY],
  )

  // A new photo, or a fresh open, starts at the fitted size and centered.
  useEffect(() => {
    resetTransform(transform)
  }, [photo, transform])

  // Pan uses the change since the last update, so a pinch running at the same time isn't overwritten.
  const pan = usePanGesture({
    onUpdate: event => {
      panBy(transform, fitted, box, event.changeX, event.changeY)
    },
    onDeactivate: () => {
      settle(transform, fitted, box, !reduceMotion)
    },
  })

  // The focal point is measured from the screen center, which is where the photo is centered.
  const pinch = usePinchGesture({
    onActivate: () => {
      pinchStartZoom.value = zoom.value
    },
    onUpdate: event => {
      pinchAbout(
        transform,
        fitted,
        box,
        pinchStartZoom.value * event.scale,
        event.focalX - box.width / 2,
        event.focalY - box.height / 2,
      )
    },
    onDeactivate: () => {
      settle(transform, fitted, box, !reduceMotion)
    },
  })

  const gesture = useSimultaneousGestures(pan, pinch)

  const photoStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: offsetX.value },
      { translateY: offsetY.value },
      { scale: zoom.value },
    ],
  }))

  return (
    <Modal
      visible={photo !== null}
      animationType={reduceMotion ? 'none' : 'fade'}
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <GestureHandlerRootView style={styles.root}>
        {/* The gesture sits on this untransformed screen, so focal points are in screen coordinates. */}
        <GestureDetector gesture={gesture}>
          <View style={styles.screen}>
            {photo !== null ? (
              <Animated.View
                style={[
                  styles.stage,
                  { width: fitted.width, height: fitted.height },
                  photoStyle,
                ]}
              >
                <TestimonyPhotoImage
                  photo={photo}
                  contentFit="contain"
                  accessibilityLabel="Photo for this testimony, full screen"
                  style={StyleSheet.absoluteFill}
                />
              </Animated.View>
            ) : null}
          </View>
        </GestureDetector>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close photo"
          onPress={onClose}
          hitSlop={8}
          style={({ pressed }) => [
            styles.close,
            { top: insets.top + 8, opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <Ionicons
            name="close"
            size={28}
            color="#FFFFFF"
            importantForAccessibility="no"
            accessibilityElementsHidden
          />
        </Pressable>

        <View style={[styles.zoomRow, { bottom: insets.bottom + 16 }]}>
          <ZoomButton
            label="Zoom out"
            icon="remove-circle-outline"
            onPress={() => {
              setZoom(transform, fitted, box, zoom.value - ZOOM_STEP)
            }}
          />
          <ZoomButton
            label="Zoom in"
            icon="add-circle-outline"
            onPress={() => {
              setZoom(transform, fitted, box, zoom.value + ZOOM_STEP)
            }}
          />
        </View>
      </GestureHandlerRootView>
    </Modal>
  )
}

type ZoomButtonProps = {
  label: string
  icon: 'add-circle-outline' | 'remove-circle-outline'
  onPress: () => void
}

// A round control at least 48 dp across, so it is easy to hit.
function ZoomButton({ label, icon, onPress }: ZoomButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [
        styles.zoomButton,
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <Ionicons
        name={icon}
        size={32}
        color="#FFFFFF"
        importantForAccessibility="no"
        accessibilityElementsHidden
      />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
  },
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  stage: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  close: {
    position: 'absolute',
    right: 16,
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomRow: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 24,
  },
  zoomButton: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
