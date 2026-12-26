import { Stack } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'

import { useAppToast } from '../components/app-toast-provider'
import { returnToSearch } from '../lib/navigation'
import {
  AuthButton,
  AuthField,
  authContentWidth,
} from '../components/auth-form'
import {
  sendPasswordResetCode,
  setPassword as savePassword,
  verifyPasswordResetCode,
} from '../lib/auth'
import { resendLabel, useResendCooldown } from '../hooks/use-resend-cooldown'
import { authErrorCode, authErrorMessage } from '../lib/auth-errors'
import {
  isValidCode,
  isValidEmail,
  isValidPassword,
  normalizeEmail,
  CODE_LENGTH,
  PASSWORD_MIN_LENGTH,
} from '../lib/auth-validation'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

type Step = 'email' | 'code' | 'password'

// Resets a forgotten password with a 6-digit code sent to the email. Confirming the code
// signs the user in, so the last step only sets the new password.
export default function ForgotPasswordScreen() {
  const colors = useThemeColors()
  const showAppToast = useAppToast()
  const resendCooldown = useResendCooldown()

  const [step, setStep] = useState<Step>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fieldError, setFieldError] = useState<string>()
  const [confirmError, setConfirmError] = useState<string>()
  const [formError, setFormError] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const [busy, setBusy] = useState(false)

  function clearErrors() {
    setFieldError(undefined)
    setConfirmError(undefined)
    setFormError(undefined)
    setNotice(undefined)
  }

  function showFormError(error: unknown) {
    setFormError(authErrorMessage(error))
  }

  // Step 1: email the code. The same message shows whether or not the account exists.
  async function submitEmail() {
    if (busy) {
      return
    }
    clearErrors()

    if (!isValidEmail(email)) {
      setFieldError('Enter a valid email address.')
      return
    }

    const address = normalizeEmail(email)
    setBusy(true)
    try {
      await sendPasswordResetCode(address)
      resendCooldown.start()
      setEmail(address)
      setStep('code')
    } catch (error) {
      showFormError(error)
    } finally {
      setBusy(false)
    }
  }

  // Step 2: check the code. This signs the user in.
  // Takes the code as an argument so the auto-submit can pass the value it just received, before state updates.
  async function submitCode(value = code) {
    if (busy) {
      return
    }
    clearErrors()

    if (!isValidCode(value)) {
      setFieldError('Enter the 6-digit code from your email.')
      return
    }

    setBusy(true)
    try {
      await verifyPasswordResetCode(email, value.trim())
      setCode('')
      setStep('password')
    } catch (error) {
      showFormError(error)
    } finally {
      setBusy(false)
    }
  }

  async function resendCode() {
    if (busy) {
      return
    }
    clearErrors()

    setBusy(true)
    try {
      await sendPasswordResetCode(email)
      resendCooldown.start()
      setNotice('A new code is on its way.')
    } catch (error) {
      showFormError(error)
    } finally {
      setBusy(false)
    }
  }

  // Step 3: set the new password, then close the reset screens and go back to the search landing.
  async function submitPassword() {
    if (busy) {
      return
    }
    clearErrors()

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
      await savePassword(password)
      showAppToast("Password updated. You're signed in.", 'success')
      returnToSearch()
    } catch (error) {
      // Choosing the password the account already has still leaves the user signed in, so it counts as done.
      if (authErrorCode(error) === 'same_password') {
        showAppToast("You're signed in.", 'success')
        returnToSearch()
        return
      }
      showFormError(error)
      setBusy(false)
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Reset password' }} />
      <KeyboardAwareScrollView
        style={[styles.screen, { backgroundColor: colors.background }]}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.form}>
          {step === 'email' ? (
            <>
              <Text style={[styles.intro, { color: colors.text }]}>
                Enter your email and we’ll send you a code to reset your
                password.
              </Text>
              <AuthField
                label="Email"
                value={email}
                onChangeText={setEmail}
                error={fieldError}
                textContentType="emailAddress"
                autoComplete="email"
                keyboardType="email-address"
                returnKeyType="send"
                onSubmitEditing={submitEmail}
              />
              <AuthButton label="Send code" onPress={submitEmail} busy={busy} />
            </>
          ) : null}

          {step === 'code' ? (
            <>
              <Text style={[styles.intro, { color: colors.text }]}>
                {`Enter the 6-digit code we sent to ${email}.`}
              </Text>
              <AuthField
                label="Code"
                value={code}
                // Submits as soon as six digits are in, including a paste or an autofill.
                onChangeText={text => {
                  setCode(text)
                  if (isValidCode(text)) {
                    submitCode(text)
                  }
                }}
                error={fieldError}
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                keyboardType="number-pad"
                returnKeyType="done"
                onSubmitEditing={() => submitCode()}
                autoFocus
                maxLength={CODE_LENGTH}
              />
              <AuthButton
                label="Confirm code"
                onPress={() => submitCode()}
                busy={busy}
              />
              <AuthButton
                label={resendLabel(resendCooldown.secondsLeft)}
                variant="secondary"
                onPress={resendCode}
                disabled={busy || resendCooldown.secondsLeft > 0}
                dimWhenDisabled={false}
              />
            </>
          ) : null}

          {step === 'password' ? (
            <>
              <Text style={[styles.intro, { color: colors.text }]}>
                Choose a new password. You’ll be signed in on this device.
              </Text>
              <AuthField
                label="New password"
                value={password}
                onChangeText={setPassword}
                error={fieldError}
                secureTextEntry
                textContentType="newPassword"
                autoComplete="new-password"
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
                onSubmitEditing={submitPassword}
              />
              <AuthButton
                label="Save password"
                onPress={submitPassword}
                busy={busy}
              />
            </>
          ) : null}

          {notice !== undefined ? (
            <Text
              accessibilityRole="text"
              accessibilityLiveRegion="polite"
              style={[styles.notice, { color: colors.textMuted }]}
            >
              {notice}
            </Text>
          ) : null}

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
  notice: {
    fontFamily: fontFamily.body,
    fontSize: 15,
  },
  formError: {
    fontFamily: fontFamily.body,
    fontSize: 15,
  },
})
