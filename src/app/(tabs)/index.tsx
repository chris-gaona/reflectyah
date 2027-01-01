import * as Sentry from '@sentry/react-native'
import { FontAwesome6 } from '@expo/vector-icons'
import { router, useLocalSearchParams } from 'expo-router'
import { useBottomTabBarHeight } from 'expo-router/js-tabs'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native'
import {
  KeyboardAwareScrollView,
  type KeyboardAwareScrollViewRef,
  KeyboardStickyView,
  useKeyboardState,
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

import { AvatarImage } from '../../components/avatar-image'
import { openAccountSheet } from '../../components/account-sheet'
import { DecorativeCircles } from '../../components/decorative-circles'
import { PinnedVerseSheet } from '../../components/pinned-verse-sheet'
import { useAuth } from '../../hooks/use-auth'
import { useAutoPlaySetting } from '../../hooks/use-auto-play-setting'
import { useAvatar } from '../../hooks/use-avatar'
import { usePinnedPassage } from '../../hooks/use-pinned-passage'
import { useReadAloud } from '../../hooks/use-read-aloud'
import { useRecentSearches } from '../../hooks/use-recent-searches'
import { ensureSession } from '../../lib/auth'
import { searchBible, type SearchOutcome } from '../../lib/bible-search'
import { successHaptic } from '../../lib/haptics'
import { unpinPassage } from '../../lib/pinned-passage'
import { buildSearchSegments } from '../../lib/read-aloud'
import {
  LAUNCH_SUGGESTION_START,
  SEARCH_SUGGESTIONS,
  SUGGESTIONS_SHOWN,
  suggestionWindow,
} from '../../lib/search-suggestions'
import { OfflineBanner } from '../../components/offline-banner'
import { SearchField } from '../../components/search-field'
import { RemainingSearchesPill } from '../../components/remaining-searches-pill'
import { ReadingTodayRow } from '../../components/reading-today-row'
import {
  SearchResults,
  announcementForOutcome,
} from '../../components/search-results'
import { Toast } from '../../components/toast'
import { VoicePermissionSheet } from '../../components/voice-permission-sheet'
import { VoiceSearchButton } from '../../components/voice-search-button'
import {
  WebAppDownload,
  WebSunriseCard,
  WebSearchDetails,
  WebSearchFooter,
  WebSearchHeading,
  WebSignInCard,
  WebSuggestionsLabel,
} from '../../components/web-search-intro'
import { WebSiteFooter } from '../../components/web-site-footer'
import { useIsOnline } from '../../hooks/use-is-online'
import { joinVoiceText, useVoiceSearch } from '../../hooks/use-voice-search'
import { useToast } from '../../hooks/use-toast'
import { fontFamily } from '../../theme/typography'
import { useThemeColors } from '../../theme/use-theme-colors'

// Web shows the logo 25% larger, so it's the focal point of the search screen. Native keeps 280.
const HERO_LOGO_SIZE = Platform.OS === 'web' ? 350 : 280
// How long each suggestion stays in the empty field before the next one appears.
const PLACEHOLDER_ROTATE_MS = 3500
// Suggestion chips fade in one after another. Capped so the last chip isn't kept waiting.
const CHIP_STAGGER_MS = 80
const CHIP_FADE_IN_MS = 300
// Chips for this launch. Picked once per app load, so they change between launches.
const chipSuggestions = suggestionWindow(LAUNCH_SUGGESTION_START)
// The placeholder starts after the chips, so it doesn't repeat a suggestion already on screen.
const PLACEHOLDER_START =
  (LAUNCH_SUGGESTION_START + SUGGESTIONS_SHOWN) % SEARCH_SUGGESTIONS.length
const VOICE_BUTTON_SIZE = 80
const CONTENT_GAP = 20
const SWAP_DURATION_MS = 300
// Pill fades in once the keyboard has closed. Short, so it doesn't lag behind the input.
const PILL_FADE_IN_MS = 250
// Gap between the toast and the top of the bottom tabs.
const TOAST_BOTTOM_GAP = 12
// Web gets a centered reading column. Native keeps full width, so its layout doesn't change.
const IS_WEB = Platform.OS === 'web'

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
  // Last count the server reported. Not cleared by "new search", and not saved between launches.
  const [remainingCount, setRemainingCount] = useState<number | undefined>(
    undefined,
  )
  const [isSearching, setIsSearching] = useState(false)
  // Which suggestion is shown as the empty field's placeholder.
  const [placeholderIndex, setPlaceholderIndex] = useState(PLACEHOLDER_START)
  // Bumped to remount the bottom input after a search clears it. A native multiline input
  // keeps the height it grew to when its text is cleared in code.
  const [composerKey, setComposerKey] = useState(0)

  // Height of the bottom input, so the floating pill can sit just above it.
  const [composerHeight, setComposerHeight] = useState(0)
  // Height of the Today row, measured. It is 0 when the row renders nothing (signed out, or still loading).
  const [todayRowHeight, setTodayRowHeight] = useState(0)
  // The pill hides while the keyboard is open, since the input moves up then.
  const keyboardVisible = useKeyboardState(state => state.isVisible)
  const keyboardHeight = useKeyboardState(state => state.height)
  // Each search gets an id. A reply for an older search (or after "new search") is ignored.
  const searchIdRef = useRef(0)
  // Web's "Ask a question" step scrolls back up to the search field.
  const scrollRef = useRef<KeyboardAwareScrollViewRef>(null)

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
  // Only signed-in accounts have a photo. Anonymous and signed-out users get the default icon.
  const { isReady: isAuthReady, user, isAnonymous } = useAuth()
  // Anonymous and signed-out users can search, but pinning and the account features need an account.
  const needsAccount = isAuthReady && (user === null || isAnonymous)
  // Once the anonymous session becomes a signed-in account, the anonymous limit's error and count are stale.
  // Clear them, so the screen doesn't show "limit reached" until the next search.
  const wasNeedingAccountRef = useRef(needsAccount)
  useEffect(() => {
    if (wasNeedingAccountRef.current && isAuthReady && !needsAccount) {
      setOutcome(current =>
        current && !current.ok && current.code === 'quota_exceeded'
          ? null
          : current,
      )
      setRemainingCount(undefined)
    }
    wasNeedingAccountRef.current = needsAccount
  }, [needsAccount, isAuthReady])
  const avatar = useAvatar(
    isAuthReady && !isAnonymous ? (user?.id ?? null) : null,
  )
  // Signed-in accounts only. Anonymous and signed-out users always get it off.
  const { enabled: autoPlayResults } = useAutoPlaySetting(
    isAuthReady && !isAnonymous ? (user?.id ?? null) : null,
  )
  // The answer as read-aloud segments. Only a successful answer has anything to read.
  const searchSegments = useMemo(
    () => (outcome?.ok ? buildSearchSegments(outcome.data) : []),
    [outcome],
  )
  const readAloud = useReadAloud({
    segments: searchSegments,
    autoPlay: autoPlayResults,
  })
  const toast = useToast()
  const { show: showToast } = toast
  // Pins and recent searches are for signed-in accounts only. Anonymous and signed-out users get neither.
  const signedInUserId = isAuthReady && !isAnonymous ? (user?.id ?? null) : null
  // The signed-in user's pinned verse. The header button opens it in a sheet.
  const pinnedPassage = usePinnedPassage(signedInUserId)
  const [pinSheetOpen, setPinSheetOpen] = useState(false)
  const recent = useRecentSearches(signedInUserId)
  // Set when the account screen's recent searches open a query here. Handled once per open.
  const openedSearch = useLocalSearchParams<{ q?: string; sent?: string }>()
  const handledOpenRef = useRef<string | null>(null)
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

  // The placeholder cycles only while the start screen is idle. It stops while the keyboard is up,
  // so the hint never changes under the user's typing.
  const placeholderCycling =
    !hasSearched && query.length === 0 && !keyboardVisible

  useEffect(() => {
    if (!placeholderCycling) {
      return undefined
    }
    const timer = setInterval(() => {
      setPlaceholderIndex(index => (index + 1) % SEARCH_SUGGESTIONS.length)
    }, PLACEHOLDER_ROTATE_MS)
    return () => clearInterval(timer)
  }, [placeholderCycling])

  // The scroll view ends above the tab bar, but the keyboard height runs to the screen bottom.
  // So with results and the keyboard open, the bottom space is the keyboard height minus the
  // tab bar, plus the normal 24. Otherwise the space is just the normal 24.
  const basePadding =
    hasSearched && keyboardVisible
      ? Math.max(keyboardHeight - tabBarHeight, 0) + 24
      : 24
  // The Today row floats over the bottom of the scroll area while it shows, so the last items need room above it.
  const todayRowShown =
    !IS_WEB && !hasSearched && !isSearching && !keyboardVisible
  const scrollBottomPadding = basePadding + (todayRowShown ? todayRowHeight : 0)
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

  // After the first search the header gives back some vertical space to the results.
  const headerStyle = useAnimatedStyle(() => ({
    paddingTop: insets.top + interpolate(searched.value, [0, 1], [8, 4]),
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
    } catch (error) {
      Sentry.captureException(error, { tags: { feature: 'anonymous-session' } })
      toast.show(SEARCH_START_FAILED_MESSAGE)
      return
    }
    const searchId = ++searchIdRef.current
    setSubmittedQuery(trimmed)
    recent.addSearch(trimmed)
    setQuery('')
    if (hasSearched) {
      setComposerKey(key => key + 1)
    }
    setOutcome(null)
    setIsSearching(true)

    const result = await searchBible(trimmed)
    if (searchId !== searchIdRef.current) {
      return
    }
    setOutcome(result)
    setIsSearching(false)
    if (result.ok) {
      successHaptic()
    }
    AccessibilityInfo.announceForAccessibility(announcementForOutcome(result))

    // Keep the last known count so the start screen can show it after "new search".
    if (result.ok && result.data.remaining !== undefined) {
      setRemainingCount(result.data.remaining)
    } else if (!result.ok && result.code === 'quota_exceeded') {
      setRemainingCount(0)
    }
  }

  // The latest runSearch, so the effect below doesn't need it as a dependency.
  const runSearchRef = useRef(runSearch)

  useEffect(() => {
    runSearchRef.current = runSearch
  })

  // A query opened from the account screen's recent searches. The timestamp makes each open count once.
  const openedQuery = openedSearch.q
  const openedAt = openedSearch.sent

  useEffect(() => {
    if (typeof openedQuery !== 'string' || typeof openedAt !== 'string') {
      return
    }
    if (handledOpenRef.current === openedAt) {
      return
    }
    handledOpenRef.current = openedAt
    runSearchRef.current(openedQuery)
  }, [openedQuery, openedAt])

  function handleVoicePress() {
    if (voice.isListening) {
      voice.stop()
      return
    }
    if (!isOnline) {
      toast.show(VOICE_OFFLINE_MESSAGE)
      return
    }
    // Speech output and speech input would fight over the audio, so reading stops first.
    readAloud.stop()
    voiceBaseRef.current = query
    void voice.start()
  }

  // Web only: brings the search field back into view.
  function scrollToSearch() {
    scrollRef.current?.scrollTo({ y: 0, animated: !reduceMotion })
  }

  // Web only: matches the header's Testimonies link. Visitors without an account get the sign-in sheet.
  function openTestimonies() {
    if (isAuthReady && (user === null || isAnonymous)) {
      openAccountSheet()
      return
    }
    router.push('/testimonies')
  }

  // Web only: the sign-in card. Shown to visitors without a real account.
  function openSignIn() {
    router.push('/sign-in')
  }
  const showSignInCard = IS_WEB && isAuthReady && (user === null || isAnonymous)

  // The account screen handles both signed-in and signed-out users.
  function handleAccountPress() {
    router.push('/account')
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

  // On web the top nav is already at the top. This bar only has something to show once a
  // search has run or a verse is pinned, so the empty bar is left out until then.
  const showHeader = !IS_WEB || hasSearched || pinnedPassage !== null

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <DecorativeCircles />
      {showHeader ? (
        <Animated.View
          style={[styles.header, headerStyle, IS_WEB ? styles.webColumn : null]}
        >
          <View style={styles.headerLogoSlot}>
            {/* Web's top header already shows the logo. The slot stays so the layout doesn't shift. */}
            {IS_WEB ? null : (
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
            )}
          </View>
          {pinnedPassage && !hasSearched ? (
            // Start screen: the thumbtack and reference sit at the left edge, over the empty logo slot.
            <View style={styles.pinnedSlot}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Pinned verse, ${pinnedPassage.reference}`}
                accessibilityHint="Opens the pinned verse"
                onPress={() => setPinSheetOpen(true)}
                style={({ pressed }) => [
                  styles.pinnedButton,
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <View style={styles.pinnedIconBox}>
                  <FontAwesome6
                    name="thumbtack"
                    size={18}
                    color={colors.text}
                  />
                </View>
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={2}
                  style={[styles.pinnedText, { color: colors.text }]}
                >
                  {pinnedPassage.reference}
                </Text>
              </Pressable>
            </View>
          ) : null}
          <View style={styles.headerActions}>
            {hasSearched && !IS_WEB ? (
              // Results showing: the reading plan, so it stays reachable during a search. Hidden on web, as in account settings.
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Reading plan"
                accessibilityHint="Opens the 1 year reading plan"
                onPress={() => router.push('/reading-plan')}
                style={({ pressed }) => [
                  styles.accountButton,
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <FontAwesome6 name="book-bible" size={22} color={colors.text} />
              </Pressable>
            ) : null}
            {hasSearched && pinnedPassage ? (
              // Results showing: the thumbtack alone, beside the new-search button.
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Pinned verse, ${pinnedPassage.reference}`}
                accessibilityHint="Opens the pinned verse"
                onPress={() => setPinSheetOpen(true)}
                style={({ pressed }) => [
                  styles.accountButton,
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <FontAwesome6 name="thumbtack" size={22} color={colors.text} />
              </Pressable>
            ) : null}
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
                <FontAwesome6 name="edit" size={22} color={colors.text} />
              </Pressable>
            ) : null}
            {/* Web's top header has the account button, so it isn't repeated here. */}
            {IS_WEB ? null : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  avatar.url !== null
                    ? 'Account, profile photo'
                    : 'Account and sign in'
                }
                onPress={handleAccountPress}
                style={({ pressed }) => [
                  styles.accountButton,
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                {/* Same 32 dp as the icon it replaces, so the header keeps its size. */}
                <AvatarImage
                  avatar={avatar}
                  onError={avatar.refresh}
                  size={32}
                  color={colors.text}
                />
              </Pressable>
            )}
          </View>
        </Animated.View>
      ) : null}
      {!isOnline ? <OfflineBanner /> : null}
      <KeyboardAwareScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: scrollBottomPadding },
          IS_WEB ? styles.webColumn : null,
        ]}
        bottomOffset={16}
        keyboardShouldPersistTaps="handled"
        // With results showing, the input sits in the composer, not in this scroll view.
        // The library's own keyboard padding would be too tall, so it is turned off then.
        enabled={!(hasSearched && keyboardVisible)}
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
            size={VOICE_BUTTON_SIZE}
          />
        </Animated.View>

        {!hasSearched ? (
          <>
            {IS_WEB ? <WebSearchHeading /> : null}
            <RemainingSearchesPill
              placement="start"
              remaining={remainingCount}
              signUp={needsAccount}
            />

            <SearchField
              value={query}
              onChangeText={setQuery}
              onSubmit={() => runSearch(query)}
              placeholder={SEARCH_SUGGESTIONS[placeholderIndex]}
            />

            {submittedQuery === null && query.length === 0 ? (
              <>
                {IS_WEB ? <WebSuggestionsLabel /> : null}
                <View style={styles.examples}>
                  {chipSuggestions.map((example, index) => (
                    <Animated.View
                      key={example}
                      entering={
                        reduceMotion
                          ? undefined
                          : FadeIn.delay(index * CHIP_STAGGER_MS).duration(
                              CHIP_FADE_IN_MS,
                            )
                      }
                    >
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Search for ${example}`}
                        accessibilityHint={
                          isOnline
                            ? undefined
                            : 'Unavailable until you are back online'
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
                    </Animated.View>
                  ))}
                </View>
              </>
            ) : null}
            {IS_WEB ? (
              <>
                <WebSunriseCard />
                <WebAppDownload />
                {showSignInCard ? <WebSignInCard onPress={openSignIn} /> : null}
                <WebSearchDetails
                  onAskPress={scrollToSearch}
                  onTestimoniesPress={openTestimonies}
                />
                <WebSearchFooter />
                <WebSiteFooter onSearchPress={scrollToSearch} />
              </>
            ) : null}
          </>
        ) : null}

        {submittedQuery !== null ? (
          <SearchResults
            question={submittedQuery}
            outcome={outcome}
            isSearching={isSearching}
            readAloud={readAloud}
            onStartOver={startNewSearch}
            pinNeedsAccount={needsAccount}
            pinUserId={signedInUserId}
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
            style={[styles.composer, IS_WEB ? styles.webColumn : null]}
            onLayout={event =>
              setComposerHeight(event.nativeEvent.layout.height)
            }
          >
            <SearchField
              key={composerKey}
              value={query}
              onChangeText={setQuery}
              onSubmit={() => runSearch(query)}
              onVoicePress={handleVoicePress}
              isListening={voice.isListening}
              voiceUnavailable={!isOnline}
              // Refocus a remounted input only if the keyboard was up, so it stays open.
              autoFocus={composerKey > 0 && keyboardVisible}
            />
          </Animated.View>
        </KeyboardStickyView>
      ) : null}
      {hasSearched && !keyboardVisible ? (
        // An overlay above the input, not part of its layout. Results stay visible around it,
        // and touches pass through the empty space.
        // Mounts when the keyboard closes, so the entering fade plays then.
        <Animated.View
          entering={reduceMotion ? undefined : FadeIn.duration(PILL_FADE_IN_MS)}
          pointerEvents="box-none"
          style={[styles.pillLayer, { bottom: composerHeight }]}
        >
          <RemainingSearchesPill
            placement="floating"
            remaining={remainingCount}
            signUp={needsAccount}
          />
        </Animated.View>
      ) : null}
      {!IS_WEB && !hasSearched && !isSearching && !keyboardVisible ? (
        // The reading plan's Today row, just above the tab bar. Hidden while results show, while a
        // search runs, and while the keyboard is up, so it never covers typing or results.
        <Animated.View
          entering={reduceMotion ? undefined : FadeIn.duration(PILL_FADE_IN_MS)}
          pointerEvents="box-none"
          style={styles.todayLayer}
          onLayout={event => setTodayRowHeight(event.nativeEvent.layout.height)}
        >
          <ReadingTodayRow />
        </Animated.View>
      ) : null}
      <VoicePermissionSheet
        mode={voice.permissionPrompt}
        onAllow={voice.continuePermission}
        onClose={voice.dismissPermissionPrompt}
      />
      <PinnedVerseSheet
        visible={pinSheetOpen}
        pin={pinnedPassage}
        onClose={() => setPinSheetOpen(false)}
        onUnpin={() => {
          if (signedInUserId !== null) {
            unpinPassage(signedInUserId)
          }
        }}
      />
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
  // Web only: the header, scroll content, and input share one centered column.
  webColumn: IS_WEB
    ? {
        width: '100%',
        maxWidth: 720,
        alignSelf: 'center',
      }
    : {},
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
    paddingBottom: 0,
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
  // Full width, above the input. Taller content underneath stays visible around the pill.
  pillLayer: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  todayLayer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  composer: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
  },
  // Fills the header between the logo slot and the account button, so the header's space-between
  // doesn't split the leftover room around the pin. The negative margin starts it over the empty
  // logo slot, so the pin sits at the left edge on the start screen.
  pinnedSlot: {
    flex: 1,
    minWidth: 0,
    marginLeft: -48,
    alignItems: 'flex-start',
  },
  // 48 dp tall to match the account button.
  pinnedButton: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },
  // Same 48 dp box as the account button, so the icon's tap target matches it.
  pinnedIconBox: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinnedText: {
    fontFamily: fontFamily.title,
    fontSize: 16,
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
