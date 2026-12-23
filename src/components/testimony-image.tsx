import { Image, type ImageSource } from 'expo-image'
import type { ImageStyle, StyleProp } from 'react-native'

import type { TestimonyPhoto } from '../lib/testimony-types'

// The blurhash is decoded at this width and stretched to the frame, so the placeholder stays cheap.
const PLACEHOLDER_WIDTH = 32

// A testimony photo. The blurhash shows its colors while the image loads or downloads. With no file yet
// (localUri is empty) the blurhash stays up, so the frame never shows an empty box.
// Pass accessibilityLabel for a photo the user should hear about. Leave it out for a decorative thumbnail.
type TestimonyPhotoImageProps = {
  photo: Pick<
    TestimonyPhoto,
    'localUri' | 'width' | 'height' | 'blurhash' | 'focusX' | 'focusY'
  >
  contentFit: 'cover' | 'contain'
  style: StyleProp<ImageStyle>
  accessibilityLabel?: string
}

export function TestimonyPhotoImage({
  photo,
  contentFit,
  style,
  accessibilityLabel,
}: TestimonyPhotoImageProps) {
  // The focal point only matters when the photo is cropped to fill the frame. A contained photo has nothing to move.
  const contentPosition =
    contentFit === 'cover'
      ? {
          left: `${Math.round(photo.focusX * 100)}%`,
          top: `${Math.round(photo.focusY * 100)}%`,
        }
      : undefined
  const placeholder: ImageSource | undefined =
    photo.blurhash === null
      ? undefined
      : {
          blurhash: photo.blurhash,
          width: PLACEHOLDER_WIDTH,
          height: placeholderHeight(photo),
        }

  if (accessibilityLabel === undefined) {
    return (
      <Image
        accessibilityElementsHidden
        importantForAccessibility="no"
        source={photo.localUri === '' ? null : { uri: photo.localUri }}
        placeholder={placeholder}
        placeholderContentFit="cover"
        contentFit={contentFit}
        contentPosition={contentPosition}
        style={style}
      />
    )
  }

  return (
    <Image
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      source={photo.localUri === '' ? null : { uri: photo.localUri }}
      placeholder={placeholder}
      placeholderContentFit="cover"
      contentFit={contentFit}
      contentPosition={contentPosition}
      style={style}
    />
  )
}

// Keeps the placeholder in the photo's own proportions. Falls back to 3:4 when the size is unknown.
function placeholderHeight(
  photo: Pick<TestimonyPhoto, 'width' | 'height'>,
): number {
  const ratio =
    photo.width !== null && photo.height !== null && photo.width > 0
      ? photo.height / photo.width
      : 4 / 3

  return Math.max(1, Math.round(PLACEHOLDER_WIDTH * ratio))
}
