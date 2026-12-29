import type { SearchErrorCode, SearchResult } from '../../lib/bible-search'
import {
  AI_DISCLAIMER,
  announcementForOutcome,
  messageForSearchError,
} from '../search-results'
import { remainingSearchesMessage } from '../remaining-searches-pill'

// The voice setup sheet is built on @gorhom/bottom-sheet, which needs gesture handler and
// Reanimated to load. These text-only tests don't open the sheet, so it is stubbed out.
jest.mock('../voice-setup-sheet', () => ({
  VoiceSetupSheet: () => null,
}))

// The sign-up sheet is also built on @gorhom/bottom-sheet. Search results import it through the pin button, so it is stubbed too.
jest.mock('../sign-up-sheet', () => ({
  openSignUpSheet: () => undefined,
}))

// Reanimated's native worklets don't start under Jest. This stub covers only what
// the components use, so these text-only tests can load them.
jest.mock('react-native-reanimated', () => {
  // A lazy require is needed here: jest.mock factories are hoisted above imports.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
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

describe('announcementForOutcome', () => {
  const passage = {
    reference: 'John 14:27',
    text: 'Peace I leave with you.',
    translation: 'ESV',
    credit: 'ESV credit',
  }

  function okWith(passages: SearchResult['passages']) {
    return {
      ok: true as const,
      data: { commentary: 'Commentary', passages, dropped: 0 },
    }
  }

  it('uses the singular for one passage', () => {
    expect(announcementForOutcome(okWith([passage]))).toBe(
      'Results ready. 1 passage found.',
    )
  })

  it('uses the plural for several passages', () => {
    expect(announcementForOutcome(okWith([passage, passage]))).toBe(
      'Results ready. 2 passages found.',
    )
  })

  it('says when no passages matched', () => {
    expect(announcementForOutcome(okWith([]))).toBe(
      'Results ready. No passages matched this question.',
    )
  })

  it('announces the same message the error card shows', () => {
    expect(announcementForOutcome({ ok: false, code: 'network' })).toBe(
      messageForSearchError('network'),
    )
  })
})
