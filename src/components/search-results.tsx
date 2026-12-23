import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated'

import type { SearchSpeech } from '../hooks/use-search-speech'
import type { SearchErrorCode, SearchOutcome } from '../lib/bible-search'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

import { SearchPassageItem } from './search-passage'
import { SearchSpeechPlayer } from './search-speech-player'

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

// Shown under the commentary. The commentary is AI text, so it can be wrong.
export const AI_DISCLAIMER =
  'Commentary is written by AI and can make mistakes. Check the passages against your Bible.'

type SearchResultsProps = {
  question: string
  outcome: SearchOutcome | null
  isSearching: boolean
  // Read-aloud controls. Omitted, the card shows no player.
  speech?: SearchSpeech
}

// Shows the read-aloud player (when there is a result to read), the question, the commentary
// with its AI disclaimer, then the passages, one shared credit, and a note if some passages were dropped.
// Passage text is API.Bible's; commentary is AI text.
export function SearchResults({
  question,
  outcome,
  isSearching,
  speech,
}: SearchResultsProps) {
  const colors = useThemeColors()
  const reduceMotion = useReducedMotion()
  // Each state mounts a new root view, so the entering fade plays on every change.
  const entering = reduceMotion
    ? undefined
    : FadeIn.duration(RESULTS_FADE_IN_MS)

  if (isSearching) {
    return (
      <Animated.View
        entering={entering}
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
        accessibilityLiveRegion="polite"
      >
        <ActivityIndicator color={colors.text} />
        <Text style={[styles.body, styles.centered, { color: colors.text }]}>
          Searching…
        </Text>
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

  const { commentary, passages, dropped } = outcome.data
  // API.Bible repeats the same credit on each passage, so show each distinct line once.
  const credits = Array.from(
    new Set(passages.map(passage => passage.credit)),
  ).filter(credit => credit.length > 0)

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

      {speech ? <SearchSpeechPlayer speech={speech} /> : null}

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
        <Text
          style={[styles.body, styles.centered, { color: colors.textMuted }]}
        >
          No passages matched this question.
        </Text>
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

      {credits.map(credit => (
        <Text key={credit} style={[styles.credit, { color: colors.textMuted }]}>
          {credit}
        </Text>
      ))}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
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
