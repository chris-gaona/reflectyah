import { FontAwesome6 } from '@expo/vector-icons'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import type { ReadAloud } from '../hooks/use-read-aloud'
import { lightTap } from '../lib/haptics'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Shown under the player on iPhone, since the silent switch silences speech.
export const SILENT_SWITCH_HINT =
  'No sound? Turn off the silent switch on your iPhone.'

type ReadAloudPlayerProps = {
  readAloud: ReadAloud
}

// Read-aloud control. One button: it reads, or stops when it is reading.
export function ReadAloudPlayer({ readAloud }: ReadAloudPlayerProps) {
  const colors = useThemeColors()
  const { isSpeaking, statusLabel, canPlay, showSilentHint, play, stop } =
    readAloud

  return (
    <View style={styles.player}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          isSpeaking ? `Stop reading. ${statusLabel}` : 'Read aloud'
        }
        accessibilityHint={
          isSpeaking ? 'Stops reading aloud' : 'Reads this text aloud'
        }
        accessibilityState={{ disabled: !canPlay }}
        disabled={!canPlay}
        onPress={() => {
          lightTap()
          if (isSpeaking) {
            stop()
          } else {
            play()
          }
        }}
        style={({ pressed }) => [
          styles.button,
          {
            backgroundColor: colors.accent,
            opacity: !canPlay ? 0.4 : pressed ? 0.7 : 1,
          },
        ]}
      >
        <FontAwesome6
          name={isSpeaking ? 'stop' : 'play'}
          size={22}
          color={colors.onAccent}
        />
        <Text
          style={[styles.label, { color: colors.onAccent }]}
          numberOfLines={2}
        >
          {isSpeaking ? statusLabel : 'Read aloud'}
        </Text>
      </Pressable>
      {showSilentHint ? (
        <Text style={[styles.hint, { color: colors.textMuted }]}>
          {SILENT_SWITCH_HINT}
        </Text>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  player: {
    gap: 8,
  },
  // At least 48 dp tall. Grows with the text, so text scaling never clips the label.
  button: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 24,
  },
  label: {
    flexShrink: 1,
    fontFamily: fontFamily.title,
    fontSize: 16,
  },
  hint: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    lineHeight: 18,
  },
})
