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
    expect(suggestionWindow(2)).toEqual(
      SEARCH_SUGGESTIONS.slice(2, 2 + SUGGESTIONS_SHOWN),
    )
  })

  it('wraps past the end of the list', () => {
    const last = SEARCH_SUGGESTIONS.length - 1

    // The window is SUGGESTIONS_SHOWN long, so it starts at the last item and continues from the top.
    expect(suggestionWindow(last)).toEqual(
      [last, 0, 1]
        .slice(0, SUGGESTIONS_SHOWN)
        .map(index => SEARCH_SUGGESTIONS[index]),
    )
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
