import { StyleSheet, Text, View } from 'react-native'

import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

type ComingSoonProps = {
  message: string
}

// Placeholder body for screens that aren't built yet.
export function ComingSoon({ message }: ComingSoonProps) {
  const colors = useThemeColors()

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Text
        accessibilityRole="text"
        style={[
          styles.text,
          { color: colors.textMuted, fontFamily: fontFamily.body },
        ]}
      >
        {message}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  text: {
    fontSize: 16,
    textAlign: 'center',
  },
})
