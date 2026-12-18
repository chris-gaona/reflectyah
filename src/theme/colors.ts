// Brand palette: "Dawn over water". Light and dark tokens are built from it.
export const brand = {
  sun: '#F2A93B',
  navy: '#1E3A5F',
  cream: '#FFF8EE',
} as const

export type ThemeColors = {
  background: string
  surface: string
  text: string
  textMuted: string
  accent: string
  onAccent: string
  border: string
}

export const lightColors: ThemeColors = {
  background: brand.cream,
  surface: '#FFFFFF',
  text: brand.navy,
  textMuted: '#4A5B70',
  accent: brand.sun,
  onAccent: brand.navy,
  border: '#E4DCCD',
}

export const darkColors: ThemeColors = {
  background: '#0F1E33',
  surface: '#172B45',
  text: brand.cream,
  textMuted: '#B8C2D0',
  accent: brand.sun,
  onAccent: brand.navy,
  border: '#2A3E5C',
}

// Anything that isn't explicitly dark uses the light palette.
export function getThemeColors(scheme: 'light' | 'dark' | null | undefined) {
  return scheme === 'dark' ? darkColors : lightColors
}
