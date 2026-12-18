import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useState } from 'react'
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { DecorativeCircles } from '../../components/decorative-circles'
import { VoiceSearchButton } from '../../components/voice-search-button'
import { fontFamily } from '../../theme/typography'
import { useThemeColors } from '../../theme/use-theme-colors'

const exampleSearches = ['Verses about peace', 'Psalm 23', 'How to forgive']

export default function SearchScreen() {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const isDark = useColorScheme() === 'dark'

  const [query, setQuery] = useState('')
  const [submittedQuery, setSubmittedQuery] = useState<string | null>(null)
  const [isFocused, setIsFocused] = useState(false)

  // Logo stays large on the empty state and shrinks once the user is typing or has searched.
  const isCompact = isFocused || submittedQuery !== null
  const logoSize = isCompact ? 120 : 280

  const logoSource = isDark
    ? require('../../../assets/brand/full-logo-dark.png')
    : require('../../../assets/brand/full-logo.png')

  function runSearch(text: string) {
    const trimmed = text.trim()
    if (!trimmed) {
      return
    }
    // Search needs the server (RAG), which isn't connected yet.
    setSubmittedQuery(trimmed)
  }

  function handleVoicePress() {
    // Wired to expo-speech-recognition once the package is installed.
  }

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <DecorativeCircles />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 8, paddingBottom: 24 },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.topRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Account and sign in"
            onPress={() => router.push('/account')}
            style={({ pressed }) => [
              styles.accountButton,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Ionicons
              name="person-circle-outline"
              size={32}
              color={colors.text}
            />
          </Pressable>
        </View>

        <Image
          accessible
          accessibilityRole="image"
          accessibilityLabel="ReflectYah"
          source={logoSource}
          style={{ width: logoSize, height: logoSize }}
          resizeMode="contain"
        />

        <VoiceSearchButton onPress={handleVoicePress} />

        <TextInput
          accessibilityLabel="Search the Bible"
          accessibilityHint="Type a question or topic, then submit"
          placeholder="Ask about a verse or topic"
          placeholderTextColor={colors.textMuted}
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => runSearch(query)}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          returnKeyType="search"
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

        {submittedQuery === null && query.length === 0 ? (
          <View style={styles.examples}>
            {exampleSearches.map(example => (
              <Pressable
                key={example}
                accessibilityRole="button"
                accessibilityLabel={`Search for ${example}`}
                onPress={() => {
                  setQuery(example)
                  runSearch(example)
                }}
                style={({ pressed }) => [
                  styles.chip,
                  {
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                    opacity: pressed ? 0.7 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: colors.text, fontFamily: fontFamily.body },
                  ]}
                >
                  {example}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {submittedQuery !== null ? (
          <View
            style={[
              styles.resultsCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text
              style={[
                styles.resultsText,
                { color: colors.text, fontFamily: fontFamily.body },
              ]}
            >
              {`Results for "${submittedQuery}" will appear here once search is connected.`}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  scroll: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: 20,
    gap: 20,
  },
  topRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  accountButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    width: '100%',
    minHeight: 52,
    borderWidth: 1,
    borderRadius: 26,
    paddingHorizontal: 20,
    fontSize: 17,
  },
  examples: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  chip: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1,
    borderRadius: 24,
    justifyContent: 'center',
  },
  chipText: {
    fontSize: 15,
    textAlign: 'center',
  },
  resultsCard: {
    width: '100%',
    padding: 16,
    borderWidth: 1,
    borderRadius: 16,
  },
  resultsText: {
    fontSize: 16,
    textAlign: 'center',
  },
})
