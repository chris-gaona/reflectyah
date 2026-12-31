import { StyleSheet, Text, View } from 'react-native'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'
import { openAccountSheet } from './account-sheet'
import { AuthButton } from './auth-form'

// Shown in place of the reading plan for signed-out and anonymous users. The plan needs a real account.
export function ReadingPlanSignedOut() {
  const colors = useThemeColors()

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Text
        accessibilityRole="header"
        style={[styles.title, { color: colors.text }]}
      >
        Create an account to follow a reading plan
      </Text>
      <Text style={[styles.body, { color: colors.textMuted }]}>
        Create an account or sign in to start a plan and keep your progress.
        Searching works without one.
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
    justifyContent: 'center',
    gap: 12,
  },
  title: {
    fontFamily: fontFamily.title,
    fontSize: 22,
  },
  body: {
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 23,
  },
  action: {
    marginTop: 8,
  },
})
