import * as ImagePicker from 'expo-image-picker'
import { Alert, Linking } from 'react-native'

// Photo library access on iOS doesn't need a permission prompt for the picker, so only
// the camera asks for permission here.

export type PickedPhoto = {
  uri: string
}

function offerSettings(message: string) {
  Alert.alert('Camera access is off', message, [
    { text: 'Not now', style: 'cancel' },
    { text: 'Open Settings', onPress: () => void Linking.openSettings() },
  ])
}

// Returns null when the user cancels or refuses camera access.
export async function takeAvatarPhoto(): Promise<PickedPhoto | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync()
  if (!permission.granted) {
    offerSettings(
      'Allow camera access in Settings to take a profile photo, or choose one from your library instead.',
    )
    return null
  }

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    // Our own cropper handles the crop, so the picker's editor stays off.
    allowsEditing: false,
    quality: 1,
  })
  const asset = result.canceled ? undefined : result.assets[0]
  return asset ? { uri: asset.uri } : null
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
