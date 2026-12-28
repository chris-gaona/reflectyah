import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet'
import { ActivityAction, startActivityAsync } from 'expo-intent-launcher'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Platform, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useReduceMotion } from '../hooks/use-reduce-motion'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

import { SettingsGroup, SettingsRow } from './settings-group'

type VoiceSetupSheetProps = {
  visible: boolean
  onClose: () => void
  // Reads the voice list again. Resolves true when an Enhanced US English voice is now installed,
  // false when it isn't, and null when the list couldn't be read.
  onRecheck: () => Promise<boolean | null>
  // "Not now": the parent remembers the answer so the hint doesn't come back.
  onNotNow: () => void
}

// iOS can't open the speech settings from an app, so the steps are the only guide there.
// The pane is "Read & Speak" on iOS 26; older iOS calls it "Spoken Content". Confirm on a device.
const IOS_STEPS = [
  'Open Settings, then tap Accessibility.',
  'Tap Read & Speak, then Voices.',
  'Choose English, then download a voice marked Premium or Enhanced.',
  'Come back here and tap I’ve installed one.',
]

const ANDROID_STEPS = [
  'Tap Open voice settings below. If that screen doesn’t open, go to Settings, then Accessibility, then Text-to-speech output.',
  'Choose your preferred engine, usually Google, then tap its settings icon.',
  'Tap Install voice data, then download an English (United States) voice.',
  'Come back here and tap I’ve installed one.',
]

const OTHER_STEPS = [
  'Open your device’s settings and find text-to-speech or spoken content.',
  'Download a more natural English (United States) voice.',
  'Come back here and tap I’ve installed one.',
]

function stepsForPlatform(): string[] {
  if (Platform.OS === 'ios') {
    return IOS_STEPS
  }
  if (Platform.OS === 'android') {
    return ANDROID_STEPS
  }
  return OTHER_STEPS
}

// Explains how to download a better voice for read-aloud, and checks again once the user has.
// A custom sheet, like the other sheets in the app, so it matches the theme and text sizes.
export function VoiceSetupSheet({
  visible,
  onClose,
  onRecheck,
  onNotNow,
}: VoiceSetupSheetProps) {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const reduceMotion = useReduceMotion()
  const sheetRef = useRef<BottomSheetModal>(null)
  // Dismissing a sheet that was never presented leaves gorhom's modal stuck, so track presentation.
  const wasPresented = useRef(false)
  const [checking, setChecking] = useState(false)
  const [status, setStatus] = useState<string | null>(null)

  useEffect(() => {
    if (visible) {
      wasPresented.current = true
      sheetRef.current?.present()
    } else if (wasPresented.current) {
      wasPresented.current = false
      sheetRef.current?.dismiss()
    }
  }, [visible])

  // Runs for every close: the buttons, a backdrop tap, a swipe down, and Android back.
  function handleDismiss() {
    wasPresented.current = false
    setStatus(null)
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
        accessibilityLabel="Close voice setup"
      />
    ),
    [],
  )

  async function recheck() {
    setChecking(true)
    setStatus(null)
    const found = await onRecheck()
    setChecking(false)

    if (found === true) {
      // Read aloud now uses the better voice, so the sheet has done its job.
      sheetRef.current?.dismiss()
    } else if (found === false) {
      setStatus(
        'No better voice yet. Download one, then tap I’ve installed one again.',
      )
    } else {
      setStatus('Couldn’t check the voices on this phone. Try again.')
    }
  }

  async function openVoiceSettings() {
    try {
      await startActivityAsync(ActivityAction.TTS_SETTINGS)
    } catch {
      setStatus('Couldn’t open voice settings. Use the steps above.')
    }
  }

  function notNow() {
    onNotNow()
    sheetRef.current?.dismiss()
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
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: colors.text }]}
        >
          Get a more natural voice
        </Text>
        <Text style={[styles.body, { color: colors.textMuted }]}>
          Voices on this phone sound a bit robotic. You can download a more
          natural voice in a few steps.
        </Text>
        <View style={styles.steps}>
          {stepsForPlatform().map((step, index) => (
            <Text key={step} style={[styles.step, { color: colors.text }]}>
              {`${index + 1}. ${step}`}
            </Text>
          ))}
        </View>
        {Platform.OS === 'android' ? (
          <SettingsGroup>
            <SettingsRow
              title="Open voice settings"
              icon="gear"
              onPress={openVoiceSettings}
              accessibilityHint="Opens text-to-speech settings on this phone"
            />
          </SettingsGroup>
        ) : null}
        <SettingsGroup>
          <SettingsRow
            title="I’ve installed one"
            icon="circle-check"
            onPress={recheck}
            busy={checking}
            disabled={checking}
            accessibilityHint="Checks the voices on this phone again"
          />
          <SettingsRow
            title="Not now"
            icon="xmark"
            onPress={notNow}
            accessibilityHint="Hides this suggestion on this phone"
          />
        </SettingsGroup>
        {status ? (
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.status, { color: colors.textMuted }]}
          >
            {status}
          </Text>
        ) : null}
      </BottomSheetView>
    </BottomSheetModal>
  )
}

const styles = StyleSheet.create({
  sheet: {
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 12,
  },
  title: {
    fontFamily: fontFamily.title,
    fontSize: 20,
    lineHeight: 26,
    textAlign: 'center',
  },
  body: {
    fontFamily: fontFamily.body,
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
  },
  steps: {
    gap: 8,
  },
  step: {
    fontFamily: fontFamily.body,
    fontSize: 15,
    lineHeight: 21,
  },
  status: {
    fontFamily: fontFamily.body,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
})
