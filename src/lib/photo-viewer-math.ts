// Geometry for the full-screen photo viewer. Gesture callbacks call these on the UI thread, so each one is a worklet.

export const VIEWER_MAX_ZOOM = 4

export type Size = { width: number; height: number }

// Keeps the zoom between the fitted size (1) and the maximum zoom.
export function clampViewerZoom(zoom: number): number {
  'worklet'
  return Math.min(VIEWER_MAX_ZOOM, Math.max(1, zoom))
}

// The size the photo takes when it fits inside the box with its proportions kept.
export function fitSize(source: Size, box: Size): Size {
  'worklet'
  const scale = Math.min(box.width / source.width, box.height / source.height)

  return { width: source.width * scale, height: source.height * scale }
}

// How far the photo can move from the center at this zoom before an empty edge shows.
export function maxPan(fitted: Size, box: Size, zoom: number): Size {
  'worklet'
  return {
    width: Math.max(0, (fitted.width * zoom - box.width) / 2),
    height: Math.max(0, (fitted.height * zoom - box.height) / 2),
  }
}

// Limits one pan offset to the range from maxPan.
export function clampPan(offset: number, limit: number): number {
  'worklet'
  return Math.min(limit, Math.max(-limit, offset))
}

// How much of a pull past an edge still moves the photo. Past the edge, it moves this share of the distance.
const EDGE_RESISTANCE = 0.4

// A pan or pinch offset that goes past its limit gives way gradually instead of stopping dead.
export function rubberBandOffset(offset: number, limit: number): number {
  'worklet'
  if (Math.abs(offset) <= limit) {
    return offset
  }

  const past = Math.abs(offset) - limit
  const direction = offset < 0 ? -1 : 1

  return direction * (limit + past * EDGE_RESISTANCE)
}

// A zoom past the fitted size or the maximum gives way the same way.
export function rubberBandZoom(zoom: number): number {
  'worklet'
  if (zoom < 1) {
    return 1 - (1 - zoom) * EDGE_RESISTANCE
  }

  if (zoom > VIEWER_MAX_ZOOM) {
    return VIEWER_MAX_ZOOM + (zoom - VIEWER_MAX_ZOOM) * EDGE_RESISTANCE
  }

  return zoom
}
