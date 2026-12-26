import { router, Stack } from 'expo-router'
import { useRef, useState } from 'react'
import { StyleSheet, Text, View, type TextInputInstance } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'

import { useAppToast } from '../components/app-toast-provider'
import {
  AuthButton,
  AuthField,
  authContentWidth,
} from '../components/auth-form'
import { useFocusAfterTransition } from '../hooks/use-focus-after-transition'
import { setPassword } from '../lib/auth'
import { authErrorCode, authErrorMessage } from '../lib/auth-errors'
import { isValidPassword, PASSWORD_MIN_LENGTH } from '../lib/auth-validation'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Signed-in users change their password without entering the current one.
// The session stays active, so on success the screen closes back to the account screen.
export default function ChangePasswordScreen() {
  const colors = useThemeColors()
  const showAppToast = useAppToast()
  const passwordRef = useRef<TextInputInstance>(null)
  const confirmPasswordRef = useRef<TextInputInstance>(null)

  useFocusAfterTransition(passwordRef)

  const [password, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fieldError, setFieldError] = useState<string>()
  const [confirmError, setConfirmError] = useState<string>()
  const [formError, setFormError] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function submit() {
    if (busy) {
      return
    }
    setFieldError(undefined)
    setConfirmError(undefined)
    setFormError(undefined)

    if (!isValidPassword(password)) {
      setFieldError(`Use at least ${PASSWORD_MIN_LENGTH} characters.`)
      return
    }
    if (password !== confirmPassword) {
      setConfirmError("Passwords don't match.")
      return
    }

    setBusy(true)
    try {
      await setPassword(password)
      showAppToast('Password updated.', 'success')
      router.back()
    } catch (error) {
      // Choosing the password the account already has is not a failure, so the screen closes.
      if (authErrorCode(error) === 'same_password') {
        showAppToast('Password updated.', 'success')
        router.back()
        return
      }
      setFormError(authErrorMessage(error))
      setBusy(false)
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Change password' }} />
      <KeyboardAwareScrollView
        style={[styles.screen, { backgroundColor: colors.background }]}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.form}>
          <Text style={[styles.intro, { color: colors.text }]}>
            Choose a new password for your account.
          </Text>
          <AuthField
            label="New password"
            value={password}
            onChangeText={setNewPassword}
            error={fieldError}
            secureTextEntry
            textContentType="newPassword"
            autoComplete="new-password"
            returnKeyType="next"
            onSubmitEditing={() => confirmPasswordRef.current?.focus()}
            ref={passwordRef}
          />
          <AuthField
            label="Confirm password"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            error={confirmError}
            secureTextEntry
            textContentType="newPassword"
            autoComplete="new-password"
            returnKeyType="done"
            onSubmitEditing={submit}
            ref={confirmPasswordRef}
          />
          <AuthButton label="Save password" onPress={submit} busy={busy} />

          {formError !== undefined ? (
            <Text
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={[styles.formError, { color: colors.dangerText }]}
            >
              {formError}
            </Text>
          ) : null}
        </View>
      </KeyboardAwareScrollView>
    </>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    padding: 24,
    ...authContentWidth,
  },
  form: {
    gap: 16,
  },
  intro: {
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 22,
  },
  formError: {
    fontFamily: fontFamily.body,
    fontSize: 15,
  },
})
