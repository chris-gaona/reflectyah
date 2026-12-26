import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useRef, useState } from 'react'
import { StyleSheet, View, type TextInputInstance } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'

import { useAppToast } from '../components/app-toast-provider'
import {
  AuthButton,
  AuthField,
  authContentWidth,
} from '../components/auth-form'
import { useAuth } from '../hooks/use-auth'
import { useFocusAfterTransition } from '../hooks/use-focus-after-transition'
import { FULL_NAME_MAX_LENGTH, saveFullName } from '../lib/profile'
import { useThemeColors } from '../theme/use-theme-colors'

// The name the account screen had when this opened. Passed as a param, so this screen never waits on a load.
type ChangeNameParams = { name?: string }

// Saves the full name to the signed-in user's profile. On success the screen closes back to the account screen.
export default function ChangeNameScreen() {
  const colors = useThemeColors()
  const showAppToast = useAppToast()
  const { user } = useAuth()
  const { name } = useLocalSearchParams<ChangeNameParams>()
  const nameRef = useRef<TextInputInstance>(null)

  useFocusAfterTransition(nameRef)

  const [fullName, setFullName] = useState(name ?? '')
  const [fieldError, setFieldError] = useState<string>()
  const [busy, setBusy] = useState(false)

  const trimmed = fullName.trim()
  const canSave = !busy && trimmed !== '' && user !== null

  async function submit() {
    if (!canSave || user === null) {
      return
    }
    setFieldError(undefined)
    setBusy(true)
    try {
      await saveFullName(user.id, trimmed)
      showAppToast('Name saved.', 'success')
      router.back()
    } catch {
      setFieldError(
        "We couldn't save your name. Check your connection and try again.",
      )
      setBusy(false)
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Full name' }} />
      <KeyboardAwareScrollView
        style={[styles.screen, { backgroundColor: colors.background }]}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.form}>
          <AuthField
            label="Full name"
            value={fullName}
            onChangeText={text => {
              setFullName(text)
              setFieldError(undefined)
            }}
            error={fieldError}
            textContentType="name"
            autoComplete="name"
            autoCapitalize="words"
            returnKeyType="done"
            onSubmitEditing={submit}
            maxLength={FULL_NAME_MAX_LENGTH}
            ref={nameRef}
          />
          <AuthButton
            label="Save name"
            onPress={submit}
            disabled={!canSave}
            busy={busy}
            accessibilityHint="Saves your full name to your profile"
          />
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
})
