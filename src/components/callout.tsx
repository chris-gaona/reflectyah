import { FontAwesome6 } from '@expo/vector-icons'
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native'

import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

type CalloutProps = {
  text: string
  icon?:
    | 'circle-info'
    | 'circle-exclamation'
    | 'circle-check'
  style?: StyleProp<ViewStyle>
}

// A boxed note that explains something the user can't see or do yet. The icon is decorative;
// the text is read by screen readers.
export function Callout({
  text,
  icon = 'circle-info',
  style,
}: CalloutProps) {
  const colors = useThemeColors()
  const textColor = colors.textMuted

  return (
    <View
      style={[
        styles.callout,
        { backgroundColor: colors.surface, borderColor: colors.border },
        style,
      ]}
    >
      <FontAwesome6
        name={icon}
        size={20}
        color={textColor}
        importantForAccessibility="no"
        accessibilityElementsHidden
      />
      <Text style={[styles.text, { color: textColor }]}>{text}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  callout: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
  },
  text: {
    flex: 1,
    fontFamily: fontFamily.body,
    fontSize: 14,
    lineHeight: 20,
  },
})
