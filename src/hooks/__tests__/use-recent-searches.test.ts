import { act, renderHook } from '@testing-library/react-native'

import { useRecentSearches } from '../use-recent-searches'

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
  jest.spyOn(Date, 'now').mockReturnValue(1000)
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe('useRecentSearches', () => {
  it('starts empty for a signed-in user with no history', async () => {
    const { result } = await renderHook(() => useRecentSearches('user-a'))
    expect(result.current.searches).toEqual([])
  })

  it('records a search and shows it newest first', async () => {
    const { result } = await renderHook(() => useRecentSearches('user-a'))
    await act(async () => {
      result.current.addSearch('Psalm 23')
    })
    await act(async () => {
      result.current.addSearch('Verses about hope')
    })
    expect(result.current.searches.map(entry => entry.query)).toEqual([
      'Verses about hope',
      'Psalm 23',
    ])
    expect(result.current.searches[0].searchedAt).toBe(1000)
  })

  it('removes one search', async () => {
    const { result } = await renderHook(() => useRecentSearches('user-a'))
    await act(async () => {
      result.current.addSearch('Psalm 23')
    })
    await act(async () => {
      result.current.addSearch('Hope')
    })
    await act(async () => {
      result.current.removeSearch('psalm 23')
    })
    expect(result.current.searches.map(entry => entry.query)).toEqual(['Hope'])
  })

  it('clears all searches', async () => {
    const { result } = await renderHook(() => useRecentSearches('user-a'))
    await act(async () => {
      result.current.addSearch('Psalm 23')
    })
    await act(async () => {
      result.current.addSearch('Hope')
    })
    await act(async () => {
      result.current.clearAll()
    })
    expect(result.current.searches).toEqual([])
  })

  it('keeps history after a remount, since it is saved on the device', async () => {
    const first = await renderHook(() => useRecentSearches('user-a'))
    await act(async () => {
      first.result.current.addSearch('Psalm 23')
    })

    const second = await renderHook(() => useRecentSearches('user-a'))
    expect(second.result.current.searches.map(entry => entry.query)).toEqual([
      'Psalm 23',
    ])
  })

  it('does not read or write anything for an anonymous or signed-out user', async () => {
    const store = installMemoryStorage()
    const { result } = await renderHook(() => useRecentSearches(null))
    await act(async () => {
      result.current.addSearch('Psalm 23')
    })
    await act(async () => {
      result.current.clearAll()
    })
    expect(result.current.searches).toEqual([])
    expect(store.size).toBe(0)
  })

  it('shows only the current user’s searches when the user changes', async () => {
    const { result, rerender } = await renderHook(
      ({ userId }: { userId: string | null }) => useRecentSearches(userId),
      { initialProps: { userId: 'user-a' as string | null } },
    )
    await act(async () => {
      result.current.addSearch('Psalm 23')
    })
    expect(result.current.searches).toHaveLength(1)

    await rerender({ userId: 'user-b' })
    expect(result.current.searches).toEqual([])

    await rerender({ userId: null })
    expect(result.current.searches).toEqual([])
  })
})
