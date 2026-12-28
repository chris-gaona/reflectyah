import 'expo-sqlite/localStorage/install'

// Recent searches for signed-in accounts, kept on this device only. Nothing here syncs to the server.
// Anonymous and signed-out users never get a list: the caller passes null for them.

// How many unique queries are kept. The newest come first.
export const RECENT_SEARCH_LIMIT = 15

// Matches SEARCH_MAX_LENGTH in components/search-field.tsx, so a saved query is never cut short.
const QUERY_MAX_LENGTH = 300

const STORAGE_PREFIX = 'recent-searches:'

export type RecentSearch = {
  // The query as the user typed it (whitespace collapsed), shown and re-run as-is.
  query: string
  // Epoch milliseconds of the most recent search with this query.
  searchedAt: number
}

// Trimmed, single-spaced, and without case, so "Psalm  23" and "psalm 23" count as one search.
export function searchKey(query: string): string {
  return query.trim().replace(/\s+/g, ' ').toLowerCase()
}

// The query to store, or null when there is nothing to search for.
export function cleanQuery(query: string): string | null {
  const collapsed = query
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, QUERY_MAX_LENGTH)
    .trim()
  return collapsed.length > 0 ? collapsed : null
}

// Returns a new list with the query first. A repeat moves to the top instead of adding a second entry.
// The list is capped at RECENT_SEARCH_LIMIT, dropping the oldest.
export function addRecentSearch(
  list: readonly RecentSearch[],
  query: string,
  searchedAt: number,
): RecentSearch[] {
  const cleaned = cleanQuery(query)
  if (cleaned === null) {
    return [...list]
  }
  const key = searchKey(cleaned)
  const rest = list.filter(entry => searchKey(entry.query) !== key)
  return [{ query: cleaned, searchedAt }, ...rest].slice(0, RECENT_SEARCH_LIMIT)
}

// Returns a new list without the query. Matches the same way addRecentSearch does.
export function removeRecentSearch(
  list: readonly RecentSearch[],
  query: string,
): RecentSearch[] {
  const key = searchKey(query)
  return list.filter(entry => searchKey(entry.query) !== key)
}

// Reads the saved JSON. Anything malformed is dropped entry by entry, so one bad item doesn't lose the rest.
export function parseRecentSearches(raw: string | null): RecentSearch[] {
  if (raw === null) {
    return []
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) {
    return []
  }
  const valid: RecentSearch[] = []
  for (const item of parsed) {
    if (
      typeof item === 'object' &&
      item !== null &&
      typeof (item as RecentSearch).query === 'string' &&
      typeof (item as RecentSearch).searchedAt === 'number'
    ) {
      const cleaned = cleanQuery((item as RecentSearch).query)
      if (cleaned !== null) {
        valid.push({
          query: cleaned,
          searchedAt: (item as RecentSearch).searchedAt,
        })
      }
    }
  }
  // Dedupe in case the saved list was written by something else, keeping the first (newest) entry.
  const seen = new Set<string>()
  const unique = valid.filter(entry => {
    const key = searchKey(entry.query)
    if (seen.has(key)) {
      return false
    }
    seen.add(key)
    return true
  })
  return unique.slice(0, RECENT_SEARCH_LIMIT)
}

// Reads this user's saved searches from the device. Returns an empty list when nothing is saved.
export function readRecentSearches(userId: string): RecentSearch[] {
  try {
    return parseRecentSearches(localStorage.getItem(STORAGE_PREFIX + userId))
  } catch {
    return []
  }
}

// Saves this user's list on the device. Saving is best effort.
export function saveRecentSearches(
  userId: string,
  list: readonly RecentSearch[],
) {
  try {
    localStorage.setItem(STORAGE_PREFIX + userId, JSON.stringify(list))
  } catch {
    // The list still shows for this session if the device can't save it.
  }
}

// Call when the user signs out or deletes the account, so their searches aren't left on a shared device.
export function forgetRecentSearches(userId: string) {
  try {
    localStorage.removeItem(STORAGE_PREFIX + userId)
  } catch {
    // Nothing to remove if storage is unavailable.
  }
}
