import { useColorScheme } from 'react-native'

import { getThemeColors, type ThemeColors } from './colors'

// Returns the palette for the current system light or dark setting.
export function useThemeColors(): ThemeColors {
  return getThemeColors(useColorScheme())
}
