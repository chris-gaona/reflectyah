import { dismissVoicePrompt, isVoicePromptDismissed } from '../voice-prompt'

// The real install replaces globalThis.localStorage with the native store, which isn't in Jest.
jest.mock('expo-sqlite/localStorage/install', () => ({}))

const STORAGE_KEY = 'voice-prompt-dismissed-languages'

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

describe('voice prompt dismissal', () => {
  beforeEach(() => {
    installMemoryStorage()
  })

  it('is not dismissed before the user says Not now', () => {
    expect(isVoicePromptDismissed('en-US')).toBe(false)
  })

  it('stays dismissed for that language after Not now', () => {
    dismissVoicePrompt('en-US')

    expect(isVoicePromptDismissed('en-US')).toBe(true)
  })

  it('keeps each language separate', () => {
    dismissVoicePrompt('en-US')

    expect(isVoicePromptDismissed('fr-FR')).toBe(false)
  })

  it('does not repeat a language when dismissed twice', () => {
    const store = installMemoryStorage()
    dismissVoicePrompt('en-US')
    dismissVoicePrompt('en-US')

    expect(JSON.parse(store.get(STORAGE_KEY) ?? '[]')).toEqual(['en-US'])
  })

  it('treats unreadable storage as nothing dismissed', () => {
    const store = installMemoryStorage()
    store.set(STORAGE_KEY, '{not json')

    expect(isVoicePromptDismissed('en-US')).toBe(false)
  })

  it('treats storage that is not a list as nothing dismissed', () => {
    const store = installMemoryStorage()
    store.set(STORAGE_KEY, JSON.stringify({ 'en-US': true }))

    expect(isVoicePromptDismissed('en-US')).toBe(false)
  })

  it('does not throw when saving fails', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: () => null,
        setItem: () => {
          throw new Error('storage full')
        },
        removeItem: () => {},
      },
    })

    expect(() => dismissVoicePrompt('en-US')).not.toThrow()
  })
})
