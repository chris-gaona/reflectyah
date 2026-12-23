import {
  clampPan,
  clampViewerZoom,
  fitSize,
  maxPan,
  rubberBandOffset,
  rubberBandZoom,
  VIEWER_MAX_ZOOM,
} from '../photo-viewer-math'

describe('clampViewerZoom', () => {
  it('never goes below the fitted size', () => {
    expect(clampViewerZoom(0.5)).toBe(1)
  })

  it('stops at the maximum zoom', () => {
    expect(clampViewerZoom(10)).toBe(VIEWER_MAX_ZOOM)
  })

  it('leaves a zoom inside the range alone', () => {
    expect(clampViewerZoom(2.5)).toBe(2.5)
  })
})

describe('fitSize', () => {
  it('fits a wide photo to the box width', () => {
    expect(
      fitSize({ width: 4000, height: 2000 }, { width: 400, height: 800 }),
    ).toEqual({
      width: 400,
      height: 200,
    })
  })

  it('fits a tall photo to the box height', () => {
    expect(
      fitSize({ width: 1000, height: 2000 }, { width: 400, height: 800 }),
    ).toEqual({
      width: 400,
      height: 800,
    })
  })
})

describe('maxPan', () => {
  const box = { width: 400, height: 800 }

  it('allows no pan at the fitted size', () => {
    expect(maxPan({ width: 400, height: 200 }, box, 1)).toEqual({
      width: 0,
      height: 0,
    })
  })

  it('allows half the overflow on each side when zoomed', () => {
    // Zoomed to 2x, the 400 by 200 photo is 800 by 400. Half of the 400 extra width is 200 on each side.
    expect(maxPan({ width: 400, height: 200 }, box, 2)).toEqual({
      width: 200,
      height: 0,
    })
  })
})

describe('clampPan', () => {
  it('keeps an offset inside the limit on both sides', () => {
    expect(clampPan(300, 200)).toBe(200)
    expect(clampPan(-300, 200)).toBe(-200)
    expect(clampPan(50, 200)).toBe(50)
  })
})

describe('rubberBandOffset', () => {
  it('leaves an offset inside the limit alone', () => {
    expect(rubberBandOffset(50, 200)).toBe(50)
    expect(rubberBandOffset(-200, 200)).toBe(-200)
  })

  it('gives past the limit gradually, on either side', () => {
    expect(rubberBandOffset(300, 200)).toBeCloseTo(200 + 100 * 0.4)
    expect(rubberBandOffset(-300, 200)).toBeCloseTo(-(200 + 100 * 0.4))
  })
})

describe('rubberBandZoom', () => {
  it('leaves a zoom inside the range alone', () => {
    expect(rubberBandZoom(2)).toBe(2)
  })

  it('gives below the fitted size and above the maximum gradually', () => {
    expect(rubberBandZoom(0.5)).toBeCloseTo(1 - 0.5 * 0.4)
    expect(rubberBandZoom(6)).toBeCloseTo(VIEWER_MAX_ZOOM + 2 * 0.4)
  })
})
