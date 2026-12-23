import {
  matchWhenPreset,
  resolveWhenPreset,
  storyLabel,
  suggestTitle,
  WHEN_PRESETS,
} from '../testimony-form-helpers'

// June 15, 2026. Months are 0-based in the Date constructor.
const NOW = new Date(2026, 5, 15)

function presetById(id: string) {
  const preset = WHEN_PRESETS.find(item => item.id === id)

  if (preset === undefined) {
    throw new Error(`Missing preset ${id}`)
  }

  return preset
}

describe('resolveWhenPreset', () => {
  it('resolves this month to the current month and year', () => {
    expect(resolveWhenPreset(presetById('this-month'), NOW)).toEqual({
      month: 6,
      year: 2026,
    })
  })

  it('resolves last month across the year boundary', () => {
    const january = new Date(2026, 0, 10)

    expect(resolveWhenPreset(presetById('last-month'), january)).toEqual({
      month: 12,
      year: 2025,
    })
  })

  it('resolves last year to the same month a year earlier', () => {
    expect(resolveWhenPreset(presetById('last-year'), NOW)).toEqual({
      month: 6,
      year: 2025,
    })
  })

  it('resolves three years ago to the same month three years earlier', () => {
    expect(resolveWhenPreset(presetById('three-years-ago'), NOW)).toEqual({
      month: 6,
      year: 2023,
    })
  })
})

describe('matchWhenPreset', () => {
  it('finds the preset that matches the month and year', () => {
    expect(matchWhenPreset(6, 2025, NOW)).toBe('last-year')
  })

  it('returns null for an exact date that matches no preset', () => {
    expect(matchWhenPreset(2, 2019, NOW)).toBeNull()
  })

  it('returns null when the month or year is not set', () => {
    expect(matchWhenPreset(null, 2026, NOW)).toBeNull()
    expect(matchWhenPreset(6, null, NOW)).toBeNull()
  })
})

describe('suggestTitle', () => {
  it('returns null for an empty or blank story', () => {
    expect(suggestTitle('')).toBeNull()
    expect(suggestTitle('   \n  ')).toBeNull()
  })

  it('uses the first sentence', () => {
    expect(
      suggestTitle('God met me in the hospital. Then everything changed.'),
    ).toBe('God met me in the hospital.')
  })

  it('uses the first non-blank line when there is no sentence end', () => {
    expect(suggestTitle('\n\nMy first day at the new job\nmore text')).toBe(
      'My first day at the new job',
    )
  })

  it('collapses whitespace', () => {
    expect(suggestTitle('  A   quiet   morning  ')).toBe('A quiet morning')
  })

  it('cuts long sentences at a word boundary with an ellipsis', () => {
    const title = suggestTitle(
      'I had been praying for months about a job that never seemed to come together until one phone call',
    )

    expect(title).not.toBeNull()
    expect(title?.endsWith('…')).toBe(true)
    expect(title?.length ?? 0).toBeLessThanOrEqual(49)
    expect(title?.startsWith('I had been praying for months')).toBe(true)
    expect(title).not.toMatch(/ …$/)
  })
})

describe('storyLabel', () => {
  it('says the story is not written yet when empty', () => {
    expect(storyLabel('')).toBe('Your story, not written yet')
    expect(storyLabel('   \n  ')).toBe('Your story, not written yet')
  })

  it('reads a short story in full, with whitespace collapsed', () => {
    expect(storyLabel('I was there.\n\nIt rained.')).toBe(
      'Your story: I was there. It rained.',
    )
  })

  it('cuts a long story and adds an ellipsis', () => {
    const label = storyLabel('a'.repeat(500))

    expect(label.startsWith('Your story: ')).toBe(true)
    expect(label.endsWith('…')).toBe(true)
    expect(label.length).toBeLessThan(200)
  })
})
