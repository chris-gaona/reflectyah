import * as Sentry from '@sentry/react-native'
import { Directory, File, FileMode, Paths } from 'expo-file-system'
import { Image } from 'expo-image'
import * as ImageManipulator from 'expo-image-manipulator'
import * as ImagePicker from 'expo-image-picker'
import * as Crypto from 'expo-crypto'

import { takeStillPhoto } from './camera-photo'
import { stripJpegMetadata } from './jpeg-metadata'
import { photoFileName } from './testimony-local-files'

// Testimony photos: one per testimony, JPEG, under 2 MB, with location and other metadata removed.
// The prepared file lives in the app's document directory, so it survives the picker's temporary files.

export const TESTIMONY_PHOTO_MAX_BYTES = 2 * 1024 * 1024
const MAX_SIDE = 2048
// Tried in order until the file fits. Each step makes the file smaller.
const QUALITY_STEPS = [0.8, 0.6, 0.45]
// Blurhash detail: 4 across and 3 down, the same as profile photos.
const BLURHASH_COMPONENTS: [number, number] = [4, 3]

export class PhotoTooLargeError extends Error {
  constructor() {
    super('Photo is still too large after compressing')
    this.name = 'PhotoTooLargeError'
  }
}

// A photo the user has chosen and that is ready to save. The file is written but not yet attached.
export type PreparedPhoto = {
  mediaId: string
  localUri: string
  width: number
  height: number
  // Null when hashing failed. The photo still saves, just without a placeholder.
  blurhash: string | null
}

// What a save does to the testimony's photo. 'unchanged' leaves it alone.
export type PhotoChange =
  | { kind: 'unchanged' }
  | { kind: 'removed' }
  // Same photo, new list crop. Only the crop is saved, so the file and its server copy stay as they are.
  | { kind: 'refocused'; focusX: number; focusY: number }
  | {
      kind: 'set'
      mediaId: string
      localUri: string
      width: number | null
      height: number | null
      blurhash: string | null
      focusX: number
      focusY: number
    }

// Opens the camera and returns the taken photo's URI, or null if the user cancels or refuses access.
// Location is removed later by preparePhoto's re-encode, so the camera's metadata doesn't need handling here.
export function takeTestimonyPhoto(): Promise<string | null> {
  return takeStillPhoto(
    'Allow camera access in Settings to take a photo for this testimony, or choose one from your library instead.',
  )
}

// Opens the library and returns the chosen image's URI, or null if the user cancels.
export async function chooseLibraryPhoto(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 1,
    exif: false,
  })

  return result.canceled ? null : result.assets[0].uri
}

// Shrinks, re-encodes as JPEG, strips metadata, and writes the file. Throws PhotoTooLargeError if no step fits.
export async function preparePhoto(sourceUri: string): Promise<PreparedPhoto> {
  for (const compress of QUALITY_STEPS) {
    const ref = await ImageManipulator.ImageManipulator.manipulate(sourceUri, {
      maxWidth: MAX_SIDE,
      maxHeight: MAX_SIDE,
    }).renderAsync()

    // Re-encoding is what removes location data. The picker's exif option is off, so it adds nothing back.
    const saved = await ref.saveAsync({
      format: ImageManipulator.SaveFormat.JPEG,
      compress,
    })

    const bytes = stripJpegMetadata(
      new Uint8Array(await new File(saved.uri).arrayBuffer()),
    )

    if (bytes.byteLength <= TESTIMONY_PHOTO_MAX_BYTES) {
      const mediaId = Crypto.randomUUID()
      const directory = new Directory(Paths.document, 'testimony-media')
      directory.create({ intermediates: true, idempotent: true })

      const file = new File(directory, photoFileName(mediaId))
      file.create({ overwrite: true })

      const handle = file.open(FileMode.WriteOnly)
      try {
        await handle.writeBytes(bytes)
      } finally {
        handle.close()
      }

      return {
        mediaId,
        localUri: file.uri,
        width: saved.width,
        height: saved.height,
        blurhash: await generateBlurhash(file.uri),
      }
    }
  }

  throw new PhotoTooLargeError()
}

// Computes the placeholder hash from the prepared file. It is optional: if hashing fails, the photo still saves.
async function generateBlurhash(fileUri: string): Promise<string | null> {
  try {
    return await Image.generateBlurhashAsync(fileUri, BLURHASH_COMPONENTS)
  } catch (error) {
    Sentry.captureException(error, { tags: { feature: 'testimony-blurhash' } })
    return null
  }
}

// Deletes a prepared file that was never saved to a testimony. Missing files are ignored.
export function discardPreparedPhoto(localUri: string): void {
  try {
    const file = new File(localUri)
    if (file.exists) {
      file.delete()
    }
  } catch {
    // A leftover file in the document directory is harmless. Don't fail the screen over it.
  }
}
