import { FontAwesome6 } from '@expo/vector-icons'
import { Pressable, StyleSheet, View } from 'react-native'

import { lightTap } from '../lib/haptics'
import { useThemeColors } from '../theme/use-theme-colors'
import { ListeningPulse } from './listening-pulse'

const BUTTON_SIZE = 96

type VoiceSearchButtonProps = {
  onPress: () => void
  isListening?: boolean
  // Dimmed and marked disabled, but still tappable so the caller can explain why.
  unavailable?: boolean
}

// Large primary control for speaking a search. 96 dp keeps it easy to find and press.
// While listening, it becomes a stop control with a pulse behind it.
export function VoiceSearchButton({
  onPress,
  isListening = false,
  unavailable = false,
}: VoiceSearchButtonProps) {
  const colors = useThemeColors()

  return (
    <View style={styles.container}>
      <ListeningPulse
        active={isListening}
        size={BUTTON_SIZE}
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
            backgroundColor: colors.accent,
            opacity: unavailable ? 0.4 : pressed ? 0.85 : 1,
          },
        ]}
      >
        <FontAwesome6
          name={isListening ? 'stop' : 'microphone'}
          size={40}
          color={colors.onAccent}
        />
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    borderRadius: BUTTON_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulse: {
    top: 0,
    left: 0,
  },
})
