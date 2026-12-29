import { FontAwesome6 } from '@expo/vector-icons'
import { router } from 'expo-router'
import {
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'

import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

import { AuthButton, AuthLink } from './auth-form'

const ARTWORK = require('../../assets/book-sunrise-reflection.jpg')

type Benefit = {
  icon: 'book-open' | 'magnifying-glass' | 'thumbtack' | 'sun'
  text: string
  // Pinning and Reflect are native only, so web never sees these lines.
  nativeOnly: boolean
}

const BENEFITS: Benefit[] = [
  {
    icon: 'book-open',
    text: 'Keep your testimonies on your account',
    nativeOnly: false,
  },
  {
    icon: 'magnifying-glass',
    text: '20 searches a day instead of 5',
    nativeOnly: false,
  },
  {
    icon: 'thumbtack',
    text: 'Pin verses to your search screen',
    nativeOnly: true,
  },
  {
    icon: 'sun',
    text: 'Reflect on a pinned verse in a quiet, full-screen session',
    nativeOnly: true,
  },
]

// Shown on the Testimonies tab for signed-out and anonymous users. Kept short on purpose:
// a picture, a headline, a few benefits, and two actions.
export function TestimonyBenefits() {
  const colors = useThemeColors()
  const isWeb = Platform.OS === 'web'
  const benefits = BENEFITS.filter(benefit => !isWeb || !benefit.nativeOnly)

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
    >
      <Image
        source={ARTWORK}
        resizeMode="cover"
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.art}
      />

      <Text
        accessibilityRole="header"
        style={[styles.title, { color: colors.text }]}
      >
        Create an account to write testimonies
      </Text>

      <View style={styles.benefits}>
        {benefits.map(benefit => (
          <View key={benefit.text} style={styles.benefitRow}>
            <View
              style={[styles.benefitIcon, { backgroundColor: colors.surface }]}
            >
              <FontAwesome6
                name={benefit.icon}
                size={16}
                color={colors.text}
                importantForAccessibility="no"
                accessibilityElementsHidden
              />
            </View>
            <Text style={[styles.benefitText, { color: colors.text }]}>
              {benefit.text}
            </Text>
          </View>
        ))}
      </View>

      <View style={styles.actions}>
        <AuthButton
          label="Create account"
          onPress={() => router.push('/sign-up')}
          accessibilityHint="Opens the sign-up screen"
        />
        <AuthLink
          label="Sign in"
          onPress={() => router.push('/sign-in')}
          accessibilityHint="Opens the sign-in screen"
        />
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 24,
    gap: 20,
  },
  art: {
    width: '100%',
    height: 260,
    borderRadius: 20,
  },
  title: {
    fontFamily: fontFamily.title,
    fontSize: 24,
    lineHeight: 30,
    textAlign: 'center',
  },
  benefits: {
    gap: 14,
  },
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  benefitIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  benefitText: {
    flex: 1,
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 22,
  },
  actions: {
    gap: 4,
    marginTop: 4,
  },
})
