import { Stack } from 'expo-router'

import { ComingSoon } from '../components/coming-soon'

export default function AccountScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Account' }} />
      <ComingSoon message="Sign in and sync settings are coming soon." />
    </>
  )
}
