import type { SearchErrorCode } from '../../lib/bible-search'
import { AI_DISCLAIMER, messageForSearchError } from '../search-results'
import { remainingSearchesMessage } from '../remaining-searches-pill'

// Reanimated's native worklets don't start under Jest. This stub covers only what
// the components use, so these text-only tests can load them.
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native')
  const fade = {
    duration: () => fade,
    delay: () => fade,
  }
  return {
    __esModule: true,
    default: { View },
    FadeIn: fade,
    useReducedMotion: () => false,
  }
})

describe('remainingSearchesMessage', () => {
  it('is hidden while plenty of searches are left', () => {
    expect(remainingSearchesMessage(4)).toBeNull()
    expect(remainingSearchesMessage(19)).toBeNull()
  })

  it('shows at any count when showAll is set, for the start screen', () => {
    expect(remainingSearchesMessage(5, true)).toBe('5 searches left today.')
    expect(remainingSearchesMessage(0, true)).toBe('No searches left today.')
  })

  it('is hidden when the count is unknown', () => {
    expect(remainingSearchesMessage(undefined)).toBeNull()
  })

  it('shows the count once it is low', () => {
    expect(remainingSearchesMessage(3)).toBe('3 searches left today.')
    expect(remainingSearchesMessage(1)).toBe('1 search left today.')
    expect(remainingSearchesMessage(0)).toBe('No searches left today.')
  })
})

describe('AI_DISCLAIMER', () => {
  it('says the commentary is AI and can be wrong', () => {
    expect(AI_DISCLAIMER).toMatch(/AI/)
    expect(AI_DISCLAIMER).toMatch(/mistakes/)
  })
})

describe('messageForSearchError', () => {
  it('gives a non-empty message for every error code', () => {
    const codes: SearchErrorCode[] = [
      'quota_exceeded',
      'model_unavailable',
      'invalid_question',
      'unauthorized',
      'network',
      'unknown',
    ]

    for (const code of codes) {
      expect(messageForSearchError(code).length).toBeGreaterThan(0)
    }
  })

  it('tells the user when the quota resets', () => {
    expect(messageForSearchError('quota_exceeded')).toBe(
      "You've reached today's search limit. It resets tomorrow.",
    )
  })
})
