import { useSyncExternalStore } from 'react'

import { isPinTipDone, subscribeToPinTip } from '../lib/pin-tip'

// Whether the pinned-verse tip is finished on this device. Re-renders when it is marked done.
export function usePinTipDone(): boolean {
  return useSyncExternalStore(subscribeToPinTip, isPinTipDone, isPinTipDone)
}
