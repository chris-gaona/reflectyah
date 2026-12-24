import { FontAwesome6 } from '@expo/vector-icons'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// The passage's copyright line. Collapsed behind a quiet toggle by default, so it stays out of the
// way. Expanding it shows the full line, so the credit is still available to read. Used by the
// pinned verse sheet and the meditation screen.
export function PassageCredit({ credit }: { credit: string }) {
  const colors = useThemeColors()
  const [open, setOpen] = useState(false)

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Copyright"
        accessibilityHint={
          open ? 'Hides the copyright' : 'Shows the copyright for this passage'
        }
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(current => !current)}
        style={({ pressed }) => [styles.toggle, { opacity: pressed ? 0.6 : 1 }]}
      >
        <Text style={[styles.toggleText, { color: colors.textMuted }]}>
          Copyright
        </Text>
        <FontAwesome6
          name={open ? 'chevron-up' : 'chevron-down'}
          size={11}
          color={colors.textMuted}
        />
      </Pressable>
      {open ? (
        <Text style={[styles.credit, { color: colors.textMuted }]}>
          {credit}
        </Text>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  // 48 pt tall touch target, sized to its label.
  toggle: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
  },
  toggleText: {
    fontFamily: fontFamily.body,
    fontSize: 13,
  },
  credit: {
    fontFamily: fontFamily.body,
    fontSize: 13,
  },
})
