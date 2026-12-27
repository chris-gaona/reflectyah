import { FontAwesome6 } from '@expo/vector-icons'
import { router } from 'expo-router'
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native'

import { useAuth } from '../hooks/use-auth'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'
import { openAccountSheet } from './account-sheet'

// Site footer for web, shared by the web pages. "full" is for the search page: it adds the app
// badges and the testimony note. "compact" is logo, links, and copyright, for reading pages.
// Privacy, terms, and support point at placeholder pages until the real text is written.
type WebSiteFooterProps = {
  variant?: 'full' | 'compact'
  // The search page scrolls back to its search field instead of navigating.
  onSearchPress?: () => void
}

export function WebSiteFooter({
  variant = 'full',
  onSearchPress,
}: WebSiteFooterProps) {
  const colors = useThemeColors()
  const { isReady, user, isAnonymous } = useAuth()
  const needsAccount = isReady && (user === null || isAnonymous)

  // Same rule as the header's Testimonies link: visitors without an account get the sign-in sheet.
  function openTestimonies() {
    if (needsAccount) {
      openAccountSheet()
      return
    }

    router.push('/testimonies')
  }

  const links = [
    {
      label: 'Search',
      onPress: onSearchPress ?? (() => router.navigate('/')),
    },
    { label: 'Testimonies', onPress: openTestimonies },
    { label: 'Account', onPress: () => router.push('/account') },
    { label: 'Privacy', onPress: () => router.push('/privacy') },
    { label: 'Terms', onPress: () => router.push('/terms') },
    { label: 'Support', onPress: () => router.push('/support') },
  ]

  const isDark = useColorScheme() === 'dark'
  // Icon mark only, with no wordmark, to match the header.
  const logoSource = isDark
    ? require('../../assets/brand/icon-foreground-dark.png')
    : require('../../assets/brand/icon-foreground.png')

  return (
    <View style={[styles.siteFooter, { borderColor: colors.border }]}>
      <Image
        accessibilityRole="image"
        accessibilityLabel="ReflectYah"
        source={logoSource}
        style={styles.siteLogo}
      />
      <View style={styles.siteLinks}>
        {links.map(link => (
          <Pressable
            key={link.label}
            accessibilityRole="link"
            accessibilityLabel={link.label}
            onPress={link.onPress}
            style={({ pressed }) => [
              styles.siteLink,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Text style={[styles.siteLinkText, { color: colors.text }]}>
              {link.label}
            </Text>
          </Pressable>
        ))}
      </View>
      {variant === 'full' ? (
        <>
          <StoreBadges />
          <Text style={[styles.note, { color: colors.textMuted }]}>
            Each testimony is either saved to your account or kept only on the
            device it was written on. Testimonies kept only on a device are
            included in the backups of that device.
          </Text>
        </>
      ) : null}
      <Text style={[styles.siteCopyright, { color: colors.textMuted }]}>
        © {new Date().getFullYear()} ReflectYah
      </Text>
    </View>
  )
}

const STORE_BADGES = [
  { label: 'App Store', icon: 'apple' },
  { label: 'Google Play', icon: 'google-play' },
] as const

// Placeholder store badges. They aren't links yet. Swap in the official badge artwork and store URLs once the apps are published.
export function StoreBadges() {
  const colors = useThemeColors()

  return (
    <View style={styles.storeBadges}>
      {STORE_BADGES.map(badge => (
        <View
          key={badge.label}
          accessible
          accessibilityLabel={badge.label}
          style={[styles.storeBadge, { backgroundColor: colors.text }]}
        >
          <FontAwesome6
            name={badge.icon}
            brand
            size={24}
            color={colors.background}
          />
          <Text style={[styles.storeBadgeText, { color: colors.background }]}>
            {badge.label}
          </Text>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  storeBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 12,
  },
  // Solid fill, inverted from the page, so the badges read first. 56 pt tall for an easy tap target.
  storeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 20,
    borderRadius: 14,
  },
  storeBadgeText: {
    fontFamily: fontFamily.title,
    fontSize: 16,
  },
  siteFooter: {
    borderTopWidth: 1,
    paddingTop: 20,
    paddingBottom: 8,
    gap: 12,
    alignItems: 'center',
  },
  siteLogo: {
    width: 72,
    height: 72,
  },
  siteLinks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  // 44 pt tall touch target for each link.
  siteLink: {
    minHeight: 44,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  siteLinkText: {
    fontFamily: fontFamily.body,
    fontSize: 15,
  },
  siteCopyright: {
    fontFamily: fontFamily.body,
    fontSize: 13,
  },
  note: {
    fontFamily: fontFamily.body,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
})
