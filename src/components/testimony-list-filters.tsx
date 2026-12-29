import { FontAwesome6 } from '@expo/vector-icons'
import { type ReactNode, useEffect, useMemo, useRef } from 'react'
import {
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import Animated, {
  FadeIn,
  FadeOut,
  LinearTransition,
} from 'react-native-reanimated'

import { useReduceMotion } from '../hooks/use-reduce-motion'
import { MONTH_NAMES } from '../lib/testimony-format'
import type { TestimonyDateCount } from '../lib/testimony-repository'
import { happenedSectionKey } from '../lib/testimony-sections'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// A happened year, 'undated' for testimonies with no happened date, or undefined for all of them.
export type TestimonyYearFilter = number | 'undated' | undefined

type TestimonyListFiltersProps = {
  year: TestimonyYearFilter
  onYearChange: (year: TestimonyYearFilter) => void
  // The year the rows on screen were loaded with. The month row follows the rows, so it changes with the list.
  rowsYear: TestimonyYearFilter
  // Scrolls the list to a month or a year-only section, given by happenedSectionKey.
  onMonthPress: (sectionKey: string) => void
  search: string
  onSearchChange: (search: string) => void
  // Live counts per month, from countTestimoniesByDate. Used for the year chips.
  dateCounts: TestimonyDateCount[]
  // The dates of the rows on screen, one per testimony. The month row counts these, so a search narrows the counts.
  rowDates: TestimonyDateCount[]
  // Testimonies that match the current search and year. Undefined while loading. Shown inside the search field.
  resultCount?: number
}

// Chips enter and leave with the year row. Reduce Motion gets no motion, so the change is instant.
function chipMotion(reduceMotion: boolean) {
  return reduceMotion
    ? {}
    : { entering: FadeIn, exiting: FadeOut, layout: LinearTransition }
}

// The search field, with the year chips in a row under it. Picking a year narrows the row to that year's
// months, and each month scrolls the list to its section.
// The list is always sorted by date happened.
export function TestimonyListFilters({
  year,
  onYearChange,
  rowsYear,
  onMonthPress,
  search,
  onSearchChange,
  dateCounts,
  rowDates,
  resultCount,
}: TestimonyListFiltersProps) {
  const colors = useThemeColors()
  const reduceMotion = useReduceMotion()
  const scrollRef = useRef<ScrollViewInstance>(null)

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

  // The months of the year the rows show, with testimonies only. An empty month has nothing to scroll to, so it isn't listed.
  // Newest first, as the list is, so the row reads in the same order as the sections below it.
  // Undated years don't have months, so they keep the plain year row.
  const monthChips = useMemo(() => {
    if (rowsYear === undefined || rowsYear === 'undated') {
      return null
    }

    const counts = new Map<number, number>()
    let yearOnlyCount = 0

    for (const row of rowDates) {
      if (row.year !== rowsYear) {
        continue
      }

      if (row.month === null) {
        yearOnlyCount += row.count
      } else {
        counts.set(row.month, (counts.get(row.month) ?? 0) + row.count)
      }
    }

    const months = MONTH_NAMES.flatMap((name, index) => {
      const count = counts.get(index + 1) ?? 0

      return count === 0
        ? []
        : [{ sectionKey: happenedSectionKey(rowsYear, index + 1), name, count }]
    }).reverse()

    return { year: rowsYear, months, yearOnlyCount }
  }, [rowsYear, rowDates])

  // The row starts at the left whenever it changes shape, so the selected year is in view.
  const expanded = monthChips !== null

  useEffect(() => {
    scrollRef.current?.scrollTo({ x: 0, animated: false })
  }, [expanded])

  // One row, two shapes. With no year selected it lists every year. With a year selected it shows that year as a chip
  // that clears it, then the year's months. The year chip keeps its key in both shapes, so it slides left as the others leave.
  function chipRowItems(): ReactNode[] {
    const motion = chipMotion(reduceMotion)

    if (monthChips === null) {
      // No chip selected means every year is shown. Tapping the selected chip clears it.
      const items: ReactNode[] = yearTotals.map(([chipYear, count]) => (
        <Animated.View key={`year-${chipYear}`} {...motion}>
          <FilterChip
            label={String(chipYear)}
            accessibilityLabel={`${chipYear}, ${count} ${count === 1 ? 'testimony' : 'testimonies'}`}
            selected={year === chipYear}
            onPress={() =>
              onYearChange(year === chipYear ? undefined : chipYear)
            }
          />
        </Animated.View>
      ))

      if (undatedCount > 0) {
        items.push(
          <Animated.View key="year-undated" {...motion}>
            <FilterChip
              label="No date"
              accessibilityLabel={`No date, ${undatedCount} ${undatedCount === 1 ? 'testimony' : 'testimonies'}`}
              selected={year === 'undated'}
              onPress={() =>
                onYearChange(year === 'undated' ? undefined : 'undated')
              }
            />
          </Animated.View>,
        )
      }

      return items
    }

    const selectedYear = monthChips.year
    const items: ReactNode[] = [
      <Animated.View key={`year-${selectedYear}`} {...motion}>
        <FilterChip
          label={String(selectedYear)}
          accessibilityLabel={`Clear the ${selectedYear} filter`}
          selected
          clearable
          onPress={() => onYearChange(undefined)}
        />
      </Animated.View>,
    ]

    for (const month of monthChips.months) {
      items.push(
        <Animated.View key={`month-${month.sectionKey}`} {...motion}>
          <FilterChip
            label={`${month.name} (${month.count})`}
            accessibilityLabel={`${month.name}, ${month.count} ${month.count === 1 ? 'testimony' : 'testimonies'}`}
            accessibilityHint="Scrolls the list to this month"
            selected={false}
            onPress={() => onMonthPress(month.sectionKey)}
          />
        </Animated.View>,
      )
    }

    if (monthChips.yearOnlyCount > 0) {
      const count = monthChips.yearOnlyCount

      items.push(
        <Animated.View
          key={`month-${happenedSectionKey(selectedYear, null)}`}
          {...motion}
        >
          <FilterChip
            label={`No month (${count})`}
            accessibilityLabel={`No month, ${count} ${count === 1 ? 'testimony' : 'testimonies'}`}
            accessibilityHint="Scrolls the list to testimonies with no month"
            selected={false}
            onPress={() => onMonthPress(happenedSectionKey(selectedYear, null))}
          />
        </Animated.View>,
      )
    }

    return items
  }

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
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {chipRowItems()}
        </ScrollView>
      ) : null}
    </View>
  )
}

type FilterChipProps = {
  label: string
  // Defaults to the visible label.
  accessibilityLabel?: string
  accessibilityHint?: string
  selected: boolean
  // Shows an X after the label, for a chip that clears its own filter.
  clearable?: boolean
  onPress: () => void
}

function FilterChip({
  label,
  accessibilityLabel,
  accessibilityHint,
  selected,
  clearable = false,
  onPress,
}: FilterChipProps) {
  const colors = useThemeColors()
  const textColor = selected ? colors.onAccent : colors.text

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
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
      <Text style={[styles.chipText, { color: textColor }]}>{label}</Text>
      {clearable ? (
        <FontAwesome6
          name="xmark"
          size={12}
          color={textColor}
          importantForAccessibility="no"
          accessibilityElementsHidden
        />
      ) : null}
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
  // Year, month and "No date" pills, with hitSlop keeping the tap area at 44 pt or more.
  // A large radius keeps the ends fully round when the text grows and the pill gets taller than 36 pt.
  filterChip: {
    minHeight: 36,
    minWidth: 36,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  chipText: {
    fontFamily: fontFamily.body,
    fontSize: 14,
  },
})
