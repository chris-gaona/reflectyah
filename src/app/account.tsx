import { router, Stack } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { AuthButton } from '../components/auth-form'
import { useAppToast } from '../components/app-toast-provider'
import { ComingSoon } from '../components/coming-soon'
import { useAuth } from '../hooks/use-auth'
import { signOut } from '../lib/auth'
import { authErrorMessage } from '../lib/auth-errors'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Signed-out users reach this screen only through the account sheet's fallback,
// so it stays the original placeholder for them. Signed-in users get sign out here.
export default function AccountScreen() {
  const colors = useThemeColors()
  const { isReady, user, isAnonymous } = useAuth()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string>()
  const showAppToast = useAppToast()

  const signedIn = isReady && user !== null && !isAnonymous

  async function handleSignOut() {
    if (busy) {
      return
    }
    setMessage(undefined)
    setBusy(true)
    try {
      await signOut()
      showAppToast("You're signed out on this device.", 'neutral')
      // Back to the search landing screen, which works signed out (it uses an anonymous session).
      router.replace('/')
    } catch (error) {
      setMessage(authErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  if (!signedIn) {
    return (
      <>
        <Stack.Screen options={{ title: 'Account' }} />
        <ComingSoon message="Sign in and sync settings are coming soon." />
      </>
    )
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Account' }} />
      <View style={[styles.screen, { backgroundColor: colors.background }]}>
        <Text
          accessibilityRole="text"
          style={[styles.body, { color: colors.text }]}
        >
          {`Signed in as ${user?.email ?? 'your account'}.`}
        </Text>
        <AuthButton
          label="Sign out"
          variant="secondary"
          onPress={handleSignOut}
          busy={busy}
          accessibilityHint="Signs you out on this device only"
        />
        {message !== undefined ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[styles.body, { color: colors.textMuted }]}
          >
            {message}
          </Text>
        ) : null}
      </View>
    </>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    padding: 24,
    gap: 16,
  },
  body: {
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 22,
  },
})
