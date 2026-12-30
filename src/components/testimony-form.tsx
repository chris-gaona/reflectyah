import { FontAwesome6 } from '@expo/vector-icons'
import * as Sentry from '@sentry/react-native'
import { router, Stack, usePreventRemove } from 'expo-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  Alert,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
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
  TestimonyDraft,
  TestimonyDraftStore,
  TestimonyInput,
  TestimonyStorage,
} from '../lib/testimony-types'
import { useTestimonyDraft } from '../hooks/use-testimony-draft'
import { successHaptic } from '../lib/haptics'
import {
  matchWhenPreset,
  resolveWhenPreset,
  storyLabel,
  suggestTitle,
  WHEN_PRESETS,
} from '../lib/testimony-form-helpers'
import { bindStoryEditor } from '../lib/testimony-story-editor'
import { CENTERED } from '../lib/photo-focus'
import {
  chooseLibraryPhoto,
  takeTestimonyPhoto,
  discardPreparedPhoto,
  PhotoTooLargeError,
  preparePhoto,
  type PhotoChange,
} from '../lib/testimony-photo'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  MONTH_NAMES,
  occurredYearOptions,
  storageLabel,
} from '../lib/testimony-format'
import { fontFamily } from '../theme/typography'
import { FixedWidthIcon } from './fixed-width-icon'
import { useThemeColors } from '../theme/use-theme-colors'
import { AuthButton, AuthField } from './auth-form'
import { OptionPicker, type PickerOption } from './option-picker'

import { SettingsGroup, SettingsRow } from './settings-group'
import { PhotoFocusPicker } from './photo-focus-picker'

// Show the character count once the story is within this many characters of the limit.
const COUNT_WARNING_WITHIN = 500

// Room the Done bar takes above the keyboard: 42 pt, plus the 11 pt it floats on iOS 26.
const DONE_BAR_SPACE = Platform.select({ ios: 53, android: 42, default: 0 })

// Margin kept between the focused title and whatever sits above the keyboard.
const FIELD_CLEARANCE = 24

// How long the saved confirmation stays on screen before the form closes.
const SAVED_PAUSE_MS = 700

// The draft spinner stays up at least this long, so a quick local write still shows it.
const DRAFT_SPINNER_MIN_MS = 400

// Calendar text for the saved date, such as "March 2025". Used under the date choices.
function describeWhen(month: number, year: number): string {
  return `${MONTH_NAMES[month - 1]} ${year}`
}

// Clock time for the draft note, such as "2:14 PM".
function formatSavedTime(date: Date): string {
  return date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  })
}

// The draft note. Before the first write it only says the text is kept; after, it also says when it was last saved.
function draftNoteText(isEdit: boolean, savedAt: Date | null): string {
  const lead = isEdit ? 'Unsaved changes' : 'Draft'

  if (savedAt === null) {
    return `${lead}. Your changes are kept on this device until you save.`
  }

  return `${lead} saved on this device at ${formatSavedTime(savedAt)}. It stays until you save.`
}

// The short label shown in the header while there are unsaved changes. The full note is read by screen readers.
function draftStatusLabel(isEdit: boolean): string {
  return isEdit ? 'Unsaved changes' : 'Draft'
}

// A spinning glyph the same size as the check icon, shown while a draft write is in flight.
// It stays still when reduce motion is on.
function DraftSpinner({ color }: { color: string }) {
  const [spin] = useState(() => new Animated.Value(0))

  useEffect(() => {
    let active = true
    let loop: Animated.CompositeAnimation | null = null

    AccessibilityInfo.isReduceMotionEnabled().then(reduce => {
      if (!active || reduce) {
        return
      }

      loop = Animated.loop(
        Animated.timing(spin, {
          toValue: 1,
          duration: 900,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      )
      loop.start()
    })

    return () => {
      active = false
      loop?.stop()
    }
  }, [spin])

  return (
    <Animated.View
      style={{
        transform: [
          {
            rotate: spin.interpolate({
              inputRange: [0, 1],
              outputRange: ['0deg', '360deg'],
            }),
          },
        ],
      }}
    >
      <FontAwesome6
        name="spinner"
        size={14}
        color={color}
        importantForAccessibility="no"
        accessibilityElementsHidden
      />
    </Animated.View>
  )
}

// Header status for unsaved text. It is plain text, not a button. The header's shared glass background is hidden for it on iOS 26.
function DraftStatus({
  isEdit,
  savedAt,
  isSaving,
}: {
  isEdit: boolean
  savedAt: Date | null
  isSaving: boolean
}) {
  const colors = useThemeColors()

  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={draftNoteText(isEdit, savedAt)}
      accessibilityLiveRegion="polite"
      style={styles.draftStatus}
    >
      {isSaving ? (
        <DraftSpinner color={colors.textMuted} />
      ) : savedAt !== null ? (
        <FontAwesome6
          name="circle-check"
          size={14}
          color={colors.textMuted}
          importantForAccessibility="no"
          accessibilityElementsHidden
        />
      ) : null}
      <Text style={[styles.draftStatusLabel, { color: colors.textMuted }]}>
        {draftStatusLabel(isEdit)}
      </Text>
    </View>
  )
}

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
  // Persists the testimony and its photo change. Throws if the save fails. The form closes itself after a successful save.
  onSave: (
    input: TestimonyInput,
    storage: TestimonyStorage,
    photo: PhotoChange,
  ) => Promise<void>
  // Unsaved text from an earlier visit, restored into the form. Null when there is none.
  draft: TestimonyDraft | null
  // Where autosaved text goes. Its draft is cleared on save and on discard.
  draftStore: TestimonyDraftStore
}

type PhotoSource = 'camera' | 'library'

// The crop nudge plays once per app session, the first time a photo is shown in a form.
let focusNudgePlayed = false

// The photo the form shows. Staged photos are prepared files that no testimony points to yet.
type StagedPhoto = {
  mediaId: string
  localUri: string
  width: number | null
  height: number | null
  blurhash: string | null
  staged: boolean
  // Where the list crop sits. Moving it makes a new object with the same mediaId.
  focusX: number
  focusY: number
}

type FormValues = {
  title: string
  body: string
  // Null means not set. Both are chosen from predefined lists, so they are never free text.
  month: number | null
  year: number | null
  storage: TestimonyStorage
  photo: StagedPhoto | null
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
    photo:
      initial?.photo == null
        ? null
        : {
            mediaId: initial.photo.id,
            localUri: initial.photo.localUri,
            width: initial.photo.width,
            height: initial.photo.height,
            blurhash: initial.photo.blurhash,
            staged: false,
            focusX: initial.photo.focusX,
            focusY: initial.photo.focusY,
          },
  }
}

// Compares by identity: the baseline photo object is kept until the user changes the photo.
function photoChangeFrom(
  baseline: StagedPhoto | null,
  current: StagedPhoto | null,
): PhotoChange {
  if (current === null) {
    return baseline === null ? { kind: 'unchanged' } : { kind: 'removed' }
  }

  // A different file (or a first photo) is a new photo. Its file and server copy are replaced.
  if (baseline === null || current.mediaId !== baseline.mediaId) {
    return {
      kind: 'set',
      mediaId: current.mediaId,
      localUri: current.localUri,
      width: current.width,
      height: current.height,
      blurhash: current.blurhash,
      focusX: current.focusX,
      focusY: current.focusY,
    }
  }

  // Same file, moved crop: only the focal point is saved.
  if (
    current.focusX !== baseline.focusX ||
    current.focusY !== baseline.focusY
  ) {
    return { kind: 'refocused', focusX: current.focusX, focusY: current.focusY }
  }

  return { kind: 'unchanged' }
}

// Two photos are the same when they are the same file at the same crop. Used for the discard prompt.
function samePhoto(a: StagedPhoto | null, b: StagedPhoto | null): boolean {
  if (a === null || b === null) {
    return a === b
  }

  return (
    a.mediaId === b.mediaId && a.focusX === b.focusX && a.focusY === b.focusY
  )
}

// The text fields a draft holds. Photos are not in drafts.
function valuesFromDraft(
  draft: TestimonyDraft,
): Pick<FormValues, 'title' | 'body' | 'month' | 'year' | 'storage'> {
  return {
    title: draft.title,
    body: draft.body,
    month: draft.occurredMonth,
    year: draft.occurredYear,
    storage: draft.storage,
  }
}

function draftFrom(values: FormValues): TestimonyDraft {
  return {
    title: values.title,
    body: values.body,
    occurredYear: values.year,
    occurredMonth: values.month,
    storage: values.storage,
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
  draft,
  draftStore,
}: TestimonyFormProps) {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const [baseline] = useState(() => valuesFrom(initial, defaultStorage))
  // A restored draft replaces the saved text, so the form starts dirty and the discard prompt still applies.
  const [values, setValues] = useState<FormValues>(() =>
    draft === null ? baseline : { ...baseline, ...valuesFromDraft(draft) },
  )
  // Fixed when the form opens, so the list doesn't shift while it is open.
  const [yearOptions] = useState<PickerOption[]>(() =>
    occurredYearOptions().map(year => ({ value: year, label: String(year) })),
  )
  const [errors, setErrors] = useState<TestimonyFieldErrors>({})
  const [busy, setBusy] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  // Set when the user confirms a discard, so the screen can close without asking again.
  const [leaving, setLeaving] = useState(false)
  // Which photo source is running, so only that row shows a spinner.
  const [photoSource, setPhotoSource] = useState<PhotoSource | null>(null)
  const photoBusy = photoSource !== null
  // Fixed when the form opens, so "This month" means the month the user started in.
  const [today] = useState(() => new Date())
  // The exact month and year pickers are hidden behind the quick date choices unless the date isn't one of them.
  const [showPickers, setShowPickers] = useState(
    () => matchWhenPreset(baseline.month, baseline.year, today) === null,
  )
  // When the draft was last written on this device. Null until the first write.
  const [draftSavedAt, setDraftSavedAt] = useState<Date | null>(null)
  // True while a draft write runs, so the header shows a spinner instead of the check.
  const [draftSaving, setDraftSaving] = useState(false)
  // Set once the testimony is saved, while the confirmation shows before the form closes.
  const [saved, setSaved] = useState(false)

  // A staged photo that is never saved is deleted when the form closes. A saved one is kept.
  const photoRef = useRef<StagedPhoto | null>(values.photo)
  const savedRef = useRef(false)
  const mountedRef = useRef(true)

  useEffect(() => {
    photoRef.current = values.photo
  }, [values.photo])

  useEffect(() => {
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    return () => {
      const staged = photoRef.current

      if (!savedRef.current && staged !== null && staged.staged) {
        discardPreparedPhoto(staged.localUri)
      }
    }
  }, [])

  // The story editor reads and writes the form's text through this binding while the form is open.
  const valuesRef = useRef(values)

  useEffect(() => {
    valuesRef.current = values
  }, [values])

  useEffect(() => {
    return bindStoryEditor({
      read: () => valuesRef.current.body,
      write: body => {
        setValues(current => ({ ...current, body }))
        setSaveFailed(false)
        setErrors(current => {
          if (current.body === undefined) {
            return current
          }

          const next = { ...current }
          delete next.body
          return next
        })
      },
    })
  }, [])

  const isDirty =
    (Object.keys(values) as (keyof FormValues)[]).some(
      key => key !== 'photo' && values[key] !== baseline[key],
    ) || !samePhoto(values.photo, baseline.photo)

  // The text as a draft, or null when it matches the saved testimony. Photos are not part of the draft.
  const draftNow = useMemo<TestimonyDraft | null>(() => {
    const textChanged =
      values.title !== baseline.title ||
      values.body !== baseline.body ||
      values.month !== baseline.month ||
      values.year !== baseline.year ||
      values.storage !== baseline.storage

    return textChanged ? draftFrom(values) : null
  }, [values, baseline])
  // Records the time of each successful draft write, so the form can show that it is kept on this device.
  const trackedDraftStore = useMemo<TestimonyDraftStore>(
    () => ({
      save: async nextDraft => {
        const startedAt = Date.now()

        setDraftSaving(true)

        try {
          await draftStore.save(nextDraft)
          setDraftSavedAt(new Date())
        } finally {
          // The timer keeps the save from waiting on the spinner, so closing the form is never held up.
          const remaining = DRAFT_SPINNER_MIN_MS - (Date.now() - startedAt)

          setTimeout(
            () => {
              setDraftSaving(false)
            },
            Math.max(0, remaining),
          )
        }
      },
      clear: draftStore.clear,
    }),
    [draftStore],
  )
  const { close: closeDraft } = useTestimonyDraft(trackedDraftStore, draftNow)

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
              void closeDraft()
              setLeaving(true)
              repeat()
            },
          },
        ],
      )
    },
  )

  const bodyLength = codePointLength(values.body)
  const canSave = !busy && !photoBusy && !saved && values.body.trim() !== ''
  // Offered under the title field while the title is empty. Tapping it fills the title with the story's first sentence.
  const titleSuggestion = suggestTitle(values.body)
  const whenPreset = matchWhenPreset(values.month, values.year, today)
  const whenIsSet = values.month !== null && values.year !== null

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
      await onSave(
        input,
        values.storage,
        photoChangeFrom(baseline.photo, values.photo),
      )
    } catch {
      setSaveFailed(true)
      setBusy(false)
      return
    }

    savedRef.current = true
    // The testimony is saved, so its draft goes. This happens before leaving, so nothing is written after the close.
    await closeDraft()
    // Turn off the discard prompt before leaving, so the close doesn't ask again.
    setLeaving(true)
    disablePrevention()
    // A short confirmation: a success haptic, a spoken announcement, and "Saved" on the button before the form closes.
    successHaptic()
    AccessibilityInfo.announceForAccessibility('Testimony saved')
    setBusy(false)
    setSaved(true)
    await new Promise<void>(resolve => {
      setTimeout(resolve, SAVED_PAUSE_MS)
    })

    // The user may have left during the pause. Going back then would close a screen that is already gone.
    if (mountedRef.current) {
      router.back()
    }
  }

  // Gets a photo from the camera or library and prepares it. A replaced staged photo is deleted right away.
  async function attachPhoto(
    source: PhotoSource,
    getUri: () => Promise<string | null>,
  ) {
    setPhotoSource(source)

    try {
      const uri = await getUri()

      if (uri === null) {
        return
      }

      const prepared = await preparePhoto(uri)
      const previous = values.photo

      if (previous !== null && previous.staged) {
        discardPreparedPhoto(previous.localUri)
      }

      update(
        {
          photo: {
            mediaId: prepared.mediaId,
            localUri: prepared.localUri,
            width: prepared.width,
            height: prepared.height,
            blurhash: prepared.blurhash,
            staged: true,
            focusX: CENTERED,
            focusY: CENTERED,
          },
        },
        [],
      )
    } catch (error) {
      if (error instanceof PhotoTooLargeError) {
        Alert.alert(
          'Photo too large',
          'That photo is still too large after shrinking. Try a different one.',
        )
      } else {
        Sentry.captureException(error, { tags: { feature: 'testimony-photo' } })
        Alert.alert('Photo not added', "We couldn't add that photo. Try again.")
      }
    } finally {
      setPhotoSource(null)
    }
  }

  // Moves the list crop. The photo object is replaced, so the form sees the change, but the file stays the same.
  function setPhotoFocus(focusX: number, focusY: number) {
    const current = values.photo

    if (current === null) {
      return
    }

    update({ photo: { ...current, focusX, focusY } }, [])
  }

  function removePhoto() {
    const current = values.photo

    if (current !== null && current.staged) {
      discardPreparedPhoto(current.localUri)
    }

    update({ photo: null }, [])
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
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      {/* Android uses headerRight. iOS uses the custom item, which hides the shared glass background so the status doesn't look like a button. */}
      <Stack.Screen
        options={{
          headerRight:
            draftNow !== null
              ? () => (
                  <DraftStatus
                    isEdit={initial !== null}
                    savedAt={draftSavedAt}
                    isSaving={draftSaving}
                  />
                )
              : undefined,
          unstable_headerRightItems:
            draftNow !== null
              ? () => [
                  {
                    type: 'custom',
                    element: (
                      <DraftStatus
                        isEdit={initial !== null}
                        savedAt={draftSavedAt}
                        isSaving={draftSaving}
                      />
                    ),
                    hidesSharedBackground: true,
                  },
                ]
              : undefined,
        }}
      />
      <KeyboardAwareScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        // The focused field is kept above the Save footer and the Done bar, not just above the keyboard.
        bottomOffset={DONE_BAR_SPACE + FIELD_CLEARANCE}
        // Android's default mode leaves padding behind after the keyboard closes, and the window already shrinks for the keyboard there.
        // Layout mode uses a spacer that shrinks with the keyboard. iOS keeps the default.
        mode={Platform.OS === 'android' ? 'layout' : 'insets'}
      >
        <View style={styles.storageStatus}>
          <View style={styles.storageStatusTitleRow}>
            <FontAwesome6
              name={values.storage === 'synced' ? 'cloud' : 'lock'}
              size={16}
              color={colors.text}
              importantForAccessibility="no"
              accessibilityElementsHidden
            />
            <Text
              accessibilityLiveRegion="polite"
              style={[styles.storageStatusTitle, { color: colors.text }]}
            >
              {storageLabel(values.storage)}
            </Text>
          </View>
          <Text
            style={[styles.storageStatusDetail, { color: colors.textMuted }]}
          >
            {values.storage === 'synced'
              ? 'Syncs to your other devices.'
              : 'Not uploaded to your account.'}
          </Text>
        </View>
        <View style={styles.section}>
          {/* The photo leads the testimony, so the story is written around it. */}
          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.text }]}>
              Photo (optional)
            </Text>
            <SettingsGroup footer="One photo per testimony. Location data is removed when the photo is saved.">
              {values.photo !== null ? (
                <View style={styles.previewWrap}>
                  <PhotoFocusPicker
                    key={values.photo.mediaId}
                    photo={values.photo}
                    focusX={values.photo.focusX}
                    focusY={values.photo.focusY}
                    onChange={setPhotoFocus}
                    playNudge={!focusNudgePlayed}
                    onNudged={() => {
                      focusNudgePlayed = true
                    }}
                  />
                </View>
              ) : (
                <View
                  style={[
                    styles.photoEmpty,
                    { backgroundColor: colors.background },
                  ]}
                >
                  <FontAwesome6
                    name="image"
                    size={36}
                    color={colors.textMuted}
                    importantForAccessibility="no"
                    accessibilityElementsHidden
                  />
                  <Text
                    style={[styles.photoEmptyText, { color: colors.textMuted }]}
                  >
                    Add a photo that goes with this story
                  </Text>
                </View>
              )}
              <SettingsRow
                title={
                  values.photo === null
                    ? 'Take a photo'
                    : 'Replace with a new photo'
                }
                icon="camera"
                onPress={() => {
                  void attachPhoto('camera', takeTestimonyPhoto)
                }}
                disabled={busy}
                busy={photoSource === 'camera'}
                accessibilityHint="Opens the camera to take a photo for this testimony"
              />
              <SettingsRow
                title={
                  values.photo === null
                    ? 'Choose from library'
                    : 'Replace from library'
                }
                icon="image"
                onPress={() => {
                  void attachPhoto('library', chooseLibraryPhoto)
                }}
                disabled={busy}
                busy={photoSource === 'library'}
                accessibilityHint="Chooses a photo from your library"
              />
              {values.photo !== null ? (
                <SettingsRow
                  title="Remove photo"
                  icon="trash-can"
                  destructive
                  onPress={removePhoto}
                  disabled={busy || photoBusy}
                  accessibilityHint="Removes the photo from this testimony when you save"
                />
              ) : null}
            </SettingsGroup>
          </View>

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
          {values.title === '' && titleSuggestion !== null ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Use as title: ${titleSuggestion}`}
              accessibilityHint="Fills the title with the first sentence of your story"
              disabled={busy}
              onPress={() => {
                update({ title: titleSuggestion }, ['title'])
              }}
              style={({ pressed }) => [
                styles.suggestion,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  opacity: pressed ? 0.6 : 1,
                },
              ]}
            >
              <FontAwesome6
                name="wand-magic-sparkles"
                size={18}
                color={colors.textMuted}
                importantForAccessibility="no"
                accessibilityElementsHidden
              />
              <Text
                numberOfLines={1}
                style={[styles.suggestionText, { color: colors.text }]}
              >
                {`Use "${titleSuggestion}" as the title`}
              </Text>
            </Pressable>
          ) : null}

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.text }]}>
              Your story
            </Text>
            {/* Opens the story editor screen, where the text is typed. The preview shows the start of the story. */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={storyLabel(values.body)}
              accessibilityHint="Opens the story editor"
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={() => {
                router.push('/testimony-story')
              }}
              style={({ pressed }) => [
                styles.bodyInput,
                {
                  backgroundColor: colors.surface,
                  borderColor:
                    errors.body !== undefined
                      ? colors.dangerText
                      : colors.border,
                  opacity: pressed ? 0.6 : 1,
                },
              ]}
            >
              <Text
                numberOfLines={6}
                style={[
                  styles.bodyPreview,
                  {
                    color: values.body === '' ? colors.textMuted : colors.text,
                  },
                ]}
              >
                {values.body === ''
                  ? 'Tell what happened and what it meant to you'
                  : values.body}
              </Text>
            </Pressable>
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

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.text }]}>
              When did it happen?
            </Text>
            <View
              style={[
                styles.whenSummary,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <FontAwesome6
                name="calendar"
                size={16}
                color={whenIsSet ? colors.text : colors.textMuted}
                importantForAccessibility="no"
                accessibilityElementsHidden
              />
              <Text
                accessibilityLiveRegion="polite"
                style={[
                  styles.whenSummaryText,
                  { color: whenIsSet ? colors.text : colors.textMuted },
                ]}
              >
                {whenIsSet
                  ? `Shows as ${describeWhen(values.month as number, values.year as number)}`
                  : 'No date set'}
              </Text>
            </View>
            <View accessibilityRole="radiogroup" style={styles.chips}>
              {WHEN_PRESETS.map(preset => {
                const selected = !showPickers && whenPreset === preset.id

                return (
                  <Chip
                    key={preset.id}
                    label={preset.label}
                    selected={selected}
                    disabled={busy}
                    onPress={() => {
                      const resolved = resolveWhenPreset(preset, today)

                      update({ month: resolved.month, year: resolved.year }, [
                        'occurred',
                      ])
                      setShowPickers(false)
                    }}
                  />
                )
              })}
              <Chip
                label="Not sure"
                selected={
                  !showPickers && values.month === null && values.year === null
                }
                disabled={busy}
                onPress={() => {
                  update({ month: null, year: null }, ['occurred'])
                  setShowPickers(false)
                }}
              />
              <Chip
                label="Pick a month"
                selected={showPickers}
                disabled={busy}
                onPress={() => {
                  setShowPickers(true)
                }}
              />
            </View>
            {showPickers ? (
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
            ) : null}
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

        <SettingsGroup footer="Saved to my account syncs to your other devices. Only on this device is never uploaded.">
          <StorageOption
            label="Saved to my account"
            icon="cloud"
            selected={values.storage === 'synced'}
            onSelect={() => {
              update({ storage: 'synced' }, [])
            }}
          />
          <StorageOption
            label="Only on this device"
            icon="lock"
            selected={values.storage === 'device_only'}
            onSelect={() => {
              update({ storage: 'device_only' }, [])
            }}
          />
        </SettingsGroup>
      </KeyboardAwareScrollView>
      {/* Save stays pinned at the bottom, outside the scroll, so it shows however long the form is. */}
      <View
        style={[
          styles.footer,
          {
            backgroundColor: colors.background,
            borderTopColor: colors.border,
            // Pads past the Android navigation bar so Save isn't pinned against it.
            paddingBottom: 12 + insets.bottom,
          },
        ]}
      >
        {saveFailed ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[styles.error, { color: colors.dangerText }]}
          >
            {"We couldn't save your testimony. Try again."}
          </Text>
        ) : null}

        {values.body.trim() === '' && !saved ? (
          <Text style={[styles.hint, { color: colors.textMuted }]}>
            Write your story to save.
          </Text>
        ) : null}

        <AuthButton
          label={saved ? 'Saved' : 'Save'}
          onPress={submit}
          disabled={!canSave}
          busy={busy}
          // The saved confirmation stays fully readable, so it isn't dimmed like a disabled button.
          dimWhenDisabled={!saved}
          accessibilityHint="Saves this testimony"
        />
      </View>
      {/* Done bar above the keyboard for the title, which has no key that closes it. */}
      <KeyboardToolbar>
        <KeyboardToolbar.Done text="Done" />
      </KeyboardToolbar>
    </View>
  )
}

type ChipProps = {
  label: string
  selected: boolean
  disabled: boolean
  onPress: () => void
}

// A pill choice in a radio group. It is at least 44 pt tall and the selected one fills with the accent colour.
function Chip({ label, selected, disabled, onPress }: ChipProps) {
  const colors = useThemeColors()

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? colors.accent : colors.surface,
          borderColor: selected ? colors.accent : colors.border,
          opacity: pressed ? 0.6 : disabled ? 0.5 : 1,
        },
      ]}
    >
      <Text
        style={[
          styles.chipLabel,
          { color: selected ? colors.onAccent : colors.text },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  )
}

type StorageOptionProps = {
  label: string
  icon: 'cloud' | 'lock'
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
      <FixedWidthIcon name={icon} size={22} color={colors.text} />
      <Text style={[styles.optionLabel, { color: colors.text }]}>{label}</Text>
      <FontAwesome6
        name={selected ? 'circle-dot' : 'circle'}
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
      style={({ pressed }) => [
        styles.cancel,
        // Android only: the label gets the title type and a smaller inset.
        Platform.OS === 'android' ? styles.cancelAndroid : null,
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <Text
        style={[
          styles.cancelLabel,
          Platform.OS === 'android' ? styles.cancelLabelAndroid : null,
          { color: colors.text },
        ]}
      >
        Cancel
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: 24,
    gap: 24,
  },
  footer: {
    paddingHorizontal: 24,
    paddingTop: 12,
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  section: {
    gap: 20,
  },
  field: {
    gap: 6,
  },
  label: {
    fontFamily: fontFamily.body,
    fontSize: 15,
  },
  previewWrap: {
    padding: 12,
  },
  bodyInput: {
    minHeight: 200,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  bodyPreview: {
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
  photoEmpty: {
    minHeight: 160,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 16,
    borderRadius: 8,
    margin: 12,
  },
  photoEmptyText: {
    fontFamily: fontFamily.body,
    fontSize: 15,
    textAlign: 'center',
  },
  suggestion: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderRadius: 12,
  },
  suggestionText: {
    flex: 1,
    fontFamily: fontFamily.body,
    fontSize: 15,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderWidth: 1,
    borderRadius: 22,
  },
  chipLabel: {
    fontFamily: fontFamily.body,
    fontSize: 15,
  },
  storageStatus: {
    gap: 4,
  },
  storageStatusTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  storageStatusTitle: {
    flexShrink: 1,
    fontFamily: fontFamily.title,
    fontSize: 17,
  },
  storageStatusDetail: {
    fontFamily: fontFamily.body,
    fontSize: 14,
  },
  whenSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    marginVertical: 8,
  },
  whenSummaryText: {
    flex: 1,
    fontFamily: fontFamily.body,
    fontSize: 17,
  },
  hint: {
    fontFamily: fontFamily.body,
    fontSize: 14,
    textAlign: 'center',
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
  // Android: a smaller inset than iOS.
  cancelAndroid: {
    paddingHorizontal: 8,
  },
  cancelLabel: {
    fontFamily: fontFamily.title,
    fontSize: 16,
  },
  // Android: the title type and size, so the label reads as a header action.
  cancelLabelAndroid: {
    fontFamily: fontFamily.title,
    fontSize: 17,
  },
  draftStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
  },
  draftStatusLabel: {
    fontFamily: fontFamily.body,
    fontSize: 15,
  },
})
