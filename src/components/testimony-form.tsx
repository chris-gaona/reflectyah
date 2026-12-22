import { Ionicons } from '@expo/vector-icons'
import { router, usePreventRemove } from 'expo-router'
import { useRef, useState } from 'react'
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import {
  KeyboardAwareScrollView,
  KeyboardToolbar,
} from 'react-native-keyboard-controller'

import {
  codePointLength,
  hasTestimonyErrors,
  normalizeTestimonyInput,
  TESTIMONY_BODY_MAX,
  validateTestimonyInput,
  type TestimonyFieldErrors,
} from '../lib/testimony-validation'
import type {
  Testimony,
  TestimonyInput,
  TestimonyStorage,
} from '../lib/testimony-types'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { MONTH_NAMES, occurredYearOptions } from '../lib/testimony-format'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'
import { AuthButton, AuthField } from './auth-form'
import { OptionPicker, type PickerOption } from './option-picker'

import { SettingsGroup } from './settings-group'

// Show the character count once the story is within this many characters of the limit.
const COUNT_WARNING_WITHIN = 500

// Month choices, January first. Values are 1 to 12 to match the database.
const MONTH_OPTIONS: PickerOption[] = MONTH_NAMES.map((name, index) => ({
  value: index + 1,
  label: name,
}))

type TestimonyFormProps = {
  // Null for a new testimony. The saved testimony when editing.
  initial: Testimony | null
  // The storage choice for a new testimony. Edits start from the saved choice.
  defaultStorage: TestimonyStorage
  // Persists the testimony. Throws if the save fails. The form closes itself after a successful save.
  onSave: (input: TestimonyInput, storage: TestimonyStorage) => Promise<void>
}

type FormValues = {
  title: string
  body: string
  // Null means not set. Both are chosen from predefined lists, so they are never free text.
  month: number | null
  year: number | null
  storage: TestimonyStorage
}

// A new testimony starts at the current month and year. An edit keeps what was saved, even if that is not set.
function valuesFrom(
  initial: Testimony | null,
  defaultStorage: TestimonyStorage,
): FormValues {
  const now = new Date()

  return {
    title: initial?.title ?? '',
    body: initial?.body ?? '',
    month: initial === null ? now.getMonth() + 1 : initial.occurredMonth,
    year: initial === null ? now.getFullYear() : initial.occurredYear,
    storage: initial?.storage ?? defaultStorage,
  }
}

function toInput(values: FormValues): TestimonyInput {
  return normalizeTestimonyInput({
    title: values.title,
    body: values.body,
    occurredYear: values.year,
    occurredMonth: values.month,
  })
}

// Create and edit share this form. The route decides what happens on save.
export function TestimonyForm({
  initial,
  defaultStorage,
  onSave,
}: TestimonyFormProps) {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const [baseline] = useState(() => valuesFrom(initial, defaultStorage))
  const [values, setValues] = useState<FormValues>(baseline)
  // Fixed when the form opens, so the list doesn't shift while it is open.
  const [yearOptions] = useState<PickerOption[]>(() =>
    occurredYearOptions().map(year => ({ value: year, label: String(year) })),
  )
  const [errors, setErrors] = useState<TestimonyFieldErrors>({})
  const [busy, setBusy] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  // Set when the user confirms a discard, so the screen can close without asking again.
  const [leaving, setLeaving] = useState(false)

  // A tap that ends a scroll can focus the story and open the keyboard. The story is locked while the page moves.
  const dragging = useRef(false)
  const momentum = useRef(false)
  const [pageMoving, setPageMoving] = useState(false)

  function setMoving(kind: 'drag' | 'momentum', active: boolean) {
    if (kind === 'drag') {
      dragging.current = active
    } else {
      momentum.current = active
    }

    setPageMoving(dragging.current || momentum.current)
  }

  const isDirty = (Object.keys(values) as (keyof FormValues)[]).some(
    key => values[key] !== baseline[key],
  )

  const disablePrevention = usePreventRemove(
    isDirty && !leaving,
    ({ repeat }) => {
      Alert.alert(
        'Discard changes?',
        'Your edits to this testimony will be lost.',
        [
          { text: 'Keep editing', style: 'cancel' },
          {
            text: 'Discard',
            style: 'destructive',
            onPress: () => {
              setLeaving(true)
              repeat()
            },
          },
        ],
      )
    },
  )

  const bodyLength = codePointLength(values.body)
  const canSave = !busy && values.body.trim() !== ''

  function update(
    patch: Partial<FormValues>,
    clearErrors: (keyof TestimonyFieldErrors)[],
  ) {
    setValues(current => ({ ...current, ...patch }))
    setSaveFailed(false)

    if (clearErrors.length > 0) {
      setErrors(current => {
        const next = { ...current }
        for (const key of clearErrors) {
          delete next[key]
        }
        return next
      })
    }
  }

  async function persist(input: TestimonyInput) {
    setBusy(true)
    setSaveFailed(false)

    try {
      await onSave(input, values.storage)
    } catch {
      setSaveFailed(true)
      setBusy(false)
      return
    }

    // Turn off the discard prompt before leaving, so the close doesn't ask again.
    setLeaving(true)
    disablePrevention()
    router.back()
  }

  function submit() {
    if (!canSave) {
      return
    }

    const input = toInput(values)
    const found = validateTestimonyInput(input)
    setErrors(found)

    if (hasTestimonyErrors(found)) {
      return
    }

    // Moving a synced testimony to this device removes the account copy, so confirm first.
    if (initial?.storage === 'synced' && values.storage === 'device_only') {
      Alert.alert(
        'Remove from your account?',
        'This removes the copy from your account. Other devices keep their copy until they sync.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Only on this device',
            style: 'destructive',
            onPress: () => {
              void persist(input)
            },
          },
        ],
      )
      return
    }

    void persist(input)
  }

  return (
    <>
      <KeyboardAwareScrollView
        style={[styles.screen, { backgroundColor: colors.background }]}
        // Pads past the Android navigation bar so Save isn't pinned against it.
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 24 + insets.bottom },
        ]}
        keyboardShouldPersistTaps="handled"
        onScrollBeginDrag={() => {
          setMoving('drag', true)
        }}
        onScrollEndDrag={() => {
          setMoving('drag', false)
        }}
        onMomentumScrollBegin={() => {
          setMoving('momentum', true)
        }}
        onMomentumScrollEnd={() => {
          setMoving('momentum', false)
        }}
      >
        <View style={styles.section}>
          <AuthField
            label="Title (optional)"
            value={values.title}
            onChangeText={text => {
              update({ title: text }, ['title'])
            }}
            error={errors.title}
            autoCapitalize="words"
            returnKeyType="next"
            maxLength={200}
          />

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.text }]}>
              Your story
            </Text>
            <TextInput
              accessibilityLabel="Your story"
              value={values.body}
              onChangeText={text => {
                update({ body: text }, ['body'])
              }}
              multiline
              editable={!pageMoving}
              // The field grows with its text and the form scrolls it. An inner scroll here fights the page scroll and can open the keyboard.
              scrollEnabled={false}
              textAlignVertical="top"
              placeholder="Tell what happened and what it meant to you"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.bodyInput,
                {
                  color: colors.text,
                  backgroundColor: colors.surface,
                  borderColor:
                    errors.body !== undefined
                      ? colors.dangerText
                      : colors.border,
                },
              ]}
            />
            {errors.body !== undefined ? (
              <Text
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                style={[styles.error, { color: colors.dangerText }]}
              >
                {errors.body}
              </Text>
            ) : null}
            {bodyLength >= TESTIMONY_BODY_MAX - COUNT_WARNING_WITHIN ? (
              <Text
                accessibilityLiveRegion="polite"
                style={[styles.count, { color: colors.textMuted }]}
              >
                {`${bodyLength.toLocaleString('en-US')} of ${TESTIMONY_BODY_MAX.toLocaleString('en-US')} characters`}
              </Text>
            ) : null}
          </View>

          <View style={styles.dateRow}>
            <OptionPicker
              label="Month"
              value={values.month}
              options={MONTH_OPTIONS}
              onChange={month => {
                update({ month }, ['occurred'])
              }}
            />
            <OptionPicker
              label="Year"
              value={values.year}
              options={yearOptions}
              onChange={year => {
                update({ year }, ['occurred'])
              }}
            />
          </View>
          {errors.occurred !== undefined ? (
            <Text
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={[styles.error, { color: colors.dangerText }]}
            >
              {errors.occurred}
            </Text>
          ) : null}
        </View>

        <SettingsGroup footer="Only on this device is never uploaded. Device backups can still keep a copy.">
          <StorageOption
            label="Saved to my account"
            icon="cloud-done-outline"
            selected={values.storage === 'synced'}
            onSelect={() => {
              update({ storage: 'synced' }, [])
            }}
          />
          <StorageOption
            label="Only on this device"
            icon="lock-closed-outline"
            selected={values.storage === 'device_only'}
            onSelect={() => {
              update({ storage: 'device_only' }, [])
            }}
          />
        </SettingsGroup>

        {saveFailed ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[styles.error, { color: colors.dangerText }]}
          >
            {"We couldn't save your testimony. Try again."}
          </Text>
        ) : null}

        <AuthButton
          label="Save"
          onPress={submit}
          disabled={!canSave}
          busy={busy}
          accessibilityHint="Saves this testimony"
        />
      </KeyboardAwareScrollView>
      {/* Done bar above the keyboard. The story field is multiline, so it has no return key that closes the keyboard. */}
      <KeyboardToolbar>
        <KeyboardToolbar.Done text="Done" />
      </KeyboardToolbar>
    </>
  )
}

type StorageOptionProps = {
  label: string
  icon: 'cloud-done-outline' | 'lock-closed-outline'
  selected: boolean
  onSelect: () => void
}

// A radio row. The whole row is the touch target, at least 48 dp tall.
function StorageOption({
  label,
  icon,
  selected,
  onSelect,
}: StorageOptionProps) {
  const colors = useThemeColors()

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      onPress={onSelect}
      style={({ pressed }) => [styles.option, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Ionicons name={icon} size={22} color={colors.text} />
      <Text style={[styles.optionLabel, { color: colors.text }]}>{label}</Text>
      <Ionicons
        name={selected ? 'radio-button-on' : 'radio-button-off'}
        size={22}
        color={selected ? colors.text : colors.textMuted}
        importantForAccessibility="no"
        accessibilityElementsHidden
      />
    </Pressable>
  )
}

// Header button that closes the form. It goes through the discard prompt when there are unsaved edits.
export function TestimonyCancelButton() {
  const colors = useThemeColors()

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Cancel"
      accessibilityHint="Closes without saving"
      onPress={() => router.back()}
      hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
      style={({ pressed }) => [styles.cancel, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Text style={[styles.cancelLabel, { color: colors.text }]}>Cancel</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    padding: 24,
    gap: 24,
  },
  section: {
    gap: 16,
  },
  field: {
    gap: 6,
  },
  label: {
    fontFamily: fontFamily.body,
    fontSize: 15,
  },
  bodyInput: {
    minHeight: 200,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 22,
  },
  error: {
    fontFamily: fontFamily.body,
    fontSize: 14,
  },
  count: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    textAlign: 'right',
  },
  dateRow: {
    flexDirection: 'row',
    gap: 12,
  },
  option: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  optionLabel: {
    flex: 1,
    fontFamily: fontFamily.body,
    fontSize: 16,
  },
  cancel: {
    minHeight: 44,
    justifyContent: 'center',
    // Native headers sit the label close to the edge, so it needs its own padding, most of all on iOS.
    paddingHorizontal: 16,
  },
  cancelLabel: {
    fontFamily: fontFamily.body,
    fontSize: 16,
  },
})
