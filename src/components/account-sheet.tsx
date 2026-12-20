import { useEffect } from 'react'
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, {
  FadeIn,
  FadeOut,
  SlideInDown,
  SlideOutDown,
  useReducedMotion,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'
import { AuthButton } from './auth-form'

const SCRIM_FADE_MS = 200
const SHEET_SLIDE_IN_MS = 250
const SHEET_SLIDE_OUT_MS = 200
const SHEET_RADIUS = 24

type AccountSheetProps = {
  onClose: () => void
  onSignIn: () => void
  onCreateAccount: () => void
}

// Sign-in options for people who aren't signed in, opened from the search header.
// The parent mounts this only while it is open, so the exit animation plays on unmount.
// Built in React Native rather than @expo/ui's BottomSheet: its native iOS sheet
// ignored the brand's padding and colours, and this one keeps the app's buttons.
export function AccountSheet({
  onClose,
  onSignIn,
  onCreateAccount,
}: AccountSheetProps) {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const reduceMotion = useReducedMotion()

  // Android back closes the sheet rather than the screen beneath it.
  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        onClose()
        return true
      },
    )
    return () => subscription.remove()
  }, [onClose])

  return (
    <View style={styles.root}>
      <Animated.View
        entering={reduceMotion ? undefined : FadeIn.duration(SCRIM_FADE_MS)}
        exiting={reduceMotion ? undefined : FadeOut.duration(SCRIM_FADE_MS)}
        style={[StyleSheet.absoluteFill, styles.scrim]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close account options"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        entering={
          reduceMotion ? undefined : SlideInDown.duration(SHEET_SLIDE_IN_MS)
        }
        exiting={
          reduceMotion ? undefined : SlideOutDown.duration(SHEET_SLIDE_OUT_MS)
        }
        style={[
          styles.sheet,
          {
            backgroundColor: colors.surface,
            paddingBottom: insets.bottom + 24,
          },
        ]}
      >
        <View
          importantForAccessibility="no"
          style={[styles.handle, { backgroundColor: colors.border }]}
        />
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: colors.text }]}
        >
          Account
        </Text>
        <Text style={[styles.body, { color: colors.textMuted }]}>
          Searching works without an account. Sign in or create one to sync your
          testimonies and prayer requests.
        </Text>
        <AuthButton label="Sign in" onPress={onSignIn} />
        <AuthButton
          label="Create account"
          variant="secondary"
          onPress={onCreateAccount}
        />
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
    elevation: 10,
  },
  scrim: {
    backgroundColor: 'rgba(15, 30, 51, 0.5)',
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 24,
    paddingTop: 12,
    gap: 16,
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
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
