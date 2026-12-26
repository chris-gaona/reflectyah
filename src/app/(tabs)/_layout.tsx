import { FontAwesome, FontAwesome6 } from '@expo/vector-icons'
import { Tabs } from 'expo-router/js-tabs'
import { Platform, Text, View, type ColorValue } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { openAccountSheet } from '../../components/account-sheet'
import { WebHeader } from '../../components/web-header'
import { useAuth } from '../../hooks/use-auth'
import { fontFamily } from '../../theme/typography'
import { TAB_BAR_BOTTOM_PADDING, tabBarHeight } from '../../theme/tab-bar'
import { useThemeColors } from '../../theme/use-theme-colors'

// Bottom tab icon sizes, both smaller than the navigator's default.
const TAB_ICON_SIZE = 20
const WEB_TAB_ICON_SIZE = 18

function tabIconSize() {
  return Platform.OS === 'web' ? WEB_TAB_ICON_SIZE : TAB_ICON_SIZE
}

// Tab labels are a fixed-size strip, so scaling is capped rather than disabled.
function tabLabel(text: string) {
  return function TabLabel({ color }: { color: ColorValue }) {
    return (
      <Text
        maxFontSizeMultiplier={1.5}
        style={{
          color: color ?? undefined,
          fontFamily: fontFamily.body,
          fontSize: 12,
        }}
      >
        {text}
      </Text>
    )
  }
}

export default function TabLayout() {
  const colors = useThemeColors()

  const insets = useSafeAreaInsets()
  const { isReady, user, isAnonymous } = useAuth()
  // Testimonies need a real account. Only block the tab once the session has loaded, so a signed-in user isn't stopped while it restores.
  const needsAccount = isReady && (user === null || isAnonymous)

  const tabs = (
    <Tabs
      screenOptions={{
        headerShown: false,
        // On web the library stacks the label under the icon in narrow windows. Pin it beside the icon.
        // Native keeps the library default, which depends on orientation.
        tabBarLabelPosition: Platform.OS === 'web' ? 'beside-icon' : undefined,
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.textMuted,
        // On web the top header (WebHeader) does the navigating, so the bottom bar is hidden.
        tabBarStyle:
          Platform.OS === 'web'
            ? { display: 'none' }
            : {
                backgroundColor: colors.surface,
                borderTopColor: colors.border,
                // The bar's height is fixed (content + inset), so grow it by the extra padding.
                // Otherwise the padding only squeezes the content and the icons barely move.
                height: tabBarHeight(insets.bottom),
                paddingBottom: insets.bottom + TAB_BAR_BOTTOM_PADDING,
              },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Search',
          tabBarLabel: tabLabel('Search'),
          tabBarIcon: ({ color }) => (
            <FontAwesome
              name="search"
              size={tabIconSize()}
              color={typeof color === 'string' ? color : undefined}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="testimonies"
        listeners={{
          // Signed-out and anonymous users get the sign-in sheet instead of the tab. The tab doesn't change.
          tabPress: event => {
            if (needsAccount) {
              event.preventDefault()
              openAccountSheet()
            }
          },
        }}
        options={{
          title: 'Testimonies',
          tabBarLabel: tabLabel('Testimonies'),
          tabBarIcon: ({ color }) => (
            <FontAwesome6
              name="book-open"
              size={tabIconSize()}
              color={typeof color === 'string' ? color : undefined}
            />
          ),
        }}
      />
      {/* Prayer tab is hidden for the first release. Restore it with the prayer feature. */}
      {/*
      <Tabs.Screen
        name="prayer"
        options={{
          title: 'Prayer',
          tabBarLabel: tabLabel('Prayer'),
          tabBarIcon: ({ color }) => (
            <FontAwesome6
              name="hands-praying"
              size={tabIconSize()}
              color={typeof color === 'string' ? color : undefined}
            />
          ),
        }}
      />
      */}
    </Tabs>
  )

  // Native keeps the bottom tab bar as it was. Web gets the top header above the same tabs.
  if (Platform.OS !== 'web') {
    return tabs
  }

  return (
    <View style={{ flex: 1 }}>
      <WebHeader needsAccount={needsAccount} />
      <View style={{ flex: 1 }}>{tabs}</View>
    </View>
  )
}
