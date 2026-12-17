import { Stack } from 'expo-router'

import { useSupabaseAutoRefresh } from '../hooks/use-supabase-auto-refresh'

export default function RootLayout() {
  useSupabaseAutoRefresh()

  return <Stack />
}
