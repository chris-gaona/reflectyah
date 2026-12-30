import { router, Stack } from 'expo-router'
import { useEffect, useRef, useState, type ComponentRef } from 'react'
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import {
  KeyboardAwareScrollView,
  KeyboardToolbar,
  type KeyboardAwareScrollViewRef,
} from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import {
  codePointLength,
  TESTIMONY_BODY_MAX,
} from '../lib/testimony-validation'
import {
  getStoryEditor,
  type StoryBinding,
} from '../lib/testimony-story-editor'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Show the character count once the story is within this many characters of the limit.
const COUNT_WARNING_WITHIN = 500

// Room kept between the cursor and the keyboard: the 42 pt Done bar, the 11 pt it floats on iOS 26, and a line of margin.
const CURSOR_CLEARANCE = 75

// Extra scroll room for the Done bar, so the last line can scroll clear of it. The bar is 42 high, and on iOS it floats 11 above the keyboard.
const TOOLBAR_SPACE = Platform.select({ ios: 53, android: 42, default: 0 })

// Text growing by more than this in one change is treated as a paste.
const PASTE_MIN_LENGTH = 10

// How long to wait after a paste for the field to finish growing.
const PASTE_SETTLE_MS = 300

// Full-screen writing space for the story. Only one thing scrolls here: the page. The field grows with its text,
// and the keyboard-aware scroll view keeps the cursor above the keyboard. The text lives in the testimony form, which this screen reads and writes through the binding.
export default function TestimonyStoryScreen() {
  const [binding] = useState<StoryBinding | null>(() => getStoryEditor())

  useEffect(() => {
    // Only reachable without an open form, such as a reload. Nothing to edit, so go back.
    if (binding === null && router.canGoBack()) {
      router.back()
    }
  }, [binding])

  if (binding === null) {
    return null
  }

  return <StoryEditor binding={binding} />
}

type StoryEditorProps = {
  binding: StoryBinding
}

function StoryEditor({ binding }: StoryEditorProps) {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  // Starts from the form's current text. Edits go to the form on every change, so the form's draft and validation stay in step.
  // The input is uncontrolled, so the native field owns its text and cursor. `body` is only for the count.
  const [initialBody] = useState(() => binding.read())
  const [body, setBody] = useState(initialBody)
  const bodyLength = codePointLength(body)
  const scrollRef = useRef<KeyboardAwareScrollViewRef>(null)
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null)
  const cursorRef = useRef(initialBody.length)
  const pasteTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => {
    return () => {
      clearTimeout(pasteTimer.current)
    }
  }, [])

  // The scroll view can act on a paste before the field has grown, so it stops short or goes the wrong way.
  // Once the field has settled, each platform needs its own correction.
  // iOS keeps the bad cursor position, so moving the cursor away and back makes it report the position again.
  function refreshCursor() {
    const cursor = cursorRef.current

    if (cursor > 0) {
      inputRef.current?.setSelection(cursor - 1, cursor - 1)
      inputRef.current?.setSelection(cursor, cursor)
    }
  }

  function scrollToCursorAfterPaste() {
    if (Platform.OS === 'ios') {
      refreshCursor()
    } else {
      // Android has the right cursor position, so measuring the field again is enough.
      scrollRef.current?.assureFocusedInputVisible()
    }
  }

  function changeBody(text: string) {
    if (text.length - body.length > PASTE_MIN_LENGTH) {
      clearTimeout(pasteTimer.current)
      pasteTimer.current = setTimeout(scrollToCursorAfterPaste, PASTE_SETTLE_MS)
    }

    setBody(text)
    binding.write(text)
  }

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <Stack.Screen
        options={{
          title: 'Your story',
          headerBackTitle: 'Back',
          // iOS has no back arrow here, so Done sits on the left where the back control would be.
          // Android keeps its back arrow on the left and needs no extra button.
          headerLeft:
            Platform.OS === 'ios'
              ? () => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Done"
                    accessibilityHint="Returns to the testimony form"
                    onPress={() => {
                      router.back()
                    }}
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                    style={({ pressed }) => [
                      styles.done,
                      { opacity: pressed ? 0.6 : 1 },
                    ]}
                  >
                    <Text style={[styles.doneLabel, { color: colors.text }]}>
                      Done
                    </Text>
                  </Pressable>
                )
              : undefined,
        }}
      />
      <KeyboardAwareScrollView
        ref={scrollRef}
        style={styles.screen}
        // Keeps the end of the story clear of the home indicator and the Android navigation bar.
        contentContainerStyle={{ paddingBottom: insets.bottom }}
        // Android's default mode pads the native scroll view, and that space stayed after the keyboard closed.
        // Layout mode uses a spacer that shrinks with the keyboard. iOS keeps the default.
        mode={Platform.OS === 'android' ? 'layout' : 'insets'}
        bottomOffset={CURSOR_CLEARANCE}
        extraKeyboardSpace={TOOLBAR_SPACE}
        // A tap on the blank space under a short story keeps the keyboard open.
        keyboardShouldPersistTaps="always"
      >
        <TextInput
          ref={inputRef}
          accessibilityLabel="Your story"
          onSelectionChange={event => {
            cursorRef.current = event.nativeEvent.selection.end
          }}
          defaultValue={initialBody}
          onChangeText={changeBody}
          multiline
          scrollEnabled={false}
          autoFocus
          textAlignVertical="top"
          placeholder="Tell what happened and what it meant to you"
          placeholderTextColor={colors.textMuted}
          style={[styles.input, { color: colors.text }]}
        />
        {bodyLength >= TESTIMONY_BODY_MAX - COUNT_WARNING_WITHIN ? (
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.count, { color: colors.textMuted }]}
          >
            {`${bodyLength.toLocaleString('en-US')} of ${TESTIMONY_BODY_MAX.toLocaleString('en-US')} characters`}
          </Text>
        ) : null}
      </KeyboardAwareScrollView>
      {/* Done bar above the keyboard. It only closes the keyboard; the header Done returns to the form. */}
      <KeyboardToolbar>
        <KeyboardToolbar.Done text="Done" />
      </KeyboardToolbar>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  input: {
    // Only as tall as the text. Stretching it to the screen leaves blank scroll space the height of the keyboard.
    minHeight: 200,
    paddingHorizontal: 24,
    paddingVertical: 16,
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 22,
  },
  count: {
    paddingHorizontal: 24,
    paddingBottom: 12,
    fontFamily: fontFamily.body,
    fontSize: 13,
    textAlign: 'right',
  },
  done: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  doneLabel: {
    fontFamily: fontFamily.title,
    fontSize: 16,
  },
})
