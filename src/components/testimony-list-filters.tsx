import { FontAwesome6 } from '@expo/vector-icons'
import { useMemo } from 'react'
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

export type TestimonySort = 'happened' | 'created'

// A happened year, 'undated' for testimonies with no happened date, or undefined for all of them.
export type TestimonyYearFilter = number | 'undated' | undefined

type TestimonyListFiltersProps = {
  sort: TestimonySort
  onSortChange: (sort: TestimonySort) => void
  year: TestimonyYearFilter
  onYearChange: (year: TestimonyYearFilter) => void
  search: string
  onSearchChange: (search: string) => void
  // Live counts per month, from countTestimoniesByDate. Used for the year chips.
  dateCounts: TestimonyDateCount[]
  onJumpPress: () => void
}

// Sort toggle, search field, and year chips above the testimony list.
// Plain React Native, so it shares the theme and sizes with the text.
export function TestimonyListFilters({
  sort,
  onSortChange,
  year,
  onYearChange,
  search,
  onSearchChange,
  dateCounts,
  onJumpPress,
}: TestimonyListFiltersProps) {
  const colors = useThemeColors()
  // The jump sheet lists every month, but the list can only scroll to months that are showing.
  // So it's available only for the happened sort with no search or year filter.
  const jumpBlocked =
    sort !== 'happened' || year !== undefined || search.trim() !== ''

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

  return (
    <View style={styles.wrapper}>
      <View style={styles.searchRow}>
        <TextInput
          accessibilityLabel="Search testimonies"
          accessibilityHint="Matches words in the title and body"
          value={search}
          onChangeText={onSearchChange}
          placeholder="Search your testimonies"
          placeholderTextColor={colors.textMuted}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="never"
          style={[
            styles.input,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              color: colors.text,
              fontFamily: fontFamily.body,
            },
          ]}
        />
        {search.length > 0 ? (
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

      <View style={styles.sortLine}>
        <View style={styles.sortRow}>
          <SortOption
            label="Happened"
            selected={sort === 'happened'}
            onPress={() => onSortChange('happened')}
          />
          <SortOption
            label="Written"
            selected={sort === 'created'}
            onPress={() => onSortChange('created')}
          />
        </View>
        {dateCounts.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Jump to date"
            accessibilityHint={
              jumpBlocked
                ? 'Clear the search and year filter, and sort by happened date, to jump to a date'
                : 'Opens a list of months'
            }
            accessibilityState={{ disabled: jumpBlocked }}
            disabled={jumpBlocked}
            onPress={onJumpPress}
            style={({ pressed }) => [
              styles.jumpButton,
              {
                borderColor: colors.border,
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
            <Text style={[styles.jumpText, { color: colors.text }]}>
              Jump to date
            </Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
      >
        <FilterChip
          label="All"
          selected={year === undefined}
          onPress={() => onYearChange(undefined)}
        />
        {yearTotals.map(([chipYear, count]) => (
          <FilterChip
            key={chipYear}
            label={String(chipYear)}
            accessibilityLabel={`${chipYear}, ${count} ${count === 1 ? 'testimony' : 'testimonies'}`}
            selected={year === chipYear}
            onPress={() => onYearChange(chipYear)}
          />
        ))}
        {undatedCount > 0 ? (
          <FilterChip
            label="No date"
            accessibilityLabel={`No date, ${undatedCount} ${undatedCount === 1 ? 'testimony' : 'testimonies'}`}
            selected={year === 'undated'}
            onPress={() => onYearChange('undated')}
          />
        ) : null}
      </ScrollView>
    </View>
  )
}

type SortOptionProps = {
  label: string
  selected: boolean
  onPress: () => void
}

function SortOption({ label, selected, onPress }: SortOptionProps) {
  const colors = useThemeColors()

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Sort by ${label.toLowerCase()} date`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.sortOption,
        {
          backgroundColor: selected ? colors.accent : 'transparent',
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <Text
        style={[
          styles.sortText,
          { color: selected ? colors.onAccent : colors.text },
        ]}
      >
        {label}
      </Text>
    </Pressable>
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
      style={({ pressed }) => [
        styles.chip,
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
    // Keeps typed text clear of the clear button.
    paddingRight: 48,
    fontSize: 16,
  },
  // 48 pt touch target, centered on the field's right edge.
  clear: {
    position: 'absolute',
    right: 4,
    width: 44,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sortLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  sortRow: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    borderRadius: 26,
    padding: 2,
    gap: 2,
  },
  jumpButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderRadius: 24,
  },
  jumpText: {
    fontFamily: fontFamily.body,
    fontSize: 15,
  },
  sortOption: {
    minHeight: 48,
    minWidth: 48,
    paddingHorizontal: 16,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sortText: {
    fontFamily: fontFamily.body,
    fontSize: 15,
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
  chipText: {
    fontFamily: fontFamily.body,
    fontSize: 15,
  },
})
