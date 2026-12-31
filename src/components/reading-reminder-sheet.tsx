import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet'
import { useCallback, useEffect, useRef } from 'react'
import { StyleSheet, Text } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useReduceMotion } from '../hooks/use-reduce-motion'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

import { AuthButton, AuthLink } from './auth-form'

type ReadingReminderSheetProps = {
  // True while the offer should be on screen. Shown once per device, from the plan start.
  open: boolean
  onRemind: () => void
  // Runs for every close: Not now, a backdrop tap, a swipe down, and Android back.
  onClose: () => void
}

// Offered when a reading plan starts: a daily evening reminder, switched on only if the user says so.
export function ReadingReminderSheet({
  open,
  onRemind,
  onClose,
}: ReadingReminderSheetProps) {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const reduceMotion = useReduceMotion()
  const sheetRef = useRef<BottomSheetModal>(null)
  // Dismissing a sheet that was never presented leaves gorhom's modal stuck, so track presentation.
  const wasPresented = useRef(false)

  useEffect(() => {
    if (open) {
      wasPresented.current = true
      sheetRef.current?.present()
    } else if (wasPresented.current) {
      wasPresented.current = false
      sheetRef.current?.dismiss()
    }
  }, [open])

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
        accessibilityLabel="Close the reminder offer"
      />
    ),
    [],
  )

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
          Remind you each evening?
        </Text>
        <Text style={[styles.body, { color: colors.textMuted }]}>
          One reminder a day, at the time you choose, that today’s reading is
          ready. It stays quiet on days you’ve already read. You can change this
          in Account at any time.
        </Text>
        <AuthButton
          label="Remind me each evening"
          onPress={onRemind}
          accessibilityHint="Turns on the daily reading reminder. Your phone may ask for permission to send notifications."
        />
        <AuthLink
          label="Not now"
          onPress={() => sheetRef.current?.dismiss()}
          accessibilityHint="Closes this offer. You can turn the reminder on later in Account."
        />
      </BottomSheetView>
    </BottomSheetModal>
  )
}

const styles = StyleSheet.create({
  sheet: {
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 14,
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
})
