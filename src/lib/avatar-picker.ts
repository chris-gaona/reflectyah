import * as ImagePicker from 'expo-image-picker'

import { takeStillPhoto } from './camera-photo'

// Photo library access on iOS doesn't need a permission prompt for the picker, so only
// the camera asks for permission here.

export type PickedPhoto = {
  uri: string
}

// Returns null when the user cancels or refuses camera access.
export async function takeAvatarPhoto(): Promise<PickedPhoto | null> {
  const uri = await takeStillPhoto(
    'Allow camera access in Settings to take a profile photo, or choose one from your library instead.',
  )
  return uri === null ? null : { uri }
}

// Returns null when the user cancels.
export async function chooseAvatarPhoto(): Promise<PickedPhoto | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 1,
  })
  const asset = result.canceled ? undefined : result.assets[0]
  return asset ? { uri: asset.uri } : null
}
