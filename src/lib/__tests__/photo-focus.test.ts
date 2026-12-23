import {
  CROP_ASPECT,
  clampFocus,
  cropWindow,
  focusAfterDrag,
  focusRange,
  windowOffset,
} from '../photo-focus'

describe('cropWindow', () => {
  it('keeps the full width of a photo that is taller than 16:9', () => {
    const window = cropWindow({ width: 3000, height: 4000 })

    expect(window.width).toBe(3000)
    expect(window.height).toBeCloseTo(3000 / CROP_ASPECT)
  })

  it('keeps the full height of a photo that is wider than 16:9', () => {
    expect(cropWindow({ width: 4000, height: 1000 })).toEqual({
      width: 1000 * CROP_ASPECT,
      height: 1000,
    })
  })

  it('uses the whole photo when it is already 16:9', () => {
    const window = cropWindow({ width: 1600, height: 900 })

    expect(window.width).toBeCloseTo(1600)
    expect(window.height).toBeCloseTo(900)
  })
})

describe('focusRange', () => {
  it('has room only on the axis that overflows', () => {
    const photo = { width: 3000, height: 4000 }
    const range = focusRange(photo, cropWindow(photo))

    expect(range.width).toBe(0)
    expect(range.height).toBeGreaterThan(0)
  })
})

describe('focusAfterDrag', () => {
  it('moves the focal point toward the drag direction', () => {
    expect(focusAfterDrag(0.5, 50, 100)).toBe(1)
    expect(focusAfterDrag(0.5, -25, 100)).toBe(0.25)
  })

  it('stops at the edges', () => {
    expect(focusAfterDrag(0.9, 500, 100)).toBe(1)
    expect(focusAfterDrag(0.1, -500, 100)).toBe(0)
  })

  it('does not move an axis with no room', () => {
    expect(focusAfterDrag(0.3, 40, 0)).toBe(0.3)
  })
})

describe('windowOffset and clampFocus', () => {
  it('puts the window at the edges for 0 and 1', () => {
    expect(windowOffset(0, 200)).toBe(0)
    expect(windowOffset(1, 200)).toBe(200)
    expect(windowOffset(0.5, 200)).toBe(100)
  })

  it('keeps a focal point between 0 and 1', () => {
    expect(clampFocus(-0.2)).toBe(0)
    expect(clampFocus(1.4)).toBe(1)
  })
})
