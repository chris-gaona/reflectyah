import { Inter_400Regular } from '@expo-google-fonts/inter'
import { Nunito_700Bold } from '@expo-google-fonts/nunito'

// Font map passed to expo-font's useFonts. Keys are the names used as fontFamily.
// Add weights here as screens need them; each one is bundled into the app.
export const appFonts = {
  Nunito_700Bold,
  Inter_400Regular,
}

// Nunito for titles and headers, Inter for body text.
export const fontFamily = {
  title: 'Nunito_700Bold',
  body: 'Inter_400Regular',
} as const
