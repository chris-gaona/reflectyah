import { brand, darkColors, getThemeColors, lightColors } from '../colors'

describe('theme colors', () => {
  it('uses the brand palette for the light background and text', () => {
    expect(lightColors.background).toBe(brand.cream)
    expect(lightColors.text).toBe(brand.navy)
    expect(lightColors.accent).toBe(brand.sun)
  })

  it('returns dark colors only for the dark scheme', () => {
    expect(getThemeColors('dark')).toBe(darkColors)
    expect(getThemeColors('light')).toBe(lightColors)
  })

  it('falls back to light when the scheme is unknown', () => {
    expect(getThemeColors(null)).toBe(lightColors)
    expect(getThemeColors(undefined)).toBe(lightColors)
  })

  it('defines the same tokens in both palettes', () => {
    expect(Object.keys(darkColors).sort()).toEqual(
      Object.keys(lightColors).sort(),
    )
  })
})
