import {
  clampTransform,
  clampZoom,
  coverScale,
  cropRect,
  maxOffset,
  zoomAtFocal,
  MAX_AVATAR_ZOOM,
  MIN_AVATAR_ZOOM,
} from '../avatar-crop'

const LANDSCAPE = { width: 2000, height: 1000 }
const SQUARE = { width: 1000, height: 1000 }
const VIEW = 200

describe('coverScale', () => {
  it('uses the larger ratio so the image covers the whole square', () => {
    // Height is the limiting side for a wide image: 200 / 1000 = 0.2.
    expect(coverScale(LANDSCAPE, VIEW)).toBeCloseTo(0.2)
    expect(coverScale({ width: 1000, height: 4000 }, VIEW)).toBeCloseTo(0.2)
  })
})

describe('zoom limits', () => {
  it('clamps zoom to the allowed range', () => {
    expect(clampZoom(0.2)).toBe(MIN_AVATAR_ZOOM)
    expect(clampZoom(9)).toBe(MAX_AVATAR_ZOOM)
    expect(clampZoom(2)).toBe(2)
  })
})

describe('maxOffset', () => {
  it('is zero at zoom 1 when the image only just covers the square on one side', () => {
    // Height fills the square exactly, so there is no room to move vertically.
    expect(maxOffset(LANDSCAPE, VIEW, 1)).toEqual({ x: 100, y: 0 })
  })

  it('grows as the image is zoomed in', () => {
    // Scale 0.4 at zoom 2: the 400 dp image overhangs the 200 dp square by 200, so 100 each way.
    expect(maxOffset(SQUARE, VIEW, 2)).toEqual({ x: 100, y: 100 })
  })
})

describe('clampTransform', () => {
  it('pulls an out-of-range offset back inside the covered area', () => {
    const result = clampTransform(
      { zoom: 1, offsetX: 500, offsetY: -500 },
      LANDSCAPE,
      VIEW,
    )
    expect(result.zoom).toBe(1)
    expect(result.offsetX).toBe(100)
    // -0 and 0 both mean "no vertical offset"; toEqual would treat them as different.
    expect(result.offsetY).toBeCloseTo(0)
  })
})

describe('cropRect', () => {
  it('takes the whole square image at zoom 1 with no offset', () => {
    expect(cropRect({ zoom: 1, offsetX: 0, offsetY: 0 }, SQUARE, VIEW)).toEqual(
      { originX: 0, originY: 0, width: 1000, height: 1000 },
    )
  })

  it('centers the square on a landscape image at zoom 1', () => {
    expect(
      cropRect({ zoom: 1, offsetX: 0, offsetY: 0 }, LANDSCAPE, VIEW),
    ).toEqual({ originX: 500, originY: 0, width: 1000, height: 1000 })
  })

  it('shrinks the crop box when zoomed in, keeping it centered', () => {
    expect(
      cropRect({ zoom: 2, offsetX: 0, offsetY: 0 }, LANDSCAPE, VIEW),
    ).toEqual({ originX: 750, originY: 250, width: 500, height: 500 })
  })

  it('reaches the left edge at the furthest allowed offset', () => {
    // Offset 100 dp is the most the image can move at zoom 1, so the crop
    // starts at the image's left edge.
    expect(
      cropRect({ zoom: 1, offsetX: 100, offsetY: 0 }, LANDSCAPE, VIEW),
    ).toEqual({ originX: 0, originY: 0, width: 1000, height: 1000 })
  })

  it('never returns a box that leaves the source image', () => {
    const rect = cropRect(
      { zoom: 4, offsetX: -999, offsetY: 999 },
      LANDSCAPE,
      VIEW,
    )
    expect(rect.originX).toBeGreaterThanOrEqual(0)
    expect(rect.originY).toBeGreaterThanOrEqual(0)
    expect(rect.originX + rect.width).toBeLessThanOrEqual(LANDSCAPE.width)
    expect(rect.originY + rect.height).toBeLessThanOrEqual(LANDSCAPE.height)
  })
})

describe('zoomAtFocal', () => {
  // Scale is in dp per source pixel, so the source point under a dp position is
  // (dp - offset) / scale. The focal point should show the same source point before and after.
  function sourcePointAt(
    focal: { x: number; y: number },
    transform: { zoom: number; offsetX: number; offsetY: number },
    source: { width: number; height: number },
    viewSize: number,
  ) {
    const scale = coverScale(source, viewSize) * transform.zoom
    return {
      x: (focal.x - transform.offsetX) / scale + source.width / 2,
      y: (focal.y - transform.offsetY) / scale + source.height / 2,
    }
  }

  it('zooms around the center when the focal point is the center', () => {
    const result = zoomAtFocal(
      { zoom: 1, offsetX: 0, offsetY: 0 },
      2,
      { x: 0, y: 0 },
      SQUARE,
      VIEW,
    )
    expect(result.zoom).toBe(2)
    expect(result.offsetX).toBeCloseTo(0)
    expect(result.offsetY).toBeCloseTo(0)
  })

  it('keeps the source point under an off-center focal point fixed', () => {
    const focal = { x: 50, y: -40 }
    const before = { zoom: 1.5, offsetX: 10, offsetY: 5 }
    const after = zoomAtFocal(before, 3, focal, SQUARE, VIEW)

    const pointBefore = sourcePointAt(focal, before, SQUARE, VIEW)
    const pointAfter = sourcePointAt(focal, after, SQUARE, VIEW)
    expect(pointAfter.x).toBeCloseTo(pointBefore.x)
    expect(pointAfter.y).toBeCloseTo(pointBefore.y)
  })

  it('still clamps the offset so the square stays covered', () => {
    const result = zoomAtFocal(
      { zoom: 1, offsetX: 0, offsetY: 0 },
      4,
      { x: 90, y: 90 },
      SQUARE,
      VIEW,
    )
    const limit = maxOffset(SQUARE, VIEW, result.zoom)
    expect(Math.abs(result.offsetX)).toBeLessThanOrEqual(limit.x + 1e-9)
    expect(Math.abs(result.offsetY)).toBeLessThanOrEqual(limit.y + 1e-9)
  })
})
