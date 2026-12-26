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
import { useAuth } from '../hooks/use-auth'
import { useFocusAfterTransition } from '../hooks/use-focus-after-transition'
import { resendLabel, useResendCooldown } from '../hooks/use-resend-cooldown'
import { linkEmail, verifyEmailCode } from '../lib/auth'
import { authErrorMessage } from '../lib/auth-errors'
import {
  CODE_LENGTH,
  isValidCode,
  isValidEmail,
  normalizeEmail,
} from '../lib/auth-validation'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

type Step = 'email' | 'code'

// Changes the signed-in account's email. Supabase emails a 6-digit code to the new
// address, and the change only takes effect once that code is confirmed.
export default function ChangeEmailScreen() {
  const colors = useThemeColors()
  const { user } = useAuth()
  const showAppToast = useAppToast()
  const resendCooldown = useResendCooldown()
  const emailRef = useRef<TextInputInstance>(null)

  useFocusAfterTransition(emailRef)

  const [step, setStep] = useState<Step>('email')
  const [email, setEmail] = useState('')
  const [pendingEmail, setPendingEmail] = useState('')
  const [code, setCode] = useState('')
  const [fieldError, setFieldError] = useState<string>()
  const [formError, setFormError] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const [busy, setBusy] = useState(false)

  // Step 1: send the code to the new address.
  async function submitEmail() {
    if (busy) {
      return
    }
    setFieldError(undefined)
    setFormError(undefined)
    setNotice(undefined)

    if (!isValidEmail(email)) {
      setFieldError('Enter a valid email address.')
      return
    }

    const address = normalizeEmail(email)
    if (address === user?.email?.toLowerCase()) {
      setFieldError('That is already your email address.')
      return
    }

    setBusy(true)
    try {
      await linkEmail(address)
      resendCooldown.start()
      setPendingEmail(address)
      setStep('code')
    } catch (error) {
      setFormError(authErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  // Step 2: confirm the code. On success the account uses the new address.
  async function submitCode() {
    if (busy) {
      return
    }
    setFieldError(undefined)
    setFormError(undefined)
    setNotice(undefined)

    if (!isValidCode(code)) {
      setFieldError('Enter the 6-digit code from your email.')
      return
    }

    setBusy(true)
    try {
      await verifyEmailCode(pendingEmail, code.trim())
      showAppToast('Email updated.', 'success')
      router.back()
    } catch (error) {
      setFormError(authErrorMessage(error))
      setBusy(false)
    }
  }

  async function resendCode() {
    if (busy) {
      return
    }
    setFormError(undefined)
    setNotice(undefined)

    setBusy(true)
    try {
      await linkEmail(pendingEmail)
      resendCooldown.start()
      setNotice('A new code is on its way.')
    } catch (error) {
      setFormError(authErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Change email' }} />
      <KeyboardAwareScrollView
        style={[styles.screen, { backgroundColor: colors.background }]}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.form}>
          {step === 'email' ? (
            <>
              <Text style={[styles.intro, { color: colors.text }]}>
                {`Your email is ${user?.email ?? 'not set'}. Enter the new address and we’ll send a code to confirm it.`}
              </Text>
              <AuthField
                label="New email"
                value={email}
                onChangeText={setEmail}
                error={fieldError}
                textContentType="emailAddress"
                autoComplete="email"
                keyboardType="email-address"
                returnKeyType="send"
                onSubmitEditing={submitEmail}
                ref={emailRef}
              />
              <AuthButton label="Send code" onPress={submitEmail} busy={busy} />
            </>
          ) : null}

          {step === 'code' ? (
            <>
              <Text style={[styles.intro, { color: colors.text }]}>
                {`Enter the 6-digit code we sent to ${pendingEmail}.`}
              </Text>
              <AuthField
                label="Code"
                value={code}
                onChangeText={setCode}
                error={fieldError}
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                keyboardType="number-pad"
                returnKeyType="done"
                onSubmitEditing={submitCode}
                autoFocus
                maxLength={CODE_LENGTH}
              />
              <AuthButton
                label="Confirm code"
                onPress={submitCode}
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
