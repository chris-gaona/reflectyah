import { Ionicons } from '@expo/vector-icons'
import { Pressable, StyleSheet, TextInput, View } from 'react-native'

import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

type SearchFieldProps = {
  value: string
  onChangeText: (text: string) => void
  onSubmit: () => void
  // When set, a mic button sits inside the field.
  onVoicePress?: () => void
}

// Search text input. Passing onVoicePress puts the mic inside the field.
export function SearchField({
  value,
  onChangeText,
  onSubmit,
  onVoicePress,
}: SearchFieldProps) {
  const colors = useThemeColors()

  return (
    <View style={styles.wrapper}>
      <TextInput
        accessibilityLabel="Search the Bible"
        accessibilityHint="Type a question or topic, then submit"
        placeholder="Ask about a verse or topic"
        placeholderTextColor={colors.textMuted}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        returnKeyType="search"
        style={[
          styles.input,
          onVoicePress ? styles.inputWithMic : null,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            color: colors.text,
            fontFamily: fontFamily.body,
          },
        ]}
      />
      {onVoicePress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Voice search"
          accessibilityHint="Double tap, then speak your question"
          onPress={onVoicePress}
          style={({ pressed }) => [styles.mic, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Ionicons name="mic" size={24} color={colors.accent} />
        </Pressable>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
  },
  input: {
    width: '100%',
    minHeight: 56,
    borderWidth: 1,
    borderRadius: 28,
    paddingHorizontal: 20,
    fontSize: 17,
  },
  // Leaves room on the right so typed text never runs under the mic.
  inputWithMic: {
    paddingRight: 60,
  },
  // 48 pt touch target, centered vertically inside the 56 pt field.
  mic: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    right: 4,
    width: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
