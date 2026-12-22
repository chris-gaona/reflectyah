import * as Sentry from '@sentry/react-native'
import * as Crypto from 'expo-crypto'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'

import { AuthButton } from '../components/auth-form'
import { TestimonyForm } from '../components/testimony-form'
import { TestimonySignedOut } from '../components/testimony-signed-out'
import { useAuth } from '../hooks/use-auth'
import { notifyTestimoniesChanged } from '../hooks/use-testimony-sync'
import { useTestimonyDb } from '../hooks/use-testimony-db'
import {
  createTestimony,
  getTestimony,
  setTestimonyStorage,
  updateTestimony,
} from '../lib/testimony-repository'
import type {
  Testimony,
  TestimonyDb,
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
        options={{ title: isEditing ? 'Edit testimony' : 'New testimony' }}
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
  | { kind: 'ready'; initial: Testimony | null }
  | { kind: 'missing' }
  | { kind: 'error' }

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

    // A new testimony needs no lookup. An edit loads the saved row first.
    const lookup: Promise<Testimony | null> =
      id === undefined ? Promise.resolve(null) : getTestimony(db, userId, id)

    lookup
      .then(found => {
        if (!active) {
          return
        }

        if (id !== undefined && found === null) {
          setState({ kind: 'missing' })
          return
        }

        setState({ kind: 'ready', initial: found })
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
    />
  )
}

type TestimonyFormContentProps = {
  db: TestimonyDb
  id: string | undefined
  userId: string
  initial: Testimony | null
}

// Writes the form to the database. A new testimony is synced by default, since sync is the default for signed-in users.
function TestimonyFormContent({
  db,
  id,
  userId,
  initial,
}: TestimonyFormContentProps) {
  async function save(input: TestimonyInput, storage: TestimonyStorage) {
    const now = new Date().toISOString()

    if (id === undefined) {
      await createTestimony(db, {
        id: Crypto.randomUUID(),
        userId,
        input,
        storage,
        now,
      })
    } else {
      const updated = await updateTestimony(db, { id, userId, input, now })

      if (!updated) {
        throw new Error('Testimony not found')
      }

      if (initial !== null && initial.storage !== storage) {
        await setTestimonyStorage(db, { id, userId, storage, now })
      }
    }

    notifyTestimoniesChanged()
  }

  return (
    <TestimonyForm initial={initial} defaultStorage="synced" onSave={save} />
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
