import { act, renderHook } from '@testing-library/react-native'

import {
  RESEND_COOLDOWN_SECONDS,
  resendLabel,
  useResendCooldown,
} from '../use-resend-cooldown'

// Advances the fake clock one second at a time. Each tick schedules the next one after React
// re-renders, so the steps must be separate awaited act() calls, as they are in the app.
async function tick(seconds: number) {
  for (let i = 0; i < seconds; i++) {
    await act(async () => {
      jest.advanceTimersByTime(1000)
    })
  }
}

describe('useResendCooldown', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('is ready to resend until start() is called', async () => {
    const { result } = await renderHook(() => useResendCooldown())

    expect(result.current.secondsLeft).toBe(0)
  })

  it('counts down one second at a time and ends at zero', async () => {
    const { result } = await renderHook(() => useResendCooldown())

    await act(async () => {
      result.current.start()
    })
    expect(result.current.secondsLeft).toBe(RESEND_COOLDOWN_SECONDS)

    await tick(1)
    expect(result.current.secondsLeft).toBe(RESEND_COOLDOWN_SECONDS - 1)

    await tick(RESEND_COOLDOWN_SECONDS - 1)
    expect(result.current.secondsLeft).toBe(0)
  })

  it('restarts from the full wait when start() is called again', async () => {
    const { result } = await renderHook(() => useResendCooldown())

    await act(async () => {
      result.current.start()
    })
    await tick(30)
    await act(async () => {
      result.current.start()
    })

    expect(result.current.secondsLeft).toBe(RESEND_COOLDOWN_SECONDS)
  })
})

describe('resendLabel', () => {
  it('shows the countdown while waiting', () => {
    expect(resendLabel(45)).toBe('Send a new code in 45s')
  })

  it('shows the plain label once the wait is over', () => {
    expect(resendLabel(0)).toBe('Send a new code')
  })
})
