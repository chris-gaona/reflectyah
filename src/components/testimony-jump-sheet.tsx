import { FontAwesome6 } from '@expo/vector-icons'
import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetScrollView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useReduceMotion } from '../hooks/use-reduce-motion'
import { MONTH_NAMES } from '../lib/testimony-format'
import type { TestimonyDateCount } from '../lib/testimony-repository'
import { happenedSectionKey } from '../lib/testimony-sections'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Space kept between the top of the sheet and the top of the screen, below the status bar.
const TOP_GAP = 16

type TestimonyJumpSheetProps = {
  visible: boolean
  onClose: () => void
  // Live counts per happened month, from countTestimoniesByDate.
  dateCounts: TestimonyDateCount[]
  // Called with a section key from testimony-sections, after the sheet has closed.
  onJump: (sectionKey: string) => void
}

type MonthEntry = {
  sectionKey: string
  label: string
  count: number
}

type YearEntry = {
  year: number
  total: number
  months: MonthEntry[]
}

// Groups the counts into years, newest first. Within a year: months newest first, then any year-only testimonies.
function groupByYear(dateCounts: TestimonyDateCount[]): {
  years: YearEntry[]
  undatedCount: number
} {
  const byYear = new Map<number, YearEntry>()
  let undatedCount = 0

  for (const row of dateCounts) {
    if (row.year === null) {
      undatedCount += row.count
      continue
    }

    let entry = byYear.get(row.year)
    if (entry === undefined) {
      entry = { year: row.year, total: 0, months: [] }
      byYear.set(row.year, entry)
    }

    entry.total += row.count
    entry.months.push({
      sectionKey: happenedSectionKey(row.year, row.month),
      label:
        row.month === null
          ? 'No month set'
          : (MONTH_NAMES[row.month - 1] ?? String(row.month)),
      count: row.count,
    })
  }

  const years = [...byYear.values()].sort((a, b) => b.year - a.year)

  for (const entry of years) {
    // The counts arrive newest month first, with year-only rows last, so the order is already right.
    entry.months.sort((a, b) => (a.sectionKey < b.sectionKey ? 1 : -1))
  }

  return { years, undatedCount }
}

// A sheet that jumps the list to a month. Years open one at a time, newest first.
// Custom rows, not a picker, so each month reads as a button with its count.
export function TestimonyJumpSheet({
  visible,
  onClose,
  dateCounts,
  onJump,
}: TestimonyJumpSheetProps) {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const reduceMotion = useReduceMotion()
  const sheetRef = useRef<BottomSheetModal>(null)
  // The jump runs after the sheet has finished closing, so the list doesn't scroll under the animation.
  const pendingJump = useRef<string | null>(null)
  // Dismissing a sheet that was never presented leaves gorhom's modal stuck, so track presentation.
  const wasPresented = useRef(false)
  // undefined: the newest year is open by default. null: every year is closed.
  const [openYear, setOpenYear] = useState<number | null | undefined>(undefined)

  const { years, undatedCount } = useMemo(
    () => groupByYear(dateCounts),
    [dateCounts],
  )
  const shownYear = openYear === undefined ? (years[0]?.year ?? null) : openYear

  useEffect(() => {
    if (visible) {
      wasPresented.current = true
      sheetRef.current?.present()
    } else if (wasPresented.current) {
      wasPresented.current = false
      sheetRef.current?.dismiss()
    }
  }, [visible])

  // Runs for every close: a jump, the close button, a backdrop tap, a swipe down, and Android back.
  function handleDismiss() {
    wasPresented.current = false
    onClose()
    const sectionKey = pendingJump.current
    pendingJump.current = null

    if (sectionKey !== null) {
      onJump(sectionKey)
    }
  }

  function jumpTo(sectionKey: string) {
    pendingJump.current = sectionKey
    sheetRef.current?.dismiss()
  }

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        opacity={0.4}
        pressBehavior="close"
        accessibilityLabel="Close jump to date"
      />
    ),
    [],
  )

  const countLabel = (count: number) =>
    count === 1 ? '1 testimony' : `${count} testimonies`

  // No provider here: the root layout's BottomSheetModalProvider hosts it, so it appears above the tab bar.
  return (
    <BottomSheetModal
      ref={sheetRef}
      // The sheet never rises above this line, so the status bar and the screen's top stay visible.
      // Percentages count from this line, so 100% is the highest the sheet can go.
      topInset={insets.top + TOP_GAP}
      snapPoints={['75%', '100%']}
      enablePanDownToClose
      onDismiss={handleDismiss}
      backdropComponent={renderBackdrop}
      backgroundStyle={{ backgroundColor: colors.background }}
      // Reduce motion: the sheet appears and leaves without animating.
      animationConfigs={reduceMotion ? { duration: 0 } : undefined}
    >
      <BottomSheetScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 24 },
        ]}
      >
        <View style={styles.heading}>
          <Text
            accessibilityRole="header"
            style={[styles.title, { color: colors.text }]}
          >
            Jump to date
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={() => sheetRef.current?.dismiss()}
            style={({ pressed }) => [
              styles.closeButton,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <FontAwesome6
              name="xmark"
              size={20}
              color={colors.text}
              importantForAccessibility="no"
              accessibilityElementsHidden
            />
          </Pressable>
        </View>

        {years.length === 0 && undatedCount === 0 ? (
          <Text style={[styles.empty, { color: colors.textMuted }]}>
            Your testimonies will appear here by date once you add some.
          </Text>
        ) : null}

        {years.map(entry => {
          const isOpen = entry.year === shownYear

          return (
            <View key={entry.year}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${entry.year}, ${countLabel(entry.total)}`}
                accessibilityHint={
                  isOpen ? 'Hides the months' : 'Shows the months in this year'
                }
                accessibilityState={{ expanded: isOpen }}
                onPress={() => setOpenYear(isOpen ? null : entry.year)}
                style={({ pressed }) => [
                  styles.row,
                  styles.yearRow,
                  { borderColor: colors.border, opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Text style={[styles.yearText, { color: colors.text }]}>
                  {`${entry.year} (${entry.total})`}
                </Text>
                <FontAwesome6
                  name={isOpen ? 'chevron-up' : 'chevron-down'}
                  size={14}
                  color={colors.textMuted}
                  importantForAccessibility="no"
                  accessibilityElementsHidden
                />
              </Pressable>

              {isOpen
                ? entry.months.map(month => (
                    <Pressable
                      key={month.sectionKey}
                      accessibilityRole="button"
                      accessibilityLabel={`${month.label} ${entry.year}, ${countLabel(month.count)}`}
                      accessibilityHint="Jumps the list to this month"
                      onPress={() => jumpTo(month.sectionKey)}
                      style={({ pressed }) => [
                        styles.row,
                        styles.monthRow,
                        {
                          borderColor: colors.border,
                          opacity: pressed ? 0.6 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.monthText, { color: colors.text }]}>
                        {`${month.label} (${month.count})`}
                      </Text>
                    </Pressable>
                  ))
                : null}
            </View>
          )
        })}

        {undatedCount > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`No date, ${countLabel(undatedCount)}`}
            accessibilityHint="Jumps the list to testimonies with no date"
            onPress={() => jumpTo(happenedSectionKey(null, null))}
            style={({ pressed }) => [
              styles.row,
              styles.yearRow,
              { borderColor: colors.border, opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Text style={[styles.yearText, { color: colors.text }]}>
              {`No date (${undatedCount})`}
            </Text>
          </Pressable>
        ) : null}
      </BottomSheetScrollView>
    </BottomSheetModal>
  )
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
  },
  title: {
    fontFamily: fontFamily.title,
    fontSize: 20,
  },
  // 48 pt touch target.
  closeButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 22,
    paddingVertical: 16,
  },
  // At least 48 pt tall, so text can grow without clipping.
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
  },
  yearRow: {
    paddingHorizontal: 4,
  },
  monthRow: {
    paddingLeft: 24,
    paddingRight: 4,
  },
  yearText: {
    fontFamily: fontFamily.title,
    fontSize: 17,
  },
  monthText: {
    fontFamily: fontFamily.body,
    fontSize: 16,
  },
})
