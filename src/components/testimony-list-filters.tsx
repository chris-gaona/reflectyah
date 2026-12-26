import { FontAwesome6 } from '@expo/vector-icons'
import { useEffect, useMemo } from 'react'
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'

import type { TestimonyDateCount } from '../lib/testimony-repository'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// A happened year, 'undated' for testimonies with no happened date, or undefined for all of them.
export type TestimonyYearFilter = number | 'undated' | undefined

type TestimonyListFiltersProps = {
  year: TestimonyYearFilter
  onYearChange: (year: TestimonyYearFilter) => void
  search: string
  onSearchChange: (search: string) => void
  // Live counts per month, from countTestimoniesByDate. Used for the year chips.
  dateCounts: TestimonyDateCount[]
  onJumpPress: () => void
  // Testimonies that match the current search and year. Undefined while loading. Shown inside the search field.
  resultCount?: number
}

// The search field, with the jump button and year chips in a row under it.
// The list is always sorted by date happened.
export function TestimonyListFilters({
  year,
  onYearChange,
  search,
  onSearchChange,
  dateCounts,
  onJumpPress,
  resultCount,
}: TestimonyListFiltersProps) {
  const colors = useThemeColors()
  // The jump sheet lists every month, but the list can only scroll to months that are showing.
  // So it's available only with no search or year filter.
  const jumpBlocked = year !== undefined || search.trim() !== ''

  // One chip per year that has testimonies, newest first, then "No date" if any are undated.
  const { yearTotals, undatedCount } = useMemo(() => {
    const totals = new Map<number, number>()
    let undated = 0

    for (const row of dateCounts) {
      if (row.year === null) {
        undated += row.count
      } else {
        totals.set(row.year, (totals.get(row.year) ?? 0) + row.count)
      }
    }

    const sorted = [...totals.entries()].sort((a, b) => b[0] - a[0])
    return { yearTotals: sorted, undatedCount: undated }
  }, [dateCounts])

  const hasText = search.length > 0
  // The count shows only for a search, and only once it has loaded.
  const countText =
    search.trim() !== '' && resultCount !== undefined
      ? resultCount === 0
        ? 'No results'
        : resultCount === 1
          ? '1 result'
          : `${resultCount} results`
      : null

  // If the selected year has no testimonies left, its chip is gone. Clear the filter so the list doesn't stay empty with no chip to undo it.
  const selectedYearExists =
    year === undefined ||
    (year === 'undated'
      ? undatedCount > 0
      : yearTotals.some(([chipYear]) => chipYear === year))

  useEffect(() => {
    if (!selectedYearExists) {
      onYearChange(undefined)
    }
  }, [selectedYearExists, onYearChange])

  return (
    <View style={styles.wrapper}>
      <View style={styles.searchRow}>
        <TextInput
          accessibilityLabel="Search testimonies"
          accessibilityHint="Matches words in the title and body"
          value={search}
          onChangeText={onSearchChange}
          // The result count is read with the field's value, so a screen reader announces it on focus.
          accessibilityValue={
            countText !== null ? { text: countText } : undefined
          }
          placeholder="Search your testimonies"
          placeholderTextColor={colors.textMuted}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="never"
          style={[
            styles.input,
            // Leaves room on the right for the count and the clear button when there is text.
            { paddingRight: countText !== null ? 136 : hasText ? 56 : 16 },
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              color: colors.text,
              fontFamily: fontFamily.body,
            },
          ]}
        />
        {countText !== null ? (
          <View
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            style={styles.count}
          >
            <Text
              maxFontSizeMultiplier={1.5}
              style={[styles.countText, { color: colors.textMuted }]}
            >
              {countText}
            </Text>
          </View>
        ) : null}
        {hasText ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            onPress={() => onSearchChange('')}
            hitSlop={8}
            style={({ pressed }) => [
              styles.clear,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <FontAwesome6
              name="circle-xmark"
              size={20}
              color={colors.textMuted}
              importantForAccessibility="no"
              accessibilityElementsHidden
            />
          </Pressable>
        ) : null}
      </View>

      {dateCounts.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Jump to date"
            accessibilityHint={
              jumpBlocked
                ? 'Clear the search and year filter to jump to a date'
                : 'Opens a list of months'
            }
            accessibilityState={{ disabled: jumpBlocked }}
            disabled={jumpBlocked}
            onPress={onJumpPress}
            style={({ pressed }) => [
              styles.chip,
              styles.jumpChip,
              {
                borderColor: colors.border,
                backgroundColor: colors.surface,
                opacity: jumpBlocked ? 0.4 : pressed ? 0.6 : 1,
              },
            ]}
          >
            <FontAwesome6
              name="calendar-days"
              size={16}
              color={colors.text}
              importantForAccessibility="no"
              accessibilityElementsHidden
            />
          </Pressable>
          {/* No chip selected means every year is shown. Tapping the selected chip clears it. */}
          {yearTotals.map(([chipYear, count]) => (
            <FilterChip
              key={chipYear}
              label={String(chipYear)}
              accessibilityLabel={`${chipYear}, ${count} ${count === 1 ? 'testimony' : 'testimonies'}`}
              selected={year === chipYear}
              onPress={() =>
                onYearChange(year === chipYear ? undefined : chipYear)
              }
            />
          ))}
          {undatedCount > 0 ? (
            <FilterChip
              label="No date"
              accessibilityLabel={`No date, ${undatedCount} ${undatedCount === 1 ? 'testimony' : 'testimonies'}`}
              selected={year === 'undated'}
              onPress={() =>
                onYearChange(year === 'undated' ? undefined : 'undated')
              }
            />
          ) : null}
        </ScrollView>
      ) : null}
    </View>
  )
}

type FilterChipProps = {
  label: string
  // Defaults to the visible label.
  accessibilityLabel?: string
  selected: boolean
  onPress: () => void
}

function FilterChip({
  label,
  accessibilityLabel,
  selected,
  onPress,
}: FilterChipProps) {
  const colors = useThemeColors()

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      onPress={onPress}
      // The visible pill is smaller than a 48 pt target, so the hit area extends past it.
      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
      style={({ pressed }) => [
        styles.filterChip,
        {
          backgroundColor: selected ? colors.accent : colors.surface,
          borderColor: selected ? colors.accent : colors.border,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <Text
        style={[
          styles.chipText,
          { color: selected ? colors.onAccent : colors.text },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 10,
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  searchRow: {
    justifyContent: 'center',
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 16,
  },
  // Sits left of the clear button, centred on the field. Doesn't take taps.
  count: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 52,
    justifyContent: 'center',
  },
  countText: {
    fontFamily: fontFamily.body,
    fontSize: 13,
  },
  // 48 pt touch target, at the right edge of the field.
  clear: {
    position: 'absolute',
    right: 4,
    width: 44,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipRow: {
    gap: 8,
  },
  chip: {
    minHeight: 48,
    minWidth: 48,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Year and "No date" pills. Smaller than the jump button, with hitSlop keeping the tap area at 44 pt or more.
  // A large radius keeps the ends fully round when the text grows and the pill gets taller than 36 pt.
  filterChip: {
    minHeight: 36,
    minWidth: 36,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: {
    fontFamily: fontFamily.body,
    fontSize: 14,
  },
  // The jump chip is an action, not a filter, so it has no selected state. It is icon-only, with a screen reader label.
  jumpChip: {
    width: 48,
    paddingHorizontal: 0,
  },
})
