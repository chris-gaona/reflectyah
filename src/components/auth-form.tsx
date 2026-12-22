import { forwardRef } from 'react'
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

import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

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
    },
    ref,
  ) {
    const colors = useThemeColors()
    const hasError = error !== undefined && error !== ''

    return (
      <View style={styles.field}>
        <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={secureTextEntry}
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
}

// Text-only action for a secondary path. It keeps a 48 dp touch target but reads as a link, not a button.
export function AuthLink({ label, onPress, accessibilityHint }: AuthLinkProps) {
  const colors = useThemeColors()

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      style={({ pressed }) => [styles.link, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Text style={[styles.linkText, { color: colors.text }]}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  field: {
    gap: 6,
  },
  link: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkText: {
    fontFamily: fontFamily.body,
    fontSize: 16,
    textDecorationLine: 'underline',
    textAlign: 'center',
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
