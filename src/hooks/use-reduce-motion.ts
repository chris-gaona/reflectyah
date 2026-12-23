import { useEffect, useState } from 'react'
import { AccessibilityInfo } from 'react-native'

// Reads the system reduce-motion setting and keeps it up to date.
export function useReduceMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(false)

  useEffect(() => {
    let active = true
    AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (active) {
        setReduceMotion(value)
      }
    })
    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      value => {
        setReduceMotion(value)
      },
    )
    return () => {
      active = false
      subscription.remove()
    }
  }, [])

  return reduceMotion
}
