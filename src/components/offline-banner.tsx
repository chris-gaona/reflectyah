import { Ionicons } from '@expo/vector-icons'
import { StyleSheet, Text, View } from 'react-native'
import Animated, {
  FadeIn,
  FadeOut,
  useReducedMotion,
} from 'react-native-reanimated'

import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

const BANNER_FADE_MS = 250
const OFFLINE_TEXT =
  "You're offline. Search and voice search need an internet connection."

// Shown on the search screen for as long as the device is offline.
// Icon and text are one accessible unit, so screen readers announce it once.
export function OfflineBanner() {
  const colors = useThemeColors()
  const reduceMotion = useReducedMotion()

  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeIn.duration(BANNER_FADE_MS)}
      exiting={reduceMotion ? undefined : FadeOut.duration(BANNER_FADE_MS)}
      accessible
      accessibilityLiveRegion="polite"
      accessibilityLabel="You're offline. Search and voice search need an internet connection."
      style={[
        styles.banner,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Ionicons name="cloud-offline-outline" size={22} color={colors.text} />
      </View>
      <Text style={[styles.text, { color: colors.text }]}>{OFFLINE_TEXT}</Text>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 20,
    marginBottom: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1,
    borderRadius: 16,
  },
  text: {
    flexShrink: 1,
    fontFamily: fontFamily.body,
    fontSize: 15,
  },
})
