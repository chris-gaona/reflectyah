import { FontAwesome6 } from '@expo/vector-icons'
import { Stack } from 'expo-router'
import * as Speech from 'expo-speech'
import { useCallback, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'

import { SettingsGroup } from '../components/settings-group'
import { VoiceSetupSheet } from '../components/voice-setup-sheet'
import { useScreenReaderOn } from '../hooks/use-screen-reader-on'
import { useVoicePromptDismissed } from '../hooks/use-voice-prompt-dismissed'
import {
  hasEnhancedUsEnglishVoice,
  listUsEnglishVoices,
  resolveSpeechVoice,
  SPEECH_LANGUAGE,
  type SpeechVoiceOption,
  voiceAvailabilityLabel,
  voiceDisplayName,
  voiceQualityLabel,
} from '../lib/read-aloud'
import {
  getStoredVoiceIdentifier,
  setStoredVoiceIdentifier,
} from '../lib/read-aloud-voice-choice'
import { allowSpeechInSilentMode } from '../lib/speech-audio-mode'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Neutral sample, not Bible text, so the preview needs no translation license.
const PREVIEW_TEXT =
  'This is how this voice sounds when it reads a passage aloud.'

type VoiceRowProps = {
  title: string
  detail: string
  checked: boolean
  onSelect: () => void
  onPreview: () => void
  // Off while VoiceOver or TalkBack is on, so a preview does not talk over the screen reader.
  showPreview: boolean
}

// One voice to choose from. Selecting it is a radio button. The preview is a separate button,
// so the two targets do not overlap. Each is at least 48 dp tall.
function VoiceRow({
  title,
  detail,
  checked,
  onSelect,
  onPreview,
  showPreview,
}: VoiceRowProps) {
  const colors = useThemeColors()

  return (
    <View style={[styles.voiceRow, { borderColor: colors.border }]}>
      <Pressable
        accessibilityRole="radio"
        accessibilityLabel={`${title}, ${detail}`}
        accessibilityState={{ checked }}
        onPress={onSelect}
        style={({ pressed }) => [
          styles.voiceSelect,
          { opacity: pressed ? 0.6 : 1 },
        ]}
      >
        <FontAwesome6
          name={checked ? 'circle-check' : 'circle'}
          size={20}
          color={checked ? colors.accent : colors.textMuted}
        />
        <View style={styles.voiceText}>
          <Text style={[styles.voiceTitle, { color: colors.text }]}>
            {title}
          </Text>
          <Text style={[styles.voiceDetail, { color: colors.textMuted }]}>
            {detail}
          </Text>
        </View>
      </Pressable>
      {showPreview ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Preview ${title}`}
          onPress={onPreview}
          style={({ pressed }) => [
            styles.previewButton,
            { opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <FontAwesome6 name="volume-high" size={18} color={colors.text} />
        </Pressable>
      ) : null}
    </View>
  )
}

// Lets the user choose the US English voice used for read-aloud, with a preview of each.
// The choice is saved on this device and used the next time the search results are read.
export default function ReadAloudVoiceScreen() {
  const colors = useThemeColors()
  const [voices, setVoices] = useState<SpeechVoiceOption[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [selected, setSelected] = useState<string | null>(() =>
    getStoredVoiceIdentifier(),
  )
  const [sheetOpen, setSheetOpen] = useState(false)
  const voicePrompt = useVoicePromptDismissed(SPEECH_LANGUAGE)
  const screenReaderOn = useScreenReaderOn()
  const isIos = Platform.OS === 'ios'

  // Reads the voice list. Resolves to whether an Enhanced US English voice is installed, or null.
  const loadVoices = useCallback((): Promise<boolean | null> => {
    return Speech.getAvailableVoicesAsync()
      .then(list => {
        setVoices(list)
        setLoadFailed(false)
        return hasEnhancedUsEnglishVoice(list)
      })
      .catch(() => {
        setLoadFailed(true)
        return null
      })
  }, [])

  useEffect(() => {
    loadVoices()
    return () => {
      Speech.stop()
    }
  }, [loadVoices])

  const usVoices = voices ? listUsEnglishVoices(voices) : []
  const hasEnhanced = voices ? hasEnhancedUsEnglishVoice(voices) : null
  // What "System default" plays. iOS names its best voice. Android leaves it to system settings.
  const defaultVoice = voices
    ? resolveSpeechVoice(voices, null, isIos)
    : undefined
  const defaultDetail = isIos
    ? defaultVoice
      ? 'Best available voice'
      : 'Only a basic voice is installed'
    : 'Set in system settings'

  const choose = (identifier: string | null) => {
    setStoredVoiceIdentifier(identifier)
    setSelected(identifier)
  }

  const preview = (identifier: string | null) => {
    if (screenReaderOn) {
      return
    }
    Speech.stop()
    // Previews play with the silent switch on, the same as read-aloud.
    void allowSpeechInSilentMode().then(() => {
      Speech.speak(PREVIEW_TEXT, {
        language: SPEECH_LANGUAGE,
        voice: resolveSpeechVoice(voices ?? [], identifier, isIos),
        useApplicationAudioSession: true,
      })
    })
  }

  const footer = screenReaderOn
    ? 'Previews are off while VoiceOver or TalkBack is on, so they do not talk over it. You can still choose a voice.'
    : hasEnhanced === false
      ? 'Only a basic voice is installed on this phone. A more natural voice can be downloaded in system settings.'
      : 'Choose a voice, or preview each one first. Read-aloud uses your choice.'

  return (
    <>
      <Stack.Screen options={{ title: 'Read-aloud voice' }} />
      <ScrollView
        style={[styles.screen, { backgroundColor: colors.background }]}
        contentContainerStyle={styles.content}
      >
        {voices === null && !loadFailed ? (
          <ActivityIndicator accessibilityLabel="Loading voices" />
        ) : null}

        {loadFailed ? (
          <SettingsGroup footer="Voices could not be read from this phone.">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Try again"
              onPress={() => loadVoices()}
              style={({ pressed }) => [
                styles.actionRow,
                { opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Text style={[styles.actionText, { color: colors.text }]}>
                Try again
              </Text>
            </Pressable>
          </SettingsGroup>
        ) : null}

        {voices !== null ? (
          <SettingsGroup title="Voice" footer={footer}>
            <VoiceRow
              title="System default"
              detail={defaultDetail}
              checked={selected === null}
              onSelect={() => choose(null)}
              onPreview={() => preview(null)}
              showPreview={!screenReaderOn}
            />
            {usVoices.map((voice, index) => {
              const availability = voiceAvailabilityLabel(voice)
              return (
                <VoiceRow
                  key={voice.identifier}
                  title={isIos ? voiceDisplayName(voice) : `Voice ${index + 1}`}
                  detail={[voiceQualityLabel(voice), availability]
                    .filter(Boolean)
                    .join(', ')}
                  checked={selected === voice.identifier}
                  onSelect={() => choose(voice.identifier)}
                  onPreview={() => preview(voice.identifier)}
                  showPreview={!screenReaderOn}
                />
              )
            })}
          </SettingsGroup>
        ) : null}

        {hasEnhanced === false ? (
          <SettingsGroup>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Get a more natural voice"
              accessibilityHint="Shows how to download a more natural voice on this phone"
              onPress={() => setSheetOpen(true)}
              style={({ pressed }) => [
                styles.actionRow,
                { opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Text style={[styles.actionText, { color: colors.text }]}>
                Get a more natural voice
              </Text>
            </Pressable>
          </SettingsGroup>
        ) : null}
      </ScrollView>

      <VoiceSetupSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        onRecheck={loadVoices}
        onNotNow={voicePrompt.dismiss}
      />
    </>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    padding: 16,
    gap: 24,
  },
  voiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingRight: 8,
  },
  voiceSelect: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  voiceText: {
    flex: 1,
    gap: 2,
  },
  voiceTitle: {
    fontFamily: fontFamily.body,
    fontSize: 16,
  },
  voiceDetail: {
    fontFamily: fontFamily.body,
    fontSize: 13,
  },
  previewButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionRow: {
    minHeight: 48,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  actionText: {
    fontFamily: fontFamily.body,
    fontSize: 16,
  },
})
