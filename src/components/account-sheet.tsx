import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet'
import { FontAwesome6 } from '@expo/vector-icons'
import { router } from 'expo-router'
import { createRef, useCallback, useEffect, useRef, useState } from 'react'
import { Modal, Platform, Pressable, StyleSheet, Text } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'
import { AuthButton } from './auth-form'

type SheetRoute = '/sign-in' | '/sign-up'

// The one native account sheet. AccountBottomSheet sets it while it is mounted.
const accountSheetRef = createRef<BottomSheetModal>()

// The web card sets this while it is mounted. Web doesn't use a bottom sheet.
let showWebAccountCard: (() => void) | null = null

// Shows the account options from anywhere. Does nothing until AccountSheet is mounted.
export function openAccountSheet(): void {
  if (Platform.OS === 'web') {
    showWebAccountCard?.()
    return
  }

  accountSheetRef.current?.present()
}

// Sign-in options for people who aren't signed in. Mount once in the root layout,
// inside a BottomSheetModalProvider. Native shows a bottom sheet. Web shows a centered
// card, because a full-width sheet looks stretched on a wide window.
export function AccountSheet() {
  return Platform.OS === 'web' ? <AccountCard /> : <AccountBottomSheet />
}

type AccountOptionsProps = {
  onSignIn: () => void
  onCreateAccount: () => void
}

// The text and buttons shared by the native sheet and the web card.
function AccountOptions({ onSignIn, onCreateAccount }: AccountOptionsProps) {
  const colors = useThemeColors()

  return (
    <>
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
      <AuthButton label="Sign in" onPress={onSignIn} />
      <AuthButton
        label="Create account"
        variant="secondary"
        onPress={onCreateAccount}
      />
    </>
  )
}

// Native. Sign-in and sign-up open after the sheet has finished closing, so the two don't overlap.
function AccountBottomSheet() {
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
        style={[styles.content, { paddingBottom: insets.bottom + 24 }]}
      >
        <AccountOptions
          onSignIn={() => goTo('/sign-in')}
          onCreateAccount={() => goTo('/sign-up')}
        />
      </BottomSheetView>
    </BottomSheetModal>
  )
}

// Does nothing. Gives the card a press handler so taps on it don't reach the backdrop.
const keepOpen = () => undefined

// Web. A centered card over a dimmed backdrop. Tapping the backdrop or "Not now" closes it.
function AccountCard() {
  const colors = useThemeColors()
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    showWebAccountCard = () => setVisible(true)

    return () => {
      showWebAccountCard = null
    }
  }, [])

  const close = useCallback(() => setVisible(false), [])

  // Closes the card first, then opens the route, so the card doesn't stay over the next screen.
  const goTo = useCallback((route: SheetRoute) => {
    setVisible(false)
    router.push(route)
  }, [])

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={close}
    >
      {/* Not a button itself, because the card's buttons sit inside it. "Not now" is the labelled close control. */}
      <Pressable accessible={false} onPress={close} style={styles.webBackdrop}>
        {/* A tap on the card lands here, not on the backdrop, so the card stays open. */}
        <Pressable
          onPress={keepOpen}
          style={[
            styles.webCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={close}
            style={styles.webX}
          >
            <FontAwesome6
              name="xmark"
              size={20}
              color={colors.textMuted}
              importantForAccessibility="no"
              accessibilityElementsHidden
            />
          </Pressable>
          <AccountOptions
            onSignIn={() => goTo('/sign-in')}
            onCreateAccount={() => goTo('/sign-up')}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Not now"
            onPress={close}
            style={styles.webClose}
          >
            <Text style={[styles.webCloseText, { color: colors.textMuted }]}>
              Not now
            </Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  )
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 24,
    paddingTop: 8,
    gap: 16,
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
  webBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  webCard: {
    width: '100%',
    maxWidth: 420,
    borderWidth: 1,
    borderRadius: 20,
    padding: 24,
    gap: 16,
  },
  // Top-right corner. 44 pt square, so it's easy to hit.
  webX: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  // 44 pt tall, so the dismiss target is easy to hit.
  webClose: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  webCloseText: {
    fontFamily: fontFamily.body,
    fontSize: 15,
  },
})
