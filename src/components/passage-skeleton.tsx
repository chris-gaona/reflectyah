import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'

import { useThemeColors } from '../theme/use-theme-colors'
import { BODY, Lines, useSkeletonPulse } from './skeleton-lines'

// Placeholder for a reading day's passage text while it loads. The heading, day label and
// mark control are already real, so only the body text is drawn as bars. Pulses unless reduce-motion is on.
export function PassageSkeleton() {
  const colors = useThemeColors()
  const pulseStyle = useSkeletonPulse()

  return (
    // Grouped as one element, so a screen reader hears the loading state once, not every bar.
    <View
      accessible
      accessibilityLabel="Loading today's passage"
      accessibilityLiveRegion="polite"
      style={styles.container}
    >
      <Animated.View style={pulseStyle}>
        <Lines
          widths={['100%', '100%', '95%', '100%', '60%']}
          metrics={BODY}
          color={colors.border}
        />
      </Animated.View>
      <Animated.View style={pulseStyle}>
        <Lines
          widths={['100%', '100%', '85%', '100%', '100%', '40%']}
          metrics={BODY}
          color={colors.border}
        />
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: 16,
    marginVertical: 16,
  },
})
