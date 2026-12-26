import { Platform, Pressable, StyleSheet, Text } from 'react-native'

import { closeAuthScreen } from '../lib/navigation'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Header button that dismisses a modal screen. It sits top left, where the
// thumb reaches easily. On iOS the native header wraps it in a capsule, so the
// visible box stays small. hitSlop extends the touch area to 48 dp.
export function DoneButton() {
  const colors = useThemeColors()

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Done"
      accessibilityHint="Closes this screen"
      onPress={closeAuthScreen}
      hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
      style={({ pressed }) => [
        styles.button,
        // Android and web put the title right beside this button, so it needs more room.
        Platform.OS !== 'ios' ? styles.buttonWide : null,
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <Text style={[styles.label, { color: colors.text }]}>Done</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  button: {
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  buttonWide: {
    paddingHorizontal: 16,
  },
  label: {
    fontFamily: fontFamily.title,
    fontSize: 17,
  },
})
