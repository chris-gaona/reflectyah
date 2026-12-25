import { FontAwesome6 } from '@expo/vector-icons'
import { useState } from 'react'
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import Animated, {
  FadeIn,
  LinearTransition,
  useReducedMotion,
} from 'react-native-reanimated'

import { useAppToast } from './app-toast-provider'
import { usePinnedPassage } from '../hooks/use-pinned-passage'
import type { SearchPassage } from '../lib/bible-search'
import { lightTap } from '../lib/haptics'
import {
  isPinnedPassage,
  pinPassage,
  unpinPassage,
} from '../lib/pinned-passage'
import { copyPassage, sharePassage } from '../lib/passage-share'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Passages longer than this start collapsed behind "Show more".
const COLLAPSE_AFTER_CHARS = 280
const COLLAPSED_LINES = 6
// Each passage fades in a little after the one above it. Capped so long lists don't wait forever.
const STAGGER_MS = 150
const MAX_STAGGERED_INDEX = 4
const PASSAGE_FADE_IN_MS = 750
// Expanding or collapsing animates the height change instead of snapping to it.
const EXPAND_MS = 300

type SearchPassageProps = {
  passage: SearchPassage
  index: number
  // Pinning is for signed-in accounts only. When false, the pin button is not shown.
  canPin: boolean
}

// One passage: its reference as a heading, then its text. Long text collapses.
export function SearchPassageItem({
  passage,
  index,
  canPin,
}: SearchPassageProps) {
  const colors = useThemeColors()
  const reduceMotion = useReducedMotion()
  const [expanded, setExpanded] = useState(false)
  const showAppToast = useAppToast()
  const pin = usePinnedPassage()
  const pinned = isPinnedPassage(passage, pin)
  const isLong = passage.text.length > COLLAPSE_AFTER_CHARS
  const delay = Math.min(index, MAX_STAGGERED_INDEX) * STAGGER_MS
  const entering = reduceMotion
    ? undefined
    : FadeIn.delay(delay).duration(PASSAGE_FADE_IN_MS)
  // Animates this passage's height, and the position of passages below it, when Show more toggles.
  const layout = reduceMotion ? undefined : LinearTransition.duration(EXPAND_MS)

  return (
    <Animated.View entering={entering} layout={layout} style={styles.passage}>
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
      <View style={styles.actions}>
        {isLong ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${expanded ? 'Show less' : 'Show more'} of ${passage.reference}`}
            accessibilityState={{ expanded }}
            onPress={() => {
              lightTap()
              setExpanded(value => !value)
            }}
            style={({ pressed }) => [
              styles.toggle,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Text style={[styles.toggleText, { color: colors.text }]}>
              {expanded ? 'Show less' : 'Show more'}
            </Text>
          </Pressable>
        ) : (
          <View />
        )}
        <View style={styles.iconButtons}>
          {canPin ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${pinned ? 'Unpin' : 'Pin'} ${passage.reference}`}
              accessibilityHint={
                pinned
                  ? 'Removes this verse from the start screen'
                  : 'Shows this verse on the start screen. Replaces any verse already pinned.'
              }
              hitSlop={8}
              onPress={() => {
                if (pinned) {
                  unpinPassage()
                  showAppToast('Verse unpinned', 'neutral')
                  AccessibilityInfo.announceForAccessibility('Verse unpinned')
                  return
                }
                // Only one verse is pinned, so the earlier one is named in the message.
                const replaced = pin
                pinPassage(passage)
                const message = replaced
                  ? `Pinned ${passage.reference}. It replaced ${replaced.reference}.`
                  : `Pinned ${passage.reference}`
                showAppToast(message, 'success')
                AccessibilityInfo.announceForAccessibility(message)
              }}
              style={({ pressed }) => [
                styles.iconButton,
                { opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <FontAwesome6
                name="thumbtack"
                size={20}
                color={pinned ? colors.text : colors.textMuted}
              />
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Copy ${passage.reference}`}
            hitSlop={8}
            onPress={async () => {
              try {
                const copied = await copyPassage(passage)
                if (copied) {
                  showAppToast('Verse copied', 'success')
                  AccessibilityInfo.announceForAccessibility('Verse copied')
                } else {
                  showAppToast("Couldn't copy the verse")
                }
              } catch {
                showAppToast("Couldn't copy the verse")
              }
            }}
            style={({ pressed }) => [
              styles.iconButton,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <FontAwesome6 name="copy" size={20} color={colors.textMuted} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Share ${passage.reference}`}
            hitSlop={8}
            onPress={async () => {
              try {
                const outcome = await sharePassage(passage)
                if (outcome === 'unsupported') {
                  // Browsers without the Web Share API fall back to copying.
                  const copied = await copyPassage(passage)
                  showAppToast(
                    copied ? 'Verse copied' : "Couldn't share the verse",
                    copied ? 'success' : 'danger',
                  )
                }
              } catch {
                showAppToast("Couldn't share the verse")
              }
            }}
            style={({ pressed }) => [
              styles.iconButton,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <FontAwesome6 name="share" size={20} color={colors.textMuted} />
          </Pressable>
        </View>
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  passage: {
    gap: 6,
    // Clips the full text while the height animates, so it doesn't overlap the passage below.
    overflow: 'hidden',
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
  // Same row for "Show more" (left) and the copy/share icons (right).
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
  },
  // Keeps the tap target at least 48 dp tall.
  toggle: {
    minHeight: 48,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  // 48×48 tap area around a 22 pt icon.
  iconButtons: {
    flexDirection: 'row',
    gap: 4,
  },
  iconButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleText: {
    fontFamily: fontFamily.body,
    fontSize: 15,
    textDecorationLine: 'underline',
  },
})
