import { FontAwesome6 } from '@expo/vector-icons'
import type { ComponentProps } from 'react'
import { View } from 'react-native'

type IconName = ComponentProps<typeof FontAwesome6>['name']

type FixedWidthIconProps = {
  name: IconName
  size: number
  color: string
}

// Font Awesome glyphs differ in width (the cloud is wider than a square icon). This puts every icon
// in the same box, 1.25 times its size like Font Awesome's own fixed-width class, and centres the glyph
// in it, so text beside an icon lines up whichever icon is shown.
export function FixedWidthIcon({ name, size, color }: FixedWidthIconProps) {
  const box = Math.ceil(size * 1.25)

  return (
    <View
      style={{
        width: box,
        height: box,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <FontAwesome6 name={name} size={size} color={color} />
    </View>
  )
}
