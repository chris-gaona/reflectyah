import type { SearchResult } from '../bible-search'
import { AI_DISCLAIMER, formatAnswer } from '../answer-share'

const result: SearchResult = {
  commentary: '  Peace comes from trust.  ',
  passages: [
    {
      reference: 'John 14:27',
      text: 'Peace I leave with you.',
      translation: 'ESV',
      credit: 'ESV credit',
    },
    {
      reference: 'Psalm 23:1',
      text: 'The Lord is my shepherd.',
      translation: 'ESV',
      credit: 'ESV credit',
    },
  ],
  dropped: 0,
}

describe('formatAnswer', () => {
  it('starts with the question and then the trimmed commentary', () => {
    const text = formatAnswer('Verses about peace', result)

    expect(
      text.startsWith(
        'Question: Verses about peace\n\nPeace comes from trust.\n\n',
      ),
    ).toBe(true)
  })

  it('lists each passage with its reference and translation', () => {
    const text = formatAnswer('Verses about peace', result)

    expect(text).toContain(
      'Passages\n\nJohn 14:27 (ESV)\nPeace I leave with you.\n\nPsalm 23:1 (ESV)\nThe Lord is my shepherd.',
    )
  })

  it('includes the AI disclaimer and shows each distinct credit once', () => {
    const text = formatAnswer('Verses about peace', result)

    expect(text).toContain(AI_DISCLAIMER)
    expect(text.split('ESV credit').length - 1).toBe(1)
  })

  it('leaves out the passages heading when there are no passages', () => {
    const text = formatAnswer('Who was Ruth?', { ...result, passages: [] })

    expect(text).not.toContain('Passages')
    expect(text).toContain(AI_DISCLAIMER)
  })

  it('skips empty credits', () => {
    const text = formatAnswer('Psalm 23', {
      ...result,
      passages: [{ ...result.passages[0], credit: '' }],
    })

    expect(text.endsWith(AI_DISCLAIMER)).toBe(true)
  })
})
