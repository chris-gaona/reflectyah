import {
  HIGHLIGHT_END,
  HIGHLIGHT_START,
  parseHighlight,
} from '../testimony-highlight'

describe('parseHighlight', () => {
  it('returns null when there is no snippet or no match', () => {
    expect(parseHighlight(null)).toBeNull()
    expect(parseHighlight(undefined)).toBeNull()
    expect(parseHighlight('Plain text with no match.')).toBeNull()
  })

  it('splits a snippet into plain and matched parts', () => {
    const snippet = `Answered ${HIGHLIGHT_START}prayer${HIGHLIGHT_END} today`

    expect(parseHighlight(snippet)).toEqual([
      { text: 'Answered ', match: false },
      { text: 'prayer', match: true },
      { text: ' today', match: false },
    ])
  })

  it('handles a match at the start and at the end, and several matches', () => {
    const snippet = `${HIGHLIGHT_START}Pray${HIGHLIGHT_END}ing and ${HIGHLIGHT_START}prayer${HIGHLIGHT_END}`

    expect(parseHighlight(snippet)).toEqual([
      { text: 'Pray', match: true },
      { text: 'ing and ', match: false },
      { text: 'prayer', match: true },
    ])
  })

  it('keeps an ellipsis from the snippet as plain text', () => {
    const snippet = `…${HIGHLIGHT_START}prayer${HIGHLIGHT_END}…`

    expect(parseHighlight(snippet)).toEqual([
      { text: '…', match: false },
      { text: 'prayer', match: true },
      { text: '…', match: false },
    ])
  })
})
