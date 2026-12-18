import { useFonts } from 'expo-font'
import { Stack } from 'expo-router'

import { useSupabaseAutoRefresh } from '../hooks/use-supabase-auto-refresh'
import { appFonts, fontFamily } from '../theme/typography'

export default function RootLayout() {
  useSupabaseAutoRefresh()

  const [fontsLoaded, fontError] = useFonts(appFonts)

  if (!fontsLoaded && !fontError) {
    return null
  }

  return (
    <Stack
      screenOptions={{
        headerTitleStyle: { fontFamily: fontFamily.title },
      }}
    />
  )
}
