import { FontAwesome6 } from '@expo/vector-icons'
import { router, Stack } from 'expo-router'
import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { authContentWidth } from '../components/auth-form'
import { useAuth } from '../hooks/use-auth'
import { useRecentSearches } from '../hooks/use-recent-searches'
import { lightTap } from '../lib/haptics'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Opens the search screen and runs this query again. The timestamp makes a repeat tap count as a new search.
function runAgain(query: string) {
  router.navigate({
    pathname: '/',
    params: { q: query, sent: String(Date.now()) },
  })
}

// The signed-in user's recent searches, opened from the account screen. Saved on this device only.
export default function RecentSearchesScreen() {
  const colors = useThemeColors()
  const insets = useSafeAreaInsets()
  const { isReady, user, isAnonymous } = useAuth()
  const userId = isReady && !isAnonymous ? (user?.id ?? null) : null
  const { searches, removeSearch, clearAll } = useRecentSearches(userId)
  // "Clear all" asks first. The question is shown on the screen, so it works on web too.
  const [confirmingClear, setConfirmingClear] = useState(false)

  return (
    <>
      <Stack.Screen options={{ title: 'Recent searches' }} />
      <ScrollView
        style={[styles.screen, { backgroundColor: colors.background }]}
        // Pads past the Android navigation bar, since this screen isn't inside the tab bar.
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 24 + insets.bottom },
        ]}
      >
        <Text style={[styles.body, { color: colors.textMuted }]}>
          Saved on this device only. Tap a search to run it again.
        </Text>

        {userId === null ? (
          <Text style={[styles.body, { color: colors.textMuted }]}>
            Sign in to see your recent searches.
          </Text>
        ) : searches.length === 0 ? (
          <Text style={[styles.body, { color: colors.textMuted }]}>
            You haven’t searched for anything yet.
          </Text>
        ) : (
          <>
            <View style={styles.list}>
              {searches.map(entry => (
                <View
                  key={entry.query}
                  style={[styles.row, { borderColor: colors.border }]}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Search for ${entry.query} again`}
                    onPress={() => {
                      lightTap()
                      runAgain(entry.query)
                    }}
                    style={({ pressed }) => [
                      styles.rowMain,
                      { opacity: pressed ? 0.6 : 1 },
                    ]}
                  >
                    <FontAwesome6
                      name="clock-rotate-left"
                      size={14}
                      color={colors.textMuted}
                    />
                    <Text style={[styles.rowText, { color: colors.text }]}>
                      {entry.query}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${entry.query} from recent searches`}
                    onPress={() => {
                      lightTap()
                      removeSearch(entry.query)
                    }}
                    style={({ pressed }) => [
                      styles.removeButton,
                      { opacity: pressed ? 0.6 : 1 },
                    ]}
                  >
                    <FontAwesome6 name="xmark" size={16} color={colors.text} />
                  </Pressable>
                </View>
              ))}
            </View>

            {confirmingClear ? (
              <View style={styles.confirm}>
                <Text style={[styles.body, { color: colors.text }]}>
                  Clear all recent searches on this device?
                </Text>
                <View style={styles.confirmActions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Cancel clearing recent searches"
                    onPress={() => setConfirmingClear(false)}
                    style={({ pressed }) => [
                      styles.secondaryButton,
                      {
                        borderColor: colors.border,
                        opacity: pressed ? 0.6 : 1,
                      },
                    ]}
                  >
                    <Text style={[styles.buttonText, { color: colors.text }]}>
                      Cancel
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Clear all recent searches"
                    onPress={() => {
                      setConfirmingClear(false)
                      clearAll()
                    }}
                    style={({ pressed }) => [
                      styles.dangerButton,
                      {
                        backgroundColor: colors.danger,
                        opacity: pressed ? 0.6 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[styles.buttonText, { color: colors.onAccent }]}
                    >
                      Clear
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear all recent searches"
                accessibilityHint="Asks you to confirm before removing them"
                onPress={() => setConfirmingClear(true)}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  { borderColor: colors.border, opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Text style={[styles.buttonText, { color: colors.text }]}>
                  Clear all
                </Text>
              </Pressable>
            )}
          </>
        )}
      </ScrollView>
    </>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    padding: 24,
    gap: 16,
    ...authContentWidth,
    maxWidth: 720,
  },
  body: {
    fontFamily: fontFamily.body,
    fontSize: 15,
    lineHeight: 22,
  },
  list: {
    gap: 8,
  },
  // Each search is a row with a tap target for running it and a separate remove button.
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 16,
    minHeight: 48,
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowText: {
    flex: 1,
    fontFamily: fontFamily.body,
    fontSize: 16,
  },
  removeButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirm: {
    gap: 12,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: 8,
  },
  secondaryButton: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
  },
  dangerButton: {
    minHeight: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
  },
  buttonText: {
    fontFamily: fontFamily.title,
    fontSize: 16,
  },
})
