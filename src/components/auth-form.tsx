import { forwardRef, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type ReturnKeyTypeOptions,
  type TextInputInstance,
} from 'react-native'

import { PASSWORD_MIN_LENGTH, isValidPassword } from '../lib/auth-validation'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Spread into an auth screen's scroll content. Caps the form at a readable width on wide web windows. Phones are narrower, so native is unchanged.
export const authContentWidth = {
  width: '100%',
  maxWidth: 440,
  alignSelf: 'center',
} as const

type AuthFieldProps = {
  label: string
  value: string
  onChangeText: (text: string) => void
  error?: string
  secureTextEntry?: boolean
  textContentType?:
    | 'emailAddress'
    | 'password'
    | 'newPassword'
    | 'oneTimeCode'
    | 'name'
    | 'none'
  autoComplete?:
    'email' | 'password' | 'new-password' | 'one-time-code' | 'name' | 'off'
  // Defaults to none, which suits emails and codes. Use words for a name.
  autoCapitalize?: 'none' | 'words'
  keyboardType?: KeyboardTypeOptions
  returnKeyType?: ReturnKeyTypeOptions
  onSubmitEditing?: () => void
  // Only for a field the user arrives at directly, such as the code step after sending a code.
  autoFocus?: boolean
  // Caps how many characters the field accepts while typing.
  maxLength?: number
  // Adds a Show/Hide control to a secure field, so people can check what they typed.
  showPasswordToggle?: boolean
}

// Visible label above the input, so the field name never depends on placeholder text.
// Errors are announced as they appear. The ref reaches the TextInput, so a screen can focus the next field.
export const AuthField = forwardRef<TextInputInstance, AuthFieldProps>(
  function AuthField(
    {
      label,
      value,
      onChangeText,
      error,
      secureTextEntry = false,
      textContentType = 'none',
      autoComplete = 'off',
      autoCapitalize = 'none',
      keyboardType = 'default',
      returnKeyType = 'next',
      onSubmitEditing,
      autoFocus = false,
      maxLength,
      showPasswordToggle = false,
    },
    ref,
  ) {
    const colors = useThemeColors()
    const [revealed, setRevealed] = useState(false)
    const hasError = error !== undefined && error !== ''
    const hasToggle = showPasswordToggle && secureTextEntry

    return (
      <View style={styles.field}>
        <View style={styles.labelRow}>
          <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
          {hasToggle ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${revealed ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
              accessibilityState={{ checked: revealed }}
              hitSlop={8}
              onPress={() => setRevealed(current => !current)}
              style={({ pressed }) => [
                styles.toggle,
                { opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Text style={[styles.toggleText, { color: colors.text }]}>
                {revealed ? 'Hide' : 'Show'}
              </Text>
            </Pressable>
          ) : null}
        </View>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={secureTextEntry && !revealed}
          textContentType={textContentType}
          autoComplete={autoComplete}
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
          keyboardType={keyboardType}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          autoFocus={autoFocus}
          maxLength={maxLength}
          style={[
            styles.input,
            {
              color: colors.text,
              backgroundColor: colors.surface,
              borderColor: hasError ? colors.dangerText : colors.border,
            },
          ]}
          placeholderTextColor={colors.textMuted}
        />
        {hasError ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[styles.error, { color: colors.dangerText }]}
          >
            {error}
          </Text>
        ) : null}
      </View>
    )
  },
)

type AuthButtonProps = {
  label: string
  onPress: () => void
  disabled?: boolean
  busy?: boolean
  variant?: 'primary' | 'secondary'
  accessibilityHint?: string
  // Dimming is the default cue for an inactive button. Set false when the label itself explains the wait,
  // such as a resend countdown, so the text keeps full contrast.
  dimWhenDisabled?: boolean
}

// Full-width button with a 48 dp minimum height. Busy shows a spinner and blocks repeat taps.
export function AuthButton({
  label,
  onPress,
  disabled = false,
  busy = false,
  variant = 'primary',
  accessibilityHint,
  dimWhenDisabled = true,
}: AuthButtonProps) {
  const colors = useThemeColors()
  const isPrimary = variant === 'primary'
  const isDisabled = disabled || busy

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        isPrimary
          ? { backgroundColor: colors.accent, borderColor: colors.accent }
          : { backgroundColor: 'transparent', borderColor: colors.border },
        {
          opacity: isDisabled && dimWhenDisabled ? 0.5 : pressed ? 0.8 : 1,
        },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={isPrimary ? colors.onAccent : colors.text} />
      ) : (
        <Text
          style={[
            styles.buttonText,
            { color: isPrimary ? colors.onAccent : colors.text },
          ]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  )
}

type AuthLinkProps = {
  label: string
  onPress: () => void
  accessibilityHint?: string
  // 'end' pins the link to the right edge, for links that belong to the field above them.
  align?: 'center' | 'end'
  // Off for links placed where the text alone reads as a link. Keep it on when it's the only cue.
  underline?: boolean
  // 'small' for a link that sits under a field. The touch target stays 48 dp.
  size?: 'default' | 'small'
}

// Text-only action for a secondary path. It keeps a 48 dp touch target but reads as a link, not a button.
export function AuthLink({
  label,
  onPress,
  accessibilityHint,
  align = 'center',
  underline = true,
  size = 'default',
}: AuthLinkProps) {
  const colors = useThemeColors()
  const alignEnd = align === 'end'

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      style={({ pressed }) => [
        styles.link,
        alignEnd ? styles.linkEnd : null,
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <Text
        style={[
          styles.linkText,
          {
            color: colors.text,
            fontSize: size === 'small' ? 13 : 16,
            textAlign: alignEnd ? 'right' : 'center',
            textDecorationLine: underline ? 'underline' : 'none',
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  )
}

type AuthDividerProps = {
  label: string
}

// A labeled rule that separates the main sign-in from the alternatives below it.
export function AuthDivider({ label }: AuthDividerProps) {
  const colors = useThemeColors()

  return (
    <View style={styles.divider}>
      <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
      <Text style={[styles.dividerText, { color: colors.textMuted }]}>
        {label}
      </Text>
      <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
    </View>
  )
}

type PasswordChecklistProps = {
  password: string
}

// Live requirement list under a new-password field. Shows the rule before the user submits.
// The text and the check mark carry the state, so it doesn't rely on color.
export function PasswordChecklist({ password }: PasswordChecklistProps) {
  const colors = useThemeColors()
  const met = isValidPassword(password)

  return (
    <Text
      accessibilityLiveRegion="polite"
      accessibilityLabel={`Password requirement: at least ${PASSWORD_MIN_LENGTH} characters. ${met ? 'Met.' : 'Not met yet.'}`}
      style={[
        styles.requirement,
        { color: met ? colors.text : colors.textMuted },
      ]}
    >
      {`${met ? '✓' : '○'} At least ${PASSWORD_MIN_LENGTH} characters`}
    </Text>
  )
}

const styles = StyleSheet.create({
  field: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  toggle: {
    minHeight: 48,
    minWidth: 48,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  toggleText: {
    fontFamily: fontFamily.body,
    fontSize: 15,
    textDecorationLine: 'underline',
  },
  requirement: {
    fontFamily: fontFamily.body,
    fontSize: 14,
  },
  link: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkEnd: {
    alignSelf: 'flex-end',
    alignItems: 'flex-end',
  },
  linkText: {
    fontFamily: fontFamily.body,
    fontSize: 16,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  dividerText: {
    fontFamily: fontFamily.body,
    fontSize: 14,
  },
  label: {
    fontFamily: fontFamily.body,
    fontSize: 15,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontFamily: fontFamily.body,
    fontSize: 16,
  },
  error: {
    fontFamily: fontFamily.body,
    fontSize: 14,
  },
  button: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 24,
    paddingHorizontal: 20,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontFamily: fontFamily.title,
    fontSize: 16,
    textAlign: 'center',
  },
})
