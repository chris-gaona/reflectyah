// Geometry for the list crop. The list shows a 16:9 window of each photo. The focal point is where that window sits:
// 0 puts it at the left or top edge, 0.5 centers it, 1 puts it at the right or bottom edge.
// These match expo-image's contentPosition with contentFit "cover", so the preview and the list agree.
// Gesture and UI code call these on the UI thread, so each one is a worklet.

import type { Size } from './photo-viewer-math'

export const CROP_ASPECT = 16 / 9

export const CENTERED = 0.5

export function clampFocus(value: number): number {
  'worklet'
  return Math.min(1, Math.max(0, value))
}

// The largest 16:9 window that fits inside the photo, in the photo's own units.
export function cropWindow(photo: Size): Size {
  'worklet'
  if (photo.width / photo.height > CROP_ASPECT) {
    return { width: photo.height * CROP_ASPECT, height: photo.height }
  }

  return { width: photo.width, height: photo.width / CROP_ASPECT }
}

// How far the window can move on each axis. Zero on an axis means the photo fits there, so it can't move.
export function focusRange(photo: Size, window: Size): Size {
  'worklet'
  return {
    width: Math.max(0, photo.width - window.width),
    height: Math.max(0, photo.height - window.height),
  }
}

// Moves the focal point by a drag distance along one axis, in the same units as the range.
// Dragging the window right increases the focal point, so the window follows the finger.
export function focusAfterDrag(
  focus: number,
  delta: number,
  range: number,
): number {
  'worklet'
  if (range <= 0) {
    return focus
  }

  return clampFocus(focus + delta / range)
}

// Where the window's top-left corner sits inside the photo, in the photo's units.
export function windowOffset(focus: number, range: number): number {
  'worklet'
  return focus * range
}
