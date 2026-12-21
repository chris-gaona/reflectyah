import Constants from 'expo-constants'
import { router, Stack } from 'expo-router'
import { useState } from 'react'
import { Alert, ScrollView, StyleSheet, Text } from 'react-native'

import { useAppToast } from '../components/app-toast-provider'
import { SettingsGroup, SettingsRow } from '../components/settings-group'
import { useAuth } from '../hooks/use-auth'
import { useAvatar } from '../hooks/use-avatar'
import { removeAvatar } from '../lib/avatar'
import {
  chooseAvatarPhoto,
  takeAvatarPhoto,
  type PickedPhoto,
} from '../lib/avatar-picker'
import { deleteAccount, signOut, signOutEverywhere } from '../lib/auth'
import { authErrorMessage } from '../lib/auth-errors'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Which action is running. Every row is disabled until it finishes, so only one runs at a time.
type PendingAction = 'signOut' | 'signOutAll' | 'delete' | 'removePhoto'

export default function AccountScreen() {
  const colors = useThemeColors()
  const { isReady, user, isAnonymous } = useAuth()
  const [pending, setPending] = useState<PendingAction>()
  const [message, setMessage] = useState<string>()
  // Set while sign-out or delete runs. Keeps the signed-in view on screen until the redirect,
  // so the signed-out list never flashes before the screen leaves.
  const [leaving, setLeaving] = useState<{ email: string }>()
  const showAppToast = useAppToast()

  const signedIn = isReady && user !== null && !isAnonymous
  const showSignedIn = signedIn || leaving !== undefined
  const version = Constants.expoConfig?.version ?? 'Unknown'
  const isBusy = pending !== undefined
  const avatar = useAvatar(signedIn ? (user?.id ?? null) : null)

  // Opens the cropper with the chosen photo. Cancelling a picker does nothing.
  async function openCropper(pick: () => Promise<PickedPhoto | null>) {
    if (isBusy) {
      return
    }
    setMessage(undefined)
    try {
      const photo = await pick()
      if (photo !== null) {
        router.push({ pathname: '/avatar-crop', params: { uri: photo.uri } })
      }
    } catch {
      setMessage("We couldn't open the camera or photo library. Try again.")
    }
  }

  async function handleRemovePhoto() {
    if (isBusy || !signedIn || !user) {
      return
    }
    setMessage(undefined)
    setPending('removePhoto')
    try {
      await removeAvatar(user.id)
      showAppToast('Profile photo removed.', 'neutral')
    } catch {
      setMessage(
        "We couldn't remove your photo. Check your connection and try again.",
      )
    } finally {
      setPending(undefined)
    }
  }

  async function handleSignOut() {
    if (isBusy) {
      return
    }
    setMessage(undefined)
    setPending('signOut')
    setLeaving({ email: user?.email ?? 'Your account' })
    try {
      await signOut()
      showAppToast("You're signed out on this device.", 'neutral')
      // Back to the search landing screen, which works signed out (it uses an anonymous session).
      router.replace('/')
    } catch (error) {
      setLeaving(undefined)
      setMessage(authErrorMessage(error))
    } finally {
      setPending(undefined)
    }
  }

  async function handleSignOutEverywhere() {
    if (isBusy) {
      return
    }
    setMessage(undefined)
    setPending('signOutAll')
    setLeaving({ email: user?.email ?? 'Your account' })
    try {
      await signOutEverywhere()
      showAppToast('You’re signed out on all devices.', 'neutral')
      router.replace('/')
    } catch (error) {
      setLeaving(undefined)
      setMessage(authErrorMessage(error))
    } finally {
      setPending(undefined)
    }
  }

  async function handleDeleteAccount() {
    if (isBusy) {
      return
    }
    setMessage(undefined)
    setPending('delete')
    setLeaving({ email: user?.email ?? 'Your account' })
    try {
      await deleteAccount()
      showAppToast('Your account was deleted.', 'neutral')
      router.replace('/')
    } catch {
      setLeaving(undefined)
      setMessage(
        "We couldn't delete your account. Check your connection and try again.",
      )
    } finally {
      setPending(undefined)
    }
  }

  // Native alerts so destructive steps are explicit and read by screen readers.
  function confirmSignOutEverywhere() {
    Alert.alert(
      'Sign out everywhere?',
      'You’ll be signed out on every device, including this one.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign out everywhere',
          style: 'destructive',
          onPress: handleSignOutEverywhere,
        },
      ],
    )
  }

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

  return (
    <>
      <Stack.Screen options={{ title: 'Account' }} />
      <ScrollView
        style={[styles.screen, { backgroundColor: colors.background }]}
        contentContainerStyle={styles.content}
      >
        {showSignedIn ? (
          <>
            <SettingsGroup
              title="Profile photo"
              footer="Only you can see your photo. It shows in the header."
            >
              <SettingsRow
                title="Take photo"
                icon="camera-outline"
                disabled={isBusy}
                onPress={() => void openCropper(takeAvatarPhoto)}
                accessibilityHint="Opens the camera to take a new profile photo, then lets you crop it"
              />
              <SettingsRow
                title="Choose from library"
                icon="images-outline"
                disabled={isBusy}
                onPress={() => void openCropper(chooseAvatarPhoto)}
                accessibilityHint="Opens your photos to pick a profile photo, then lets you crop it"
              />
              {avatar.url !== null ? (
                <SettingsRow
                  title="Remove photo"
                  icon="trash-outline"
                  destructive
                  busy={pending === 'removePhoto'}
                  disabled={isBusy}
                  onPress={handleRemovePhoto}
                  accessibilityHint="Removes your profile photo"
                />
              ) : null}
            </SettingsGroup>

            <SettingsGroup title="Signed in">
              <SettingsRow
                title="Email"
                icon="mail-outline"
                value={leaving?.email ?? user?.email ?? 'Your account'}
              />
              <SettingsRow
                title="Change email"
                icon="mail-outline"
                disabled={isBusy}
                onPress={() => router.push('/change-email')}
                accessibilityHint="Sends a code to a new address to confirm the change"
              />
              <SettingsRow
                title="Change password"
                icon="key-outline"
                disabled={isBusy}
                onPress={() => router.push('/change-password')}
                accessibilityHint="Sets a new password for this account"
              />
            </SettingsGroup>

            <SettingsGroup
              title="Sessions"
              footer="Sign out only affects this device. Sign out everywhere also signs you out on your other devices."
            >
              <SettingsRow
                title="Sign out"
                icon="log-out-outline"
                busy={pending === 'signOut'}
                disabled={isBusy}
                onPress={handleSignOut}
                accessibilityHint="Signs you out on this device only"
              />
              <SettingsRow
                title="Sign out everywhere"
                icon="globe-outline"
                busy={pending === 'signOutAll'}
                disabled={isBusy}
                onPress={confirmSignOutEverywhere}
                accessibilityHint="Signs you out on every device after you confirm"
              />
            </SettingsGroup>

            <SettingsGroup
              title="Danger zone"
              footer="Deleting removes your account and search history. This can’t be undone."
            >
              <SettingsRow
                title="Delete account"
                icon="trash-outline"
                destructive
                busy={pending === 'delete'}
                disabled={isBusy}
                onPress={confirmDeleteAccount}
                accessibilityHint="Permanently deletes your account after you confirm"
              />
            </SettingsGroup>
          </>
        ) : (
          <SettingsGroup
            title="Account"
            footer="Searching works without an account. Sign in to sync your testimonies and prayer requests."
          >
            <SettingsRow
              title="Sign in"
              icon="log-in-outline"
              onPress={() => router.push('/sign-in')}
            />
            <SettingsRow
              title="Create account"
              icon="person-add-outline"
              onPress={() => router.push('/sign-up')}
            />
          </SettingsGroup>
        )}

        <SettingsGroup title="About">
          {/* Placeholders until the pages and support address exist. */}
          <SettingsRow
            title="Privacy policy"
            icon="document-text-outline"
            value="Coming soon"
          />
          <SettingsRow
            title="Terms of use"
            icon="document-text-outline"
            value="Coming soon"
          />
          <SettingsRow
            title="Contact support"
            icon="chatbubble-ellipses-outline"
            value="Coming soon"
          />
          <SettingsRow
            title="Version"
            icon="information-circle-outline"
            value={version}
          />
        </SettingsGroup>

        {message !== undefined ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[styles.message, { color: colors.dangerText }]}
          >
            {message}
          </Text>
        ) : null}
      </ScrollView>
    </>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    padding: 24,
    gap: 28,
  },
  message: {
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 22,
  },
})
