import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'

import { useAppToast } from '../components/app-toast-provider'
import {
  AuthButton,
  AuthField,
  AuthLink,
  authContentWidth,
} from '../components/auth-form'
import { useResendCooldown, resendLabel } from '../hooks/use-resend-cooldown'
import { sendSignInCode, verifySignInCode } from '../lib/auth'
import { authErrorMessage } from '../lib/auth-errors'
import {
  CODE_LENGTH,
  isValidCode,
  isValidEmail,
  normalizeEmail,
} from '../lib/auth-validation'
import { returnToSearch } from '../lib/navigation'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

type Step = 'email' | 'code'

// Passwordless sign-in for accounts that were created without a password.
// Sends a 6-digit code to an existing account. It never creates one.
export default function SignInCodeScreen() {
  const colors = useThemeColors()
  const showAppToast = useAppToast()
  const resendCooldown = useResendCooldown()

  // Sign-in and sign-up pass the address along, so the user doesn't retype it.
  const params = useLocalSearchParams<{ email?: string }>()
  const [step, setStep] = useState<Step>('email')
  const [email, setEmail] = useState(params.email ?? '')
  const [code, setCode] = useState('')
  const [fieldError, setFieldError] = useState<string>()
  const [formError, setFormError] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const [busy, setBusy] = useState(false)

  function clearErrors() {
    setFieldError(undefined)
    setFormError(undefined)
    setNotice(undefined)
  }

  function showFormError(error: unknown) {
    setFormError(authErrorMessage(error))
  }

  // Step 1: email the code.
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
      await sendSignInCode(address)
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
      await verifySignInCode(email, value.trim())
      showAppToast("You're signed in.", 'success')
      returnToSearch()
    } catch (error) {
      showFormError(error)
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
      await sendSignInCode(email)
      resendCooldown.start()
      setNotice('A new code is on its way.')
    } catch (error) {
      showFormError(error)
    } finally {
      setBusy(false)
    }
  }

  function useDifferentEmail() {
    clearErrors()
    setCode('')
    setStep('email')
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Sign in with a code' }} />
      <KeyboardAwareScrollView
        style={[styles.screen, { backgroundColor: colors.background }]}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.form}>
          {step === 'email' ? (
            <>
              <Text style={[styles.intro, { color: colors.text }]}>
                Enter your email and we’ll send you a code to sign in.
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
                autoFocus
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
              <AuthLink
                label="Use a different email"
                onPress={useDifferentEmail}
              />
            </>
          ) : null}

          {step === 'email' ? (
            <AuthLink
              label="Sign in with a password"
              onPress={() =>
                router.replace({ pathname: '/sign-in', params: { email } })
              }
            />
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
