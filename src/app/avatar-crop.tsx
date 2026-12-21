import * as Sentry from '@sentry/react-native'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'

import {
  AvatarCropper,
  type AvatarCropperHandle,
  type CropSource,
} from '../components/avatar-cropper'
import { useAppToast } from '../components/app-toast-provider'
import { useAuth } from '../hooks/use-auth'
import { AVATAR_OUTPUT_SIZE } from '../lib/avatar-crop'
import { generateAvatarBlurhash, uploadAvatar } from '../lib/avatar'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Longest side of the working copy. Big enough to crop cleanly, small enough to stay light in memory.
const PREVIEW_MAX_SIDE = 2048

// Side of the crop viewport in dp, capped so it looks right on tablets.
const VIEWPORT_MAX = 360
const SCREEN_MARGIN = 24

type Phase = 'preparing' | 'ready' | 'saving' | 'failed'

export default function AvatarCropScreen() {
  const colors = useThemeColors()
  const { uri } = useLocalSearchParams<{ uri: string }>()
  const { user } = useAuth()
  const showAppToast = useAppToast()
  const { width: windowWidth } = useWindowDimensions()
  const viewSize = Math.min(VIEWPORT_MAX, windowWidth - SCREEN_MARGIN * 2)

  const [phase, setPhase] = useState<Phase>('preparing')
  const [source, setSource] = useState<CropSource>()
  const [message, setMessage] = useState<string>()
  const cropperRef = useRef<AvatarCropperHandle>(null)

  // Re-encode the picked photo to an upright JPEG first. Crop coordinates then match
  // what the user sees, whatever orientation the camera saved.
  useEffect(() => {
    let active = true

    async function prepare() {
      try {
        const context = ImageManipulator.manipulate(uri, {
          maxWidth: PREVIEW_MAX_SIDE,
          maxHeight: PREVIEW_MAX_SIDE,
        })
        const rendered = await context.renderAsync()
        const preview = await rendered.saveAsync({
          format: SaveFormat.JPEG,
          compress: 0.9,
        })
        if (!active) {
          return
        }
        setSource({
          uri: preview.uri,
          width: preview.width,
          height: preview.height,
        })
        setPhase('ready')
      } catch (error) {
        if (!active) {
          return
        }
        Sentry.captureException(error, { tags: { feature: 'avatar-prepare' } })
        setMessage("We couldn't open that photo. Go back and try another one.")
        setPhase('failed')
      }
    }

    prepare()

    return () => {
      active = false
    }
  }, [uri])

  async function handleSave() {
    const rect = cropperRef.current?.getCropRect()
    if (source === undefined || rect === undefined || user === null) {
      return
    }

    setMessage(undefined)
    setPhase('saving')
    try {
      const context = ImageManipulator.manipulate(source.uri)
      context
        .crop(rect)
        .resize({ width: AVATAR_OUTPUT_SIZE, height: AVATAR_OUTPUT_SIZE })
      const rendered = await context.renderAsync()
      const output = await rendered.saveAsync({
        format: SaveFormat.JPEG,
        compress: 0.8,
        base64: true,
      })
      if (!output.base64) {
        throw new Error('Image encoding returned no data')
      }

      // Hashed from the file we are about to upload, so the placeholder matches the photo.
      const blurhash = output.uri
        ? await generateAvatarBlurhash(output.uri)
        : null
      await uploadAvatar(user.id, output.base64, blurhash)
      showAppToast('Profile photo updated.', 'neutral')
      router.back()
    } catch (error) {
      Sentry.captureException(error, { tags: { feature: 'avatar-upload' } })
      setMessage(
        "We couldn't save your photo. Check your connection and try again.",
      )
      setPhase('ready')
    }
  }

  const canSave = phase === 'ready' && user !== null

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Profile photo',
          headerBackTitle: 'Back',
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Save photo"
              accessibilityState={{ disabled: !canSave }}
              disabled={!canSave}
              onPress={handleSave}
              hitSlop={12}
              style={({ pressed }) => [
                styles.saveButton,
                // Same padding as DoneButton: the iOS header draws a capsule around the
                // label, so the label needs room inside it. Android puts more space around it.
                Platform.OS !== 'ios' ? styles.saveButtonWide : null,
                { opacity: !canSave ? 0.4 : pressed ? 0.6 : 1 },
              ]}
            >
              <Text style={[styles.saveLabel, { color: colors.text }]}>
                Save
              </Text>
            </Pressable>
          ),
        }}
      />
      <View style={[styles.screen, { backgroundColor: colors.background }]}>
        {source !== undefined ? (
          <AvatarCropper ref={cropperRef} source={source} size={viewSize} />
        ) : phase === 'preparing' ? (
          <View style={styles.status}>
            <ActivityIndicator color={colors.text} />
            <Text style={[styles.statusText, { color: colors.textMuted }]}>
              Preparing photo
            </Text>
          </View>
        ) : null}

        {/* Floats over the top of the screen instead of joining the column, so the cropper doesn't move when an error appears. */}
        {message !== undefined ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[
              styles.messageBanner,
              { color: colors.dangerText, backgroundColor: colors.background },
            ]}
          >
            {message}
          </Text>
        ) : null}

        {/* Covers the screen instead of joining the column, so the cropper doesn't move when saving starts. */}
        {phase === 'saving' ? (
          <View
            style={[
              styles.savingOverlay,
              { backgroundColor: colors.background },
            ]}
            accessibilityLiveRegion="polite"
          >
            <ActivityIndicator color={colors.text} />
            <Text style={[styles.statusText, { color: colors.textMuted }]}>
              Saving photo
            </Text>
          </View>
        ) : null}
      </View>
    </>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SCREEN_MARGIN,
    gap: 24,
  },
  saveButton: {
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  saveButtonWide: {
    paddingHorizontal: 16,
  },
  saveLabel: {
    fontFamily: fontFamily.title,
    fontSize: 17,
  },
  status: {
    alignItems: 'center',
    gap: 12,
  },
  savingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  statusText: {
    fontFamily: fontFamily.body,
    fontSize: 16,
  },
  // Absolutely positioned, so it doesn't push the cropper. The height grows with the text, so text scaling still fits.
  messageBanner: {
    position: 'absolute',
    top: SCREEN_MARGIN,
    left: SCREEN_MARGIN,
    right: SCREEN_MARGIN,
    paddingVertical: 8,
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
  },
})
