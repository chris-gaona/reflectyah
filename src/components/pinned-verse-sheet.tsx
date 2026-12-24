import { FontAwesome5 } from '@expo/vector-icons'
import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet'
import {
  type ComponentProps,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useReduceMotion } from '../hooks/use-reduce-motion'
import { copyPassage, sharePassage } from '../lib/passage-share'
import type { PinnedPassage } from '../lib/pinned-passage'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

type PinnedVerseSheetProps = {
  visible: boolean
  pin: PinnedPassage | null
  onClose: () => void
  onUnpin: () => void
}

// The pinned verse, opened from the start screen header. Copy and share stay in the sheet, so
// their result shows here. A toast would sit under the sheet's backdrop.
// Unpin runs after the sheet has finished closing, like the other sheets.
export function PinnedVerseSheet({
  visible,
  pin,
  onClose,
  onUnpin,
}: PinnedVerseSheetProps) {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const reduceMotion = useReduceMotion()
  const sheetRef = useRef<BottomSheetModal>(null)
  // Set when Unpin is tapped. The unpin runs once the sheet has closed.
  const pendingUnpin = useRef(false)
  // Dismissing a sheet that was never presented leaves gorhom's modal stuck, so track presentation.
  const wasPresented = useRef(false)
  // The last copy or share result, shown in the sheet.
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

  // Runs for every close: Unpin, a backdrop tap, a swipe down, and Android back.
  function handleDismiss() {
    wasPresented.current = false
    // Clears the last copy or share result, so the next open starts blank.
    setStatus(null)
    onClose()
    if (pendingUnpin.current) {
      pendingUnpin.current = false
      onUnpin()
    }
  }

  function unpin() {
    pendingUnpin.current = true
    sheetRef.current?.dismiss()
  }

  function report(message: string) {
    setStatus(message)
    AccessibilityInfo.announceForAccessibility(message)
  }

  async function handleCopy(verse: PinnedPassage) {
    try {
      const copied = await copyPassage(verse)
      report(copied ? 'Verse copied' : "Couldn't copy the verse")
    } catch {
      report("Couldn't copy the verse")
    }
  }

  async function handleShare(verse: PinnedPassage) {
    try {
      const outcome = await sharePassage(verse)
      if (outcome === 'unsupported') {
        // Browsers without the Web Share API fall back to copying.
        const copied = await copyPassage(verse)
        report(copied ? 'Verse copied' : "Couldn't share the verse")
      }
    } catch {
      report("Couldn't share the verse")
    }
  }

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        opacity={0.4}
        pressBehavior="close"
        accessibilityLabel="Close pinned verse"
      />
    ),
    [],
  )

  // No provider here: the root layout's BottomSheetModalProvider hosts it, above the tab bar.
  return (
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
        style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}
      >
        {pin !== null ? (
          <>
            <Text style={[styles.label, { color: colors.textMuted }]}>
              Pinned for today
            </Text>
            <Text
              accessibilityRole="header"
              style={[styles.reference, { color: colors.text }]}
            >
              {pin.reference} ({pin.translation})
            </Text>
            <Text style={[styles.text, { color: colors.text }]}>
              {pin.text}
            </Text>
            {pin.credit.length > 0 ? (
              <Text style={[styles.credit, { color: colors.textMuted }]}>
                {pin.credit}
              </Text>
            ) : null}

            <View style={styles.actions}>
              <ActionButton
                icon="copy"
                label="Copy"
                accessibilityLabel={`Copy ${pin.reference}`}
                onPress={() => handleCopy(pin)}
              />
              <ActionButton
                icon="share"
                label="Share"
                accessibilityLabel={`Share ${pin.reference}`}
                onPress={() => handleShare(pin)}
              />
              <ActionButton
                icon="times"
                label="Unpin"
                accessibilityLabel={`Unpin ${pin.reference}`}
                accessibilityHint="Removes this verse from the start screen"
                onPress={unpin}
              />
            </View>

            {/* Only shown after a copy or share. The result is also announced to screen readers. */}
            {status !== null ? (
              <Text
                accessibilityLiveRegion="polite"
                style={[styles.status, { color: colors.textMuted }]}
              >
                {status}
              </Text>
            ) : null}
          </>
        ) : null}
      </BottomSheetView>
    </BottomSheetModal>
  )
}

type ActionButtonProps = {
  icon: ComponentProps<typeof FontAwesome5>['name']
  label: string
  accessibilityLabel: string
  accessibilityHint?: string
  onPress: () => void
}

// One of the three verse actions. Same size and style for each, so none looks primary.
function ActionButton({
  icon,
  label,
  accessibilityLabel,
  accessibilityHint,
  onPress,
}: ActionButtonProps) {
  const colors = useThemeColors()

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionButton,
        { borderColor: colors.border, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <FontAwesome5 name={icon} size={20} color={colors.text} />
      <Text style={[styles.actionText, { color: colors.text }]}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  sheet: {
    paddingHorizontal: 20,
    paddingTop: 8,
    gap: 12,
  },
  label: {
    fontFamily: fontFamily.body,
    fontSize: 13,
  },
  reference: {
    fontFamily: fontFamily.title,
    fontSize: 20,
  },
  text: {
    fontFamily: fontFamily.body,
    fontSize: 17,
    lineHeight: 26,
  },
  credit: {
    fontFamily: fontFamily.body,
    fontSize: 13,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  // Keeps each tap target at least 48 dp tall.
  actionButton: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderRadius: 24,
  },
  actionText: {
    fontFamily: fontFamily.title,
    fontSize: 15,
  },
  status: {
    fontFamily: fontFamily.body,
    fontSize: 14,
  },
})
