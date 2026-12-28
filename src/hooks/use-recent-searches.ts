import { useState } from 'react'

import {
  addRecentSearch,
  readRecentSearches,
  removeRecentSearch,
  saveRecentSearches,
  type RecentSearch,
} from '../lib/recent-searches'

const NO_SEARCHES: RecentSearch[] = []

export type RecentSearchesState = {
  // Newest first. Empty for anonymous, signed-out, or no-user states.
  searches: readonly RecentSearch[]
  // Records a submitted query. Blank queries are ignored.
  addSearch: (query: string) => void
  removeSearch: (query: string) => void
  clearAll: () => void
}

// The signed-in user's recent searches, saved on this device. Pass null for anonymous or signed-out users,
// so nothing is read or written for them.
export function useRecentSearches(userId: string | null): RecentSearchesState {
  // Bumped after each write so the component re-renders with the saved list.
  const [, setRevision] = useState(0)

  // Read on every render. The list is small and local, and this keeps it correct when the user changes.
  const searches = userId == null ? NO_SEARCHES : readRecentSearches(userId)

  function commit(next: RecentSearch[]) {
    if (userId == null) {
      return
    }
    saveRecentSearches(userId, next)
    setRevision(value => value + 1)
  }

  function addSearch(query: string) {
    if (userId == null) {
      return
    }
    commit(addRecentSearch(readRecentSearches(userId), query, Date.now()))
  }

  function removeSearch(query: string) {
    if (userId == null) {
      return
    }
    commit(removeRecentSearch(readRecentSearches(userId), query))
  }

  function clearAll() {
    commit([])
  }

  return { searches, addSearch, removeSearch, clearAll }
}
