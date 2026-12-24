import { router, Stack } from 'expo-router'
import { useRef, useState } from 'react'
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  type TextInputInstance,
} from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'

import { AuthButton, AuthField } from '../components/auth-form'
import { useAppToast } from '../components/app-toast-provider'
import {
  ensureSession,
  linkEmail,
  setPassword as savePassword,
  verifyEmailCode,
} from '../lib/auth'
import { authErrorCode, authErrorMessage } from '../lib/auth-errors'
import { returnToSearch } from '../lib/navigation'
import {
  CODE_LENGTH,
  PASSWORD_MIN_LENGTH,
  isValidCode,
  isValidEmail,
  isValidPassword,
  normalizeEmail,
} from '../lib/auth-validation'
import { useAuth } from '../hooks/use-auth'
import { resendLabel, useResendCooldown } from '../hooks/use-resend-cooldown'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Sign-up converts the anonymous account instead of creating a new one, so
// search quota and anything else tied to this user carry over.
type Step = 'email' | 'code' | 'password'

// Error codes that mean "this email already belongs to an account".
const EXISTING_ACCOUNT_CODES = new Set(['email_exists', 'user_already_exists'])

const STEP_NUMBER: Record<Step, number> = { email: 1, code: 2, password: 3 }
const TOTAL_STEPS = 3

export default function SignUpScreen() {
  const colors = useThemeColors()
  const { isReady, user, isAnonymous } = useAuth()

  const [step, setStep] = useState<Step>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fieldError, setFieldError] = useState<string>()
  const [confirmError, setConfirmError] = useState<string>()
  const [formError, setFormError] = useState<string>()
  const [formErrorCode, setFormErrorCode] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const [busy, setBusy] = useState(false)
  const showAppToast = useAppToast()
  const resendCooldown = useResendCooldown()
  const confirmPasswordRef = useRef<TextInputInstance>(null)

  if (!isReady) {
    return (
      <>
        <Stack.Screen options={{ title: 'Create account' }} />
        <View style={[styles.center, { backgroundColor: colors.background }]}>
          <ActivityIndicator color={colors.text} />
        </View>
      </>
    )
  }

  // Only on the email step. Confirming the code converts the anonymous user, which makes
  // isAnonymous false mid-flow, so this guard must not fire during the code or password steps.
  if (step === 'email' && user !== null && !isAnonymous) {
    return (
      <>
        <Stack.Screen options={{ title: 'Create account' }} />
        <KeyboardAwareScrollView
          style={[styles.screen, { backgroundColor: colors.background }]}
          contentContainerStyle={styles.content}
        >
          <Text style={[styles.intro, { color: colors.text }]}>
            You already have an account.
          </Text>
          <AuthButton label="Done" onPress={() => router.back()} />
        </KeyboardAwareScrollView>
      </>
    )
  }

  function clearErrors() {
    setFieldError(undefined)
    setConfirmError(undefined)
    setFormError(undefined)
    setFormErrorCode(undefined)
    setNotice(undefined)
  }

  function showFormError(error: unknown) {
    setFormError(authErrorMessage(error))
    setFormErrorCode(authErrorCode(error))
  }

  // Step 1: create the anonymous session if needed, then email a code.
  async function sendCode(address: string) {
    await ensureSession()
    await linkEmail(address)
  }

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
      await sendCode(address)
      resendCooldown.start()
      setEmail(address)
      setStep('code')
    } catch (error) {
      showFormError(error)
    } finally {
      setBusy(false)
    }
  }

  // Step 2: check the emailed code. Supabase confirms the address on success.
  async function submitCode() {
    if (busy) {
      return
    }
    clearErrors()

    if (!isValidCode(code)) {
      setFieldError('Enter the 6-digit code from your email.')
      return
    }

    setBusy(true)
    try {
      await verifyEmailCode(email, code.trim())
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
      await linkEmail(email)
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

  // Step 3: set the password. This completes the account.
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
      showAppToast('Account created. Welcome to ReflectYah!', 'success')
      returnToSearch()
    } catch (error) {
      showFormError(error)
      setBusy(false)
    }
  }

  const showExistingAccountAction =
    formErrorCode !== undefined && EXISTING_ACCOUNT_CODES.has(formErrorCode)

  return (
    <>
      <Stack.Screen options={{ title: 'Create account' }} />
      <KeyboardAwareScrollView
        style={[styles.screen, { backgroundColor: colors.background }]}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.form}>
          <Text
            accessibilityLabel={`Step ${STEP_NUMBER[step]} of ${TOTAL_STEPS}`}
            style={[styles.progress, { color: colors.textMuted }]}
          >
            {`Step ${STEP_NUMBER[step]} of ${TOTAL_STEPS}`}
          </Text>

          {step === 'email' ? (
            <>
              <Text style={[styles.intro, { color: colors.text }]}>
                Create an account to keep your testimonies and reach them from
                any device. We’ll send a code to confirm your email.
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
              <AuthButton
                label="Use a different email"
                variant="secondary"
                onPress={useDifferentEmail}
                disabled={busy}
              />
            </>
          ) : null}

          {step === 'password' ? (
            <>
              <Text style={[styles.intro, { color: colors.text }]}>
                Choose a password for your account.
              </Text>
              <AuthField
                label="Password"
                value={password}
                onChangeText={setPassword}
                error={fieldError}
                secureTextEntry
                textContentType="newPassword"
                autoComplete="new-password"
                autoFocus
                returnKeyType="next"
                onSubmitEditing={() => confirmPasswordRef.current?.focus()}
              />
              <AuthField
                ref={confirmPasswordRef}
                label="Confirm password"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                error={confirmError}
                secureTextEntry
                textContentType="newPassword"
                autoComplete="new-password"
                returnKeyType="go"
                onSubmitEditing={submitPassword}
              />
              <AuthButton
                label="Create account"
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

          {showExistingAccountAction ? (
            <AuthButton
              label="Sign in instead"
              variant="secondary"
              onPress={() => router.replace('/sign-in')}
            />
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
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  form: {
    gap: 16,
  },
  progress: {
    fontFamily: fontFamily.body,
    fontSize: 14,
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
