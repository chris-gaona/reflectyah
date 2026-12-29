import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet'
import { FontAwesome6 } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Platform, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useReduceMotion } from '../hooks/use-reduce-motion'
import { circleTints } from '../theme/colors'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

import { AuthButton, AuthLink } from './auth-form'

// Why the user is being asked to create an account. Each reason has its own icon and copy.
export type SignUpReason = 'pin' | 'searches'

const COPY: Record<
  SignUpReason,
  { icon: 'thumbtack' | 'magnifying-glass'; title: string; body: string }
> = {
  pin: {
    icon: 'thumbtack',
    title: 'Pin verses to reflect on',
    body: 'Create an account to pin a verse to your search screen and reflect on it there. You also get 20 searches a day instead of 5.',
  },
  searches: {
    icon: 'magnifying-glass',
    title: 'Get more searches',
    body: 'Accounts get 20 searches a day instead of 5. You can also keep your testimonies and pin verses to reflect on.',
  },
}

// Set while SignUpSheet is mounted. Does nothing until then.
let presentSignUp: ((reason: SignUpReason) => void) | null = null

// Explains the benefits of an account, then sends the user to sign-up. Web has no bottom sheet,
// so it goes straight to the sign-up screen.
export function openSignUpSheet(reason: SignUpReason): void {
  if (Platform.OS === 'web') {
    router.push('/sign-up')
    return
  }
  presentSignUp?.(reason)
}

// Mount once in the root layout, inside a BottomSheetModalProvider, next to AccountSheet.
export function SignUpSheet() {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const reduceMotion = useReduceMotion()
  const sheetRef = useRef<BottomSheetModal>(null)
  const [reason, setReason] = useState<SignUpReason>('searches')

  useEffect(() => {
    presentSignUp = (next: SignUpReason) => {
      setReason(next)
      sheetRef.current?.present()
    }
    return () => {
      presentSignUp = null
    }
  }, [])

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        opacity={0.4}
        pressBehavior="close"
        accessibilityLabel="Close account explanation"
      />
    ),
    [],
  )

  const copy = COPY[reason]
  const tints = circleTints.light

  function createAccount() {
    sheetRef.current?.dismiss()
    router.push('/sign-up')
  }

  return (
    <BottomSheetModal
      ref={sheetRef}
      enableDynamicSizing
      enablePanDownToClose
      backdropComponent={renderBackdrop}
      backgroundStyle={{ backgroundColor: colors.background }}
      animationConfigs={reduceMotion ? { duration: 0 } : undefined}
    >
      <BottomSheetView
        style={[styles.sheet, { paddingBottom: insets.bottom + 24 }]}
      >
        <View
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.art}
        >
          <View
            style={[
              styles.ring,
              {
                width: 112,
                height: 112,
                borderRadius: 56,
                backgroundColor: tints[0].color,
                opacity: tints[0].opacity,
              },
            ]}
          />
          <View
            style={[
              styles.ring,
              {
                width: 80,
                height: 80,
                borderRadius: 40,
                backgroundColor: tints[1].color,
                opacity: tints[1].opacity,
              },
            ]}
          />
          <View style={[styles.core, { backgroundColor: colors.accent }]}>
            <FontAwesome6 name={copy.icon} size={22} color={colors.onAccent} />
          </View>
        </View>
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: colors.text }]}
        >
          {copy.title}
        </Text>
        <Text style={[styles.body, { color: colors.textMuted }]}>
          {copy.body}
        </Text>
        <View style={styles.actions}>
          <AuthButton
            label="Create account"
            onPress={createAccount}
            accessibilityHint="Opens the sign-up screen"
          />
          <AuthLink
            label="Not now"
            onPress={() => sheetRef.current?.dismiss()}
            accessibilityHint="Closes this explanation"
          />
        </View>
      </BottomSheetView>
    </BottomSheetModal>
  )
}

const styles = StyleSheet.create({
  sheet: {
    paddingHorizontal: 20,
    paddingTop: 8,
    gap: 14,
  },
  art: {
    height: 120,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
  },
  core: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: fontFamily.title,
    fontSize: 22,
    lineHeight: 28,
    textAlign: 'center',
  },
  body: {
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 23,
    textAlign: 'center',
  },
  actions: {
    gap: 4,
    marginTop: 4,
  },
})
