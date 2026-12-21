import { type NativeStackNavigationProp, useNavigation } from 'expo-router'
import { type RefObject, useEffect } from 'react'
import type { TextInputInstance } from 'react-native'

// Focuses a text field once the screen has finished animating in. Focusing during the push
// makes the keyboard appear mid-transition, which bounces the screen on iOS.
export function useFocusAfterTransition(
  inputRef: RefObject<TextInputInstance | null>,
) {
  const navigation =
    useNavigation<
      NativeStackNavigationProp<Record<string, object | undefined>>
    >()

  useEffect(() => {
    const unsubscribe = navigation.addListener('transitionEnd', event => {
      // Ignore the transition when this screen is closing.
      if (!event.data.closing) {
        inputRef.current?.focus()
      }
    })
    return unsubscribe
  }, [navigation, inputRef])
}
