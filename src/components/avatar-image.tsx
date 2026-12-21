import { Ionicons } from '@expo/vector-icons'
import { Image } from 'expo-image'
import { StyleSheet, View } from 'react-native'

import type { AvatarState } from '../hooks/use-avatar'
import { useThemeColors } from '../theme/use-theme-colors'

type AvatarImageProps = {
  // From useAvatar. A null url shows the circular placeholder instead.
  avatar: AvatarState
  // Called when the photo fails to load, so the caller can sign the URL again.
  onError?: () => void
  // Width and height in dp. The placeholder icon scales with it.
  size: number
  color: string
}

// A circle that always shows: the profile photo when there is one, otherwise a placeholder
// with the default person icon. While the photo loads, a blurhash placeholder shows the photo's colors.
// Decorative: the button or section around it carries the accessibility label.
export function AvatarImage({
  avatar,
  onError,
  size,
  color,
}: AvatarImageProps) {
  const colors = useThemeColors()

  if (avatar.url === null) {
    return (
      <View
        style={[
          styles.placeholder,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        <Ionicons name="person-outline" size={size * 0.5} color={color} />
      </View>
    )
  }

  return (
    <Image
      accessible={false}
      importantForAccessibility="no"
      // cacheKey keeps the cached photo across re-signs. Without it, each new URL would download again.
      source={{ uri: avatar.url, cacheKey: avatar.cacheKey ?? undefined }}
      placeholder={
        avatar.blurhash === null
          ? undefined
          : { blurhash: avatar.blurhash, width: size, height: size }
      }
      placeholderContentFit="cover"
      contentFit="cover"
      onError={onError}
      style={[
        styles.image,
        { width: size, height: size, borderRadius: size / 2 },
      ]}
    />
  )
}

const styles = StyleSheet.create({
  image: {
    backgroundColor: 'transparent',
  },
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
})
