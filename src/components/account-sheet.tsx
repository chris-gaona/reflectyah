import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet'
import { router } from 'expo-router'
import { createRef, useCallback, useRef } from 'react'
import { Platform, StyleSheet, Text } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'
import { AuthButton } from './auth-form'

type SheetRoute = '/sign-in' | '/sign-up'

// The one account sheet. AccountSheet sets it while it is mounted.
const accountSheetRef = createRef<BottomSheetModal>()

// Shows the account sheet from anywhere. Does nothing until AccountSheet is mounted.
export function openAccountSheet(): void {
  accountSheetRef.current?.present()
}

// Sign-in options for people who aren't signed in. Mount once in the root layout,
// inside a BottomSheetModalProvider. Sign-in and sign-up open after the sheet has
// finished closing, so the two don't overlap.
export function AccountSheet() {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const pendingRouteRef = useRef<SheetRoute | null>(null)

  const goTo = useCallback((route: SheetRoute) => {
    pendingRouteRef.current = route
    accountSheetRef.current?.dismiss()
  }, [])

  // Runs for every close: a button, a backdrop tap, a swipe down, and Android back.
  const handleDismiss = useCallback(() => {
    const route = pendingRouteRef.current
    pendingRouteRef.current = null

    if (route !== null) {
      router.push(route)
    }
  }, [])

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        opacity={0.5}
        pressBehavior="close"
        accessibilityLabel="Close account options"
      />
    ),
    [],
  )

  return (
    <BottomSheetModal
      ref={accountSheetRef}
      enableDynamicSizing
      enablePanDownToClose
      onDismiss={handleDismiss}
      backdropComponent={renderBackdrop}
      backgroundStyle={{ backgroundColor: colors.surface }}
      handleIndicatorStyle={{ backgroundColor: colors.border }}
    >
      <BottomSheetView
        style={[
          styles.content,
          Platform.OS === 'web' ? styles.webContent : null,
          { paddingBottom: insets.bottom + 24 },
        ]}
      >
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: colors.text }]}
        >
          Account
        </Text>
        <Text style={[styles.body, { color: colors.textMuted }]}>
          Searching works without an account. Sign in or create one to add
          testimonies.
        </Text>
        <AuthButton label="Sign in" onPress={() => goTo('/sign-in')} />
        <AuthButton
          label="Create account"
          variant="secondary"
          onPress={() => goTo('/sign-up')}
        />
      </BottomSheetView>
    </BottomSheetModal>
  )
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 24,
    paddingTop: 8,
    gap: 16,
  },
  // Web windows are much wider than a phone. Keep the content to a comfortable reading and button width.
  webContent: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  title: {
    fontFamily: fontFamily.title,
    fontSize: 22,
  },
  body: {
    fontFamily: fontFamily.body,
    fontSize: 15,
    lineHeight: 21,
  },
})
