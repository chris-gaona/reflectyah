import { Ionicons } from '@expo/vector-icons'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import {
  Platform,
  PixelRatio,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputInstance,
  View,
} from 'react-native'

import { lightTap } from '../lib/haptics'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'
import { ListeningPulse } from './listening-pulse'

// Longest query the field accepts. The server should enforce the same limit.
export const SEARCH_MAX_LENGTH = 300
// Show the counter once the user is close to the limit.
const COUNTER_THRESHOLD = 240

const BODY_FONT_SIZE = 17
const LINE_HEIGHT_RATIO = 1.4
const MAX_VISIBLE_LINES = 4
const VERTICAL_PADDING = 16
const BORDER_WIDTH = 1
// Matches the 48 pt control box below.
const CONTROL_SIZE = 48
// Web only: the single-line height a textarea gets from its rows, before any text is measured.
const WEB_MIN_HEIGHT = 56

type SearchFieldProps = {
  value: string
  onChangeText: (text: string) => void
  onSubmit: () => void
  // When set, a mic button sits inside the field while it is empty.
  onVoicePress?: () => void
  // While voice input is running, the control becomes a stop button.
  isListening?: boolean
  // Dims the mic and marks it disabled, but it stays tappable so the caller can explain why.
  voiceUnavailable?: boolean
  // Focuses the input when it mounts, e.g. after the caller remounts it to reset its height.
  autoFocus?: boolean
}

// Search text input. Grows with the text up to four lines, then scrolls.
// Return submits. When there is text, a send button replaces the mic.
// While listening, a stop button takes the control's place.
export function SearchField({
  value,
  onChangeText,
  onSubmit,
  onVoicePress,
  isListening = false,
  voiceUnavailable = false,
  autoFocus = false,
}: SearchFieldProps) {
  const colors = useThemeColors()
  const hasText = value.trim().length > 0
  const showControl = hasText || onVoicePress !== undefined

  // Line height in dp grows with the user's font scale, so the height cap grows too.
  const fontScale = PixelRatio.getFontScale()
  const maxHeight =
    MAX_VISIBLE_LINES * BODY_FONT_SIZE * LINE_HEIGHT_RATIO * fontScale +
    VERTICAL_PADDING * 2

  // Web only. A browser textarea doesn't grow with its text, so measure it and
  // set its height. Native multiline inputs already auto-grow, so they are left alone.
  const inputRef = useRef<TextInputInstance>(null)
  const [webHeight, setWebHeight] = useState<number>(WEB_MIN_HEIGHT)

  const fitWebHeight = useCallback(() => {
    const element = inputRef.current as unknown as HTMLTextAreaElement | null
    if (element == null) {
      return
    }
    // Drop back to one row first. Otherwise a fixed height can't shrink when text is deleted.
    element.style.height = 'auto'
    const next = Math.min(
      Math.max(element.scrollHeight + BORDER_WIDTH * 2, WEB_MIN_HEIGHT),
      maxHeight,
    )
    // Set it on the element too. If the height state didn't change, React won't re-apply it.
    element.style.height = `${next}px`
    setWebHeight(next)
  }, [maxHeight])

  useLayoutEffect(() => {
    if (Platform.OS === 'web') {
      fitWebHeight()
    }
  }, [value, fitWebHeight])

  return (
    <View style={styles.wrapper}>
      <View>
        <TextInput
          ref={inputRef}
          accessibilityLabel="Search the Bible"
          accessibilityHint="Type a question or topic, then submit"
          placeholder="Ask about a verse or topic"
          placeholderTextColor={colors.textMuted}
          value={value}
          onChangeText={onChangeText}
          onSubmitEditing={onSubmit}
          onLayout={Platform.OS === 'web' ? fitWebHeight : undefined}
          autoFocus={autoFocus}
          submitBehavior="submit"
          multiline
          // One row on web, so the empty field is single-line height.
          numberOfLines={Platform.OS === 'web' ? 1 : undefined}
          maxLength={SEARCH_MAX_LENGTH}
          returnKeyType="search"
          style={[
            styles.input,
            { maxHeight },
            Platform.OS === 'web' ? { height: webHeight } : null,
            showControl ? styles.inputWithControl : null,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              color: colors.text,
              fontFamily: fontFamily.body,
            },
          ]}
        />
        {isListening ? (
          <>
            <ListeningPulse
              active
              size={CONTROL_SIZE}
              color={colors.accent}
              style={styles.controlPulse}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Stop voice search"
              accessibilityHint="Double tap to stop listening"
              onPress={() => {
                lightTap()
                onVoicePress?.()
              }}
              style={({ pressed }) => [
                styles.control,
                { opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Ionicons name="stop-circle" size={36} color={colors.accent} />
            </Pressable>
          </>
        ) : hasText ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send search"
            onPress={() => {
              lightTap()
              onSubmit()
            }}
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
            accessibilityHint={
              voiceUnavailable
                ? 'Unavailable until you are back online'
                : 'Double tap, then speak your question'
            }
            accessibilityState={{ disabled: voiceUnavailable }}
            onPress={() => {
              if (!voiceUnavailable) {
                lightTap()
              }
              onVoicePress()
            }}
            style={({ pressed }) => [
              styles.control,
              { opacity: voiceUnavailable ? 0.4 : pressed ? 0.6 : 1 },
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
  // Same anchor as the control, so the pulse centers on it.
  controlPulse: {
    bottom: 4,
    right: 4,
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
