import { Ionicons } from '@expo/vector-icons'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import {
  formatOccurred,
  formatWrittenDate,
  isWaitingToSync,
  storageLabel,
  storyExcerpt,
} from '../lib/testimony-format'
import type { Testimony } from '../lib/testimony-types'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

type TestimonyCardProps = {
  testimony: Testimony
  onPress: (id: string) => void
}

// One testimony in the list. The date sits on top as a small label, then the title (or the story's first lines), then a storage chip.
export function TestimonyCard({ testimony, onPress }: TestimonyCardProps) {
  const colors = useThemeColors()
  const hasTitle = testimony.title !== null
  const heading = testimony.title ?? storyExcerpt(testimony.body)
  const occurred = formatOccurred(
    testimony.occurredYear,
    testimony.occurredMonth,
  )
  const dateLabel =
    occurred !== null
      ? `Happened ${occurred}`
      : `Written ${formatWrittenDate(testimony.createdAt)}`
  const waiting = isWaitingToSync(testimony)
  const isSynced = testimony.storage === 'synced'

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${heading}. ${dateLabel}. ${storageLabel(testimony.storage)}${waiting ? '. Waiting to sync' : ''}`}
      accessibilityHint="Opens this testimony"
      onPress={() => onPress(testimony.id)}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <View style={styles.body}>
        <Text style={[styles.date, { color: colors.textMuted }]}>
          {dateLabel}
        </Text>
        <Text
          numberOfLines={2}
          style={[styles.heading, { color: colors.text }]}
        >
          {heading}
        </Text>
        {hasTitle ? (
          <Text
            numberOfLines={2}
            style={[styles.excerpt, { color: colors.textMuted }]}
          >
            {storyExcerpt(testimony.body)}
          </Text>
        ) : null}
        <View style={styles.chipRow}>
          {waiting ? (
            <View style={[styles.chip, { backgroundColor: colors.accent }]}>
              <Text style={[styles.chipText, { color: colors.onAccent }]}>
                Waiting to sync
              </Text>
            </View>
          ) : null}
          <View
            style={[
              styles.chip,
              {
                backgroundColor: colors.background,
                borderColor: colors.border,
              },
            ]}
          >
            <Ionicons
              name={isSynced ? 'cloud-done-outline' : 'lock-closed-outline'}
              size={14}
              color={colors.textMuted}
              importantForAccessibility="no"
              accessibilityElementsHidden
            />
            <Text style={[styles.chipText, { color: colors.textMuted }]}>
              {isSynced ? 'Account' : 'Device'}
            </Text>
          </View>
        </View>
      </View>
      {/* Reserved for the photo thumbnail that the photo step adds. Empty until then. */}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    padding: 16,
  },
  body: {
    flex: 1,
    gap: 6,
  },
  date: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    lineHeight: 18,
  },
  heading: {
    fontFamily: fontFamily.title,
    fontSize: 18,
    lineHeight: 24,
  },
  excerpt: {
    fontFamily: fontFamily.body,
    fontSize: 15,
    lineHeight: 21,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipText: {
    fontFamily: fontFamily.body,
    fontSize: 13,
  },
})
