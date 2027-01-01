import * as Clipboard from 'expo-clipboard'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated'

import { usePinTipDone } from '../hooks/use-pin-tip'
import type { ReadAloud } from '../hooks/use-read-aloud'
import { AI_DISCLAIMER, formatAnswer, shareAnswer } from '../lib/answer-share'
import type {
  SearchErrorCode,
  SearchOutcome,
  SearchResult,
} from '../lib/bible-search'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

import { useAppToast } from './app-toast-provider'
import { ReadAloudPlayer } from './read-aloud-player'
import { SearchPassageItem } from './search-passage'
import { SearchSkeleton } from './search-skeleton'

// Results fade in as they replace the loading card. Long enough to notice, but not slow.
const RESULTS_FADE_IN_MS = 900

// User-facing copy for each failure. Kept here so the lib stays free of UI text.
const ERROR_MESSAGES: Record<SearchErrorCode, string> = {
  quota_exceeded: "You've reached today's search limit. It resets tomorrow.",
  model_unavailable: 'Search is busy right now. Try again in a moment.',
  invalid_question: 'Try a shorter or clearer question.',
  unauthorized: 'Your session needs refreshing. Try your search again.',
  network: "Couldn't reach search. Check your connection and try again.",
  unknown: 'Something went wrong. Try again.',
}

export function messageForSearchError(code: SearchErrorCode): string {
  return ERROR_MESSAGES[code]
}

// Kept exported here so existing imports keep working. The text lives in lib/answer-share.
export { AI_DISCLAIMER }

// What a screen reader says when a search finishes. The loading card's live region is removed
// once results replace it, so the outcome is announced separately.
export function announcementForOutcome(outcome: SearchOutcome): string {
  if (!outcome.ok) {
    return messageForSearchError(outcome.code)
  }
  const count = outcome.data.passages.length
  if (count === 0) {
    return 'Results ready. No passages matched this question.'
  }
  return `Results ready. ${count} ${count === 1 ? 'passage' : 'passages'} found.`
}

type SearchResultsProps = {
  question: string
  outcome: SearchOutcome | null
  isSearching: boolean
  // Read-aloud controls. Omitted, the card shows no player.
  readAloud?: ReadAloud
  // Returns to the start screen. Offered when no passages matched.
  onStartOver?: () => void
  // True for anonymous and signed-out users. Passes through to each passage's pin button.
  pinNeedsAccount: boolean
  // The signed-in user's id, which owns each passage's pin. Null for anonymous and signed-out users.
  pinUserId: string | null
}

// Shows the read-aloud player (when there is a result to read), the question, the commentary
// with its AI disclaimer, then the passages, one shared credit, and a note if some passages were dropped.
// Passage text is API.Bible's; commentary is AI text.
export function SearchResults({
  question,
  outcome,
  isSearching,
  readAloud,
  onStartOver,
  pinNeedsAccount,
  pinUserId,
}: SearchResultsProps) {
  const colors = useThemeColors()
  const reduceMotion = useReducedMotion()
  const showAppToast = useAppToast()
  const pinTipDone = usePinTipDone()
  // Each state mounts a new root view, so the entering fade plays on every change.
  const entering = reduceMotion
    ? undefined
    : FadeIn.duration(RESULTS_FADE_IN_MS)

  if (isSearching) {
    return (
      <Animated.View entering={entering} style={styles.wrapper}>
        <SearchSkeleton question={question} />
      </Animated.View>
    )
  }

  if (outcome === null) {
    return null
  }

  if (!outcome.ok) {
    return (
      <Animated.View
        entering={entering}
        accessibilityRole="alert"
        style={[
          styles.card,
          { backgroundColor: colors.danger, borderColor: colors.danger },
        ]}
      >
        <Text
          style={[styles.body, styles.centered, { color: colors.onDanger }]}
        >
          {messageForSearchError(outcome.code)}
        </Text>
      </Animated.View>
    )
  }

  const answer = outcome.data
  const { commentary, passages, dropped } = answer
  // API.Bible repeats the same credit on each passage, so show each distinct line once.
  const credits = Array.from(
    new Set(passages.map(passage => passage.credit)),
  ).filter(credit => credit.length > 0)

  // Shares the whole answer. Browsers without the Web Share API get a copy instead.
  async function handleShareAnswer(shared: SearchResult) {
    try {
      const outcomeOfShare = await shareAnswer(question, shared)
      if (outcomeOfShare === 'unsupported') {
        const copied = await Clipboard.setStringAsync(
          formatAnswer(question, shared),
        )
        showAppToast(
          copied ? 'Answer copied' : "Couldn't share the answer",
          copied ? 'success' : 'danger',
        )
      }
    } catch {
      showAppToast("Couldn't share the answer")
    }
  }

  return (
    <Animated.View
      entering={entering}
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.question}>
        <Text style={[styles.questionLabel, { color: colors.textMuted }]}>
          Your question
        </Text>
        <Text
          accessibilityRole="header"
          style={[styles.questionText, { color: colors.text }]}
        >
          {question}
        </Text>
      </View>

      {readAloud ? <ReadAloudPlayer readAloud={readAloud} /> : null}

      <View
        accessible={false}
        importantForAccessibility="no"
        style={[styles.separator, { backgroundColor: colors.border }]}
      />

      <View style={styles.commentary}>
        <Text style={[styles.body, { color: colors.text }]}>{commentary}</Text>
        <Text style={[styles.disclaimer, { color: colors.textMuted }]}>
          {AI_DISCLAIMER}
        </Text>
      </View>

      {passages.length === 0 ? (
        <View style={styles.noMatch}>
          <Text
            style={[styles.body, styles.centered, { color: colors.textMuted }]}
          >
            No passages matched this question. Try a topic instead, like
            &quot;peace&quot; or &quot;forgiveness&quot;.
          </Text>
          {onStartOver ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Try a different search"
              accessibilityHint="Returns to the start screen with example searches"
              onPress={onStartOver}
              style={({ pressed }) => [
                styles.outlineButton,
                { borderColor: colors.border, opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Text style={[styles.outlineButtonText, { color: colors.text }]}>
                Try a different search
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View style={styles.passagesSection}>
          <View
            accessible={false}
            importantForAccessibility="no"
            style={[styles.separator, { backgroundColor: colors.border }]}
          />
          <Text
            accessibilityRole="header"
            style={[styles.sectionHeader, { color: colors.text }]}
          >
            Passages
          </Text>
          <View style={styles.passages}>
            {passages.map((passage, index) => (
              <SearchPassageItem
                key={passage.reference}
                passage={passage}
                index={index}
                pinNeedsAccount={pinNeedsAccount}
                pinUserId={pinUserId}
                // The floating tip points at the first passage's pin, until the user pins something.
                // Signed-in users only, since the tip describes a pin that they can make.
                showPinTip={!pinNeedsAccount && !pinTipDone && index === 0}
              />
            ))}
          </View>
        </View>
      )}

      {dropped > 0 ? (
        <Text style={[styles.note, { color: colors.textMuted }]}>
          Some passages couldn&apos;t be loaded.
        </Text>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Share answer"
        accessibilityHint="Opens the share sheet with the question, commentary and passages"
        onPress={() => handleShareAnswer(answer)}
        style={({ pressed }) => [
          styles.outlineButton,
          { borderColor: colors.border, opacity: pressed ? 0.6 : 1 },
        ]}
      >
        <Text style={[styles.outlineButtonText, { color: colors.text }]}>
          Share answer
        </Text>
      </Pressable>

      {credits.map(credit => (
        <Text key={credit} style={[styles.credit, { color: colors.textMuted }]}>
          {credit}
        </Text>
      ))}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
  },
  // Sizes to its content, so text scaling grows the card instead of clipping it.
  card: {
    width: '100%',
    padding: 16,
    gap: 16,
    borderWidth: 1,
    borderRadius: 16,
  },
  question: {
    gap: 4,
  },
  questionLabel: {
    fontFamily: fontFamily.body,
    fontSize: 13,
  },
  questionText: {
    fontFamily: fontFamily.title,
    fontSize: 17,
  },
  // A hairline rule, so the question and the answer read as two parts.
  separator: {
    height: StyleSheet.hairlineWidth,
  },
  commentary: {
    gap: 8,
  },
  disclaimer: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    lineHeight: 18,
  },
  passagesSection: {
    gap: 12,
  },
  sectionHeader: {
    fontFamily: fontFamily.title,
    fontSize: 17,
  },
  passages: {
    gap: 20,
  },
  body: {
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 24,
  },
  centered: {
    textAlign: 'center',
  },
  noMatch: {
    gap: 16,
    alignItems: 'center',
  },
  // Full-width outline button, 48 dp tall so it meets the touch target size.
  outlineButton: {
    minHeight: 48,
    alignSelf: 'stretch',
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderWidth: 1,
    borderRadius: 24,
  },
  outlineButtonText: {
    fontFamily: fontFamily.title,
    fontSize: 16,
    textAlign: 'center',
  },
  note: {
    fontFamily: fontFamily.body,
    fontSize: 14,
  },
  credit: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    lineHeight: 18,
  },
})
