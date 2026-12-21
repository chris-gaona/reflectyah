import { router } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'

import { AuthButton, AuthField, AuthLink } from '../components/auth-form'
import { useAuth } from '../hooks/use-auth'
import { useAppToast } from '../components/app-toast-provider'
import { authErrorMessage } from '../lib/auth-errors'
import { signInWithEmail } from '../lib/auth'
import { isValidEmail, normalizeEmail } from '../lib/auth-validation'
import { returnToSearch } from '../lib/navigation'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

export default function SignInScreen() {
  const colors = useThemeColors()
  const { isReady, user, isAnonymous } = useAuth()
  const showAppToast = useAppToast()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [emailError, setEmailError] = useState<string>()
  const [passwordError, setPasswordError] = useState<string>()
  const [formError, setFormError] = useState<string>()
  const [busy, setBusy] = useState(false)

  // Already signed in, such as after the reset flow confirmed a code. The busy check keeps this
  // from flashing during a successful sign-in, which navigates back on its own.
  const alreadySignedIn = isReady && user !== null && !isAnonymous && !busy

  async function submit() {
    if (busy) {
      return
    }

    setEmailError(undefined)
    setPasswordError(undefined)
    setFormError(undefined)

    if (!isValidEmail(email)) {
      setEmailError('Enter a valid email address.')
      return
    }
    if (password.length === 0) {
      setPasswordError('Enter your password.')
      return
    }

    setBusy(true)
    try {
      await signInWithEmail(normalizeEmail(email), password)
      showAppToast("You're signed in.", 'success')
      returnToSearch()
    } catch (error) {
      setFormError(authErrorMessage(error))
      setBusy(false)
    }
  }

  if (alreadySignedIn) {
    return (
      <KeyboardAwareScrollView
        style={[styles.screen, { backgroundColor: colors.background }]}
        contentContainerStyle={styles.content}
      >
        <Text style={[styles.message, { color: colors.text }]}>
          You’re already signed in.
        </Text>
        <AuthButton label="Done" onPress={() => router.back()} />
      </KeyboardAwareScrollView>
    )
  }

  return (
    <KeyboardAwareScrollView
      style={[styles.screen, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.form}>
        <AuthField
          label="Email"
          value={email}
          onChangeText={setEmail}
          error={emailError}
          textContentType="emailAddress"
          autoComplete="email"
          keyboardType="email-address"
          autoFocus
        />
        <AuthField
          label="Password"
          value={password}
          onChangeText={setPassword}
          error={passwordError}
          secureTextEntry
          textContentType="password"
          autoComplete="password"
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        {formError !== undefined ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[styles.formError, { color: colors.dangerText }]}
          >
            {formError}
          </Text>
        ) : null}
        <AuthButton
          label="Sign in"
          onPress={submit}
          busy={busy}
          accessibilityHint="Signs you in on this device"
        />
        <AuthButton
          label="Forgot password?"
          variant="secondary"
          onPress={() => router.push('/forgot-password')}
          accessibilityHint="Emails you a code to reset your password"
        />
        <AuthLink
          label="Create an account"
          onPress={() => router.replace('/sign-up')}
        />
      </View>
    </KeyboardAwareScrollView>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    padding: 24,
  },
  form: {
    gap: 16,
  },
  formError: {
    fontFamily: fontFamily.body,
    fontSize: 15,
  },
  message: {
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 22,
    marginBottom: 16,
  },
})
