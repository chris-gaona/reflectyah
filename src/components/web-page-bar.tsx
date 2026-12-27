import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native'

import { returnToSearch } from '../lib/navigation'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Web's header for the auth screens. Logo on the left and "Back to Home" on the right, with no
// site nav, so a sign-in in progress has one clear way out. A centered heading sits over the
// form column. Native keeps the stack header.
// The bar matches the web site header width, so the two line up when moving between them.
const BAR_MAX_WIDTH = 1040
// The form column on the auth screens (see authContentWidth in auth-form.tsx).
const FORM_MAX_WIDTH = 440

type WebPageBarProps = {
  title?: string
  // Defaults to "Back to Home" and the search page.
  backLabel?: string
  onBackPress?: () => void
}

export function WebPageBar({
  title,
  backLabel = 'Back to Home',
  onBackPress = returnToSearch,
}: WebPageBarProps) {
  const colors = useThemeColors()
  const isDark = useColorScheme() === 'dark'

  const iconSource = isDark
    ? require('../../assets/brand/icon-foreground-dark.png')
    : require('../../assets/brand/icon-foreground.png')

  return (
    <View style={[styles.header, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.bar,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.inner}>
          {/* The logo and name link to the home screen, the same as "Back to Home". */}
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="ReflectYah, go to Home"
            onPress={returnToSearch}
            style={({ pressed }) => [
              styles.brand,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Image
              accessibilityElementsHidden
              importantForAccessibility="no"
              source={iconSource}
              style={styles.logo}
              resizeMode="contain"
            />
            <Text style={[styles.brandName, { color: colors.text }]}>
              ReflectYah
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={backLabel}
            accessibilityHint={`Goes to ${backLabel.replace('Back to ', '').toLowerCase()}`}
            onPress={onBackPress}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            style={({ pressed }) => [
              styles.homeButton,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Text style={[styles.homeText, { color: colors.text }]}>
              {backLabel}
            </Text>
          </Pressable>
        </View>
      </View>
      {title ? (
        <View style={styles.titleColumn}>
          <Text
            accessibilityRole="header"
            style={[styles.title, { color: colors.text }]}
          >
            {title}
          </Text>
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  header: {
    width: '100%',
  },
  bar: {
    width: '100%',
    borderBottomWidth: 1,
    paddingHorizontal: 20,
  },
  inner: {
    width: '100%',
    maxWidth: BAR_MAX_WIDTH,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 64,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  logo: {
    width: 40,
    height: 40,
  },
  brandName: {
    fontFamily: fontFamily.title,
    fontSize: 18,
  },
  // 44 pt tall, so the link is easy to hit.
  homeButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  homeText: {
    fontFamily: fontFamily.title,
    fontSize: 16,
  },
  titleColumn: {
    width: '100%',
    maxWidth: FORM_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: 24,
    paddingTop: 32,
    paddingBottom: 8,
  },
  title: {
    fontFamily: fontFamily.title,
    fontSize: 28,
    lineHeight: 36,
    textAlign: 'center',
  },
})
