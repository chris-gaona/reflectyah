import { useEffect, useState } from 'react'
import { AccessibilityInfo } from 'react-native'

// Whether VoiceOver or TalkBack is running. Reads the system value on mount and follows changes.
// Starts as false until the system answers, which is the same as no screen reader.
export function useScreenReaderOn(): boolean {
  const [enabled, setEnabled] = useState(false)

  useEffect(() => {
    let active = true
    AccessibilityInfo.isScreenReaderEnabled()
      .then(value => {
        if (active) {
          setEnabled(value)
        }
      })
      .catch(() => {
        // Assume no screen reader if the check fails.
      })
    const subscription = AccessibilityInfo.addEventListener(
      'screenReaderChanged',
      value => setEnabled(value),
    )

    return () => {
      active = false
      subscription.remove()
    }
  }, [])

  return enabled
}
