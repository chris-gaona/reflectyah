import { Ionicons } from '@expo/vector-icons'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import type { SearchSpeech } from '../hooks/use-search-speech'
import { lightTap } from '../lib/haptics'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Shown in place of the player's body while the iPhone may be silenced.
export const SILENT_SWITCH_HINT =
  'No sound? Turn off the silent switch on your iPhone.'

type SearchSpeechPlayerProps = {
  speech: SearchSpeech
}

// Read-aloud control at the top of the results. One button: it reads, or stops when it is reading.
export function SearchSpeechPlayer({ speech }: SearchSpeechPlayerProps) {
  const colors = useThemeColors()
  const { isSpeaking, statusLabel, canPlay, showSilentHint, play, stop } =
    speech

  return (
    <View style={styles.player}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          isSpeaking ? `Stop reading. ${statusLabel}` : 'Read results aloud'
        }
        accessibilityHint={
          isSpeaking
            ? 'Stops reading the results aloud'
            : 'Reads the commentary and passages aloud'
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
        <Ionicons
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
