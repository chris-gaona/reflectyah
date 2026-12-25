import type { SearchPassage } from '../bible-search'

// The real install replaces globalThis.localStorage with the native store, which isn't in Jest.
// The tests install their own stand-in below.
jest.mock('expo-sqlite/localStorage/install', () => ({}))

// Stands in for the expo-sqlite localStorage shim, which is native-only.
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

const JOHN: SearchPassage = {
  reference: 'John 3:16',
  text: 'For God so loved the world...',
  translation: 'NLT',
  credit: 'Copyright credit',
}

const PSALM: SearchPassage = {
  reference: 'Psalm 23:1',
  text: 'The LORD is my shepherd...',
  translation: 'NLT',
  credit: 'Copyright credit',
}

// The module keeps an in-memory copy, so each test loads a fresh copy of it.
function loadModule() {
  let mod!: typeof import('../pinned-passage')
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- must load inside isolateModules for a fresh module instance
    mod = require('../pinned-passage')
  })
  return mod
}

describe('pinned passage storage', () => {
  let store: Map<string, string>

  beforeEach(() => {
    store = installMemoryStorage()
    // Fake timers keep the midnight expiry timer from running on its own during these tests.
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('starts with nothing pinned', () => {
    const mod = loadModule()
    expect(mod.getPinnedPassage()).toBeNull()
  })

  it('pins a passage and keeps its text, reference, translation, and credit', () => {
    const mod = loadModule()
    mod.pinPassage(JOHN)

    expect(mod.getPinnedPassage()).toEqual(
      expect.objectContaining({
        reference: 'John 3:16',
        text: JOHN.text,
        translation: 'NLT',
        credit: 'Copyright credit',
      }),
    )
  })

  it('records when the passage was pinned', () => {
    const mod = loadModule()
    mod.pinPassage(JOHN)

    const savedAt = mod.getPinnedPassage()?.savedAt ?? ''
    expect(Number.isNaN(Date.parse(savedAt))).toBe(false)
  })

  it('replaces the earlier pin, since only one verse is pinned', () => {
    const mod = loadModule()
    mod.pinPassage(JOHN)
    mod.pinPassage(PSALM)

    expect(mod.getPinnedPassage()?.reference).toBe('Psalm 23:1')
  })

  it('clears the pin on unpin, from memory and from storage', () => {
    const mod = loadModule()
    mod.pinPassage(JOHN)
    mod.unpinPassage()

    expect(mod.getPinnedPassage()).toBeNull()
    expect(store.has('pinned-passage')).toBe(false)
  })

  it('reloads the pin from storage on a later launch', () => {
    loadModule().pinPassage(JOHN)

    const nextLaunch = loadModule()
    expect(nextLaunch.getPinnedPassage()?.reference).toBe('John 3:16')
  })

  it('ignores stored data that is not a pinned passage', () => {
    store.set('pinned-passage', JSON.stringify({ reference: 42 }))

    const mod = loadModule()
    expect(mod.getPinnedPassage()).toBeNull()
  })

  it('ignores stored data that is not valid JSON', () => {
    store.set('pinned-passage', '{not json')

    const mod = loadModule()
    expect(mod.getPinnedPassage()).toBeNull()
  })

  it('keeps the same object between reads when nothing changed', () => {
    const mod = loadModule()
    mod.pinPassage(JOHN)

    expect(mod.getPinnedPassage()).toBe(mod.getPinnedPassage())
  })

  it('tells subscribers when the pin changes, and stops after unsubscribe', () => {
    const mod = loadModule()
    const listener = jest.fn()
    const unsubscribe = mod.subscribeToPinnedPassage(listener)

    mod.pinPassage(JOHN)
    expect(listener).toHaveBeenCalledTimes(1)

    mod.unpinPassage()
    expect(listener).toHaveBeenCalledTimes(2)

    unsubscribe()
    mod.pinPassage(PSALM)
    expect(listener).toHaveBeenCalledTimes(2)
  })
})

describe('isPinnedPassage', () => {
  it('matches the same reference and translation', () => {
    const mod = loadModule()
    const pin = { ...JOHN, savedAt: '2026-01-01T00:00:00.000Z' }

    expect(mod.isPinnedPassage(JOHN, pin)).toBe(true)
  })

  it('does not match a different verse', () => {
    const mod = loadModule()
    const pin = { ...JOHN, savedAt: '2026-01-01T00:00:00.000Z' }

    expect(mod.isPinnedPassage(PSALM, pin)).toBe(false)
  })

  it('does not match the same verse in a different translation', () => {
    const mod = loadModule()
    const pin = { ...JOHN, savedAt: '2026-01-01T00:00:00.000Z' }

    expect(mod.isPinnedPassage({ ...JOHN, translation: 'ESV' }, pin)).toBe(
      false,
    )
  })

  it('is false when nothing is pinned', () => {
    const mod = loadModule()
    expect(mod.isPinnedPassage(JOHN, null)).toBe(false)
  })
})

describe('daily expiry', () => {
  let store: Map<string, string>

  // Local-time dates, so the tests check the device's calendar day rather than UTC.
  const MORNING = new Date(2026, 0, 10, 9, 0)
  const LATE_SAME_DAY = new Date(2026, 0, 10, 23, 30)
  const NEXT_MORNING = new Date(2026, 0, 11, 9, 0)

  beforeEach(() => {
    store = installMemoryStorage()
    jest.useFakeTimers({ now: MORNING })
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('keeps the pin for the rest of the day it was pinned', () => {
    const mod = loadModule()
    mod.pinPassage(JOHN)

    jest.setSystemTime(LATE_SAME_DAY)
    expect(mod.getPinnedPassage()?.reference).toBe('John 3:16')
  })

  it('drops a pin saved on an earlier day on the next read', () => {
    const mod = loadModule()
    mod.pinPassage(JOHN)

    jest.setSystemTime(NEXT_MORNING)
    expect(mod.getPinnedPassage()).toBeNull()
    expect(store.has('pinned-passage')).toBe(false)
  })

  it('drops a stored pin from an earlier day when the app starts', () => {
    loadModule().pinPassage(JOHN)

    jest.setSystemTime(NEXT_MORNING)
    const nextLaunch = loadModule()
    expect(nextLaunch.getPinnedPassage()).toBeNull()
  })

  it('drops a pin whose saved time cannot be read', () => {
    store.set(
      'pinned-passage',
      JSON.stringify({ ...JOHN, savedAt: 'not a date' }),
    )

    const mod = loadModule()
    expect(mod.getPinnedPassage()).toBeNull()
  })

  it('tells subscribers at midnight, without anyone reading the pin', () => {
    const mod = loadModule()
    const listener = jest.fn()
    mod.subscribeToPinnedPassage(listener)
    mod.pinPassage(JOHN)
    listener.mockClear()

    jest.advanceTimersByTime(
      new Date(2026, 0, 11, 0, 0, 5).getTime() - MORNING.getTime(),
    )

    expect(listener).toHaveBeenCalled()
    expect(mod.getPinnedPassage()).toBeNull()
  })

  it('does not drop the pin before midnight', () => {
    const mod = loadModule()
    const listener = jest.fn()
    mod.subscribeToPinnedPassage(listener)
    mod.pinPassage(JOHN)
    listener.mockClear()

    jest.advanceTimersByTime(
      new Date(2026, 0, 10, 23, 59).getTime() - MORNING.getTime(),
    )

    expect(listener).not.toHaveBeenCalled()
    expect(mod.getPinnedPassage()?.reference).toBe('John 3:16')
  })
})
