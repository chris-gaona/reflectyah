import Constants from 'expo-constants'
import { router, Stack } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { FontAwesome6 } from '@expo/vector-icons'
import { DateTimePicker } from '@expo/ui/community/datetime-picker'
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'

import { useAppToast } from '../components/app-toast-provider'
import { authContentWidth } from '../components/auth-form'
import { AvatarImage } from '../components/avatar-image'
import { AvatarOptionsSheet } from '../components/avatar-options-sheet'
import { FixedWidthIcon } from '../components/fixed-width-icon'
import {
  SettingsGroup,
  SettingsRow,
  SettingsSwitchRow,
} from '../components/settings-group'
import { SignOutSheet, type UnsyncedChoice } from '../components/sign-out-sheet'
import { VoiceSetupSheet } from '../components/voice-setup-sheet'
import { WebSiteFooter } from '../components/web-site-footer'
import { useAuth } from '../hooks/use-auth'
import { useAutoPlaySetting } from '../hooks/use-auto-play-setting'
import { useKeepScreenAwake } from '../hooks/use-keep-screen-awake'
import { useIsOnline } from '../hooks/use-is-online'
import { forgetAvatar, useAvatar, type AvatarState } from '../hooks/use-avatar'
import { useSpeechVoice } from '../hooks/use-speech-voice'
import { useTestimonyDb } from '../hooks/use-testimony-db'
import { removeAvatar } from '../lib/avatar'
import {
  chooseAvatarPhoto,
  takeAvatarPhoto,
  type PickedPhoto,
} from '../lib/avatar-picker'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { deleteAccount, signOut, signOutEverywhere } from '../lib/auth'
import { authErrorMessage } from '../lib/auth-errors'
import {
  fetchFullName,
  forgetAutoPlay,
  forgetFullName,
  getCachedFullName,
  subscribeToFullNameChanges,
} from '../lib/profile'
import { forgetPinnedPassages } from '../lib/pinned-passage'
import { forgetRecentSearches } from '../lib/recent-searches'
import {
  deleteAllLocalTestimonyData,
  deleteUnsyncedTestimonies,
  listAnniversaryRows,
  listUnsyncedTestimonyIds,
} from '../lib/testimony-repository'
import {
  disableAnniversaryNotifications,
  enableAnniversaryNotifications,
  getAnniversaryNotificationsEnabled,
  reconcileAnniversaryNotifications,
} from '../lib/anniversary-notifications'
import {
  disableReadingReminders,
  enableReadingReminders,
  getReadingReminderEnabled,
  getReadingReminderMinutes,
  reconcileReadingReminders,
  setReadingReminderTime,
} from '../lib/reading-reminders'
import { getReadingPlanDb } from '../hooks/use-reading-plan-db'
import { syncTestimonies } from '../lib/testimony-sync'
import { createSupabaseTestimonyRemote } from '../lib/testimony-sync-remote'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// A Date on today's date at the given minutes after midnight, for the reading reminder's time picker.
function minutesToDate(minutes: number): Date {
  const date = new Date()
  date.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0)
  return date
}

// "8:00 pm" for the Android time row. Built by hand so it reads the same on every device.
function formatReminderTime(minutes: number): string {
  const hour = Math.floor(minutes / 60)
  const minute = String(minutes % 60).padStart(2, '0')
  const period = hour < 12 ? 'am' : 'pm'
  const hour12 = hour % 12 === 0 ? 12 : hour % 12
  return `${hour12}:${minute} ${period}`
}

// Which action is running. Every row is disabled until it finishes, so only one runs at a time.
type PendingAction = 'signOut' | 'signOutAll' | 'delete' | 'removePhoto'

// Sign-out comes in two forms: this device only, or every device.
type SignOutKind = 'device' | 'everywhere'

// Photo size in dp. Large enough to be the screen's main element.
const AVATAR_SIZE = 128

export default function AccountScreen() {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const { isReady, user, isAnonymous } = useAuth()
  const [pending, setPending] = useState<PendingAction>()
  // Set while sign-out or delete runs. Keeps the signed-in view on screen until the redirect,
  // so the signed-out list never flashes before the screen leaves.
  const [leaving, setLeaving] = useState<{ email: string }>()
  // The avatar as it was when leaving started. The user is no longer signed in by then,
  // so the live avatar would show the placeholder and the circle would jump.
  const [leavingAvatar, setLeavingAvatar] = useState<AvatarState>()
  const [photoOptionsOpen, setPhotoOptionsOpen] = useState(false)
  const [voiceSetupOpen, setVoiceSetupOpen] = useState(false)
  // Shown at sign-out when synced testimonies have changes the server doesn't have yet.
  const [unsyncedPromptOpen, setUnsyncedPromptOpen] = useState(false)
  const [unsyncedCount, setUnsyncedCount] = useState(0)
  const speechVoice = useSpeechVoice()
  // Read when the user picks an option, so it can't be stale by then.
  const signOutKind = useRef<SignOutKind>('device')
  const { db } = useTestimonyDb()
  const showAppToast = useAppToast()
  const isOnline = useIsOnline()

  const signedIn = isReady && user !== null && !isAnonymous
  const showSignedIn = signedIn || leaving !== undefined
  const version = Constants.expoConfig?.version ?? 'Unknown'
  const isBusy = pending !== undefined
  const avatar = useAvatar(signedIn ? (user?.id ?? null) : null)
  const { enabled: autoPlayResults, setEnabled: setAutoPlayResults } =
    useAutoPlaySetting(signedIn ? (user?.id ?? null) : null)
  const { enabled: keepScreenAwake, setEnabled: setKeepScreenAwake } =
    useKeepScreenAwake()
  // Set only while leaving; otherwise the live avatar is shown.
  const shownAvatar =
    leaving !== undefined && leavingAvatar ? leavingAvatar : avatar
  const userId = user?.id ?? null
  // The name loaded from the server for one user. It is only used while it matches the current user.
  const [loadedName, setLoadedName] = useState<{
    userId: string
    name: string | null
  }>()
  // The name as it was when leaving started, for the same reason as leavingAvatar.
  const [leavingName, setLeavingName] = useState<{ name: string | null }>()
  // undefined until a name is known from the cache or the server; null when no name is set.
  const liveName =
    userId === null
      ? undefined
      : loadedName?.userId === userId
        ? loadedName.name
        : getCachedFullName(userId)
  const savedName =
    leaving !== undefined && leavingName !== undefined
      ? leavingName.name
      : liveName

  useEffect(() => {
    if (!signedIn || userId === null) {
      return
    }

    let active = true
    const loadName = () => {
      fetchFullName(userId)
        .then(name => {
          if (active) {
            setLoadedName({ userId, name })
          }
        })
        .catch(() => {
          // Keeps the last value shown. The next save or screen visit loads it again.
        })
    }
    loadName()
    // The change-name screen saves through saveFullName, which notifies this subscriber on success.
    const unsubscribe = subscribeToFullNameChanges(loadName)

    return () => {
      active = false
      unsubscribe()
    }
  }, [signedIn, userId])

  // Keeps the signed-in view on screen while sign-out or delete runs, with the avatar frozen.
  function beginLeaving(email: string) {
    setLeavingAvatar(avatar)
    setLeavingName({ name: savedName ?? null })
    setLeaving({ email })
  }

  // Opens the cropper with the chosen photo. Cancelling a picker does nothing.
  async function openCropper(pick: () => Promise<PickedPhoto | null>) {
    if (isBusy) {
      return
    }
    try {
      const photo = await pick()
      if (photo !== null) {
        router.push({ pathname: '/avatar-crop', params: { uri: photo.uri } })
      }
    } catch {
      showAppToast(
        "We couldn't open the camera or photo library. Try again.",
        'danger',
      )
    }
  }

  async function handleRemovePhoto() {
    if (isBusy || !signedIn || !user) {
      return
    }
    setPending('removePhoto')
    try {
      await removeAvatar(user.id)
      showAppToast('Profile photo removed.', 'neutral')
    } catch {
      showAppToast(
        "We couldn't remove your photo. Check your connection and try again.",
        'danger',
      )
    } finally {
      setPending(undefined)
    }
  }

  // The monthly reminder is per device, so the saved value is this device's. Turning it on asks for notification permission.
  const [remindersOn, setRemindersOn] = useState(() =>
    getAnniversaryNotificationsEnabled(),
  )

  // If notifications were turned off in phone settings, the switch shows off rather than on with nothing firing.
  useEffect(() => {
    reconcileAnniversaryNotifications()
      .then(setRemindersOn)
      .catch(() => undefined)
  }, [])

  // The daily reading reminder is also per device. It fires only while a reading plan is active.
  const [readingOn, setReadingOn] = useState(() => getReadingReminderEnabled())
  const [readingMinutes, setReadingMinutes] = useState(() =>
    getReadingReminderMinutes(),
  )
  // Android opens the time picker as a dialog, so it's mounted only while open. Keeping it mounted leaves its fields focused.
  const [timePickerOpen, setTimePickerOpen] = useState(false)

  useEffect(() => {
    reconcileReadingReminders()
      .then(setReadingOn)
      .catch(() => undefined)
  }, [])

  async function handleReadingChange(next: boolean) {
    if (!next) {
      setReadingOn(false)
      setTimePickerOpen(false)
      await disableReadingReminders()
      return
    }

    if (userId === null) {
      showAppToast('Your reading plan is still loading. Try again.', 'neutral')
      return
    }

    try {
      const db = await getReadingPlanDb()
      const on = await enableReadingReminders(db, userId)
      setReadingOn(on)

      if (!on) {
        showAppToast(
          'Notifications are off for ReflectYah. Turn them on in your phone settings to get reminders.',
          'neutral',
        )
      }
    } catch {
      showAppToast("We couldn't turn on reminders. Try again.", 'danger')
    }
  }

  async function handleReadingTimeChange(date: Date) {
    const minutes = date.getHours() * 60 + date.getMinutes()
    setReadingMinutes(minutes)

    if (userId === null) {
      return
    }

    try {
      const db = await getReadingPlanDb()
      await setReadingReminderTime(db, userId, minutes)
    } catch {
      showAppToast("We couldn't save the reminder time. Try again.", 'danger')
    }
  }

  async function handleRemindersChange(next: boolean) {
    if (!next) {
      setRemindersOn(false)
      await disableAnniversaryNotifications()
      return
    }

    if (userId === null || db === null) {
      showAppToast('Your testimonies are still loading. Try again.', 'neutral')
      return
    }

    try {
      const rows = await listAnniversaryRows(db, userId)
      const on = await enableAnniversaryNotifications(rows)
      setRemindersOn(on)

      if (!on) {
        showAppToast(
          'Notifications are off for ReflectYah. Turn them on in your phone settings to get reminders.',
          'neutral',
        )
      }
    } catch {
      showAppToast("We couldn't turn on reminders. Try again.", 'danger')
    }
  }

  async function handleAutoPlayChange(next: boolean) {
    try {
      await setAutoPlayResults(next)
    } catch {
      showAppToast(
        "We couldn't save that setting. Check your connection and try again.",
        'danger',
      )
    }
  }

  // Starts sign-out. If synced testimonies have changes the server doesn't have yet, asks what to do first.
  async function requestSignOut(kind: SignOutKind) {
    if (isBusy || userId === null) {
      return
    }
    // Web keeps no local copy of testimonies, so its database never opens and nothing can be unsynced.
    // Sign out straight away there. Native waits for its database before it checks.
    if (db === null && Platform.OS === 'web') {
      await performSignOut(kind)
      return
    }
    if (db === null) {
      showAppToast(
        'Your testimonies are still loading. Try again in a moment.',
        'danger',
      )
      return
    }
    setPending(kind === 'device' ? 'signOut' : 'signOutAll')

    let unsynced: string[]
    try {
      unsynced = await listUnsyncedTestimonyIds(db, userId)
    } catch {
      setPending(undefined)
      showAppToast("We couldn't check your testimonies. Try again.", 'danger')
      return
    }

    setPending(undefined)

    if (unsynced.length === 0) {
      await performSignOut(kind)
      return
    }

    signOutKind.current = kind
    setUnsyncedCount(unsynced.length)
    setUnsyncedPromptOpen(true)
  }

  // Runs the choice from the unsynced-testimonies sheet, then signs out.
  async function chooseUnsynced(choice: UnsyncedChoice) {
    if (userId === null || db === null) {
      return
    }
    const kind = signOutKind.current

    if (choice === 'delete') {
      try {
        await deleteUnsyncedTestimonies(db, {
          userId,
          now: new Date().toISOString(),
        })
      } catch {
        showAppToast(
          "We couldn't delete those testimonies. Try again.",
          'danger',
        )
        return
      }
      await performSignOut(kind)
      return
    }

    if (choice === 'keep') {
      await performSignOut(kind)
      return
    }

    // Sync now: send the changes first. If any are still waiting, stay signed in so nothing is left behind.
    setPending(kind === 'device' ? 'signOut' : 'signOutAll')
    try {
      await syncTestimonies(db, createSupabaseTestimonyRemote(userId), userId)
      const left = await listUnsyncedTestimonyIds(db, userId)
      if (left.length > 0) {
        showAppToast(
          "Some testimonies didn't sync, so you're still signed in. Check your connection and try again.",
          'danger',
        )
        return
      }
    } catch {
      showAppToast(
        "Your testimonies couldn't sync, so you're still signed in. Check your connection and try again.",
        'danger',
      )
      return
    } finally {
      setPending(undefined)
    }

    await performSignOut(kind)
  }

  async function performSignOut(kind: SignOutKind) {
    setPending(kind === 'device' ? 'signOut' : 'signOutAll')
    beginLeaving(user?.email ?? 'Your account')
    try {
      if (kind === 'device') {
        await signOut()
      } else {
        await signOutEverywhere()
      }
      // Reminders are for signed-in users only. Without this, a reminder scheduled for the account would still fire after sign-out.
      await disableAnniversaryNotifications().catch(() => undefined)
      await disableReadingReminders().catch(() => undefined)
      if (user) {
        forgetAvatar(user.id)
        forgetFullName(user.id)
        forgetAutoPlay(user.id)
        forgetRecentSearches(user.id)
        // The pinned verse and its history are for signed-in users only, so they go when the user signs out.
        forgetPinnedPassages(user.id)
      }
      showAppToast(
        kind === 'device'
          ? "You're signed out on this device."
          : 'You’re signed out on all devices.',
        'neutral',
      )
      // Back to the search landing screen, which works signed out (it uses an anonymous session).
      router.replace('/')
    } catch (error) {
      setLeaving(undefined)
      showAppToast(authErrorMessage(error), 'danger')
    } finally {
      setPending(undefined)
    }
  }

  async function handleDeleteAccount() {
    if (isBusy) {
      return
    }
    setPending('delete')
    beginLeaving(user?.email ?? 'Your account')
    try {
      await deleteAccount()
      if (user) {
        forgetAvatar(user.id)
        forgetFullName(user.id)
        forgetAutoPlay(user.id)
        forgetRecentSearches(user.id)
        forgetPinnedPassages(user.id)
      }
      // The server has deleted the testimonies, so the device copies go too. Their rows are keyed by
      // this user, so a failure here leaves nothing another account can see. The delete still counts.
      if (user && db) {
        try {
          await deleteAllLocalTestimonyData(db, user.id)
        } catch {
          // Ignored on purpose: see the comment above.
        }
      }
      showAppToast('Your account was deleted.', 'neutral')
      router.replace('/')
    } catch {
      setLeaving(undefined)
      showAppToast(
        "We couldn't delete your account. Check your connection and try again.",
        'danger',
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
          onPress: () => void requestSignOut('everywhere'),
        },
      ],
    )
  }

  function confirmRemovePhoto() {
    Alert.alert(
      'Remove your profile photo?',
      'Your photo will be removed from your profile. You can add a new one anytime.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove photo',
          style: 'destructive',
          onPress: () => void handleRemovePhoto(),
        },
      ],
    )
  }

  function confirmDeleteAccount() {
    Alert.alert(
      'Delete your account?',
      'Your account, its search history, and all your testimonies will be removed, on this device and on the server. This can’t be undone.',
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
        // Pads past the Android navigation bar, since this screen isn't inside the tab bar.
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 24 + insets.bottom },
        ]}
      >
        {/* Only for a signed-in user, never for anonymous or signed-out users. Stays up during sign-out, so the circle doesn't shift. */}
        {showSignedIn ? (
          <View style={styles.profileHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                shownAvatar.url !== null
                  ? 'Change profile photo'
                  : 'Add profile photo'
              }
              accessibilityHint="Opens options to take, choose, or remove your profile photo"
              disabled={isBusy || leaving !== undefined}
              onPress={() => setPhotoOptionsOpen(true)}
              style={({ pressed }) => [
                styles.avatarButton,
                {
                  borderColor:
                    shownAvatar.url !== null ? colors.accent : 'transparent',
                  opacity: pressed ? 0.6 : 1,
                },
              ]}
            >
              <AvatarImage
                avatar={shownAvatar}
                onError={avatar.refresh}
                size={AVATAR_SIZE}
                color={colors.textMuted}
              />
              <View
                style={[
                  styles.cameraBadge,
                  {
                    backgroundColor: colors.accent,
                    borderColor: colors.background,
                  },
                ]}
              >
                <FontAwesome6 name="camera" size={20} color={colors.onAccent} />
              </View>
            </Pressable>
            {savedName ? (
              <Text style={[styles.fullName, { color: colors.text }]}>
                {savedName}
              </Text>
            ) : null}
            <Text style={[styles.email, { color: colors.textMuted }]}>
              {leaving?.email ?? user?.email ?? 'Your account'}
            </Text>
          </View>
        ) : null}

        {showSignedIn ? (
          <>
            <SettingsGroup title="Signed in">
              <SettingsRow
                title="Full name"
                icon="user"
                disabled={isBusy}
                onPress={() =>
                  router.push({
                    pathname: '/change-name',
                    params: { name: savedName ?? '' },
                  })
                }
                accessibilityHint="Opens a screen to set your full name"
              />
              <SettingsRow
                title="Change email"
                icon="envelope"
                disabled={isBusy}
                onPress={() => router.push('/change-email')}
                accessibilityHint="Sends a code to a new address to confirm the change"
              />
              <SettingsRow
                title="Change password"
                icon="key"
                disabled={isBusy}
                onPress={() => router.push('/change-password')}
                accessibilityHint="Sets a new password for this account"
              />
            </SettingsGroup>

            <SettingsGroup
              title="Search"
              footer="Reads each search's commentary and passages aloud as soon as the results arrive."
            >
              <SettingsRow
                title="Recent searches"
                icon="clock-rotate-left"
                disabled={isBusy}
                onPress={() => router.push('/recent-searches')}
                accessibilityHint="Shows searches you ran on this device"
              />
              <SettingsSwitchRow
                title="Read results aloud"
                icon="volume-high"
                value={autoPlayResults}
                disabled={isBusy || !isOnline}
                onValueChange={next => void handleAutoPlayChange(next)}
                accessibilityHint="Starts reading each search result aloud when it arrives"
              />
              <SettingsRow
                title="Read-aloud voice"
                icon="volume-low"
                value={speechVoice.voiceName ?? undefined}
                onPress={() => router.push('/read-aloud-voice')}
                accessibilityHint="Choose the voice that reads search results aloud"
              />
              <SettingsRow
                title="Get more natural voices"
                icon="download"
                onPress={() => setVoiceSetupOpen(true)}
                accessibilityHint="Shows how to download a more natural read-aloud voice on this phone"
              />
            </SettingsGroup>

            <SettingsGroup
              title="Pinned verses"
              footer="The verse you pin is shown on the Search tab until midnight. Your list keeps your last 15 pinned verses on this device."
            >
              <SettingsRow
                title="Pinned history"
                icon="thumbtack"
                disabled={isBusy}
                onPress={() => router.push('/pinned-history')}
                accessibilityHint="Shows verses you pinned on this device"
              />
            </SettingsGroup>

            {Platform.OS === 'web' ? null : (
              <SettingsGroup
                title="Reading plan"
                footer="The daily reminder comes each evening while a plan is active, and stays quiet on days you've already read. Keep screen on stops the display sleeping while you're on the reading day. Set on this device only."
              >
                <SettingsRow
                  title="Reading plan"
                  icon="book-bible"
                  disabled={isBusy}
                  onPress={() => router.push('/reading-plan')}
                  accessibilityHint="Opens the 1 year reading plan"
                />
                <SettingsSwitchRow
                  title="Daily reading reminder"
                  icon="bell"
                  value={readingOn}
                  disabled={isBusy}
                  onValueChange={next => void handleReadingChange(next)}
                  accessibilityHint="Sends a reminder each evening that today's reading is ready"
                />
                {readingOn && Platform.OS === 'android' ? (
                  <SettingsRow
                    title="Reminder time"
                    icon="clock"
                    value={formatReminderTime(readingMinutes)}
                    disabled={isBusy}
                    onPress={() => setTimePickerOpen(open => !open)}
                    accessibilityHint="Opens the time picker for the daily reading reminder"
                  />
                ) : null}
                {readingOn && Platform.OS === 'ios' ? (
                  // iOS shows the time picker in the row itself, as its compact control, so the time is the picker.
                  <View style={styles.readingTime}>
                    <FixedWidthIcon
                      name="clock"
                      size={20}
                      color={colors.text}
                    />
                    <Text
                      style={[styles.readingTimeLabel, { color: colors.text }]}
                    >
                      Reminder time
                    </Text>
                    <DateTimePicker
                      mode="time"
                      value={minutesToDate(readingMinutes)}
                      presentation="inline"
                      display="compact"
                      onValueChange={(_event, date) =>
                        void handleReadingTimeChange(date)
                      }
                    />
                  </View>
                ) : null}
                <SettingsSwitchRow
                  title="Keep screen on"
                  icon="mobile-screen"
                  value={keepScreenAwake}
                  disabled={isBusy}
                  onValueChange={next => setKeepScreenAwake(next)}
                  accessibilityHint="Stops the screen from going to sleep while you're on the reading day. Uses more battery."
                />
              </SettingsGroup>
            )}

            {Platform.OS === 'android' && timePickerOpen ? (
              <DateTimePicker
                mode="time"
                presentation="dialog"
                display="spinner"
                value={minutesToDate(readingMinutes)}
                onValueChange={(_event, date) => {
                  setTimePickerOpen(false)
                  void handleReadingTimeChange(date)
                }}
                onDismiss={() => setTimePickerOpen(false)}
              />
            ) : null}

            {Platform.OS === 'web' ? null : (
              <SettingsGroup
                title="Anniversary reminders"
                footer="Sends an anniversary reminder on the 1st when you have testimonies from that month in past years. Set on this device only."
              >
                <SettingsSwitchRow
                  title="This month, past years"
                  icon="bell"
                  value={remindersOn}
                  disabled={isBusy}
                  onValueChange={next => void handleRemindersChange(next)}
                  accessibilityHint="Sends a notification on the 1st of each month when you have testimonies from that month in past years"
                />
              </SettingsGroup>
            )}
          </>
        ) : (
          <SettingsGroup
            title="Account"
            footer="Searching works without an account."
          >
            <SettingsRow
              title="Sign in"
              icon="right-to-bracket"
              onPress={() => router.push('/sign-in')}
            />
            <SettingsRow
              title="Create account"
              icon="user-plus"
              onPress={() => router.push('/sign-up')}
            />
          </SettingsGroup>
        )}

        {showSignedIn ? (
          <SettingsGroup
            title="Sessions"
            footer={
              isOnline
                ? 'Sign out only affects this device. Sign out everywhere also signs you out on your other devices.'
                : 'Sign out only affects this device. Sign out everywhere needs an internet connection.'
            }
          >
            <SettingsRow
              title="Sign out"
              icon="right-from-bracket"
              busy={pending === 'signOut'}
              disabled={isBusy}
              onPress={() => void requestSignOut('device')}
              accessibilityHint="Signs you out on this device only"
            />
            <SettingsRow
              title="Sign out everywhere"
              icon="globe"
              busy={pending === 'signOutAll'}
              disabled={isBusy || !isOnline}
              onPress={confirmSignOutEverywhere}
              accessibilityHint={
                isOnline
                  ? 'Signs you out on every device after you confirm'
                  : 'Needs an internet connection'
              }
            />
          </SettingsGroup>
        ) : null}

        {showSignedIn ? (
          <SettingsGroup
            title="Danger zone"
            footer="Deleting removes your account and search history. This can’t be undone."
          >
            <SettingsRow
              title="Delete account"
              icon="trash-can"
              destructive
              busy={pending === 'delete'}
              disabled={isBusy}
              onPress={confirmDeleteAccount}
              accessibilityHint="Permanently deletes your account after you confirm"
            />
          </SettingsGroup>
        ) : null}

        <SettingsGroup title="About">
          {/* Placeholders until the pages and support address exist. */}
          {/* On web, the footer has these links. */}
          {Platform.OS === 'web' ? null : (
            <>
              <SettingsRow
                title="Privacy policy"
                icon="file-lines"
                value="Coming soon"
              />
              <SettingsRow
                title="Terms of use"
                icon="file-lines"
                value="Coming soon"
              />
              <SettingsRow
                title="Contact support"
                icon="comment-dots"
                value="Coming soon"
              />
            </>
          )}
          <SettingsRow title="Version" icon="circle-info" value={version} />
        </SettingsGroup>

        {__DEV__ ? (
          <SettingsGroup title="Development">
            <SettingsRow
              title="Browse app files"
              icon="folder-open"
              onPress={() => router.push('/dev-files')}
              accessibilityHint="Opens a read-only browser of the app's files"
            />
          </SettingsGroup>
        ) : null}
        {Platform.OS === 'web' ? <WebSiteFooter variant="compact" /> : null}
      </ScrollView>
      <VoiceSetupSheet
        visible={voiceSetupOpen}
        onClose={() => setVoiceSetupOpen(false)}
        onRecheck={speechVoice.refreshVoices}
        // "Not now" only closes this sheet. The search player's hint keeps its own setting.
        onNotNow={() => {}}
      />
      <AvatarOptionsSheet
        visible={photoOptionsOpen}
        hasPhoto={avatar.url !== null}
        onClose={() => setPhotoOptionsOpen(false)}
        onTakePhoto={() => void openCropper(takeAvatarPhoto)}
        onChoosePhoto={() => void openCropper(chooseAvatarPhoto)}
        onRemovePhoto={confirmRemovePhoto}
      />
      <SignOutSheet
        visible={unsyncedPromptOpen}
        count={unsyncedCount}
        onClose={() => setUnsyncedPromptOpen(false)}
        onChoose={choice => void chooseUnsynced(choice)}
      />
    </>
  )
}

const styles = StyleSheet.create({
  // Matches the settings rows: same padding and minimum height, so the iOS time row lines up with its neighbours.
  readingTime: {
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  readingTimeLabel: {
    flex: 1,
    fontFamily: fontFamily.body,
    fontSize: 16,
  },
  screen: {
    flex: 1,
  },
  content: {
    padding: 24,
    gap: 28,
    ...authContentWidth,
    // Wider than the auth forms, to match the search page column on web.
    maxWidth: 720,
  },
  profileHeader: {
    alignItems: 'center',
    gap: 12,
  },
  // The whole circle is the tap target, far above the 48 dp minimum.
  avatarButton: {
    width: AVATAR_SIZE + 8,
    height: AVATAR_SIZE + 8,
    borderRadius: (AVATAR_SIZE + 8) / 2,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Larger than the email so the name reads as the main identity under the photo.
  fullName: {
    fontFamily: fontFamily.title,
    fontSize: 24,
    textAlign: 'center',
  },
  email: {
    fontFamily: fontFamily.body,
    fontSize: 16,
    textAlign: 'center',
  },
})
