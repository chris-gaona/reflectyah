import { useCallback, useEffect, useRef, useState } from 'react'

import { errorHaptic, lightTap, successHaptic } from '../lib/haptics'

export const TOAST_DURATION_MS = 3000

export type ToastVariant = 'danger' | 'success' | 'neutral'

// Every toast gets a haptic that matches its variant. Failures are not silent.
function playToastHaptic(variant: ToastVariant) {
  if (variant === 'success') {
    successHaptic()
  } else if (variant === 'danger') {
    errorHaptic()
  } else {
    lightTap()
  }
}

// Holds one short message at a time. A new message replaces the current one and restarts the timer.
export function useToast() {
  const [message, setMessage] = useState<string | null>(null)
  const [variant, setVariant] = useState<ToastVariant>('danger')
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const show = useCallback(
    (text: string, nextVariant: ToastVariant = 'danger') => {
      clearTimer()
      playToastHaptic(nextVariant)
      setMessage(text)
      setVariant(nextVariant)
      timerRef.current = setTimeout(() => {
        timerRef.current = null
        setMessage(null)
      }, TOAST_DURATION_MS)
    },
    [clearTimer],
  )

  useEffect(() => {
    return clearTimer
  }, [clearTimer])

  return { message, variant, show }
}
