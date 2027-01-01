import { useSyncExternalStore } from 'react'

import {
  getPinnedPassage,
  subscribeToPinnedPassage,
} from '../lib/pinned-passage'

// The user's pinned verse, or null. Pass null for anonymous and signed-out users.
// Re-renders when it is pinned or unpinned.
export function usePinnedPassage(userId: string | null) {
  return useSyncExternalStore(
    subscribeToPinnedPassage,
    () => getPinnedPassage(userId),
    () => getPinnedPassage(userId),
  )
}
