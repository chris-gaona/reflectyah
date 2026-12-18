import { Ionicons } from '@expo/vector-icons'
import { Tabs } from 'expo-router/js-tabs'
import { Text, type ColorValue } from 'react-native'

import { fontFamily } from '../../theme/typography'
import { useThemeColors } from '../../theme/use-theme-colors'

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

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Search',
          tabBarLabel: tabLabel('Search'),
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="search"
              size={size}
              color={typeof color === 'string' ? color : undefined}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="testimonies"
        options={{
          title: 'Testimonies',
          tabBarLabel: tabLabel('Testimonies'),
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="book-outline"
              size={size}
              color={typeof color === 'string' ? color : undefined}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="prayer"
        options={{
          title: 'Prayer',
          tabBarLabel: tabLabel('Prayer'),
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="heart-outline"
              size={size}
              color={typeof color === 'string' ? color : undefined}
            />
          ),
        }}
      />
    </Tabs>
  )
}
