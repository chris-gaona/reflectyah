import { StyleSheet, Text, View } from 'react-native'

import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'
import { openAccountSheet } from './account-sheet'
import { AuthButton } from './auth-form'

// Shown in place of testimony screens for signed-out and anonymous users. Testimonies need a real account.
export function TestimonySignedOut() {
  const colors = useThemeColors()

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Text
        accessibilityRole="header"
        style={[styles.title, { color: colors.text }]}
      >
        Create an account to write testimonies
      </Text>
      <Text style={[styles.body, { color: colors.textMuted }]}>
        Create an account or sign in to keep your testimonies. Searching works
        without one.
      </Text>
      <View style={styles.action}>
        <AuthButton
          label="Sign in"
          onPress={openAccountSheet}
          accessibilityHint="Opens sign-in and account creation options"
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 24,
    gap: 12,
    justifyContent: 'center',
  },
  title: {
    fontFamily: fontFamily.title,
    fontSize: 22,
    textAlign: 'center',
  },
  body: {
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
  },
  action: {
    marginTop: 8,
  },
})
