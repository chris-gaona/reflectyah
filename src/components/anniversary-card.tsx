import { FontAwesome6 } from '@expo/vector-icons'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import {
  anniversaryHeadline,
  happenedMonthLabel,
  rotatingWindow,
  yearsAgoLabel,
} from '../lib/anniversary-prompts'
import type { Testimony } from '../lib/testimony-types'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'
import { TestimonyPhotoImage } from './testimony-image'

// Most matches shown at once. The rest are counted, so a long history doesn't push the list far down.
const MAX_SHOWN = 1

type AnniversaryCardProps = {
  // Already filtered to this month's matches, most recent year first.
  matches: Testimony[]
  now: Date
  onOpen: (id: string) => void
  onDismiss: () => void
  // Asks for notification permission and turns on the monthly reminder. Left out once reminders are on.
  onRemind?: () => void
}

// "This month in past years" on the testimonies list. Shows nothing when there are no matches.
// The testimony shown is an excerpt with its date, and opens the full testimony. "Dismiss" hides the card until next month.
// "Remind me each month" is the one place the reminder permission is asked, and it's asked with its reason in view.
export function AnniversaryCard({
  matches,
  now,
  onOpen,
  onDismiss,
  onRemind,
}: AnniversaryCardProps) {
  const colors = useThemeColors()

  if (matches.length === 0) {
    return null
  }

  // A different window of matches each year, so the same few don't always come up for this month.
  const shown = rotatingWindow(matches, now, MAX_SHOWN)
  const hiddenCount = matches.length - shown.length

  // The headline describes the testimonies shown below it, so the two never disagree.
  const years = shown.map(testimony => testimony.occurredYear ?? 0)

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          // A thicker accent edge on the left. It's decorative, so it carries no text or meaning.
          borderLeftColor: colors.accent,
          borderLeftWidth: 4,
        },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <FontAwesome6
            name="calendar-days"
            size={16}
            color={colors.text}
            importantForAccessibility="no"
            accessibilityElementsHidden
          />
          <Text
            accessibilityRole="header"
            style={[styles.title, { color: colors.text }]}
          >
            This month in past years
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
          accessibilityHint="Hides this reminder until next month"
          onPress={onDismiss}
          hitSlop={8}
          style={({ pressed }) => [
            styles.dismiss,
            { opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <Text style={[styles.dismissText, { color: colors.textMuted }]}>
            Dismiss
          </Text>
        </Pressable>
      </View>

      <Text style={[styles.headline, { color: colors.text }]}>
        {anniversaryHeadline(years, now)}
      </Text>

      {shown.map(testimony => {
        // Matches always have a year and month. The guard keeps the type checker honest.
        const year = testimony.occurredYear ?? 0
        const month = testimony.occurredMonth ?? 1
        const when = happenedMonthLabel(year, month)
        const ago = yearsAgoLabel(year, now)
        const heading = testimony.title
        const excerpt = testimony.body.trim()
        // Without a title, the story is the main text, so it gets an extra line.
        const excerptLines = heading === null ? 3 : 2

        return (
          <Pressable
            key={testimony.id}
            accessibilityRole="button"
            accessibilityLabel={`Read testimony from ${when}, ${ago}`}
            onPress={() => onOpen(testimony.id)}
            style={({ pressed }) => [
              styles.row,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            {testimony.photo === null ? null : (
              // The same 16:9 crop as the list card. Decorative here: the row's label already names the testimony.
              <View
                style={[styles.photo, { backgroundColor: colors.background }]}
              >
                <TestimonyPhotoImage
                  photo={testimony.photo}
                  contentFit="cover"
                  style={StyleSheet.absoluteFill}
                />
              </View>
            )}
            <View style={styles.rowText}>
              {heading === null ? null : (
                <Text
                  numberOfLines={2}
                  style={[styles.rowTitle, { color: colors.text }]}
                >
                  {heading}
                </Text>
              )}
              <Text
                numberOfLines={excerptLines}
                style={[
                  heading === null ? styles.storyLead : styles.story,
                  { color: heading === null ? colors.text : colors.textMuted },
                ]}
              >
                {excerpt}
              </Text>
              <Text style={[styles.rowMeta, { color: colors.textMuted }]}>
                {when}
              </Text>
              <View style={styles.readRow}>
                <Text style={[styles.readLabel, { color: colors.text }]}>
                  Read testimony
                </Text>
                <FontAwesome6
                  name="chevron-right"
                  size={12}
                  color={colors.text}
                  importantForAccessibility="no"
                  accessibilityElementsHidden
                />
              </View>
            </View>
          </Pressable>
        )
      })}

      {onRemind === undefined ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Remind me each month"
          accessibilityHint="Asks for notification permission, then sends a reminder on the 1st of each month when you have testimonies from that month in past years"
          onPress={onRemind}
          style={({ pressed }) => [
            styles.remind,
            { borderColor: colors.border, opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <Text style={[styles.remindText, { color: colors.text }]}>
            Remind me each month
          </Text>
        </Pressable>
      )}

      {hiddenCount > 0 ? (
        <Text style={[styles.more, { color: colors.textMuted }]}>
          {`${hiddenCount} more ${hiddenCount === 1 ? 'testimony' : 'testimonies'} from this month in past years.`}
        </Text>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  // Lives in the list's header. Left matches the rows' 20pt inset. Right leaves the scrubber's 44pt, as the rows do.
  card: {
    marginTop: 4,
    marginLeft: 20,
    marginRight: 44,
    marginBottom: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    gap: 4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  titleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    flexShrink: 1,
    fontFamily: fontFamily.title,
    fontSize: 16,
  },
  headline: {
    fontFamily: fontFamily.title,
    fontSize: 24,
    lineHeight: 30,
    marginTop: 4,
  },
  dismiss: {
    minHeight: 44,
    justifyContent: 'center',
  },
  dismissText: {
    fontFamily: fontFamily.body,
    fontSize: 14,
  },
  // The whole block is the tap target, with its own "Read testimony" label, so it's clear the testimony opens.
  row: {
    minHeight: 44,
    paddingVertical: 6,
  },
  photo: {
    aspectRatio: 16 / 9,
    borderRadius: 10,
    overflow: 'hidden',
    marginBottom: 6,
  },
  rowText: {
    gap: 4,
  },
  rowTitle: {
    fontFamily: fontFamily.title,
    fontSize: 15,
  },
  // Without a title, the story leads, so it reads as the testimony's heading.
  storyLead: {
    fontFamily: fontFamily.title,
    fontSize: 15,
    lineHeight: 21,
  },
  story: {
    fontFamily: fontFamily.body,
    fontSize: 14,
    lineHeight: 20,
  },
  rowMeta: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    lineHeight: 18,
  },
  readRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 2,
  },
  readLabel: {
    fontFamily: fontFamily.title,
    fontSize: 14,
  },
  remind: {
    minHeight: 44,
    marginTop: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  remindText: {
    fontFamily: fontFamily.title,
    fontSize: 15,
  },
  // Smaller than the rest of the card, so it reads as a footnote.
  more: {
    fontFamily: fontFamily.body,
    fontSize: 12,
    lineHeight: 16,
    paddingTop: 2,
  },
})
