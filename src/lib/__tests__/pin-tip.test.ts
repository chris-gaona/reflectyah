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

// The module keeps its answer in memory after the first read, so each test loads a fresh copy.
function loadPinTip() {
  let module: typeof import('../pin-tip') | undefined
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- must load inside isolateModules for a fresh module instance
    module = require('../pin-tip') as typeof import('../pin-tip')
  })
  if (!module) {
    throw new Error('pin-tip did not load')
  }
  return module
}

describe('pin tip', () => {
  beforeEach(() => {
    installMemoryStorage()
  })

  it('is not done before anything marks it', () => {
    expect(loadPinTip().isPinTipDone()).toBe(false)
  })

  it('stays done after it is marked, across a reload', () => {
    const store = installMemoryStorage()
    loadPinTip().markPinTipDone()

    expect(store.get('pin-tip-done')).toBe('true')
    expect(loadPinTip().isPinTipDone()).toBe(true)
  })

  it('notifies subscribers once when it is marked done', () => {
    const { markPinTipDone, subscribeToPinTip } = loadPinTip()
    const listener = jest.fn()
    const unsubscribe = subscribeToPinTip(listener)

    markPinTipDone()
    markPinTipDone()
    unsubscribe()

    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('treats unreadable storage as not done', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: () => {
          throw new Error('unavailable')
        },
      },
    })

    expect(loadPinTip().isPinTipDone()).toBe(false)
  })
})
