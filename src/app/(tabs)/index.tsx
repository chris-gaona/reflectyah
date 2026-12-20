import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useBottomTabBarHeight } from 'expo-router/js-tabs'
import { useEffect, useRef, useState } from 'react'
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
import { ensureSession } from '../../lib/auth'
import { searchBible, type SearchOutcome } from '../../lib/bible-search'
import { OfflineBanner } from '../../components/offline-banner'
import { SearchField } from '../../components/search-field'
import { SearchResults } from '../../components/search-results'
import { Toast } from '../../components/toast'
import { VoiceSearchButton } from '../../components/voice-search-button'
import { useIsOnline } from '../../hooks/use-is-online'
import { joinVoiceText, useVoiceSearch } from '../../hooks/use-voice-search'
import { useToast } from '../../hooks/use-toast'
import { fontFamily } from '../../theme/typography'
import { useThemeColors } from '../../theme/use-theme-colors'

const exampleSearches = ['Verses about peace', 'Psalm 23', 'How to forgive']

const HERO_LOGO_SIZE = 280
// Matches VoiceSearchButton's 96 dp size.
const VOICE_BUTTON_SIZE = 96
const CONTENT_GAP = 20
const SWAP_DURATION_MS = 300
// Gap between the toast and the top of the bottom tabs.
const TOAST_BOTTOM_GAP = 12

const SEARCH_OFFLINE_MESSAGE =
  'Search needs an internet connection. Your text is still here.'
const SUGGESTION_OFFLINE_MESSAGE =
  'Suggested searches need an internet connection.'
const VOICE_OFFLINE_MESSAGE = 'Voice search needs an internet connection.'
const VOICE_STOPPED_OFFLINE_MESSAGE =
  'Voice search stopped because you went offline.'
const SEARCH_START_FAILED_MESSAGE =
  "Couldn't start your search. Check your connection and try again."

export default function SearchScreen() {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const tabBarHeight = useBottomTabBarHeight()
  const isDark = useColorScheme() === 'dark'
  const reduceMotion = useReducedMotion()

  const [query, setQuery] = useState('')
  const [submittedQuery, setSubmittedQuery] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<SearchOutcome | null>(null)
  const [isSearching, setIsSearching] = useState(false)
  // Each search gets an id. A reply for an older search (or after "new search") is ignored.
  const searchIdRef = useRef(0)

  // Speech is appended after whatever was typed when the voice session started.
  const voiceBaseRef = useRef('')
  const voice = useVoiceSearch({
    onTranscript: transcript =>
      setQuery(joinVoiceText(voiceBaseRef.current, transcript)),
    // Silence (or a manual stop) submits the search.
    onSubmit: transcript =>
      runSearch(joinVoiceText(voiceBaseRef.current, transcript)),
  })

  const isOnline = useIsOnline()
  const toast = useToast()
  const { show: showToast } = toast
  const { cancel: cancelVoice } = voice

  // Going offline mid-listen ends the session without submitting what was said.
  useEffect(() => {
    if (!isOnline && voice.isListening) {
      cancelVoice()
      showToast(VOICE_STOPPED_OFFLINE_MESSAGE)
    }
  }, [isOnline, voice.isListening, cancelVoice, showToast])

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

  async function runSearch(text: string) {
    const trimmed = text.trim()
    if (!trimmed) {
      return
    }
    // Keep the text in the field so the user can retry once they're back online.
    if (!isOnline) {
      toast.show(SEARCH_OFFLINE_MESSAGE)
      return
    }
    // A late voice result must not refill the field after submit.
    voice.cancel()
    // The first search creates the anonymous account. Keep the text if that fails.
    try {
      await ensureSession()
    } catch {
      toast.show(SEARCH_START_FAILED_MESSAGE)
      return
    }
    const searchId = ++searchIdRef.current
    setSubmittedQuery(trimmed)
    setQuery('')
    setOutcome(null)
    setIsSearching(true)

    const result = await searchBible(trimmed)
    if (searchId !== searchIdRef.current) {
      return
    }
    setOutcome(result)
    setIsSearching(false)
  }

  function handleVoicePress() {
    if (voice.isListening) {
      voice.stop()
      return
    }
    if (!isOnline) {
      toast.show(VOICE_OFFLINE_MESSAGE)
      return
    }
    voiceBaseRef.current = query
    void voice.start()
  }

  // Clears the current search and returns to the start screen. Earlier searches are not kept.
  function startNewSearch() {
    voice.cancel()
    // Invalidates any search still in flight so its reply is ignored.
    searchIdRef.current++
    setSubmittedQuery(null)
    setOutcome(null)
    setIsSearching(false)
    setQuery('')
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
        <View style={styles.headerActions}>
          {hasSearched ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Start new search"
              accessibilityHint="Clears this search and returns to the start"
              onPress={startNewSearch}
              style={({ pressed }) => [
                styles.accountButton,
                { opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Ionicons name="create-outline" size={28} color={colors.text} />
            </Pressable>
          ) : null}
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
      </View>
      {!isOnline ? <OfflineBanner /> : null}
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
          <VoiceSearchButton
            onPress={handleVoicePress}
            isListening={voice.isListening}
            unavailable={!isOnline}
          />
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
                accessibilityHint={
                  isOnline ? undefined : 'Unavailable until you are back online'
                }
                accessibilityState={{ disabled: !isOnline }}
                onPress={() => {
                  if (!isOnline) {
                    toast.show(SUGGESTION_OFFLINE_MESSAGE)
                    return
                  }
                  runSearch(example)
                }}
                style={({ pressed }) => [
                  styles.chip,
                  {
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                    opacity: !isOnline ? 0.4 : pressed ? 0.7 : 1,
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
          <SearchResults
            question={submittedQuery}
            outcome={outcome}
            isSearching={isSearching}
          />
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
              isListening={voice.isListening}
              voiceUnavailable={!isOnline}
            />
          </Animated.View>
        </KeyboardStickyView>
      ) : null}
      {toast.message !== null ? (
        <Toast message={toast.message} bottomOffset={TOAST_BOTTOM_GAP} />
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
  // Visible overflow lets the listening pulse extend past the button. The collapse
  // still hides the button, since it fades out as the frame shrinks.
  voiceFrame: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  composer: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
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
})
