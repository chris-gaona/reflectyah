import { FontAwesome6 } from '@expo/vector-icons'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import { FixedWidthIcon } from './fixed-width-icon'
import {
  formatOccurred,
  formatWrittenDate,
  storageLabel,
  storyExcerpt,
  syncStatusLabel,
} from '../lib/testimony-format'
import type { HighlightSegment } from '../lib/testimony-highlight'
import type { TestimonyHighlights } from '../lib/testimony-repository'
import type { Testimony } from '../lib/testimony-types'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'
import { TestimonyPhotoImage } from './testimony-image'

type TestimonyCardProps = {
  testimony: Testimony
  onPress: (id: string) => void
  // The matched parts of the title and body while a search is on. Shows the match instead of the first lines.
  highlights?: TestimonyHighlights
  // A shorter photo frame, for the web grid, so cards in a wide window don't get very tall.
  compact?: boolean
}

// One testimony in the list. The photo (if any) sits on top in a 16:9 frame, cropped to fill, so the row height is the same
// before the image loads. Then the date as a small label, the title (or the story's first lines), and a storage chip.
export function TestimonyCard({
  testimony,
  onPress,
  highlights,
  compact = false,
}: TestimonyCardProps) {
  const colors = useThemeColors()
  const hasTitle = testimony.title !== null
  const heading = testimony.title ?? storyExcerpt(testimony.body)
  // With a title, the heading is the title and the excerpt is the story. Without one, the story gives the heading.
  const headingMatch = hasTitle ? highlights?.title : highlights?.body
  const excerptMatch = highlights?.body
  const occurred = formatOccurred(
    testimony.occurredYear,
    testimony.occurredMonth,
  )
  const dateLabel =
    occurred !== null
      ? `Happened ${occurred}`
      : `Written ${formatWrittenDate(testimony.createdAt)}`
  const syncStatus = syncStatusLabel(testimony)
  const isSynced = testimony.storage === 'synced'

  // Matched parts get the accent colours, the same as a selected filter chip.
  function renderSegments(segments: HighlightSegment[]) {
    return segments.map((segment, index) => (
      <Text
        key={index}
        style={
          segment.match
            ? { backgroundColor: colors.accent, color: colors.onAccent }
            : undefined
        }
      >
        {segment.text}
      </Text>
    ))
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${heading}. ${dateLabel}. ${storageLabel(testimony.storage)}${syncStatus !== null ? `. ${syncStatus}` : ''}${testimony.needsReview ? '. Removed from your account on another device' : ''}${testimony.hasDraft ? '. Unsaved changes' : ''}${testimony.photo !== null ? '. Has a photo' : ''}`}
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
      {testimony.photo !== null ? (
        <View
          style={[
            styles.thumbnail,
            compact ? styles.thumbnailCompact : null,
            { backgroundColor: colors.background },
          ]}
        >
          <TestimonyPhotoImage
            photo={testimony.photo}
            contentFit="cover"
            style={StyleSheet.absoluteFill}
          />
        </View>
      ) : null}
      <View style={styles.body}>
        <Text style={[styles.date, { color: colors.textMuted }]}>
          {dateLabel}
        </Text>
        <Text
          numberOfLines={2}
          style={[styles.heading, { color: colors.text }]}
        >
          {headingMatch ? renderSegments(headingMatch) : heading}
        </Text>
        {hasTitle ? (
          <Text
            numberOfLines={2}
            style={[styles.excerpt, { color: colors.textMuted }]}
          >
            {excerptMatch
              ? renderSegments(excerptMatch)
              : storyExcerpt(testimony.body)}
          </Text>
        ) : null}
        <View style={styles.chipRow}>
          {syncStatus !== null ? (
            <View style={[styles.chip, { backgroundColor: colors.accent }]}>
              <Text style={[styles.chipText, { color: colors.onAccent }]}>
                {syncStatus}
              </Text>
            </View>
          ) : null}
          {testimony.needsReview ? (
            <View
              style={[
                styles.chip,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.border,
                },
              ]}
            >
              <FontAwesome6
                name="circle-exclamation"
                size={14}
                color={colors.textMuted}
                importantForAccessibility="no"
                accessibilityElementsHidden
              />
              <Text style={[styles.chipText, { color: colors.text }]}>
                Removed from account
              </Text>
            </View>
          ) : null}
          {testimony.hasDraft ? (
            <View
              style={[
                styles.chip,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.border,
                },
              ]}
            >
              <FontAwesome6
                name="pencil"
                size={14}
                color={colors.textMuted}
                importantForAccessibility="no"
                accessibilityElementsHidden
              />
              <Text style={[styles.chipText, { color: colors.text }]}>
                Unsaved changes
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
            <FixedWidthIcon
              name={isSynced ? 'cloud' : 'lock'}
              size={14}
              color={colors.textMuted}
            />
            <Text style={[styles.chipText, { color: colors.textMuted }]}>
              {isSynced ? 'My account' : 'Device only'}
            </Text>
          </View>
        </View>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  // No padding on the card, so the photo can run to its rounded edges. The text has its own padding.
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    overflow: 'hidden',
  },
  thumbnail: {
    width: '100%',
    aspectRatio: 16 / 9,
    overflow: 'hidden',
  },
  // A wider frame, so the photo is a band across the top of a grid cell.
  thumbnailCompact: {
    aspectRatio: 3,
  },
  body: {
    flex: 1,
    gap: 6,
    padding: 16,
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
