import { FontAwesome6 } from '@expo/vector-icons'
import * as Sentry from '@sentry/react-native'
import { BlurTargetView, BlurView } from 'expo-blur'
import {
  router,
  Stack,
  useFocusEffect,
  useLocalSearchParams,
} from 'expo-router'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
} from 'react'
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'

import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { AuthButton } from '../../components/auth-form'
import { Callout } from '../../components/callout'
import { FixedWidthIcon } from '../../components/fixed-width-icon'
import { SettingsGroup, SettingsRow } from '../../components/settings-group'
import { TestimonySignedOut } from '../../components/testimony-signed-out'
import { useAuth } from '../../hooks/use-auth'
import { PhotoViewer } from '../../components/photo-viewer'
import { TestimonyPhotoImage } from '../../components/testimony-image'
import { useTestimonyDb } from '../../hooks/use-testimony-db'
import {
  notifyTestimoniesChanged,
  subscribeToTestimonySync,
  syncTestimoniesNow,
} from '../../hooks/use-testimony-sync'
import {
  formatOccurred,
  formatWrittenDate,
  storageLabel,
  syncStatusLabel,
} from '../../lib/testimony-format'
import { getRemoteTestimony } from '../../lib/testimony-remote-read'
import {
  getTestimony,
  keepStaleTestimony,
  setTestimonyStorage,
  softDeleteTestimony,
} from '../../lib/testimony-repository'
import type {
  Testimony,
  TestimonyDb,
  TestimonyPhoto,
} from '../../lib/testimony-types'
import { fontFamily } from '../../theme/typography'
import { WebSiteFooter } from '../../components/web-site-footer'
import { useThemeColors } from '../../theme/use-theme-colors'

type TestimonyDetailParams = { id: string }

// Read-only view of one testimony, with edit and delete.
export default function TestimonyDetailScreen() {
  const { id } = useLocalSearchParams<TestimonyDetailParams>()
  const colors = useThemeColors()
  const { isReady, user, isAnonymous } = useAuth()

  if (!isReady) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.textMuted} />
      </View>
    )
  }

  if (user === null || isAnonymous) {
    return <TestimonySignedOut />
  }

  // Web has no local database. It shows the server copy, read-only.
  if (Platform.OS === 'web') {
    return <WebTestimonyDetail id={id} userId={user.id} />
  }

  return <TestimonyDetail id={id} userId={user.id} />
}

// Web detail: read-only. No edit, share, or delete, since web can't change testimonies.
function WebTestimonyDetail({ id, userId }: { id: string; userId: string }) {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const [testimony, setTestimony] = useState<Testimony | null | undefined>(
    undefined,
  )
  const [loadFailed, setLoadFailed] = useState(false)

  const load = useCallback(async () => {
    try {
      setTestimony(await getRemoteTestimony(userId, id))
      setLoadFailed(false)
    } catch (error: unknown) {
      Sentry.captureException(error, {
        tags: { feature: 'testimony-detail-web' },
      })
      setLoadFailed(true)
    }
  }, [id, userId])

  // Reloads on every focus, like the device detail screen.
  useFocusEffect(
    useCallback(() => {
      void load()
    }, [load]),
  )

  const screenHeader = <Stack.Screen options={{ title: 'Testimony' }} />

  if (loadFailed) {
    return (
      <>
        {screenHeader}
        <View style={[styles.centered, { backgroundColor: colors.background }]}>
          <Text
            accessibilityRole="alert"
            style={[styles.message, { color: colors.textMuted }]}
          >
            {"We couldn't load this testimony. Try again."}
          </Text>
          <AuthButton
            label="Try again"
            variant="secondary"
            onPress={() => {
              void load()
            }}
          />
        </View>
      </>
    )
  }

  if (testimony === undefined) {
    return (
      <>
        {screenHeader}
        <View style={[styles.centered, { backgroundColor: colors.background }]}>
          <ActivityIndicator color={colors.textMuted} />
        </View>
      </>
    )
  }

  if (testimony === null) {
    return (
      <>
        {screenHeader}
        <View style={[styles.centered, { backgroundColor: colors.background }]}>
          <Text style={[styles.message, { color: colors.textMuted }]}>
            This testimony is no longer available.
          </Text>
        </View>
      </>
    )
  }

  const occurred = formatOccurred(
    testimony.occurredYear,
    testimony.occurredMonth,
  )

  return (
    <>
      {screenHeader}
      {/* The scroll area spans the window, so the wheel works in the side margins. Only the content is capped to a reading column. */}
      <ScrollView
        style={[styles.screen, { backgroundColor: colors.background }]}
        contentContainerStyle={[
          styles.content,
          styles.webColumn,
          { paddingBottom: 24 + insets.bottom },
        ]}
      >
        <Callout
          icon="circle-info"
          style={styles.callout}
          text="This testimony is read-only here. To edit, share, or delete it, use the ReflectYah app on your phone."
        />
        {testimony.photo !== null ? (
          <DetailPhoto photo={testimony.photo} title={testimony.title} />
        ) : null}

        {testimony.title !== null ? (
          <Text
            accessibilityRole="header"
            style={[styles.title, { color: colors.text }]}
          >
            {testimony.title}
          </Text>
        ) : null}

        <View style={styles.meta}>
          {occurred !== null ? (
            <MetaLine icon="calendar" text={`Happened ${occurred}`} />
          ) : null}
          <MetaLine
            icon="pencil"
            text={`Written ${formatWrittenDate(testimony.createdAt)}`}
          />
          <MetaLine icon="cloud" text={storageLabel('synced')} />
        </View>

        <Text selectable style={[styles.story, { color: colors.text }]}>
          {testimony.body}
        </Text>
        <WebSiteFooter variant="compact" />
      </ScrollView>
    </>
  )
}

function TestimonyDetail({ id, userId }: { id: string; userId: string }) {
  const colors = useThemeColors()
  const { db, error: dbError, retry } = useTestimonyDb()
  const [testimony, setTestimony] = useState<Testimony | null | undefined>(
    undefined,
  )
  const [loadFailed, setLoadFailed] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(() => {
    if (db === null) {
      return
    }

    getTestimony(db, userId, id)
      .then(found => {
        setTestimony(found)
        setLoadFailed(false)
      })
      .catch((error: unknown) => {
        Sentry.captureException(error, {
          tags: { feature: 'testimony-detail' },
        })
        setLoadFailed(true)
      })
  }, [db, id, userId])

  // Runs on every focus, so an edit made in the form shows here when it closes.
  // Shows the saved copy right away, then asks for a sync. A change from another device shows up
  // the next time the screen is opened.
  useFocusEffect(
    useCallback(() => {
      load()
      void syncTestimoniesNow()
    }, [load]),
  )

  // A sync can change this testimony (edited, photo added or removed, or deleted) while the screen is open.
  useEffect(() => subscribeToTestimonySync(load), [load])

  const editHeader = (
    <Stack.Screen
      options={{
        // The header stays blank on mobile. The testimony's own title and photo already identify it.
        title: '',
        headerRight:
          testimony === null || testimony === undefined
            ? undefined
            : () => <EditButton id={id} />,
      }}
    />
  )

  if (dbError || loadFailed) {
    return (
      <>
        {editHeader}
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
                load()
              }
            }}
          />
        </View>
      </>
    )
  }

  if (testimony === undefined) {
    return (
      <>
        {editHeader}
        <View style={[styles.centered, { backgroundColor: colors.background }]}>
          <ActivityIndicator color={colors.textMuted} />
        </View>
      </>
    )
  }

  if (testimony === null) {
    return (
      <>
        {editHeader}
        <View style={[styles.centered, { backgroundColor: colors.background }]}>
          <Text style={[styles.message, { color: colors.textMuted }]}>
            This testimony is no longer available.
          </Text>
        </View>
      </>
    )
  }

  // db must be open here, because a testimony was loaded from it.
  return (
    <>
      {editHeader}
      <TestimonyBody
        testimony={testimony}
        db={db}
        userId={userId}
        deleting={deleting}
        onDeleting={setDeleting}
        onChanged={load}
      />
    </>
  )
}

type TestimonyBodyProps = {
  testimony: Testimony
  db: TestimonyDb | null
  userId: string
  deleting: boolean
  onDeleting: (value: boolean) => void
  // Reloads this testimony after the user changes how it's kept.
  onChanged: () => void
}

// The most of the screen height a detail photo can take. Keeps a tall photo from pushing the story off the first screen.
const PHOTO_MAX_SCREEN_SHARE = 0.6

// The whole photo, uncropped, edge to edge at the top of the testimony. Uses its real shape when the size is known.
// While the file isn't on this device yet, the blurhash shows instead. Tapping it opens the photo full screen.
function DetailPhoto({
  photo,
  title,
}: {
  photo: TestimonyPhoto
  title: string | null
}) {
  const colors = useThemeColors()
  const { width: screenWidth, height: screenHeight } = useWindowDimensions()
  const [viewing, setViewing] = useState(false)
  const blurTargetRef = useRef<ComponentRef<typeof View>>(null)
  const aspectRatio =
    photo.width !== null && photo.height !== null
      ? photo.width / photo.height
      : 4 / 3
  // Web has no full-screen viewer. The photo is shown inline, with bars in the page color.
  const isWeb = Platform.OS === 'web'
  const label =
    title !== null ? `Photo for “${title}”` : 'Photo for this testimony'

  // A tall photo stops at this height, so the story still starts on the first screen. Its width shrinks to match, so it stays centered.
  const fullHeight = screenWidth / aspectRatio
  const stageHeight = Math.min(
    fullHeight,
    screenHeight * PHOTO_MAX_SCREEN_SHARE,
  )
  const photoWidth = stageHeight * aspectRatio

  const sharpPhoto = (
    <TestimonyPhotoImage
      photo={photo}
      contentFit="contain"
      style={[styles.photo, { width: photoWidth, height: stageHeight }]}
    />
  )

  // A blurred copy of the same photo fills the frame behind the sharp one. Tapping opens all of it (native only).
  const image = (
    <View
      style={[
        styles.photoStage,
        { height: stageHeight, backgroundColor: colors.surface },
      ]}
    >
      <BlurTargetView ref={blurTargetRef} style={StyleSheet.absoluteFill}>
        <TestimonyPhotoImage
          photo={photo}
          contentFit="cover"
          style={StyleSheet.absoluteFill}
        />
      </BlurTargetView>
      <BlurView
        blurTarget={blurTargetRef}
        blurMethod={
          Platform.OS === 'android' ? 'dimezisBlurViewSdk31Plus' : undefined
        }
        intensity={60}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.photoCenter}>{sharpPhoto}</View>
    </View>
  )

  // Web uses a plain View: react-native-web gives every Pressable a pointer cursor, even with no onPress.
  if (isWeb) {
    return (
      <View
        accessibilityRole="image"
        accessibilityLabel={label}
        style={styles.photoFrame}
      >
        {image}
      </View>
    )
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint="Opens the photo full screen"
        onPress={() => {
          setViewing(true)
        }}
        style={({ pressed }) => [
          styles.photoFrame,
          { opacity: pressed ? 0.8 : 1 },
        ]}
      >
        {image}
      </Pressable>
      <PhotoViewer
        photo={viewing ? photo : null}
        onClose={() => {
          setViewing(false)
        }}
      />
    </>
  )
}

function TestimonyBody({
  testimony,
  db,
  userId,
  deleting,
  onDeleting,
  onChanged,
}: TestimonyBodyProps) {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const occurred = formatOccurred(
    testimony.occurredYear,
    testimony.occurredMonth,
  )
  const syncStatus = syncStatusLabel(testimony)

  // Keeps a removed testimony on this device as it is, without saving it to the account.
  async function keepOnDevice() {
    if (db === null) {
      return
    }

    try {
      await keepStaleTestimony(db, { id: testimony.id, userId })
      onChanged()
    } catch (error: unknown) {
      Sentry.captureException(error, { tags: { feature: 'testimony-keep' } })
      Alert.alert("Couldn't update", 'Try again in a moment.')
    }
  }

  // Sends the testimony back to the account. The next sync uploads it as a new copy.
  async function saveToAccountAgain() {
    if (db === null) {
      return
    }

    try {
      await setTestimonyStorage(db, {
        id: testimony.id,
        userId,
        storage: 'synced',
        now: new Date().toISOString(),
      })
      notifyTestimoniesChanged()
      onChanged()
    } catch (error: unknown) {
      Sentry.captureException(error, { tags: { feature: 'testimony-keep' } })
      Alert.alert("Couldn't update", 'Try again in a moment.')
    }
  }

  function confirmDelete() {
    Alert.alert(
      'Delete this testimony?',
      'It will be removed from your testimonies. Device backups may still keep a copy.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteTestimony()
          },
        },
      ],
    )
  }

  async function deleteTestimony() {
    if (db === null) {
      return
    }

    onDeleting(true)

    try {
      const removed = await softDeleteTestimony(db, {
        id: testimony.id,
        userId,
        now: new Date().toISOString(),
      })

      if (!removed) {
        throw new Error('Testimony not found')
      }

      notifyTestimoniesChanged()
      router.back()
    } catch (error: unknown) {
      Sentry.captureException(error, { tags: { feature: 'testimony-delete' } })
      onDeleting(false)
      Alert.alert("Couldn't delete", 'Try again in a moment.')
    }
  }

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: colors.background }]}
      // Pads past the Android navigation bar. This screen is pushed, so it isn't inside the tab bar.
      contentContainerStyle={[
        styles.content,
        { paddingBottom: 24 + insets.bottom },
      ]}
    >
      {testimony.photo !== null ? (
        <DetailPhoto photo={testimony.photo} title={testimony.title} />
      ) : null}

      {testimony.title !== null ? (
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: colors.text }]}
        >
          {testimony.title}
        </Text>
      ) : null}

      <View style={styles.meta}>
        {occurred !== null ? (
          <MetaLine icon="calendar" text={`Happened ${occurred}`} />
        ) : null}
        <MetaLine
          icon="pencil"
          text={`Written ${formatWrittenDate(testimony.createdAt)}`}
        />
        <MetaLine
          icon={testimony.storage === 'synced' ? 'cloud' : 'lock'}
          text={
            syncStatus !== null
              ? `${storageLabel(testimony.storage)} · ${syncStatus}`
              : storageLabel(testimony.storage)
          }
        />
      </View>

      {testimony.syncError === 'photo_missing' ? (
        <Callout
          icon="circle-exclamation"
          style={styles.callout}
          text="The photo is no longer on this device, so it wasn’t synced. Add it again to sync it."
        />
      ) : null}
      {testimony.syncError === 'photo_download_failed' ? (
        <Callout
          icon="circle-exclamation"
          style={styles.callout}
          text="The photo couldn’t be downloaded to this device yet. It will try again on the next sync."
        />
      ) : null}
      {testimony.syncError === 'push_failed' ? (
        <Callout
          icon="circle-exclamation"
          style={styles.callout}
          text="This testimony couldn’t be saved to your account. It stays on this device and will keep trying."
        />
      ) : null}
      {testimony.needsReview ? (
        <Callout
          icon="circle-exclamation"
          style={styles.callout}
          text="This testimony was removed from your account on another device, so it’s only on this phone now."
        />
      ) : null}

      <Text selectable style={[styles.story, { color: colors.text }]}>
        {testimony.body}
      </Text>

      <SettingsGroup>
        {testimony.needsReview ? (
          <>
            <SettingsRow
              title="Keep on this device"
              icon="lock"
              onPress={() => {
                void keepOnDevice()
              }}
              accessibilityHint="Keeps the testimony only on this device"
            />
            <SettingsRow
              title="Save to my account again"
              icon="cloud-arrow-up"
              onPress={() => {
                void saveToAccountAgain()
              }}
              accessibilityHint="Saves the testimony to your account as a new copy"
            />
          </>
        ) : null}
        <SettingsRow
          title={deleting ? 'Deleting' : 'Delete testimony'}
          icon="trash-can"
          destructive
          busy={deleting}
          onPress={confirmDelete}
          accessibilityHint="Asks for confirmation before deleting"
        />
      </SettingsGroup>
    </ScrollView>
  )
}

type MetaLineProps = {
  icon: 'calendar' | 'pencil' | 'cloud' | 'lock' | 'circle-exclamation'
  text: string
}

function MetaLine({ icon, text }: MetaLineProps) {
  const colors = useThemeColors()

  return (
    <View style={styles.metaLine}>
      <FixedWidthIcon name={icon} size={16} color={colors.textMuted} />
      <Text style={[styles.metaText, { color: colors.textMuted }]}>{text}</Text>
    </View>
  )
}

// Header button that opens the form for this testimony. Sized to the 44 pt target.
function EditButton({ id }: { id: string }) {
  const colors = useThemeColors()

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Edit testimony"
      accessibilityHint="Opens the form to change this testimony"
      onPress={() => {
        router.push({ pathname: '/testimony-form', params: { id } })
      }}
      hitSlop={8}
      style={({ pressed }) => [
        styles.editButton,
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <FontAwesome6 name="pen-to-square" size={22} color={colors.text} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    padding: 24,
    gap: 20,
  },
  // Web reading column: 720px, the same width as the account settings. Centered in the window.
  webColumn: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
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
  // Runs past the content padding, so the photo reaches the screen edges.
  photoFrame: {
    marginHorizontal: -24,
  },
  photo: {
    width: '100%',
  },
  photoStage: {
    width: '100%',
    overflow: 'hidden',
    // The blurred background has rounded corners on web. The photo itself stays square. Native keeps square edges.
    ...Platform.select({ web: { borderRadius: 16 } }),
  },
  photoCenter: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: fontFamily.title,
    fontSize: 26,
    lineHeight: 32,
  },
  meta: {
    gap: 6,
  },
  callout: {
    marginBottom: 16,
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metaText: {
    flexShrink: 1,
    fontFamily: fontFamily.body,
    fontSize: 14,
    lineHeight: 20,
  },
  story: {
    fontFamily: fontFamily.body,
    fontSize: 17,
    lineHeight: 26,
  },
  editButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
