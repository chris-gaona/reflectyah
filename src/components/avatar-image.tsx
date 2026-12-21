import { Ionicons } from '@expo/vector-icons'
import { Image, StyleSheet } from 'react-native'

type AvatarImageProps = {
  // Signed URL from useAvatar. Null shows the default person icon instead.
  url: string | null
  // Width and height in dp. The default icon uses the same size.
  size: number
  color: string
}

// A circular profile photo that falls back to the default account icon.
// Decorative: the button around it carries the accessibility label.
export function AvatarImage({ url, size, color }: AvatarImageProps) {
  if (url === null) {
    return <Ionicons name="person-circle-outline" size={size} color={color} />
  }

  return (
    <Image
      accessible={false}
      importantForAccessibility="no"
      source={{ uri: url }}
      resizeMode="cover"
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
})
