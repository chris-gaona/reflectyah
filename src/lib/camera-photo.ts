import * as ImagePicker from 'expo-image-picker'
import { Alert, Linking } from 'react-native'

// Opens the system camera for one still photo and returns its URI.
// Returns null when the user cancels or refuses camera access. The camera asks for permission here,
// and the caller's message explains why the camera is needed on that screen.
export async function takeStillPhoto(
  deniedMessage: string,
): Promise<string | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync()
  if (!permission.granted) {
    Alert.alert('Camera access is off', deniedMessage, [
      { text: 'Not now', style: 'cancel' },
      { text: 'Open Settings', onPress: () => void Linking.openSettings() },
    ])
    return null
  }

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    // The caller's cropper or the photo pipeline handles editing, so the picker's editor stays off.
    allowsEditing: false,
    quality: 1,
  })

  return result.canceled ? null : result.assets[0].uri
}
