import { Ionicons } from '@expo/vector-icons'
import { Pressable, StyleSheet } from 'react-native'

import { useThemeColors } from '../theme/use-theme-colors'

type VoiceSearchButtonProps = {
  onPress: () => void
}

// Large primary control for speaking a search. 96 dp keeps it easy to find and press.
export function VoiceSearchButton({ onPress }: VoiceSearchButtonProps) {
  const colors = useThemeColors()

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Voice search"
      accessibilityHint="Double tap, then speak your question"
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: colors.accent, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <Ionicons name="mic" size={44} color={colors.onAccent} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  button: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
