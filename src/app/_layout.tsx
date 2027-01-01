import * as Sentry from '@sentry/react-native'
import { useFonts } from 'expo-font'
import { Stack } from 'expo-router'
import * as ScreenOrientation from 'expo-screen-orientation'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { Platform, useColorScheme } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardProvider } from 'react-native-keyboard-controller'
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet'

import { AccountSheet } from '../components/account-sheet'
import { SignUpSheet } from '../components/sign-up-sheet'
import { AppToastProvider } from '../components/app-toast-provider'
import { DoneButton } from '../components/done-button'
import { TestimonyCancelButton } from '../components/testimony-form'
import { WebPageBar } from '../components/web-page-bar'
import { returnToTestimonies } from '../lib/navigation'
import { showNotificationsWhileOpen } from '../lib/notification-behavior'
import { useAnniversaryNotificationTap } from '../hooks/use-anniversary-notification-tap'
import { useAnniversaryReminderSync } from '../hooks/use-anniversary-reminder-sync'
import { useReadingPlanSync } from '../hooks/use-reading-plan-sync'
import { useReadingReminderTap } from '../hooks/use-reading-reminder-tap'
import { useSupabaseAutoRefresh } from '../hooks/use-supabase-auto-refresh'
import { useTestimonySync } from '../hooks/use-testimony-sync'
import '../lib/sentry'
import { darkColors, lightColors } from '../theme/colors'
import { appFonts, fontFamily } from '../theme/typography'

showNotificationsWhileOpen()

function RootLayout() {
  useSupabaseAutoRefresh()
  useTestimonySync()
  useAnniversaryReminderSync()
  useAnniversaryNotificationTap()
  useReadingPlanSync()
  useReadingReminderTap()

  // Portrait everywhere by default. Camera and video screens unlock landscape themselves and call unlockAsync on exit.
  useEffect(() => {
    ScreenOrientation.lockAsync(
      ScreenOrientation.OrientationLock.PORTRAIT_UP,
    ).catch(() => {})
  }, [])

  const [fontsLoaded, fontError] = useFonts(appFonts)
  const isDark = useColorScheme() === 'dark'

  if (!fontsLoaded && !fontError) {
    return null
  }

  // Both modes set an explicit opaque header background. Without it, light mode uses the native default, which is translucent on iOS and changes the content inset.
  const headerOptions = isDark
    ? {
        headerStyle: { backgroundColor: darkColors.surface },
        headerTintColor: darkColors.text,
        headerUserInterfaceStyle: 'dark' as const,
        headerTitleStyle: {
          fontFamily: fontFamily.title,
          color: darkColors.text,
        },
      }
    : {
        headerStyle: { backgroundColor: lightColors.surface },
        headerTintColor: lightColors.text,
        headerUserInterfaceStyle: 'light' as const,
        headerTitleStyle: { fontFamily: fontFamily.title },
      }

  // Web swaps the stack header on the auth and account screens for the slim WebPageBar. Native is unchanged.
  const webPageHeader =
    Platform.OS === 'web'
      ? {
          header: ({ options }: { options: { title?: string } }) => (
            <WebPageBar title={options.title} />
          ),
        }
      : {}

  // iOS only: the auth screens keep a Done button top left, since they can open with no screen to go back to. Android uses the standard back control.
  const iosDoneHeader =
    Platform.OS === 'ios' ? { headerLeft: () => <DoneButton /> } : {}

  // The testimony page has its own title, so the bar gets no title here. It links back to the list.
  const webTestimonyHeader =
    Platform.OS === 'web'
      ? {
          header: () => (
            <WebPageBar
              backLabel="Back to Testimonies"
              onBackPress={returnToTestimonies}
            />
          ),
        }
      : {}

  // Gesture Handler needs a root view. The avatar cropper uses it for pan and pinch.
  // Light icons on the dark surface, dark icons otherwise. Android draws the status bar edge-to-edge and has no default that follows the app theme.
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <KeyboardProvider>
        <AppToastProvider>
          <BottomSheetModalProvider>
            <Stack screenOptions={headerOptions}>
              {/* Tabs draw their own landing screen, so the root header stays hidden there. */}
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen
                name="sign-in"
                options={{
                  presentation: 'modal',
                  title: 'Sign in',
                  ...iosDoneHeader,
                  ...webPageHeader,
                }}
              />
              <Stack.Screen
                name="sign-in-code"
                options={{
                  presentation: 'modal',
                  title: 'Sign in with a code',
                  ...iosDoneHeader,
                  ...webPageHeader,
                }}
              />
              <Stack.Screen
                name="sign-up"
                options={{
                  presentation: 'modal',
                  title: 'Create account',
                  ...iosDoneHeader,
                  ...webPageHeader,
                }}
              />
              <Stack.Screen
                name="forgot-password"
                options={{
                  presentation: 'modal',
                  title: 'Reset password',
                  ...iosDoneHeader,
                  ...webPageHeader,
                }}
              />
              {/* Pushed from the tabs, so iOS would otherwise label the back button "(tabs)". */}
              <Stack.Screen
                name="account"
                options={{
                  title: 'Account',
                  headerBackTitle: 'Back',
                  ...webPageHeader,
                }}
              />
              <Stack.Screen
                name="read-aloud-voice"
                options={{
                  title: 'Read-aloud voice',
                  headerBackTitle: 'Back',
                  ...webPageHeader,
                }}
              />
              <Stack.Screen
                name="reading-plan"
                options={{
                  title: 'Reading plan',
                  headerBackTitle: 'Back',
                  ...webPageHeader,
                }}
              />
              <Stack.Screen
                name="reading-day"
                options={{
                  // Blank, so the header has room for "Mark as read". The day's reference is the heading on the page.
                  title: '',
                  headerBackTitle: 'Back',
                  ...webPageHeader,
                }}
              />
              <Stack.Screen
                name="recent-searches"
                options={{
                  title: 'Recent searches',
                  headerBackTitle: 'Back',
                  ...webPageHeader,
                }}
              />
              <Stack.Screen
                name="pinned-history"
                options={{
                  title: 'Pinned verses',
                  headerBackTitle: 'Back',
                  ...webPageHeader,
                }}
              />
              <Stack.Screen
                name="change-email"
                options={{
                  title: 'Change email',
                  headerBackTitle: 'Back',
                  ...webPageHeader,
                }}
              />
              <Stack.Screen
                name="change-password"
                options={{
                  title: 'Change password',
                  headerBackTitle: 'Back',
                  ...webPageHeader,
                }}
              />
              <Stack.Screen
                name="change-name"
                options={{
                  title: 'Full name',
                  headerBackTitle: 'Back',
                  ...webPageHeader,
                }}
              />
              <Stack.Screen
                name="avatar-crop"
                options={{ title: 'Profile photo', headerBackTitle: 'Back' }}
              />
              {/* Placeholder pages linked from the web footer. */}
              <Stack.Screen
                name="privacy"
                options={{
                  title: 'Privacy',
                  headerBackTitle: 'Back',
                  ...webPageHeader,
                }}
              />
              <Stack.Screen
                name="terms"
                options={{
                  title: 'Terms',
                  headerBackTitle: 'Back',
                  ...webPageHeader,
                }}
              />
              <Stack.Screen
                name="support"
                options={{
                  title: 'Support',
                  headerBackTitle: 'Back',
                  ...webPageHeader,
                }}
              />
              {/* Full screen, with its own close control. Ends the session from any point. */}
              <Stack.Screen
                name="meditation"
                options={{
                  presentation: 'fullScreenModal',
                  headerShown: false,
                }}
              />
              {/* A small overlay over the pinned verse. Asks how long the session is, then starts it. */}
              <Stack.Screen
                name="meditate-start"
                options={{
                  presentation: 'transparentModal',
                  headerShown: false,
                  animation: 'fade',
                }}
              />
              {/* Full screen so long testimonies have room to write. Cancel goes through the discard prompt. */}
              <Stack.Screen
                name="testimony-form"
                options={{
                  presentation: 'fullScreenModal',
                  headerLeft: () => <TestimonyCancelButton />,
                }}
              />
              <Stack.Screen
                name="testimony/[id]"
                options={{
                  title: 'Testimony',
                  headerBackTitle: 'Back',
                  ...webTestimonyHeader,
                }}
              />
              {__DEV__ ? (
                <Stack.Screen
                  name="dev-files"
                  options={{ title: 'App files', headerBackTitle: 'Back' }}
                />
              ) : null}
            </Stack>
            <AccountSheet />
            <SignUpSheet />
          </BottomSheetModalProvider>
        </AppToastProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  )
}

export default Sentry.wrap(RootLayout)
