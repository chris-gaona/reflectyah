import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'

import type { SearchErrorCode, SearchOutcome } from '../lib/bible-search'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

import { SearchPassageItem } from './search-passage'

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

// Show the remaining-searches line only when this many or fewer are left, so it doesn't crowd every search.
const LOW_REMAINING_THRESHOLD = 3

// Returns the low-count line, or null when there are plenty left or the count is unknown.
export function remainingSearchesMessage(
  remaining: number | undefined,
): string | null {
  if (remaining === undefined || remaining > LOW_REMAINING_THRESHOLD) {
    return null
  }
  if (remaining <= 0) {
    return 'No searches left today.'
  }
  if (remaining === 1) {
    return '1 search left today.'
  }
  return `${remaining} searches left today.`
}

// Shown under the commentary. The commentary is AI text, so it can be wrong.
export const AI_DISCLAIMER =
  'Commentary is written by AI and can make mistakes. Check the passages against your Bible.'

type SearchResultsProps = {
  question: string
  outcome: SearchOutcome | null
  isSearching: boolean
}

// Shows the question, the commentary with its AI disclaimer, then the passages,
// one shared credit, and a note if some passages were dropped.
// Passage text is API.Bible's; commentary is AI text.
export function SearchResults({
  question,
  outcome,
  isSearching,
}: SearchResultsProps) {
  const colors = useThemeColors()

  if (isSearching) {
    return (
      <View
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
      </View>
    )
  }

  if (outcome === null) {
    return null
  }

  if (!outcome.ok) {
    return (
      <View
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
      </View>
    )
  }

  const { commentary, passages, dropped, remaining } = outcome.data
  const remainingMessage = remainingSearchesMessage(remaining)
  // API.Bible repeats the same credit on each passage, so show each distinct line once.
  const credits = Array.from(
    new Set(passages.map(passage => passage.credit)),
  ).filter(credit => credit.length > 0)

  return (
    <View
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
            {passages.map(passage => (
              <SearchPassageItem key={passage.reference} passage={passage} />
            ))}
          </View>
        </View>
      )}

      {remainingMessage !== null ? (
        <Text style={[styles.note, { color: colors.textMuted }]}>
          {remainingMessage}
        </Text>
      ) : null}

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
    </View>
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
