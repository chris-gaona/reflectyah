import { useState } from 'react'
import {
  PanResponder,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native'

import { lightTap } from '../lib/haptics'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

export type ScrubberSection = {
  sectionKey: string
  // "March 2024", "2024", or "No date". Shown in the bubble while dragging.
  title: string
}

type TestimonyScrubberProps = {
  // The section headers the list is showing, newest first.
  sections: ScrubberSection[]
  // Index of the section at the top of the list. The screen keeps this in step with scrolling, so the thumb follows it.
  position: number
  // Scrolls the list to a section. Dragging passes animated false, so the list keeps up with the finger.
  onScrub: (sectionKey: string, animated: boolean) => void
}

// Touch target width. The visible track sits in the middle of it.
const TARGET_WIDTH = 48
const TRACK_WIDTH = 4
const THUMB_SIZE = 14
// The track stops this far short of the top and bottom of the strip, so the ends are easy to grab.
const TRACK_INSET = 24

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

// The section index under a point on the strip. The strip is evenly divided between sections.
function indexAt(y: number, height: number, lastIndex: number): number {
  const span = height - TRACK_INSET * 2

  if (span <= 0 || lastIndex <= 0) {
    return 0
  }

  return Math.round(clamp((y - TRACK_INSET) / span, 0, 1) * lastIndex)
}

// Where the thumb sits for a section index, measured from the top of the strip.
function thumbTop(index: number, height: number, lastIndex: number): number {
  const span = Math.max(height - TRACK_INSET * 2, 0)

  if (lastIndex <= 0) {
    return TRACK_INSET - THUMB_SIZE / 2
  }

  return TRACK_INSET + (index / lastIndex) * span - THUMB_SIZE / 2
}

// A strip along the right edge of the list. Drag it to move between months, or use it as an adjustable control.
export function TestimonyScrubber({
  sections,
  position,
  onScrub,
}: TestimonyScrubberProps) {
  const colors = useThemeColors()
  const [height, setHeight] = useState(0)
  // The section under the finger while dragging, or null when not dragging.
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  // Where the strip's top is on screen, worked out when the drag starts. Null when not dragging.
  const [stripTop, setStripTop] = useState<number | null>(null)

  const count = sections.length
  const lastIndex = Math.max(count - 1, 0)
  const safePosition = clamp(position, 0, lastIndex)
  const canScrub = count > 1

  // Rebuilt on each render, so the handlers always see the current sections and drag state.
  // dragIndex is the section the last move reached, so a drag only re-scrolls when that changes.
  function handleTouch(y: number) {
    const index = indexAt(y, height, lastIndex)

    if (index === dragIndex) {
      return
    }

    setDragIndex(index)
    lightTap()
    onScrub(sections[index]?.sectionKey ?? '', false)
  }

  function endDrag() {
    setDragIndex(null)
    setStripTop(null)
  }

  const panResponder = PanResponder.create({
    onStartShouldSetPanResponder: () => canScrub,
    onMoveShouldSetPanResponder: () => canScrub,
    // The strip keeps the gesture, so the list underneath doesn't also scroll.
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: event => {
      const { locationY, pageY } = event.nativeEvent
      setStripTop(pageY - locationY)
      handleTouch(locationY)
    },
    // Uses the screen position from here on. On Android, locationY is wrong once the finger leaves the strip.
    onPanResponderMove: event => {
      if (stripTop !== null) {
        handleTouch(event.nativeEvent.pageY - stripTop)
      }
    },
    onPanResponderRelease: endDrag,
    onPanResponderTerminate: endDrag,
  })

  function onLayout(event: LayoutChangeEvent) {
    setHeight(event.nativeEvent.layout.height)
  }

  const showDrag = dragIndex !== null && canScrub
  const bubbleTop =
    dragIndex === null
      ? 0
      : clamp(thumbTop(dragIndex, height, lastIndex) - 8, 0, height)

  return (
    <>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Scroll by date"
        accessibilityHint="Swipe up or down to move to the next or previous month"
        accessibilityValue={{ text: sections[safePosition]?.title ?? '' }}
        accessibilityActions={[
          { name: 'increment', label: 'Next month' },
          { name: 'decrement', label: 'Previous month' },
        ]}
        onAccessibilityAction={event => {
          if (!canScrub) {
            return
          }

          const next =
            event.nativeEvent.actionName === 'increment'
              ? clamp(safePosition + 1, 0, lastIndex)
              : clamp(safePosition - 1, 0, lastIndex)

          if (next === safePosition) {
            return
          }

          onScrub(sections[next]?.sectionKey ?? '', true)
        }}
        onLayout={onLayout}
        style={styles.target}
        {...panResponder.panHandlers}
      >
        {/* Doesn't take touches. Android reports touch positions relative to the view that was touched, so
            the strip has to be the only touch target for the position to be measured from its top. */}
        <View
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={[styles.track, { backgroundColor: colors.textMuted }]}
        />

        {/* Always visible, so the control can be found. It sits at the last month reached. */}
        {canScrub ? (
          <View
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            style={[
              styles.thumb,
              {
                backgroundColor: colors.text,
                top: thumbTop(dragIndex ?? safePosition, height, lastIndex),
              },
            ]}
          />
        ) : null}
      </View>

      {/* Outside the 48 pt strip, so the pill can be as wide as its text. */}
      {showDrag ? (
        <View
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={[
            styles.bubble,
            { backgroundColor: colors.accent, top: bubbleTop },
          ]}
        >
          <Text style={[styles.bubbleText, { color: colors.onAccent }]}>
            {sections[dragIndex]?.title ?? ''}
          </Text>
        </View>
      ) : null}
    </>
  )
}

const styles = StyleSheet.create({
  // The whole right edge is the touch target. The track is drawn in the middle of it.
  target: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: TARGET_WIDTH,
    alignItems: 'center',
  },
  track: {
    position: 'absolute',
    top: TRACK_INSET,
    bottom: TRACK_INSET,
    width: TRACK_WIDTH,
    borderRadius: TRACK_WIDTH / 2,
    opacity: 0.5,
  },
  thumb: {
    position: 'absolute',
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
  },
  // Sits to the left of the strip, so the finger doesn't cover it.
  bubble: {
    position: 'absolute',
    right: TARGET_WIDTH,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    maxWidth: 260,
  },
  bubbleText: {
    fontFamily: fontFamily.title,
    fontSize: 15,
  },
})
