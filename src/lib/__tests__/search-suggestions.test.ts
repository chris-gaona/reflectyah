import {
  LAUNCH_SUGGESTION_START,
  SEARCH_SUGGESTIONS,
  SUGGESTIONS_SHOWN,
  suggestionWindow,
} from '../search-suggestions'

describe('suggestionWindow', () => {
  it('returns the requested number of suggestions', () => {
    expect(suggestionWindow(0)).toHaveLength(SUGGESTIONS_SHOWN)
  })

  it('starts at the given suggestion', () => {
    expect(suggestionWindow(2)).toEqual(SEARCH_SUGGESTIONS.slice(2, 5))
  })

  it('wraps past the end of the list', () => {
    const last = SEARCH_SUGGESTIONS.length - 1

    expect(suggestionWindow(last)).toEqual([
      SEARCH_SUGGESTIONS[last],
      SEARCH_SUGGESTIONS[0],
      SEARCH_SUGGESTIONS[1],
    ])
  })

  it('handles negative start indexes', () => {
    expect(suggestionWindow(-1)).toEqual(
      suggestionWindow(SEARCH_SUGGESTIONS.length - 1),
    )
  })

  it('never shows the same suggestion twice in one window', () => {
    for (let start = 0; start < SEARCH_SUGGESTIONS.length; start++) {
      const window = suggestionWindow(start)

      expect(new Set(window).size).toBe(window.length)
    }
  })
})

describe('LAUNCH_SUGGESTION_START', () => {
  it('is a valid index into the suggestion list', () => {
    expect(Number.isInteger(LAUNCH_SUGGESTION_START)).toBe(true)
    expect(LAUNCH_SUGGESTION_START).toBeGreaterThanOrEqual(0)
    expect(LAUNCH_SUGGESTION_START).toBeLessThan(SEARCH_SUGGESTIONS.length)
  })
})
