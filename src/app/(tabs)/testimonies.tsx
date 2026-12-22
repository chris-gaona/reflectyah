import { Ionicons } from '@expo/vector-icons'
import * as Sentry from '@sentry/react-native'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { AuthButton } from '../../components/auth-form'
import { AvatarImage } from '../../components/avatar-image'
import { TestimonyCard } from '../../components/testimony-card'
import { useAuth } from '../../hooks/use-auth'
import { useAvatar } from '../../hooks/use-avatar'
import { useTestimonyDb } from '../../hooks/use-testimony-db'
import {
  subscribeToTestimonySync,
  syncTestimoniesNow,
} from '../../hooks/use-testimony-sync'
import { listRemoteTestimonies } from '../../lib/testimony-remote-read'
import { listTestimonies } from '../../lib/testimony-repository'
import type { Testimony } from '../../lib/testimony-types'
import { fontFamily } from '../../theme/typography'
import { useThemeColors } from '../../theme/use-theme-colors'

export default function TestimoniesScreen() {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const { isReady, user, isAnonymous } = useAuth()
  // Only signed-in accounts have a photo. Anonymous and signed-out users get the default icon.
  const avatar = useAvatar(isReady && !isAnonymous ? (user?.id ?? null) : null)

  let body
  if (!isReady) {
    body = (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.textMuted} />
      </View>
    )
  } else if (user !== null && !isAnonymous) {
    // Signed-out users never reach this screen. The tab press opens the sign-in sheet instead (see the tab layout).
    // Web has no local database, so it reads the server copies and can't add or edit.
    body =
      Platform.OS === 'web' ? (
        <WebTestimonyList userId={user.id} />
      ) : (
        <TestimonyList userId={user.id} />
      )
  }

  // The header shows in every state, so the account button is always one tap away, as on the search screen.
  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: colors.text }]}
        >
          Testimonies
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            avatar.url !== null
              ? 'Account, profile photo'
              : 'Account and sign in'
          }
          onPress={() => router.push('/account')}
          style={({ pressed }) => [
            styles.accountButton,
            { opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <AvatarImage
            avatar={avatar}
            onError={avatar.refresh}
            size={32}
            color={colors.text}
          />
        </Pressable>
      </View>
      {body}
    </View>
  )
}

// Web list: view-only. It reads the server copies, so "Only on this device" testimonies never appear.
// There is no add button, since web can't create testimonies.
function WebTestimonyList({ userId }: { userId: string }) {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const [testimonies, setTestimonies] = useState<Testimony[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    try {
      const rows = await listRemoteTestimonies(userId)
      setTestimonies(rows)
      setLoadFailed(false)
    } catch (error: unknown) {
      Sentry.captureException(error, {
        tags: { feature: 'testimony-list-web' },
      })
      setLoadFailed(true)
    }
  }, [userId])

  // Reloads when the tab comes back into focus, like the device list.
  useFocusEffect(
    useCallback(() => {
      void load()
    }, [load]),
  )

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await load()
    setRefreshing(false)
  }, [load])

  const notice = (
    <View
      style={[
        styles.notice,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <Ionicons
        name="information-circle-outline"
        size={20}
        color={colors.textMuted}
        importantForAccessibility="no"
        accessibilityElementsHidden
      />
      <Text style={[styles.noticeText, { color: colors.textMuted }]}>
        Only testimonies saved to your account are shown here. Testimonies kept
        only on a phone are not shown. To add or edit one, use the ReflectYah
        app on your phone.
      </Text>
    </View>
  )

  let content
  if (loadFailed) {
    content = (
      <View style={styles.centered}>
        <Text
          accessibilityRole="alert"
          style={[styles.message, { color: colors.textMuted }]}
        >
          {"We couldn't load your testimonies. Try again."}
        </Text>
        <View style={styles.action}>
          <AuthButton
            label="Try again"
            variant="secondary"
            onPress={() => {
              void load()
            }}
          />
        </View>
      </View>
    )
  } else if (testimonies === null) {
    content = (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.textMuted} />
      </View>
    )
  } else if (testimonies.length === 0) {
    content = (
      <View style={styles.centered}>
        <Text style={[styles.message, { color: colors.textMuted }]}>
          No testimonies saved to your account yet.
        </Text>
      </View>
    )
  } else {
    content = (
      <FlatList
        data={testimonies}
        keyExtractor={item => item.id}
        renderItem={({ item }) => (
          <TestimonyCard
            testimony={item}
            onPress={id => {
              router.push({ pathname: '/testimony/[id]', params: { id } })
            }}
          />
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: 24 + insets.bottom },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void onRefresh()
            }}
            tintColor={colors.textMuted}
            colors={[colors.textMuted]}
          />
        }
      />
    )
  }

  return (
    <View style={styles.fill}>
      {notice}
      {content}
    </View>
  )
}

// The list for a signed-in user. Reloads every time the tab comes back into focus, so edits show up.
function TestimonyList({ userId }: { userId: string }) {
  const colors = useThemeColors()
  const { db, error: dbError, retry } = useTestimonyDb()
  const insets = useSafeAreaInsets()
  const [testimonies, setTestimonies] = useState<Testimony[] | null>(null)
  const [loadError, setLoadError] = useState(false)

  const load = useCallback(() => {
    if (db === null) {
      return
    }

    listTestimonies(db, userId)
      .then(rows => {
        setTestimonies(rows)
        setLoadError(false)
      })
      .catch((error: unknown) => {
        Sentry.captureException(error, { tags: { feature: 'testimony-list' } })
        setLoadError(true)
      })
  }, [db, userId])

  useFocusEffect(
    useCallback(() => {
      load()
    }, [load]),
  )

  // A sync can pull in or remove testimonies while the tab is open.
  useEffect(() => subscribeToTestimonySync(load), [load])

  const [refreshing, setRefreshing] = useState(false)

  // Pull to refresh: sync with the server, then reload the list from the device.
  const onRefresh = useCallback(async () => {
    setRefreshing(true)

    try {
      await syncTestimoniesNow()
    } finally {
      load()
      setRefreshing(false)
    }
  }, [load])

  const failed = dbError || loadError

  let content
  if (failed) {
    content = (
      <View style={styles.centered}>
        <Text
          accessibilityRole="alert"
          style={[styles.message, { color: colors.textMuted }]}
        >
          {"We couldn't open your testimonies. Try again."}
        </Text>
        <View style={styles.action}>
          <AuthButton
            label="Try again"
            variant="secondary"
            onPress={() => {
              if (dbError) {
                retry()
              } else {
                load()
              }
            }}
          />
        </View>
      </View>
    )
  } else if (testimonies === null) {
    content = (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.textMuted} />
      </View>
    )
  } else if (testimonies.length === 0) {
    content = (
      <View style={styles.centered}>
        <Text style={[styles.message, { color: colors.textMuted }]}>
          Your testimonies will appear here. Write one to remember what God has
          done.
        </Text>
        <View style={styles.action}>
          <AuthButton
            label="Write your first testimony"
            onPress={() => router.push('/testimony-form')}
          />
        </View>
      </View>
    )
  } else {
    content = (
      <FlatList
        data={testimonies}
        keyExtractor={item => item.id}
        renderItem={({ item }) => (
          <TestimonyCard
            testimony={item}
            onPress={id => {
              router.push({ pathname: '/testimony/[id]', params: { id } })
            }}
          />
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: 96 + insets.bottom },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void onRefresh()
            }}
            tintColor={colors.textMuted}
            colors={[colors.textMuted]}
          />
        }
      />
    )
  }

  // The button floats over the list, bottom right, and sits above the tab bar because this screen already ends at the bar.
  return (
    <View style={styles.fill}>
      {content}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="New testimony"
        accessibilityHint="Opens a form to write a testimony"
        onPress={() => router.push('/testimony-form')}
        style={({ pressed }) => [
          styles.fab,
          { backgroundColor: colors.accent, opacity: pressed ? 0.8 : 1 },
        ]}
      >
        <Ionicons
          name="add"
          size={28}
          color={colors.onAccent}
          importantForAccessibility="no"
          accessibilityElementsHidden
        />
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  fill: {
    flex: 1,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
  },
  noticeText: {
    flex: 1,
    fontFamily: fontFamily.body,
    fontSize: 14,
    lineHeight: 20,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  title: {
    fontFamily: fontFamily.title,
    fontSize: 26,
  },
  accountButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  message: {
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
  },
  action: {
    alignSelf: 'stretch',
  },
  listContent: {
    paddingHorizontal: 20,
    // Leaves room so the last card can scroll past the floating button.
    paddingBottom: 96,
  },
  separator: {
    height: 12,
  },
})
