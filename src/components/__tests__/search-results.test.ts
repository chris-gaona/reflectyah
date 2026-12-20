import type { SearchErrorCode } from '../../lib/bible-search'
import { AI_DISCLAIMER, messageForSearchError } from '../search-results'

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
