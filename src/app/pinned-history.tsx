import { FontAwesome6 } from '@expo/vector-icons'
import { Stack } from 'expo-router'
import {
  AccessibilityInfo,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useAppToast } from '../components/app-toast-provider'
import { authContentWidth } from '../components/auth-form'
import { useAuth } from '../hooks/use-auth'
import { usePinHistory } from '../hooks/use-pin-history'
import { lightTap } from '../lib/haptics'
import {
  getPinnedPassage,
  isPinnedPassage,
  type PinnedPassage,
} from '../lib/pinned-passage'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// The signed-in user's pinned verses, opened from the account screen. Saved on this device only.
export default function PinnedHistoryScreen() {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const showAppToast = useAppToast()
  const { isReady, user, isAnonymous } = useAuth()
  const userId = isReady && !isAnonymous ? (user?.id ?? null) : null
  const { pins, pinAgain, removePin, clearAll } = usePinHistory(userId)

  // Pins the verse again. It becomes the day's pin, and the earlier pin is named in the message.
  function pinVerseAgain(pin: PinnedPassage) {
    const current = userId === null ? null : getPinnedPassage(userId)
    // Pinning the verse that is already pinned today doesn't replace anything.
    const replaced =
      current !== null && !isPinnedPassage(pin, current) ? current : null
    pinAgain(pin)
    const message = replaced
      ? `Pinned ${pin.reference}. It replaced ${replaced.reference}.`
      : `Pinned ${pin.reference}`
    showAppToast(message, 'success')
    AccessibilityInfo.announceForAccessibility(message)
  }

  // Same confirmation as clearing recent searches. Cancel is the default choice, and Clear is destructive.
  function confirmClearAll() {
    Alert.alert(
      'Clear pinned verses?',
      'This removes every verse from this list on this device. Today’s pin stays.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: () => clearAll(),
        },
      ],
    )
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Pinned verses' }} />
      <ScrollView
        style={[styles.screen, { backgroundColor: colors.background }]}
        // Pads past the Android navigation bar, since this screen isn't inside the tab bar.
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 24 + insets.bottom },
        ]}
      >
        <Text style={[styles.body, { color: colors.textMuted }]}>
          Saved on this device only. Tap a verse to pin it again.
        </Text>

        {userId === null ? (
          <Text style={[styles.body, { color: colors.textMuted }]}>
            Sign in to see your pinned verses.
          </Text>
        ) : pins.length === 0 ? (
          <Text style={[styles.body, { color: colors.textMuted }]}>
            You haven’t pinned any verses yet.
          </Text>
        ) : (
          <>
            <View style={styles.list}>
              {pins.map(entry => (
                <View
                  key={`${entry.reference}|${entry.translation}`}
                  style={[styles.row, { borderColor: colors.border }]}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Pin ${entry.reference} (${entry.translation}) again`}
                    onPress={() => {
                      lightTap()
                      pinVerseAgain(entry)
                    }}
                    style={({ pressed }) => [
                      styles.rowMain,
                      { opacity: pressed ? 0.6 : 1 },
                    ]}
                  >
                    <FontAwesome6
                      name="thumbtack"
                      size={14}
                      color={colors.textMuted}
                    />
                    <View style={styles.rowText}>
                      <Text style={[styles.reference, { color: colors.text }]}>
                        {entry.reference} ({entry.translation})
                      </Text>
                      <Text
                        numberOfLines={2}
                        style={[styles.preview, { color: colors.textMuted }]}
                      >
                        {entry.text}
                      </Text>
                    </View>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${entry.reference} from pinned verses`}
                    onPress={() => {
                      lightTap()
                      removePin(entry)
                    }}
                    style={({ pressed }) => [
                      styles.removeButton,
                      { opacity: pressed ? 0.6 : 1 },
                    ]}
                  >
                    <FontAwesome6 name="xmark" size={16} color={colors.text} />
                  </Pressable>
                </View>
              ))}
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear all pinned verses"
              accessibilityHint="Asks you to confirm before removing them"
              onPress={confirmClearAll}
              style={({ pressed }) => [
                styles.clearButton,
                { borderColor: colors.border, opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Text style={[styles.buttonText, { color: colors.text }]}>
                Clear all
              </Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    padding: 24,
    gap: 16,
    ...authContentWidth,
    maxWidth: 720,
  },
  body: {
    fontFamily: fontFamily.body,
    fontSize: 15,
    lineHeight: 22,
  },
  list: {
    gap: 8,
  },
  // Each verse is a row with a tap target for pinning it again and a separate remove button.
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 16,
    minHeight: 48,
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  reference: {
    fontFamily: fontFamily.title,
    fontSize: 16,
  },
  preview: {
    fontFamily: fontFamily.body,
    fontSize: 14,
    lineHeight: 20,
  },
  removeButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearButton: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontFamily: fontFamily.title,
    fontSize: 16,
  },
})
