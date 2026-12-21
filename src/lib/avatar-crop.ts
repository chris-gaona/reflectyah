// Pure crop math for the avatar cropper. No React or native imports, so it can be
// unit-tested and called from gesture worklets (the 'worklet' directives matter).
//
// Coordinates: the viewport is a square of `viewSize` dp. The image is centered in
// it, shifted by `offsetX` / `offsetY` dp, and scaled so `zoom` 1 just covers the square.

export const AVATAR_OUTPUT_SIZE = 512
export const MIN_AVATAR_ZOOM = 1
export const MAX_AVATAR_ZOOM = 4

export type CropTransform = {
  zoom: number
  offsetX: number
  offsetY: number
}

export type SourceSize = {
  width: number
  height: number
}

export type CropRect = {
  originX: number
  originY: number
  width: number
  height: number
}

// Scale in dp per source pixel at zoom 1: the smallest scale that covers the square.
export function coverScale(source: SourceSize, viewSize: number): number {
  'worklet'
  return Math.max(viewSize / source.width, viewSize / source.height)
}

export function clampZoom(zoom: number): number {
  'worklet'
  return Math.min(MAX_AVATAR_ZOOM, Math.max(MIN_AVATAR_ZOOM, zoom))
}

// Largest offset that keeps the square fully covered by the image.
export function maxOffset(
  source: SourceSize,
  viewSize: number,
  zoom: number,
): { x: number; y: number } {
  'worklet'
  const scale = coverScale(source, viewSize) * zoom
  return {
    x: Math.max(0, (source.width * scale - viewSize) / 2),
    y: Math.max(0, (source.height * scale - viewSize) / 2),
  }
}

// Brings zoom and offset back into range. Call after every gesture update and zoom step.
export function clampTransform(
  transform: CropTransform,
  source: SourceSize,
  viewSize: number,
): CropTransform {
  'worklet'
  const zoom = clampZoom(transform.zoom)
  const limit = maxOffset(source, viewSize, zoom)
  return {
    zoom,
    offsetX: Math.min(limit.x, Math.max(-limit.x, transform.offsetX)),
    offsetY: Math.min(limit.y, Math.max(-limit.y, transform.offsetY)),
  }
}

// Zooms so the image point under the focal point stays under it. The focal point is in dp,
// relative to the viewport center: (0, 0) zooms around the center, which the buttons use.
// Pinch focal points come from the gesture, so the zoom lands where the fingers are.
export function zoomAtFocal(
  current: CropTransform,
  nextZoom: number,
  focal: { x: number; y: number },
  source: SourceSize,
  viewSize: number,
): CropTransform {
  'worklet'
  const zoom = clampZoom(nextZoom)
  // Keeping the focal point fixed means: focal - offset scales with the zoom ratio.
  const ratio = zoom / current.zoom
  return clampTransform(
    {
      zoom,
      offsetX: focal.x - (focal.x - current.offsetX) * ratio,
      offsetY: focal.y - (focal.y - current.offsetY) * ratio,
    },
    source,
    viewSize,
  )
}

// The part of the source image under the square viewport, in whole source pixels.
export function cropRect(
  transform: CropTransform,
  source: SourceSize,
  viewSize: number,
): CropRect {
  'worklet'
  const clamped = clampTransform(transform, source, viewSize)
  const scale = coverScale(source, viewSize) * clamped.zoom
  // Viewport center in source pixels, then half the visible span on each side.
  const centerX = source.width / 2 - clamped.offsetX / scale
  const centerY = source.height / 2 - clamped.offsetY / scale
  const span = viewSize / scale
  const side = Math.min(source.width, source.height, Math.round(span))

  const originX = Math.min(
    source.width - side,
    Math.max(0, Math.round(centerX - side / 2)),
  )
  const originY = Math.min(
    source.height - side,
    Math.max(0, Math.round(centerY - side / 2)),
  )

  return { originX, originY, width: side, height: side }
}
