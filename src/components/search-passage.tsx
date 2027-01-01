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
import { openSignUpSheet } from './sign-up-sheet'
import { usePinnedPassage } from '../hooks/use-pinned-passage'
import type { SearchPassage } from '../lib/bible-search'
import { lightTap } from '../lib/haptics'
import { markPinTipDone } from '../lib/pin-tip'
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
  // Pinning needs an account. Anonymous users still see the pin, and tapping it explains how to sign up.
  pinNeedsAccount: boolean
  // The signed-in user's id, which owns the pin. Null for anonymous and signed-out users.
  pinUserId: string | null
  // Shows the one-time tip above this passage's pin button. Hidden once the verse is pinned.
  showPinTip?: boolean
}

// One passage: its reference as a heading, then its text. Long text collapses.
export function SearchPassageItem({
  passage,
  index,
  pinNeedsAccount,
  pinUserId,
  showPinTip = false,
}: SearchPassageProps) {
  const colors = useThemeColors()
  const reduceMotion = useReducedMotion()
  const [expanded, setExpanded] = useState(false)
  const showAppToast = useAppToast()
  const pin = usePinnedPassage(pinUserId)
  const pinned = isPinnedPassage(passage, pin)
  const isLong = passage.text.length > COLLAPSE_AFTER_CHARS
  const delay = Math.min(index, MAX_STAGGERED_INDEX) * STAGGER_MS
  const entering = reduceMotion
    ? undefined
    : FadeIn.delay(delay).duration(PASSAGE_FADE_IN_MS)
  // Animates this passage's height, and the position of passages below it, when Show more toggles.
  const layout = reduceMotion ? undefined : LinearTransition.duration(EXPAND_MS)
  const tipVisible = showPinTip && !pinned

  return (
    <Animated.View
      entering={entering}
      layout={layout}
      style={[styles.passage, tipVisible ? styles.passageOpen : null]}
    >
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
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${pinned ? 'Unpin' : 'Pin'} ${passage.reference}`}
            accessibilityHint={
              pinned
                ? 'Removes this verse from the start screen'
                : pinNeedsAccount
                  ? 'Opens account options. Pinning needs an account.'
                  : 'Shows this verse on the start screen. Replaces any verse already pinned.'
            }
            hitSlop={8}
            onPress={() => {
              // Pinning needs an account. Anonymous users get the sign-up explanation instead.
              if ((pinNeedsAccount || pinUserId === null) && !pinned) {
                openSignUpSheet('pin')
                return
              }
              if (pinUserId === null) {
                return
              }
              if (pinned) {
                unpinPassage(pinUserId)
                showAppToast('Verse unpinned', 'neutral')
                AccessibilityInfo.announceForAccessibility('Verse unpinned')
                return
              }
              // Pinning is the thing the tip teaches, so the tip is done once it happens.
              markPinTipDone()
              // Only one verse is pinned, so the earlier one is named in the message.
              const replaced = pin
              pinPassage(pinUserId, passage)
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
      {tipVisible ? <PinTipBubble /> : null}
    </Animated.View>
  )
}

// Floating tip above the pin button, with a small arrow pointing down at it. It sits over the
// verse text, so it's the one thing on the results screen that covers content until dismissed.
function PinTipBubble() {
  const colors = useThemeColors()
  const reduceMotion = useReducedMotion()

  return (
    <>
      <Animated.View
        entering={reduceMotion ? undefined : FadeIn.duration(250)}
        style={[styles.tip, { backgroundColor: colors.text }]}
      >
        <Text style={[styles.tipText, { color: colors.background }]}>
          Pin this verse to keep it on the search screen. You can reflect on it
          there.
        </Text>
        <View style={styles.tipActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Got it"
            accessibilityHint="Hides this tip for good"
            onPress={markPinTipDone}
            // The visible pill is short, so the touch area reaches out to the 48 dp minimum.
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={({ pressed }) => [
              styles.tipDismiss,
              { backgroundColor: colors.accent, opacity: pressed ? 0.8 : 1 },
            ]}
          >
            <Text style={[styles.tipDismissText, { color: colors.onAccent }]}>
              Got it
            </Text>
          </Pressable>
        </View>
      </Animated.View>
      <View
        importantForAccessibility="no"
        accessibilityElementsHidden
        style={[styles.tipArrow, { backgroundColor: colors.text }]}
      />
    </>
  )
}

const styles = StyleSheet.create({
  passage: {
    gap: 6,
    // Clips the full text while the height animates, so it doesn't overlap the passage below.
    overflow: 'hidden',
  },
  // Lets the pin tip extend above the passage. Only used while the tip is showing.
  passageOpen: {
    overflow: 'visible',
  },
  // Spans the passage's own width, so it never runs past the screen edge. Sits above the actions
  // row (48 dp) and the gap; the arrow below points at the pin.
  tip: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 56,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    gap: 4,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  tipText: {
    fontFamily: fontFamily.body,
    fontSize: 15,
    lineHeight: 21,
  },
  tipActions: {
    alignItems: 'flex-end',
  },
  // Compact accent pill on the inverted tip. Its fill and text come from the theme, so it keeps contrast in both modes.
  tipDismiss: {
    alignSelf: 'flex-end',
    height: 32,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 16,
  },
  tipDismissText: {
    fontFamily: fontFamily.title,
    fontSize: 14,
  },
  // A rotated square in the same fill, so it reads as the tip's pointer. It lines up with the pin's centre.
  tipArrow: {
    position: 'absolute',
    right: 122,
    bottom: 50,
    width: 12,
    height: 12,
    transform: [{ rotate: '45deg' }],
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
