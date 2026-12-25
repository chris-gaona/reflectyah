import { FontAwesome6 } from '@expo/vector-icons'
import { Pressable, StyleSheet, View } from 'react-native'

import { lightTap } from '../lib/haptics'
import { useThemeColors } from '../theme/use-theme-colors'
import { ListeningPulse } from './listening-pulse'

const DEFAULT_BUTTON_SIZE = 96
// The icon is 40 dp on the default 96 dp button, and scales with the button.
const ICON_RATIO = 40 / DEFAULT_BUTTON_SIZE

type VoiceSearchButtonProps = {
  onPress: () => void
  isListening?: boolean
  // Dimmed and marked disabled, but still tappable so the caller can explain why.
  unavailable?: boolean
  // Diameter in dp. The search screen shrinks it on short screens, down to 48.
  size?: number
}

// Large primary control for speaking a search. 96 dp keeps it easy to find and press.
// While listening, it becomes a stop control with a pulse behind it.
export function VoiceSearchButton({
  onPress,
  isListening = false,
  unavailable = false,
  size = DEFAULT_BUTTON_SIZE,
}: VoiceSearchButtonProps) {
  const colors = useThemeColors()

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <ListeningPulse
        active={isListening}
        size={size}
        color={colors.accent}
        style={styles.pulse}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={isListening ? 'Stop voice search' : 'Voice search'}
        accessibilityHint={
          unavailable
            ? 'Unavailable until you are back online'
            : isListening
              ? 'Double tap to stop listening'
              : 'Double tap, then speak your question'
        }
        accessibilityState={{ disabled: unavailable }}
        onPress={() => {
          if (!unavailable) {
            lightTap()
          }
          onPress()
        }}
        style={({ pressed }) => [
          styles.button,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: colors.accent,
            opacity: unavailable ? 0.4 : pressed ? 0.85 : 1,
          },
        ]}
      >
        <FontAwesome6
          name={isListening ? 'stop' : 'microphone'}
          size={Math.round(size * ICON_RATIO)}
          color={colors.onAccent}
        />
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulse: {
    top: 0,
    left: 0,
  },
})
