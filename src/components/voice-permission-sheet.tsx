import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet'
import { FontAwesome6 } from '@expo/vector-icons'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Linking, StyleSheet, Text, View, useColorScheme } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useReduceMotion } from '../hooks/use-reduce-motion'
import { circleTints } from '../theme/colors'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

import { AuthButton, AuthLink } from './auth-form'
import type { VoicePermissionPrompt } from '../hooks/use-voice-search'

type VoicePermissionSheetProps = {
  // Shown while the explainer is needed. Null hides it.
  mode: VoicePermissionPrompt
  onAllow: () => void
  onClose: () => void
}

const COPY = {
  ask: {
    title: 'Search with your voice',
    body: 'Allow the microphone and speech recognition, then speak your question. Listening starts when you tap the microphone and stops after a short pause. Your speech is turned into text by your phone’s speech service.',
    primary: 'Continue',
    primaryHint: 'Asks for microphone and speech recognition access',
  },
  settings: {
    title: 'Turn on voice search',
    body: 'Microphone or speech recognition access is off for ReflectYah. Turn it on in Settings to search by voice.',
    primary: 'Open Settings',
    primaryHint: 'Opens this app’s settings on this phone',
  },
} as const

// Explains why voice search needs the microphone before the OS asks for it.
// A custom sheet like the other sheets in the app, with a small illustration from the brand colours.
export function VoicePermissionSheet({
  mode,
  onAllow,
  onClose,
}: VoicePermissionSheetProps) {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const reduceMotion = useReduceMotion()
  const sheetRef = useRef<BottomSheetModal>(null)
  // Dismissing a sheet that was never presented leaves gorhom's modal stuck, so track presentation.
  const wasPresented = useRef(false)
  // Keeps the last explainer on screen while the sheet slides away, so the text doesn't swap mid-close.
  const [shownMode, setShownMode] = useState<'ask' | 'settings'>('ask')
  if (mode !== null && mode !== shownMode) {
    setShownMode(mode)
  }

  useEffect(() => {
    if (mode !== null) {
      wasPresented.current = true
      sheetRef.current?.present()
    } else if (wasPresented.current) {
      wasPresented.current = false
      sheetRef.current?.dismiss()
    }
  }, [mode])

  // Runs for every close: the buttons, a backdrop tap, a swipe down, and Android back.
  function handleDismiss() {
    wasPresented.current = false
    onClose()
  }

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        opacity={0.4}
        pressBehavior="close"
        accessibilityLabel="Close voice search explanation"
      />
    ),
    [],
  )

  const copy = COPY[shownMode]

  function handlePrimary() {
    if (shownMode === 'ask') {
      onAllow()
      return
    }
    // Settings can't be changed from inside the app, so send the user there and close.
    Linking.openSettings().catch(() => {})
    onClose()
  }

  return (
    // No provider here: the root layout's BottomSheetModalProvider hosts it, above the tab bar.
    <BottomSheetModal
      ref={sheetRef}
      enableDynamicSizing
      enablePanDownToClose
      onDismiss={handleDismiss}
      backdropComponent={renderBackdrop}
      backgroundStyle={{ backgroundColor: colors.background }}
      // Reduce motion: the sheet appears and leaves without animating.
      animationConfigs={reduceMotion ? { duration: 0 } : undefined}
    >
      <BottomSheetView
        style={[styles.sheet, { paddingBottom: insets.bottom + 24 }]}
      >
        <VoiceArt />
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
            label={copy.primary}
            onPress={handlePrimary}
            accessibilityHint={copy.primaryHint}
          />
          <AuthLink
            label="Not now"
            onPress={onClose}
            accessibilityHint="Closes this explanation. The microphone button is still here."
          />
        </View>
      </BottomSheetView>
    </BottomSheetModal>
  )
}

// Decorative only, so it is hidden from screen readers. Rings use the same tints as the
// background circles, with the sun accent at the centre.
function VoiceArt() {
  const colors = useThemeColors()
  const isDark = useColorScheme() === 'dark'
  const tints = isDark ? circleTints.dark : circleTints.light

  return (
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
            width: 184,
            height: 184,
            borderRadius: 92,
            backgroundColor: tints[0].color,
            opacity: tints[0].opacity,
          },
        ]}
      />
      <View
        style={[
          styles.ring,
          {
            width: 138,
            height: 138,
            borderRadius: 69,
            backgroundColor: tints[1].color,
            opacity: tints[1].opacity,
          },
        ]}
      />
      <View
        style={[
          styles.ring,
          {
            width: 96,
            height: 96,
            borderRadius: 48,
            backgroundColor: tints[2].color,
            opacity: tints[2].opacity,
          },
        ]}
      />
      <View style={[styles.core, { backgroundColor: colors.accent }]}>
        <FontAwesome6 name="microphone" size={28} color={colors.onAccent} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  sheet: {
    paddingHorizontal: 20,
    paddingTop: 8,
    gap: 14,
  },
  art: {
    height: 184,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
  },
  core: {
    width: 64,
    height: 64,
    borderRadius: 32,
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
