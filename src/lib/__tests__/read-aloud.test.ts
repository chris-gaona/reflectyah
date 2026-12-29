import type { SearchResult } from '../bible-search'
import {
  buildSearchSegments,
  buildSpeechUtterances,
  hasEnhancedUsEnglishVoice,
  pickSpeechVoice,
  spokenReference,
  splitForSpeech,
} from '../read-aloud'

const result: SearchResult = {
  commentary: '  Peace comes from trust. ',
  passages: [
    {
      reference: 'John 14:27',
      text: 'Peace I leave with you.',
      translation: 'ESV',
      credit: 'Credit',
    },
    {
      reference: 'Psalm 23:1',
      text: 'The Lord is my shepherd.',
      translation: 'ESV',
      credit: 'Credit',
    },
  ],
  dropped: 0,
}

describe('buildSearchSegments', () => {
  it('reads the commentary first, then each passage with its reference', () => {
    expect(buildSearchSegments(result)).toEqual([
      {
        text: 'Peace comes from trust.',
        statusLabel: 'Reading commentary',
      },
      {
        text: 'John 14, verse 27. Peace I leave with you.',
        statusLabel: 'Reading passage 1 of 2',
      },
      {
        text: 'Psalm 23, verse 1. The Lord is my shepherd.',
        statusLabel: 'Reading passage 2 of 2',
      },
    ])
  })

  it('skips empty commentary', () => {
    const segments = buildSearchSegments({ ...result, commentary: '   ' })
    expect(segments.map(segment => segment.statusLabel)).toEqual([
      'Reading passage 1 of 2',
      'Reading passage 2 of 2',
    ])
  })

  it('reads references in the commentary as spoken words too', () => {
    const segments = buildSearchSegments({
      ...result,
      commentary: 'See John 3:16 and Romans 8:28-30.',
    })
    expect(segments[0].text).toBe(
      'See John 3, verse 16 and Romans 8, verses 28 to 30.',
    )
  })

  it('returns nothing when there is no commentary and no passages', () => {
    expect(
      buildSearchSegments({ ...result, commentary: '', passages: [] }),
    ).toEqual([])
  })
})

describe('spokenReference', () => {
  it('reads a single verse as chapter and verse', () => {
    expect(spokenReference('John 14:27')).toBe('John 14, verse 27')
  })

  it('reads a verse range', () => {
    expect(spokenReference('1 Corinthians 13:4-7')).toBe(
      'First Corinthians 13, verses 4 to 7',
    )
    expect(spokenReference('Genesis 1:1–3')).toBe('Genesis 1, verses 1 to 3')
  })

  it('reads a numbered book as its ordinal', () => {
    expect(spokenReference('1 Corinthians 13')).toBe('First Corinthians 13')
    expect(spokenReference('2 Timothy 3:16')).toBe('Second Timothy 3, verse 16')
    expect(spokenReference('3 John 1:4')).toBe('Third John 1, verse 4')
    expect(spokenReference('1 Samuel 17:45')).toBe('First Samuel 17, verse 45')
  })

  it('leaves numbers that are not a numbered book alone', () => {
    expect(spokenReference('Chapter 2 of John 3:16')).toBe(
      'Chapter 2 of John 3, verse 16',
    )
    expect(spokenReference('11 John')).toBe('11 John')
  })

  it('reads a range across two chapters', () => {
    expect(spokenReference('Luke 14:27-15:2')).toBe(
      'Luke 14, verses 27 to 15, verse 2',
    )
  })

  it('leaves a chapter-only reference alone', () => {
    expect(spokenReference('Psalm 23')).toBe('Psalm 23')
  })
})

describe('splitForSpeech', () => {
  it('keeps short text as one piece', () => {
    expect(splitForSpeech('One sentence. Two sentences.', 100)).toEqual([
      'One sentence. Two sentences.',
    ])
  })

  it('packs whole sentences up to the limit', () => {
    expect(splitForSpeech('Aaaa. Bbbb. Cccc.', 12)).toEqual([
      'Aaaa. Bbbb.',
      'Cccc.',
    ])
  })

  it('never returns a piece longer than the limit', () => {
    const long = Array.from({ length: 200 }, (_, i) => `word${i}`).join(' ')
    const pieces = splitForSpeech(long, 80)
    expect(pieces.length).toBeGreaterThan(1)
    pieces.forEach(piece => expect(piece.length).toBeLessThanOrEqual(80))
    expect(pieces.join(' ')).toBe(long)
  })

  it('splits one very long sentence at spaces', () => {
    const pieces = splitForSpeech('alpha beta gamma delta epsilon', 12)
    expect(pieces).toEqual(['alpha beta', 'gamma delta', 'epsilon'])
  })

  it('returns nothing for blank text', () => {
    expect(splitForSpeech('   ', 100)).toEqual([])
  })
})

describe('buildSpeechUtterances', () => {
  it('keeps each utterance tied to its segment, in order', () => {
    const segments = buildSearchSegments(result)
    const utterances = buildSpeechUtterances(segments, 1000)
    expect(utterances.map(utterance => utterance.segmentIndex)).toEqual([
      0, 1, 2,
    ])
  })

  it('splits a long segment into several utterances with the same segment index', () => {
    const utterances = buildSpeechUtterances(
      [{ text: 'Aaaa. Bbbb. Cccc.', statusLabel: 'Reading story' }],
      12,
    )
    expect(utterances).toEqual([
      { text: 'Aaaa. Bbbb.', segmentIndex: 0 },
      { text: 'Cccc.', segmentIndex: 0 },
    ])
  })

  it('does not speak double quotation marks, including ones after a sentence end', () => {
    const utterances = buildSpeechUtterances(
      [
        {
          text: 'He said "Peace be with you." Then he left. She wrote “trust.”',
          statusLabel: 'Reading story',
        },
      ],
      1000,
    )
    expect(utterances).toEqual([
      {
        text: 'He said Peace be with you. Then he left. She wrote trust.',
        segmentIndex: 0,
      },
    ])
  })

  it('keeps apostrophes and single quotes', () => {
    const utterances = buildSpeechUtterances(
      [{ text: "Don't stop. 'Hold on.'", statusLabel: 'Reading story' }],
      1000,
    )
    expect(utterances).toEqual([
      { text: "Don't stop. 'Hold on.'", segmentIndex: 0 },
    ])
  })
})

describe('hasEnhancedUsEnglishVoice', () => {
  const voice = (
    identifier: string,
    language: string,
    quality = 'Default',
  ) => ({
    identifier,
    language,
    quality,
  })

  it('is true for an Enhanced US English voice', () => {
    expect(
      hasEnhancedUsEnglishVoice([
        voice('us-default', 'en-US'),
        voice('us-enh', 'en-US', 'Enhanced'),
      ]),
    ).toBe(true)
  })

  it('accepts the underscore language format Android can return', () => {
    expect(
      hasEnhancedUsEnglishVoice([voice('us-enh', 'en_US', 'Enhanced')]),
    ).toBe(true)
  })

  it('is false when only default US English voices are installed', () => {
    expect(hasEnhancedUsEnglishVoice([voice('us', 'en-US')])).toBe(false)
  })

  it('is false when only a non-US Enhanced English voice is installed', () => {
    expect(
      hasEnhancedUsEnglishVoice([voice('gb-enh', 'en-GB', 'Enhanced')]),
    ).toBe(false)
  })

  it('is false when there are no voices', () => {
    expect(hasEnhancedUsEnglishVoice([])).toBe(false)
  })
})

describe('pickSpeechVoice', () => {
  const voice = (identifier: string, quality = 'Default') => ({
    identifier,
    language: 'en-US',
    quality,
  })
  const premium = voice('com.apple.voice.premium.en-US.Ava')

  it('prefers Premium over Enhanced', () => {
    expect(pickSpeechVoice([voice('enh', 'Enhanced'), premium])).toBe(
      premium.identifier,
    )
  })

  it('picks an Enhanced voice over a basic one', () => {
    expect(pickSpeechVoice([voice('basic'), voice('enh', 'Enhanced')])).toBe(
      'enh',
    )
  })

  it('leaves the choice to the system when there is only a basic voice', () => {
    expect(pickSpeechVoice([voice('basic')])).toBeUndefined()
    expect(pickSpeechVoice([])).toBeUndefined()
  })

  it('counts a Premium voice as a good voice', () => {
    expect(hasEnhancedUsEnglishVoice([premium])).toBe(true)
  })
})
