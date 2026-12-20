import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import type { SearchPassage } from '../lib/bible-search'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Passages longer than this start collapsed behind "Show more".
const COLLAPSE_AFTER_CHARS = 280
const COLLAPSED_LINES = 6

type SearchPassageProps = {
  passage: SearchPassage
}

// One passage: its reference as a heading, then its text. Long text collapses.
export function SearchPassageItem({ passage }: SearchPassageProps) {
  const colors = useThemeColors()
  const [expanded, setExpanded] = useState(false)
  const isLong = passage.text.length > COLLAPSE_AFTER_CHARS

  return (
    <View style={styles.passage}>
      <Text
        accessibilityRole="header"
        style={[styles.reference, { color: colors.text }]}
      >
        {passage.reference}
      </Text>
      <Text
        style={[styles.text, { color: colors.text }]}
        numberOfLines={isLong && !expanded ? COLLAPSED_LINES : undefined}
      >
        {passage.text}
      </Text>
      {isLong ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${expanded ? 'Show less' : 'Show more'} of ${passage.reference}`}
          accessibilityState={{ expanded }}
          onPress={() => setExpanded(value => !value)}
          style={({ pressed }) => [
            styles.toggle,
            { opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <Text style={[styles.toggleText, { color: colors.text }]}>
            {expanded ? 'Show less' : 'Show more'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  passage: {
    gap: 6,
  },
  reference: {
    fontFamily: fontFamily.title,
    fontSize: 17,
  },
  text: {
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 24,
  },
  // Keeps the tap target at least 48 dp tall.
  toggle: {
    minHeight: 48,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  toggleText: {
    fontFamily: fontFamily.body,
    fontSize: 15,
    textDecorationLine: 'underline',
  },
})
