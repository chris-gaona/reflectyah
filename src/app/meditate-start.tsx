import { FontAwesome6 } from '@expo/vector-icons'
import { router } from 'expo-router'
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native'

import { SettingsChoiceRow } from '../components/settings-group'
import { useMeditationSettings } from '../hooks/use-meditation-settings'
import { SESSION_MINUTES } from '../lib/meditation-settings'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'
import { withOpacity } from '../theme/with-opacity'

// The session lengths for the picker. Labels are read as numbers and words.
const SESSION_OPTIONS = SESSION_MINUTES.map(minutes => ({
  value: minutes,
  label: `${minutes} min`,
}))

// A small overlay over the pinned verse. Asks how long the reader has, then starts the session.
// Tapping the dimmed background or the close control dismisses it.
export default function MeditateStartScreen() {
  const colors = useThemeColors()
  const [meditation, setMeditation] = useMeditationSettings()

  return (
    <View style={styles.root}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close"
        accessibilityHint="Returns to the pinned verse"
        onPress={() => router.back()}
        style={StyleSheet.absoluteFill}
      />

      <View
        accessibilityViewIsModal
        style={[
          styles.card,
          { backgroundColor: colors.background, borderColor: colors.border },
        ]}
      >
        <View style={styles.header}>
          <Text
            accessibilityRole="header"
            style={[styles.title, { color: colors.text }]}
          >
            Meditate
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            accessibilityHint="Returns to the pinned verse"
            onPress={() => router.back()}
            style={({ pressed }) => [
              styles.close,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <FontAwesome6 name="xmark" size={20} color={colors.text} />
          </Pressable>
        </View>

        <SettingsChoiceRow
          title="How long do you have today?"
          icon="clock"
          options={SESSION_OPTIONS}
          selected={meditation.sessionMinutes}
          onSelect={sessionMinutes => setMeditation({ sessionMinutes })}
          accessibilityHint="Sets how long this meditation lasts. Your choice is kept for next time."
        />

        {/* Meditation runs on phones only, so the rule is shown there. Shown every time, not once. */}
        {Platform.OS === 'web' ? null : (
          <Text style={[styles.note, { color: colors.textMuted }]}>
            Leaving the app, locking your phone or taking a call ends your
            session.
          </Text>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Start meditation"
          accessibilityHint="Opens a full-screen meditation on the pinned verse"
          onPress={() => router.replace('/meditation')}
          style={({ pressed }) => [
            styles.start,
            { backgroundColor: colors.accent, opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <FontAwesome6 name="play" size={16} color={colors.onAccent} />
          <Text style={[styles.startText, { color: colors.onAccent }]}>
            Start
          </Text>
        </Pressable>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  // Covers the screen behind it. The dim colour is the backdrop, and the card sits above it.
  root: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: withOpacity('#000000', 0.6),
  },
  // No side padding here. Each part sets the same 16 dp inset, which lines up with the chip row's
  // own inset, so the title, chips and Start button share one left and right edge.
  card: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 20,
    gap: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  title: {
    fontFamily: fontFamily.title,
    fontSize: 20,
  },
  // 48 dp touch target.
  close: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Full width within the inset, with a 48 dp tap target.
  start: {
    marginHorizontal: 16,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 24,
  },
  startText: {
    fontFamily: fontFamily.title,
    fontSize: 16,
  },
  // Same 16 dp inset as the rest of the card. Plain body text, so it grows with system text size.
  note: {
    marginHorizontal: 16,
    fontFamily: fontFamily.body,
    fontSize: 14,
    lineHeight: 20,
  },
})
