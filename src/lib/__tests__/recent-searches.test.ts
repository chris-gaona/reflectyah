import {
  addRecentSearch,
  cleanQuery,
  forgetRecentSearches,
  parseRecentSearches,
  readRecentSearches,
  RECENT_SEARCH_LIMIT,
  removeRecentSearch,
  saveRecentSearches,
  searchKey,
  type RecentSearch,
} from '../recent-searches'

// The real install replaces globalThis.localStorage with the native store, which isn't in Jest.
jest.mock('expo-sqlite/localStorage/install', () => ({}))

function installMemoryStorage() {
  const store = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value)
      },
      removeItem: (key: string) => {
        store.delete(key)
      },
    },
  })
  return store
}

beforeEach(() => {
  installMemoryStorage()
})

describe('cleanQuery and searchKey', () => {
  it('trims and collapses whitespace for storage', () => {
    expect(cleanQuery('  Psalm   23  ')).toBe('Psalm 23')
  })

  it('returns null for blank input', () => {
    expect(cleanQuery('')).toBeNull()
    expect(cleanQuery('   \n\t ')).toBeNull()
  })

  it('treats case and spacing differences as the same search', () => {
    expect(searchKey('Psalm   23')).toBe(searchKey('  psalm 23 '))
  })

  it('keeps at most 300 characters', () => {
    expect(cleanQuery('a'.repeat(400))).toHaveLength(300)
  })
})

describe('addRecentSearch', () => {
  it('puts the newest query first', () => {
    const list = addRecentSearch([], 'Psalm 23', 1)
    const next = addRecentSearch(list, 'Verses about hope', 2)
    expect(next.map(entry => entry.query)).toEqual([
      'Verses about hope',
      'Psalm 23',
    ])
  })

  it('moves a repeated search to the top instead of duplicating it', () => {
    let list = addRecentSearch([], 'Psalm 23', 1)
    list = addRecentSearch(list, 'Verses about hope', 2)
    list = addRecentSearch(list, '  PSALM   23 ', 3)
    expect(list).toEqual([
      { query: 'PSALM 23', searchedAt: 3 },
      { query: 'Verses about hope', searchedAt: 2 },
    ])
  })

  it('caps the list and drops the oldest', () => {
    let list: RecentSearch[] = []
    for (let i = 0; i < RECENT_SEARCH_LIMIT + 5; i++) {
      list = addRecentSearch(list, `query ${i}`, i)
    }
    expect(list).toHaveLength(RECENT_SEARCH_LIMIT)
    expect(list[0].query).toBe(`query ${RECENT_SEARCH_LIMIT + 4}`)
    expect(list.at(-1)?.query).toBe('query 5')
  })

  it('ignores blank queries and returns a copy of the list', () => {
    const list = addRecentSearch([], 'Psalm 23', 1)
    const next = addRecentSearch(list, '   ', 2)
    expect(next).toEqual(list)
    expect(next).not.toBe(list)
  })

  it('does not change the list it was given', () => {
    const list = addRecentSearch([], 'Psalm 23', 1)
    addRecentSearch(list, 'Hope', 2)
    expect(list).toEqual([{ query: 'Psalm 23', searchedAt: 1 }])
  })
})

describe('removeRecentSearch', () => {
  it('removes one query and keeps the others in order', () => {
    let list = addRecentSearch([], 'Psalm 23', 1)
    list = addRecentSearch(list, 'Hope', 2)
    list = addRecentSearch(list, 'Peace', 3)
    expect(removeRecentSearch(list, 'hope').map(entry => entry.query)).toEqual([
      'Peace',
      'Psalm 23',
    ])
  })

  it('does nothing when the query is not in the list', () => {
    const list = addRecentSearch([], 'Psalm 23', 1)
    expect(removeRecentSearch(list, 'Hope')).toEqual(list)
  })
})

describe('parseRecentSearches', () => {
  it('returns an empty list when nothing is saved or the JSON is corrupt', () => {
    expect(parseRecentSearches(null)).toEqual([])
    expect(parseRecentSearches('{not json')).toEqual([])
    expect(parseRecentSearches('{"query":"x"}')).toEqual([])
  })

  it('drops malformed entries and keeps the valid ones', () => {
    const raw = JSON.stringify([
      { query: 'Psalm 23', searchedAt: 1 },
      { query: 42, searchedAt: 2 },
      { query: '   ', searchedAt: 3 },
      null,
      { query: 'Hope', searchedAt: 'yesterday' },
      { query: 'Peace', searchedAt: 4 },
    ])
    expect(parseRecentSearches(raw)).toEqual([
      { query: 'Psalm 23', searchedAt: 1 },
      { query: 'Peace', searchedAt: 4 },
    ])
  })

  it('removes duplicates and applies the cap', () => {
    const many = Array.from({ length: RECENT_SEARCH_LIMIT + 3 }, (_, i) => ({
      query: `query ${i}`,
      searchedAt: i,
    }))
    const raw = JSON.stringify([
      { query: 'Psalm 23', searchedAt: 100 },
      { query: 'psalm   23', searchedAt: 50 },
      ...many,
    ])
    const parsed = parseRecentSearches(raw)
    expect(parsed).toHaveLength(RECENT_SEARCH_LIMIT)
    expect(parsed[0]).toEqual({ query: 'Psalm 23', searchedAt: 100 })
    expect(
      parsed.filter(entry => searchKey(entry.query) === 'psalm 23'),
    ).toHaveLength(1)
  })
})

describe('device storage', () => {
  it('saves and reads one user’s list', () => {
    const list = addRecentSearch([], 'Psalm 23', 1)
    saveRecentSearches('user-a', list)
    expect(readRecentSearches('user-a')).toEqual(list)
  })

  it('keeps each user’s list separate', () => {
    saveRecentSearches('user-a', addRecentSearch([], 'Psalm 23', 1))
    saveRecentSearches('user-b', addRecentSearch([], 'Hope', 2))
    expect(readRecentSearches('user-a').map(entry => entry.query)).toEqual([
      'Psalm 23',
    ])
    expect(readRecentSearches('user-b').map(entry => entry.query)).toEqual([
      'Hope',
    ])
  })

  it('forgets one user’s list without touching another’s', () => {
    saveRecentSearches('user-a', addRecentSearch([], 'Psalm 23', 1))
    saveRecentSearches('user-b', addRecentSearch([], 'Hope', 2))
    forgetRecentSearches('user-a')
    expect(readRecentSearches('user-a')).toEqual([])
    expect(readRecentSearches('user-b')).toHaveLength(1)
  })

  it('reads an empty list when nothing was saved', () => {
    expect(readRecentSearches('nobody')).toEqual([])
  })
})
