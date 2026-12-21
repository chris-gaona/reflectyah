import { router, Stack } from 'expo-router'
import { useState } from 'react'
import { Alert, StyleSheet, Text, View } from 'react-native'

import { useAppToast } from '../components/app-toast-provider'
import { AuthButton } from '../components/auth-form'
import { ComingSoon } from '../components/coming-soon'
import { useAuth } from '../hooks/use-auth'
import { deleteAccount, signOut } from '../lib/auth'
import { authErrorMessage } from '../lib/auth-errors'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Signed-out users reach this screen only through the account sheet's fallback,
// so it stays the original placeholder for them. Signed-in users get sign out here.
// Which action is running. Only that button shows a spinner; both stay disabled until it finishes.
type PendingAction = 'signOut' | 'delete'

export default function AccountScreen() {
  const colors = useThemeColors()
  const { isReady, user, isAnonymous } = useAuth()
  const [pending, setPending] = useState<PendingAction>()
  const [message, setMessage] = useState<string>()
  const showAppToast = useAppToast()

  const signedIn = isReady && user !== null && !isAnonymous

  async function handleSignOut() {
    if (pending !== undefined) {
      return
    }
    setMessage(undefined)
    setPending('signOut')
    try {
      await signOut()
      showAppToast("You're signed out on this device.", 'neutral')
      // Back to the search landing screen, which works signed out (it uses an anonymous session).
      router.replace('/')
    } catch (error) {
      setMessage(authErrorMessage(error))
    } finally {
      setPending(undefined)
    }
  }

  async function handleDeleteAccount() {
    if (pending !== undefined) {
      return
    }
    setMessage(undefined)
    setPending('delete')
    try {
      await deleteAccount()
      showAppToast('Your account was deleted.', 'neutral')
      router.replace('/')
    } catch {
      setMessage(
        "We couldn't delete your account. Check your connection and try again.",
      )
    } finally {
      setPending(undefined)
    }
  }

  // A native alert so the destructive step is explicit and read by screen readers.
  function confirmDeleteAccount() {
    Alert.alert(
      'Delete your account?',
      'Your account and its search history will be removed. This can’t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete account',
          style: 'destructive',
          onPress: handleDeleteAccount,
        },
      ],
    )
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
          busy={pending === 'signOut'}
          disabled={pending !== undefined}
          accessibilityHint="Signs you out on this device only"
        />
        <AuthButton
          label="Delete account"
          variant="secondary"
          onPress={confirmDeleteAccount}
          busy={pending === 'delete'}
          disabled={pending !== undefined}
          accessibilityHint="Permanently deletes your account after you confirm"
        />
        {message !== undefined ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[styles.body, { color: colors.danger }]}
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
