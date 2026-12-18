import { Ionicons } from '@expo/vector-icons'
import {
  PixelRatio,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'

import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Longest query the field accepts. The server should enforce the same limit.
export const SEARCH_MAX_LENGTH = 300
// Show the counter once the user is close to the limit.
const COUNTER_THRESHOLD = 240

const BODY_FONT_SIZE = 17
const LINE_HEIGHT_RATIO = 1.4
const MAX_VISIBLE_LINES = 4
const VERTICAL_PADDING = 16

type SearchFieldProps = {
  value: string
  onChangeText: (text: string) => void
  onSubmit: () => void
  // When set, a mic button sits inside the field while it is empty.
  onVoicePress?: () => void
}

// Search text input. Grows with the text up to four lines, then scrolls.
// Return submits. When there is text, a send button replaces the mic.
export function SearchField({
  value,
  onChangeText,
  onSubmit,
  onVoicePress,
}: SearchFieldProps) {
  const colors = useThemeColors()
  const hasText = value.trim().length > 0
  const showControl = hasText || onVoicePress !== undefined

  // Line height in dp grows with the user's font scale, so the height cap grows too.
  const fontScale = PixelRatio.getFontScale()
  const maxHeight =
    MAX_VISIBLE_LINES * BODY_FONT_SIZE * LINE_HEIGHT_RATIO * fontScale +
    VERTICAL_PADDING * 2

  return (
    <View style={styles.wrapper}>
      <View>
        <TextInput
          accessibilityLabel="Search the Bible"
          accessibilityHint="Type a question or topic, then submit"
          placeholder="Ask about a verse or topic"
          placeholderTextColor={colors.textMuted}
          value={value}
          onChangeText={onChangeText}
          onSubmitEditing={onSubmit}
          submitBehavior="submit"
          multiline
          maxLength={SEARCH_MAX_LENGTH}
          returnKeyType="search"
          style={[
            styles.input,
            { maxHeight },
            showControl ? styles.inputWithControl : null,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              color: colors.text,
              fontFamily: fontFamily.body,
            },
          ]}
        />
        {hasText ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send search"
            onPress={onSubmit}
            style={({ pressed }) => [
              styles.control,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Ionicons name="arrow-up-circle" size={36} color={colors.accent} />
          </Pressable>
        ) : onVoicePress ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Voice search"
            accessibilityHint="Double tap, then speak your question"
            onPress={onVoicePress}
            style={({ pressed }) => [
              styles.control,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Ionicons name="mic" size={24} color={colors.accent} />
          </Pressable>
        ) : null}
      </View>
      {value.length >= COUNTER_THRESHOLD ? (
        <Text
          style={[
            styles.counter,
            { color: colors.textMuted, fontFamily: fontFamily.body },
          ]}
        >
          {`${value.length}/${SEARCH_MAX_LENGTH}`}
        </Text>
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
    paddingVertical: VERTICAL_PADDING,
    fontSize: BODY_FONT_SIZE,
  },
  // Leaves room on the right so typed text never runs under the control.
  inputWithControl: {
    paddingRight: 60,
  },
  // 48 pt touch target, anchored to the bottom-right so it stays put as the field grows.
  control: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  counter: {
    marginTop: 4,
    paddingHorizontal: 20,
    fontSize: 13,
    textAlign: 'right',
  },
})
