import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useBottomTabBarHeight } from 'expo-router/js-tabs'
import { useEffect, useState } from 'react'
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native'
import {
  KeyboardAwareScrollView,
  KeyboardStickyView,
} from 'react-native-keyboard-controller'
import Animated, {
  FadeIn,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { DecorativeCircles } from '../../components/decorative-circles'
import { SearchField } from '../../components/search-field'
import { VoiceSearchButton } from '../../components/voice-search-button'
import { fontFamily } from '../../theme/typography'
import { useThemeColors } from '../../theme/use-theme-colors'

const exampleSearches = ['Verses about peace', 'Psalm 23', 'How to forgive']

const HERO_LOGO_SIZE = 280
// Matches VoiceSearchButton's 96 dp size.
const VOICE_BUTTON_SIZE = 96
const CONTENT_GAP = 20
const SWAP_DURATION_MS = 300

export default function SearchScreen() {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const tabBarHeight = useBottomTabBarHeight()
  const isDark = useColorScheme() === 'dark'
  const reduceMotion = useReducedMotion()

  const [query, setQuery] = useState('')
  const [submittedQuery, setSubmittedQuery] = useState<string | null>(null)

  // Once the first search is submitted, the hero logo and big voice button fade out,
  // the small header logo fades in, and the input moves to the bottom with the mic inside.
  const hasSearched = submittedQuery !== null
  const searched = useSharedValue(hasSearched ? 1 : 0)

  useEffect(() => {
    searched.value = withTiming(hasSearched ? 1 : 0, {
      duration: reduceMotion ? 0 : SWAP_DURATION_MS,
    })
  }, [hasSearched, reduceMotion, searched])

  // Collapse height and gap together so nothing is left behind as a blank gap.
  const heroLogoStyle = useAnimatedStyle(() => ({
    height: interpolate(searched.value, [0, 1], [HERO_LOGO_SIZE, 0]),
    marginBottom: interpolate(searched.value, [0, 1], [0, -CONTENT_GAP]),
    opacity: 1 - searched.value,
  }))

  const voiceStyle = useAnimatedStyle(() => ({
    height: interpolate(searched.value, [0, 1], [VOICE_BUTTON_SIZE, 0]),
    marginBottom: interpolate(searched.value, [0, 1], [0, -CONTENT_GAP]),
    opacity: 1 - searched.value,
  }))

  const headerLogoStyle = useAnimatedStyle(() => ({
    opacity: searched.value,
  }))

  const logoSource = isDark
    ? require('../../../assets/brand/full-logo-dark.png')
    : require('../../../assets/brand/full-logo.png')

  // Header uses the icon mark alone. The image canvas has padding, so it is drawn larger than the visible mark.
  const headerLogoSource = isDark
    ? require('../../../assets/brand/icon-foreground-dark.png')
    : require('../../../assets/brand/icon-foreground.png')

  function runSearch(text: string) {
    const trimmed = text.trim()
    if (!trimmed) {
      return
    }
    // Search needs the server (RAG), which isn't connected yet.
    setSubmittedQuery(trimmed)
    setQuery('')
  }

  function handleVoicePress() {
    // Wired to expo-speech-recognition once the package is installed.
  }

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <DecorativeCircles />
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <View style={styles.headerLogoSlot}>
          <Animated.View
            style={headerLogoStyle}
            accessibilityElementsHidden={!hasSearched}
            importantForAccessibility={
              hasSearched ? 'auto' : 'no-hide-descendants'
            }
          >
            <Image
              accessible
              accessibilityRole="image"
              accessibilityLabel="ReflectYah"
              source={headerLogoSource}
              style={styles.headerLogo}
              resizeMode="contain"
            />
          </Animated.View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Account and sign in"
          onPress={() => router.push('/account')}
          style={({ pressed }) => [
            styles.accountButton,
            { opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <Ionicons
            name="person-circle-outline"
            size={32}
            color={colors.text}
          />
        </Pressable>
      </View>
      <KeyboardAwareScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingTop: 8, paddingBottom: 24 },
        ]}
        bottomOffset={16}
        keyboardShouldPersistTaps="handled"
      >
        <Animated.View
          style={[styles.heroLogoFrame, heroLogoStyle]}
          accessibilityElementsHidden={hasSearched}
          importantForAccessibility={
            hasSearched ? 'no-hide-descendants' : 'auto'
          }
        >
          <Image
            accessible
            accessibilityRole="image"
            accessibilityLabel="ReflectYah"
            source={logoSource}
            style={styles.heroLogo}
            resizeMode="contain"
          />
        </Animated.View>

        <Animated.View
          style={[styles.voiceFrame, voiceStyle]}
          accessibilityElementsHidden={hasSearched}
          importantForAccessibility={
            hasSearched ? 'no-hide-descendants' : 'auto'
          }
        >
          <VoiceSearchButton onPress={handleVoicePress} />
        </Animated.View>

        {!hasSearched ? (
          <SearchField
            value={query}
            onChangeText={setQuery}
            onSubmit={() => runSearch(query)}
          />
        ) : null}

        {submittedQuery === null && query.length === 0 ? (
          <View style={styles.examples}>
            {exampleSearches.map(example => (
              <Pressable
                key={example}
                accessibilityRole="button"
                accessibilityLabel={`Search for ${example}`}
                onPress={() => runSearch(example)}
                style={({ pressed }) => [
                  styles.chip,
                  {
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                    opacity: pressed ? 0.7 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: colors.text, fontFamily: fontFamily.body },
                  ]}
                >
                  {example}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {submittedQuery !== null ? (
          <View
            style={[
              styles.resultsCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text
              style={[
                styles.resultsText,
                { color: colors.text, fontFamily: fontFamily.body },
              ]}
            >
              {`Results for "${submittedQuery}" will appear here once search is connected.`}
            </Text>
          </View>
        ) : null}
      </KeyboardAwareScrollView>

      {hasSearched ? (
        // The sticky view lifts with the keyboard. Its offset cancels the tab bar height,
        // so the input sits on the keyboard rather than a tab bar's height above it.
        <KeyboardStickyView offset={{ closed: 0, opened: tabBarHeight }}>
          <Animated.View
            entering={
              reduceMotion ? undefined : FadeIn.duration(SWAP_DURATION_MS)
            }
            style={styles.composer}
          >
            <SearchField
              value={query}
              onChangeText={setQuery}
              onSubmit={() => runSearch(query)}
              onVoicePress={handleVoicePress}
            />
          </Animated.View>
        </KeyboardStickyView>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  scroll: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: 20,
    gap: CONTENT_GAP,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  // Same 48 pt box as the account button, so both controls line up.
  headerLogoSlot: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerLogo: {
    width: 54,
    height: 54,
  },
  heroLogoFrame: {
    width: HERO_LOGO_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  heroLogo: {
    width: HERO_LOGO_SIZE,
    height: HERO_LOGO_SIZE,
  },
  voiceFrame: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  composer: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
  },
  accountButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  examples: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  chip: {
    minHeight: 30,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderWidth: 1,
    borderRadius: 24,
    justifyContent: 'center',
  },
  chipText: {
    fontSize: 14,
    textAlign: 'center',
  },
  resultsCard: {
    width: '100%',
    padding: 16,
    borderWidth: 1,
    borderRadius: 16,
  },
  resultsText: {
    fontSize: 16,
    textAlign: 'center',
  },
})
