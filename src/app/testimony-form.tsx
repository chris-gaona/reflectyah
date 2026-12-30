import * as Sentry from '@sentry/react-native'
import * as Crypto from 'expo-crypto'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'

import { AuthButton } from '../components/auth-form'
import { TestimonyForm } from '../components/testimony-form'
import { TestimonySignedOut } from '../components/testimony-signed-out'
import { useAuth } from '../hooks/use-auth'
import { notifyTestimoniesChanged } from '../hooks/use-testimony-sync'
import { useTestimonyDb } from '../hooks/use-testimony-db'
import {
  createTestimony,
  deleteTestimonyDraft,
  getLastNewStorage,
  getTestimony,
  loadTestimonyDraft,
  NEW_DRAFT_KEY,
  removeTestimonyPhoto,
  saveTestimonyDraft,
  setLastNewStorage,
  setTestimonyPhoto,
  setTestimonyPhotoFocus,
  setTestimonyStorage,
  updateTestimony,
} from '../lib/testimony-repository'
import { markNewTestimonySaved } from '../lib/testimony-saved-signal'
import type { PhotoChange } from '../lib/testimony-photo'
import type {
  Testimony,
  TestimonyDb,
  TestimonyDraft,
  TestimonyDraftStore,
  TestimonyInput,
  TestimonyStorage,
} from '../lib/testimony-types'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Create when there is no id. Edit the testimony with that id otherwise.
type TestimonyFormParams = { id?: string }

// Full-screen modal for writing or editing a testimony. The Cancel button and the discard prompt come from the root layout and the form.
export default function TestimonyFormScreen() {
  const { id } = useLocalSearchParams<TestimonyFormParams>()
  const colors = useThemeColors()
  const { isReady, user, isAnonymous } = useAuth()

  const isEditing = id !== undefined

  return (
    <>
      <Stack.Screen
        // Editing keeps the header blank: the testimony's own fields already say what the screen is for.
        options={{ title: isEditing ? '' : 'New testimony' }}
      />
      {!isReady ? (
        <View style={[styles.centered, { backgroundColor: colors.background }]}>
          <ActivityIndicator color={colors.textMuted} />
        </View>
      ) : user === null || isAnonymous ? (
        <TestimonySignedOut />
      ) : (
        <TestimonyFormLoader id={id} userId={user.id} />
      )}
    </>
  )
}

type LoadState =
  | { kind: 'loading' }
  | {
      kind: 'ready'
      initial: Testimony | null
      defaultStorage: TestimonyStorage
      draft: TestimonyDraft | null
    }
  | { kind: 'missing' }
  | { kind: 'error' }

// Reads the storage the user last chose for a new testimony. Failing to read it must not block the form,
// so this falls back to synced.
async function loadNewDefaultStorage(
  db: TestimonyDb,
  userId: string,
): Promise<TestimonyStorage> {
  try {
    return (await getLastNewStorage(db, userId)) ?? 'synced'
  } catch (error) {
    Sentry.captureException(error, { tags: { feature: 'testimony-form' } })
    return 'synced'
  }
}

// A saved draft is a convenience. If it can't be read, the form opens empty rather than failing.
async function loadDraftSafely(
  db: TestimonyDb,
  userId: string,
  id: string | undefined,
  initial: Testimony | null,
): Promise<TestimonyDraft | null> {
  try {
    return await loadTestimonyDraft(db, {
      userId,
      draftKey: id ?? NEW_DRAFT_KEY,
      baseUpdatedAt: initial?.updatedAt ?? null,
    })
  } catch (error) {
    Sentry.captureException(error, { tags: { feature: 'testimony-draft' } })
    return null
  }
}

// Opens the database, loads the testimony when editing, then shows the form.
function TestimonyFormLoader({ id, userId }: { id?: string; userId: string }) {
  const colors = useThemeColors()
  const { db, error: dbError, retry } = useTestimonyDb()
  const [state, setState] = useState<LoadState>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (db === null) {
      return
    }

    let active = true

    // A new testimony starts from the last storage choice. An edit loads the saved row first.
    const lookup: Promise<{
      initial: Testimony | null
      defaultStorage: TestimonyStorage
    }> =
      id === undefined
        ? loadNewDefaultStorage(db, userId).then(defaultStorage => ({
            initial: null,
            defaultStorage,
          }))
        : getTestimony(db, userId, id).then(found => ({
            initial: found,
            defaultStorage: 'synced',
          }))

    lookup
      .then(async ({ initial, defaultStorage }) => {
        if (!active) {
          return
        }

        if (id !== undefined && initial === null) {
          setState({ kind: 'missing' })
          return
        }

        const draft = await loadDraftSafely(db, userId, id, initial)

        if (!active) {
          return
        }

        setState({ kind: 'ready', initial, defaultStorage, draft })
      })
      .catch((error: unknown) => {
        Sentry.captureException(error, { tags: { feature: 'testimony-form' } })

        if (active) {
          setState({ kind: 'error' })
        }
      })

    return () => {
      active = false
    }
  }, [db, id, userId, attempt])

  if (dbError || state.kind === 'error') {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <Text
          accessibilityRole="alert"
          style={[styles.message, { color: colors.textMuted }]}
        >
          {"We couldn't open this testimony. Try again."}
        </Text>
        <AuthButton
          label="Try again"
          variant="secondary"
          onPress={() => {
            if (dbError) {
              retry()
            } else {
              setState({ kind: 'loading' })
              setAttempt(current => current + 1)
            }
          }}
        />
      </View>
    )
  }

  if (state.kind === 'missing') {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <Text style={[styles.message, { color: colors.textMuted }]}>
          This testimony is no longer available.
        </Text>
      </View>
    )
  }

  if (state.kind === 'loading' || db === null) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.textMuted} />
      </View>
    )
  }

  return (
    <TestimonyFormContent
      db={db}
      id={id}
      userId={userId}
      initial={state.initial}
      defaultStorage={state.defaultStorage}
      draft={state.draft}
    />
  )
}

type TestimonyFormContentProps = {
  db: TestimonyDb
  id: string | undefined
  userId: string
  initial: Testimony | null
  defaultStorage: TestimonyStorage
  draft: TestimonyDraft | null
}

// Writes the form to the database. A new testimony remembers the storage choice, so the next one starts from it.
function TestimonyFormContent({
  db,
  id,
  userId,
  initial,
  defaultStorage,
  draft,
}: TestimonyFormContentProps) {
  // The draft is kept under the same base as the testimony, so an edit whose row changed later starts clean.
  const baseUpdatedAt = initial?.updatedAt ?? null
  const draftStore = useMemo<TestimonyDraftStore>(() => {
    const draftKey = id ?? NEW_DRAFT_KEY

    return {
      save: nextDraft =>
        saveTestimonyDraft(db, {
          userId,
          draftKey,
          baseUpdatedAt,
          draft: nextDraft,
          now: new Date().toISOString(),
        }),
      clear: () => deleteTestimonyDraft(db, { userId, draftKey }),
    }
  }, [db, id, userId, baseUpdatedAt])

  async function save(
    input: TestimonyInput,
    storage: TestimonyStorage,
    photo: PhotoChange,
  ) {
    const now = new Date().toISOString()

    if (id === undefined) {
      const newId = Crypto.randomUUID()

      await createTestimony(db, {
        id: newId,
        userId,
        input,
        storage,
        now,
        photo:
          photo.kind === 'set'
            ? {
                mediaId: photo.mediaId,
                localUri: photo.localUri,
                width: photo.width,
                height: photo.height,
                blurhash: photo.blurhash,
                focusX: photo.focusX,
                focusY: photo.focusY,
              }
            : undefined,
      })

      // The list scrolls to this testimony when the form closes and the list comes back into focus.
      markNewTestimonySaved(newId)

      // Remembering the choice is a convenience. If it fails, the testimony is still saved.
      try {
        await setLastNewStorage(db, userId, storage)
      } catch (error) {
        Sentry.captureException(error, { tags: { feature: 'testimony-form' } })
      }
    } else {
      const updated = await updateTestimony(db, { id, userId, input, now })

      if (!updated) {
        throw new Error('Testimony not found')
      }

      if (initial !== null && initial.storage !== storage) {
        await setTestimonyStorage(db, { id, userId, storage, now })
      }

      if (photo.kind === 'set') {
        await setTestimonyPhoto(db, {
          testimonyId: id,
          userId,
          mediaId: photo.mediaId,
          localUri: photo.localUri,
          width: photo.width,
          height: photo.height,
          blurhash: photo.blurhash,
          focusX: photo.focusX,
          focusY: photo.focusY,
          now,
        })
      } else if (photo.kind === 'refocused') {
        // Only the crop moved. The photo file and its server copy stay as they are.
        await setTestimonyPhotoFocus(db, {
          testimonyId: id,
          userId,
          focusX: photo.focusX,
          focusY: photo.focusY,
        })
      } else if (photo.kind === 'removed') {
        await removeTestimonyPhoto(db, { testimonyId: id, userId, now })
      }
    }

    notifyTestimoniesChanged()
  }

  return (
    <TestimonyForm
      initial={initial}
      defaultStorage={defaultStorage}
      onSave={save}
      draft={draft}
      draftStore={draftStore}
    />
  )
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 16,
  },
  message: {
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
  },
})
