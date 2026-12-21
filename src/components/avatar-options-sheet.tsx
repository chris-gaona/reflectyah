import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetModalProvider,
  BottomSheetView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet'
import { AccessibilityInfo, StyleSheet, Text } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useCallback, useEffect, useRef, useState } from 'react'

import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

import { SettingsGroup, SettingsRow } from './settings-group'

type AvatarOptionsSheetProps = {
  visible: boolean
  hasPhoto: boolean
  onClose: () => void
  onTakePhoto: () => void
  onChoosePhoto: () => void
  onRemovePhoto: () => void
}

// A bottom sheet with the profile photo actions. A custom sheet holds all four options
// (including Cancel), which a native Android alert can't.
export function AvatarOptionsSheet({
  visible,
  hasPhoto,
  onClose,
  onTakePhoto,
  onChoosePhoto,
  onRemovePhoto,
}: AvatarOptionsSheetProps) {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const reduceMotion = useReduceMotion()
  const sheetRef = useRef<BottomSheetModal>(null)
  // The action picked in the sheet. It runs only once the sheet has finished closing,
  // because starting a system picker while the sheet is still animating away can fail on iOS.
  const pendingAction = useRef<(() => void) | null>(null)

  // Tracks whether the sheet has been presented. Dismissing a sheet that was never
  // presented leaves gorhom's modal stuck in a dismissing state, so it never opens.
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

  // Runs for every close: Cancel, backdrop tap, swipe down, and Android back.
  function handleDismiss() {
    // The modal has already closed itself, so the effect below must not dismiss it again.
    wasPresented.current = false
    onClose()
    const action = pendingAction.current
    pendingAction.current = null
    action?.()
  }

  function chooseAction(action: () => void) {
    pendingAction.current = action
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
        accessibilityLabel="Close profile photo options"
      />
    ),
    [],
  )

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
            Profile photo
          </Text>
          <SettingsGroup>
            <SettingsRow
              title="Take photo"
              icon="camera-outline"
              onPress={() => chooseAction(onTakePhoto)}
              accessibilityHint="Opens the camera to take a new profile photo, then lets you crop it"
            />
            <SettingsRow
              title="Choose from library"
              icon="images-outline"
              onPress={() => chooseAction(onChoosePhoto)}
              accessibilityHint="Opens your photos to pick a profile photo, then lets you crop it"
            />
            {hasPhoto ? (
              <SettingsRow
                title="Remove photo"
                icon="trash-outline"
                destructive
                onPress={() => chooseAction(onRemovePhoto)}
                accessibilityHint="Removes your profile photo"
              />
            ) : null}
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

// Reads the system reduce-motion setting and keeps it up to date.
function useReduceMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(false)

  useEffect(() => {
    let active = true
    AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (active) {
        setReduceMotion(value)
      }
    })
    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      value => {
        setReduceMotion(value)
      },
    )
    return () => {
      active = false
      subscription.remove()
    }
  }, [])

  return reduceMotion
}

const styles = StyleSheet.create({
  sheet: {
    paddingHorizontal: 24,
    paddingTop: 8,
    gap: 16,
  },
  title: {
    fontFamily: fontFamily.title,
    fontSize: 20,
    textAlign: 'center',
  },
})
