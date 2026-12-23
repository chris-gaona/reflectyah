import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetModalProvider,
  BottomSheetView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet'
import { useCallback, useEffect, useRef } from 'react'
import { StyleSheet, Text } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useReduceMotion } from '../hooks/use-reduce-motion'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

import { SettingsGroup, SettingsRow } from './settings-group'

export type UnsyncedChoice = 'sync' | 'keep' | 'delete'

type SignOutSheetProps = {
  visible: boolean
  count: number
  onClose: () => void
  onChoose: (choice: UnsyncedChoice) => void
}

// Shown at sign-out when synced testimonies have changes the server doesn't have yet.
// A custom sheet holds all four options (including Cancel), which a native Android alert can't.
export function SignOutSheet({
  visible,
  count,
  onClose,
  onChoose,
}: SignOutSheetProps) {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const reduceMotion = useReduceMotion()
  const sheetRef = useRef<BottomSheetModal>(null)
  // The choice runs only after the sheet has finished closing, so a follow-up sheet or alert
  // doesn't start while this one is still animating away.
  const pendingChoice = useRef<UnsyncedChoice | null>(null)
  // Dismissing a sheet that was never presented leaves gorhom's modal stuck, so track presentation.
  const wasPresented = useRef(false)

  useEffect(() => {
    if (visible) {
      wasPresented.current = true
      sheetRef.current?.present()
    } else if (wasPresented.current) {
      wasPresented.current = false
      sheetRef.current?.dismiss()
    }
  }, [visible])

  // Runs for every close: a choice, Cancel, backdrop tap, swipe down, and Android back.
  function handleDismiss() {
    wasPresented.current = false
    onClose()
    const choice = pendingChoice.current
    pendingChoice.current = null

    if (choice !== null) {
      onChoose(choice)
    }
  }

  function choose(choice: UnsyncedChoice) {
    pendingChoice.current = choice
    sheetRef.current?.dismiss()
  }

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        opacity={0.4}
        pressBehavior="close"
        accessibilityLabel="Close unsynced testimonies options"
      />
    ),
    [],
  )

  const countText =
    count === 1
      ? '1 testimony on this device hasn’t been saved to your account yet.'
      : `${count} testimonies on this device haven’t been saved to your account yet.`

  return (
    <BottomSheetModalProvider>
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
            Unsynced testimonies
          </Text>
          <Text style={[styles.body, { color: colors.textMuted }]}>
            {countText} Choose what to do before you sign out.
          </Text>
          <SettingsGroup>
            <SettingsRow
              title="Sync now"
              icon="cloud-upload-outline"
              onPress={() => choose('sync')}
              accessibilityHint="Saves these testimonies to your account, then signs you out"
            />
            <SettingsRow
              title="Keep on this device"
              icon="phone-portrait-outline"
              onPress={() => choose('keep')}
              accessibilityHint="Signs you out. These testimonies stay on this device and sync the next time you sign in to this account"
            />
            <SettingsRow
              title="Delete"
              icon="trash-outline"
              destructive
              onPress={() => choose('delete')}
              accessibilityHint="Deletes these testimonies. Any copies already in your account are removed the next time you sign in"
            />
          </SettingsGroup>
          <SettingsGroup>
            <SettingsRow
              title="Cancel"
              icon="close-outline"
              onPress={() => sheetRef.current?.dismiss()}
            />
          </SettingsGroup>
        </BottomSheetView>
      </BottomSheetModal>
    </BottomSheetModalProvider>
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
})
