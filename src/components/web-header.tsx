import { router, usePathname } from 'expo-router'
import { useState } from 'react'
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native'

import { useAuth } from '../hooks/use-auth'
import { useAvatar } from '../hooks/use-avatar'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'
import { openAccountSheet } from './account-sheet'
import { AvatarImage } from './avatar-image'

// Web's top navigation. It replaces the bottom tab bar on web only. Native keeps the tab bar.
// Keep the links in step with the tabs in (tabs)/_layout.tsx.

const NAV_ITEMS = [
  { label: 'Home', path: '/' },
  { label: 'Testimonies', path: '/testimonies' },
] as const

// Wide enough for the nav, but a little narrower than a full desktop window.
const HEADER_MAX_WIDTH = 1040

type WebHeaderProps = {
  // Signed-out and anonymous users get the sign-in sheet instead of the Testimonies page.
  needsAccount: boolean
}

export function WebHeader({ needsAccount }: WebHeaderProps) {
  const colors = useThemeColors()
  const isDark = useColorScheme() === 'dark'
  const pathname = usePathname()
  const { isReady, user, isAnonymous } = useAuth()
  const avatar = useAvatar(isReady && !isAnonymous ? (user?.id ?? null) : null)

  const iconSource = isDark
    ? require('../../assets/brand/icon-foreground-dark.png')
    : require('../../assets/brand/icon-foreground.png')

  function openSection(path: (typeof NAV_ITEMS)[number]['path']) {
    if (path === '/testimonies' && needsAccount) {
      openAccountSheet()
      return
    }
    if (pathname !== path) {
      router.navigate(path)
    }
  }

  return (
    <View
      style={[
        styles.header,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.inner}>
        {/* Both side slots take equal space, so the nav sits on the page's center line. */}
        <View style={styles.side}>
          {/* The logo and name link to the home screen. Web only, since this header is web only. */}
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="ReflectYah, go to Home"
            onPress={() => openSection('/')}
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
        </View>

        <View accessibilityRole="menubar" style={styles.nav}>
          {NAV_ITEMS.map(item => (
            <NavLink
              key={item.path}
              label={item.label}
              active={pathname === item.path}
              onPress={() => openSection(item.path)}
            />
          ))}
        </View>

        <View style={[styles.side, styles.sideEnd]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              avatar.url !== null
                ? 'Account, profile photo'
                : 'Account and sign in'
            }
            onPress={() => router.push('/account')}
            style={({ pressed }) => [
              styles.account,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <AvatarImage
              avatar={avatar}
              onError={avatar.refresh}
              size={32}
              color={colors.text}
            />
          </Pressable>
        </View>
      </View>
    </View>
  )
}

type NavLinkProps = {
  label: string
  active: boolean
  onPress: () => void
}

// One section link. The active section gets a sun bar under it. Hover shows a quieter bar.
function NavLink({ label, active, onPress }: NavLinkProps) {
  const colors = useThemeColors()
  const [hovered, setHovered] = useState(false)

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={({ pressed }) => [styles.navLink, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Text
        style={[
          styles.navText,
          {
            color: active ? colors.text : colors.textMuted,
            fontFamily: active ? fontFamily.title : fontFamily.body,
          },
        ]}
      >
        {label}
      </Text>
      <View
        style={[
          styles.navBar,
          {
            backgroundColor: active
              ? colors.accent
              : hovered
                ? colors.border
                : 'transparent',
          },
        ]}
      />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  header: {
    width: '100%',
    borderBottomWidth: 1,
    paddingHorizontal: 20,
  },
  inner: {
    width: '100%',
    maxWidth: HEADER_MAX_WIDTH,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 64,
    gap: 24,
  },
  side: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
  },
  sideEnd: {
    justifyContent: 'flex-end',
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
  nav: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
  },
  // 44 pt tall, and the bar sits at its bottom edge.
  navLink: {
    minHeight: 44,
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  navText: {
    fontSize: 16,
  },
  navBar: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 0,
    height: 3,
    borderRadius: 2,
  },
  account: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
