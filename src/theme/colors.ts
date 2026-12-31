// Brand palette: "Dawn over water". Light and dark tokens are built from it.
export const brand = {
  sun: '#F2A93B',
  navy: '#1E3A5F',
  cream: '#FFF8EE',
  // Brick red for errors and warnings. Cream text on it is about 6.3:1 contrast (WCAG AA).
  red: '#B42318',
  // Forest green for confirmations. Cream text on it is about 5.1:1 contrast (WCAG AA).
  green: '#1B7A3E',
} as const

export type ThemeColors = {
  background: string
  surface: string
  text: string
  textMuted: string
  accent: string
  onAccent: string
  border: string
  // Filled danger backgrounds, such as toasts and the error box. Cream text sits on these.
  danger: string
  onDanger: string
  // Danger as text, icons, and borders on the page. Lighter on dark surfaces so it stays readable.
  dangerText: string
  success: string
  // Success as text and icons on the page, lighter on dark surfaces so it stays readable.
  successText: string
  onSuccess: string
  // Background behind a selected verse. Text on it keeps the normal text colour.
  selected: string
}

export const lightColors: ThemeColors = {
  background: brand.cream,
  surface: '#FFFFFF',
  text: brand.navy,
  textMuted: '#4A5B70',
  accent: brand.sun,
  onAccent: brand.navy,
  border: '#E4DCCD',
  danger: brand.red,
  dangerText: brand.red,
  onDanger: brand.cream,
  success: brand.green,
  successText: brand.green,
  onSuccess: brand.cream,
  selected: 'rgba(242, 169, 59, 0.35)',
}

export const darkColors: ThemeColors = {
  background: '#0F1E33',
  surface: '#172B45',
  text: brand.cream,
  textMuted: '#B8C2D0',
  accent: brand.sun,
  onAccent: brand.navy,
  border: '#2A3E5C',
  danger: brand.red,
  // 5.1:1 on the dark surface and 6.0:1 on the dark background (WCAG AA for text).
  dangerText: '#F87171',
  onDanger: brand.cream,
  success: brand.green,
  // Lighter green for text and icons on the dark background.
  successText: '#4ADE80',
  onSuccess: brand.cream,
  selected: 'rgba(242, 169, 59, 0.3)',
}

// Decorative background circles. Purely visual, so they never carry text or meaning.
export type CircleTint = {
  color: string
  opacity: number
}

export const circleTints: { light: CircleTint[]; dark: CircleTint[] } = {
  light: [
    { color: brand.sun, opacity: 0.22 },
    { color: '#FCE7C4', opacity: 0.9 },
    { color: '#F6C978', opacity: 0.3 },
  ],
  dark: [
    { color: '#1E3A5F', opacity: 0.7 },
    { color: '#22406A', opacity: 0.6 },
    { color: '#2A4A78', opacity: 0.5 },
  ],
}

// Multiplier on the glow ring opacity. Light tints are paler, so light mode gets more glow.
export const glowBoost: { light: number; dark: number } = {
  light: 1.5,
  dark: 1,
}

// Anything that isn't explicitly dark uses the light palette.
export function getThemeColors(scheme: 'light' | 'dark' | null | undefined) {
  return scheme === 'dark' ? darkColors : lightColors
}
