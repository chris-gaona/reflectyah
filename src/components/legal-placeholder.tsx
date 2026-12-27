import { Platform, ScrollView, StyleSheet, Text } from 'react-native'

import { WebSiteFooter } from './web-site-footer'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

// Stand-in body for pages whose text isn't written yet. Replace it with the real content.
export function LegalPlaceholder() {
  const colors = useThemeColors()

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={[styles.body, { color: colors.textMuted }]}>
        This page is not written yet.
      </Text>
      {Platform.OS === 'web' ? <WebSiteFooter variant="compact" /> : null}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: {
    padding: 20,
  },
  body: {
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 24,
  },
})
