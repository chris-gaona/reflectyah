import { useSyncExternalStore } from 'react'

import {
  getPinnedPassage,
  subscribeToPinnedPassage,
} from '../lib/pinned-passage'

// The verse pinned on this device, or null. Re-renders when it is pinned or unpinned.
export function usePinnedPassage() {
  return useSyncExternalStore(
    subscribeToPinnedPassage,
    getPinnedPassage,
    getPinnedPassage,
  )
}
