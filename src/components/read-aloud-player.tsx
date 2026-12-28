import { FontAwesome6 } from '@expo/vector-icons'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import type { ReadAloud } from '../hooks/use-read-aloud'
import { useVoicePromptDismissed } from '../hooks/use-voice-prompt-dismissed'
import { lightTap } from '../lib/haptics'
import { SPEECH_LANGUAGE } from '../lib/read-aloud'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

import { VoiceSetupSheet } from './voice-setup-sheet'

// Shown under the player on iPhone, since the silent switch silences speech.
export const SILENT_SWITCH_HINT =
  'No sound? Turn off the silent switch on your iPhone.'

// Shown while the device has no Enhanced voice. Goes away once one is installed, or once the
// user says "Not now" in the setup sheet.
export const VOICE_HINT = 'Voice sounds robotic?'

// Extra tap area around the hint link. With the visible link (about 28 pt tall), this gives at least 44 pt.
const HINT_ACTION_HIT_SLOP = { top: 12, bottom: 12, left: 8, right: 8 }

type ReadAloudPlayerProps = {
  readAloud: ReadAloud
}

// Read-aloud control. One button: it reads, or stops when it is reading. When the device has no
// Enhanced voice, a small hint offers to set one up. It never shows on its own, and never blocks reading.
export function ReadAloudPlayer({ readAloud }: ReadAloudPlayerProps) {
  const colors = useThemeColors()
  const {
    isSpeaking,
    isPaused,
    statusLabel,
    canPlay,
    screenReaderOn,
    showSilentHint,
    hasEnhancedVoice,
    refreshVoices,
    play,
    pause,
    resume,
    stop,
  } = readAloud
  const { dismissed, dismiss } = useVoicePromptDismissed(SPEECH_LANGUAGE)
  const [voiceSheetOpen, setVoiceSheetOpen] = useState(false)
  const showVoiceHint = hasEnhancedVoice === false && !dismissed

  // With VoiceOver or TalkBack on, the screen reader reads the results. Our player would only
  // talk over it, so it is hidden.
  if (screenReaderOn) {
    return null
  }

  // The label says what the button does next, and stays short so the button keeps its size.
  const mainLabel = !isSpeaking ? 'Read aloud' : isPaused ? 'Resume' : 'Pause'

  return (
    <View style={styles.player}>
      <View style={styles.controls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            !isSpeaking
              ? 'Read aloud'
              : isPaused
                ? `Resume reading. ${statusLabel}`
                : `Pause reading. ${statusLabel}`
          }
          accessibilityHint={
            !isSpeaking
              ? 'Reads this text aloud'
              : isPaused
                ? 'Continues reading aloud'
                : 'Pauses reading aloud'
          }
          accessibilityState={{ disabled: !canPlay }}
          disabled={!canPlay}
          onPress={() => {
            lightTap()
            if (!isSpeaking) {
              play()
            } else if (isPaused) {
              resume()
            } else {
              pause()
            }
          }}
          style={({ pressed }) => [
            styles.button,
            {
              backgroundColor: colors.accent,
              opacity: !canPlay ? 0.4 : pressed ? 0.7 : 1,
            },
          ]}
        >
          <FontAwesome6
            name={!isSpeaking || isPaused ? 'play' : 'pause'}
            size={22}
            color={colors.onAccent}
          />
          <Text style={[styles.label, { color: colors.onAccent }]}>
            {mainLabel}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Stop reading"
          accessibilityHint="Stops reading aloud. Starting again begins from the top."
          accessibilityState={{ disabled: !isSpeaking }}
          disabled={!isSpeaking}
          onPress={() => {
            lightTap()
            stop()
          }}
          style={({ pressed }) => [
            styles.stopButton,
            {
              borderColor: colors.accent,
              opacity: !isSpeaking ? 0.4 : pressed ? 0.6 : 1,
            },
          ]}
        >
          <FontAwesome6 name="stop" size={18} color={colors.accent} />
        </Pressable>
      </View>
      {showVoiceHint ? (
        <View style={styles.voiceHint}>
          <Text style={[styles.hint, { color: colors.textMuted }]}>
            {VOICE_HINT}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityHint="Shows how to download a more natural voice on this phone"
            hitSlop={HINT_ACTION_HIT_SLOP}
            onPress={() => setVoiceSheetOpen(true)}
            style={({ pressed }) => [
              styles.hintAction,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Text style={[styles.hintActionText, { color: colors.text }]}>
              Get a more natural voice
            </Text>
          </Pressable>
        </View>
      ) : null}
      {showSilentHint ? (
        <Text style={[styles.hint, { color: colors.textMuted }]}>
          {SILENT_SWITCH_HINT}
        </Text>
      ) : null}
      <VoiceSetupSheet
        visible={voiceSheetOpen}
        onClose={() => setVoiceSheetOpen(false)}
        onRecheck={refreshVoices}
        onNotNow={dismiss}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  player: {
    gap: 8,
  },
  // One row that never wraps. The main button gives up width and grows taller instead, so the
  // stop button stays beside it at every text size.
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  // 48 dp square, so it meets the touch target size. Sits beside the main button.
  stopButton: {
    flexShrink: 0,
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // At least 48 dp tall. Grows with the text, so text scaling never clips the label.
  button: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 24,
  },
  label: {
    flexShrink: 1,
    fontFamily: fontFamily.title,
    fontSize: 16,
  },
  voiceHint: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 12,
  },
  // Kept compact so the silent-switch hint sits close below. The tap area is widened with hitSlop.
  hintAction: {
    paddingVertical: 4,
    justifyContent: 'center',
  },
  hintActionText: {
    fontFamily: fontFamily.title,
    fontSize: 14,
    textDecorationLine: 'underline',
  },
  hint: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    lineHeight: 18,
  },
})
