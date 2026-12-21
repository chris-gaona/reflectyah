import { useCallback, useEffect, useState } from 'react'

// Supabase allows one new email code per address every 60 seconds.
export const RESEND_COOLDOWN_SECONDS = 60

// Label for the resend button. The countdown is visible text, so the wait is clear to everyone.
export function resendLabel(secondsLeft: number): string {
  return secondsLeft > 0
    ? `Send a new code in ${secondsLeft}s`
    : 'Send a new code'
}

// Counts down before a new code can be requested. start() restarts it from the full wait.
export function useResendCooldown() {
  const [secondsLeft, setSecondsLeft] = useState(0)

  useEffect(() => {
    if (secondsLeft === 0) {
      return
    }

    const timer = setTimeout(() => setSecondsLeft(seconds => seconds - 1), 1000)
    return () => clearTimeout(timer)
  }, [secondsLeft])

  const start = useCallback(() => setSecondsLeft(RESEND_COOLDOWN_SECONDS), [])

  return { secondsLeft, start }
}
