import {
  mergeRanges,
  selectPassages,
  toPassageId,
  validateReference,
  validateReferences,
} from '../_shared/bible-references'

describe('validateReference', () => {
  it('accepts a verse range within a known book and chapter', () => {
    expect(
      validateReference({ book: 'JHN', chapter: 3, start: 16, end: 19 }),
    ).toEqual({
      range: { book: 'JHN', chapter: 3, start: 16, end: 19 },
    })
  })

  it('treats a missing end as a single verse', () => {
    expect(validateReference({ book: 'JHN', chapter: 3, start: 16 })).toEqual({
      range: { book: 'JHN', chapter: 3, start: 16, end: 16 },
    })
  })

  it('rejects unknown book codes, including full names', () => {
    expect(
      validateReference({ book: 'John', chapter: 3, start: 16 }).reason,
    ).toMatch(/unknown book code/)
  })

  it('rejects chapters beyond the book length', () => {
    expect(
      validateReference({ book: 'JHN', chapter: 22, start: 1 }).reason,
    ).toMatch(/chapter out of range/)
    expect(
      validateReference({ book: 'JHN', chapter: 0, start: 1 }).reason,
    ).toMatch(/chapter out of range/)
  })

  it('rejects non-integer and non-positive verse numbers', () => {
    expect(
      validateReference({ book: 'PSA', chapter: 23, start: 1.5 }).reason,
    ).toMatch(/invalid start/)
    expect(
      validateReference({ book: 'PSA', chapter: 23, start: 0 }).reason,
    ).toMatch(/invalid start/)
  })

  it('rejects an end verse before the start verse', () => {
    expect(
      validateReference({ book: 'PSA', chapter: 23, start: 4, end: 2 }).reason,
    ).toMatch(/invalid end/)
  })

  it('rejects non-object input', () => {
    expect(validateReference('John 3:16').reason).toBe('not an object')
    expect(validateReference(null).reason).toBe('not an object')
  })

  it('does not match inherited object keys as book codes', () => {
    expect(
      validateReference({ book: 'constructor', chapter: 1, start: 1 }).reason,
    ).toMatch(/unknown book code/)
  })
})

describe('validateReference with run-together spoken digits', () => {
  it('splits a chapter that does not exist into a chapter and verse', () => {
    // "Romans 5:1-5" spoken aloud can arrive as chapter 51, verse 5.
    expect(
      validateReference({ book: 'ROM', chapter: 51, start: 5, end: 5 }),
    ).toEqual({
      range: { book: 'ROM', chapter: 5, start: 1, end: 5 },
    })
  })

  it('keeps the model end verse when the split range runs longer', () => {
    expect(
      validateReference({ book: 'ROM', chapter: 51, start: 5, end: 7 }),
    ).toEqual({
      range: { book: 'ROM', chapter: 5, start: 1, end: 7 },
    })
  })

  it('treats a split with no end verse as a single verse', () => {
    expect(validateReference({ book: 'ROM', chapter: 51, start: 5 })).toEqual({
      range: { book: 'ROM', chapter: 5, start: 1, end: 5 },
    })
  })

  it('tries a shorter chapter when the longer split gives verse 0', () => {
    // 160 in Psalms: 16:0 is not a verse, so it falls through to 1:60.
    expect(
      validateReference({ book: 'PSA', chapter: 160, start: 60, end: 62 }),
    ).toEqual({
      range: { book: 'PSA', chapter: 1, start: 60, end: 62 },
    })
  })

  it('still rejects a chapter whose split would give a verse after the range end', () => {
    expect(
      validateReference({ book: 'PSA', chapter: 160, start: 3 }).reason,
    ).toMatch(/chapter out of range/)
  })

  it('still rejects a chapter with no valid split', () => {
    // 22 in John: the split 2:2 would end before it starts, so the chapter stays invalid.
    expect(
      validateReference({ book: 'JHN', chapter: 22, start: 1 }).reason,
    ).toMatch(/chapter out of range/)
    // 1500 in Psalms: no split gives a real chapter, verse, and ordered range.
    expect(
      validateReference({ book: 'PSA', chapter: 1500, start: 5 }).reason,
    ).toMatch(/chapter out of range/)
  })

  it('does not split when the start verse is missing or invalid', () => {
    expect(
      validateReference({ book: 'ROM', chapter: 51, start: 0 }).reason,
    ).toMatch(/chapter out of range/)
  })

  it('leaves a chapter that exists alone', () => {
    expect(validateReference({ book: 'ROM', chapter: 16, start: 25 })).toEqual({
      range: { book: 'ROM', chapter: 16, start: 25, end: 25 },
    })
  })

  it('turns a run-together reference into a passage ID', () => {
    const result = selectPassages([
      { book: 'ROM', chapter: 51, start: 5, end: 5 },
    ])

    expect(result.passageIds).toEqual(['ROM.5.1-ROM.5.5'])
    expect(result.rejected).toEqual([])
  })
})

describe('validateReferences', () => {
  it('keeps valid items and reports bad ones without throwing', () => {
    const result = validateReferences([
      { book: 'PSA', chapter: 23, start: 1, end: 4 },
      { book: 'XXX', chapter: 1, start: 1 },
      { book: 'ROM', chapter: 8, start: 28 },
    ])

    expect(result.valid).toHaveLength(2)
    expect(result.rejected).toHaveLength(1)
    expect(result.rejected[0].reason).toMatch(/unknown book code/)
  })

  it('rejects the whole input when it is not an array', () => {
    const result = validateReferences({ book: 'PSA', chapter: 23, start: 1 })

    expect(result.valid).toEqual([])
    expect(result.rejected[0].reason).toBe('expected an array')
  })
})

describe('mergeRanges', () => {
  it('merges overlapping ranges in the same chapter', () => {
    const merged = mergeRanges([
      { book: 'PSA', chapter: 23, start: 1, end: 4 },
      { book: 'PSA', chapter: 23, start: 3, end: 6 },
    ])

    expect(merged).toEqual([{ book: 'PSA', chapter: 23, start: 1, end: 6 }])
  })

  it('merges adjacent ranges in the same chapter', () => {
    const merged = mergeRanges([
      { book: 'PSA', chapter: 23, start: 1, end: 4 },
      { book: 'PSA', chapter: 23, start: 5, end: 6 },
    ])

    expect(merged).toEqual([{ book: 'PSA', chapter: 23, start: 1, end: 6 }])
  })

  it('keeps ranges separated by a gap', () => {
    const merged = mergeRanges([
      { book: 'PSA', chapter: 23, start: 1, end: 2 },
      { book: 'PSA', chapter: 23, start: 4, end: 6 },
    ])

    expect(merged).toHaveLength(2)
  })

  it('does not merge across chapters', () => {
    const merged = mergeRanges([
      { book: 'PSA', chapter: 23, start: 1, end: 6 },
      { book: 'PSA', chapter: 24, start: 1, end: 2 },
    ])

    expect(merged).toHaveLength(2)
  })

  it('keeps chapter groups in the order the model returned them', () => {
    const merged = mergeRanges([
      { book: 'ROM', chapter: 8, start: 28, end: 28 },
      { book: 'PSA', chapter: 23, start: 1, end: 1 },
      { book: 'ROM', chapter: 8, start: 29, end: 29 },
    ])

    expect(merged.map(r => `${r.book}.${r.chapter}.${r.start}`)).toEqual([
      'ROM.8.28',
      'PSA.23.1',
    ])
    expect(merged[0].end).toBe(29)
  })
})

describe('toPassageId', () => {
  it('formats a range as API.Bible passage IDs', () => {
    expect(toPassageId({ book: 'JHN', chapter: 3, start: 16, end: 19 })).toBe(
      'JHN.3.16-JHN.3.19',
    )
  })

  it('formats a single verse as a one-verse range', () => {
    expect(toPassageId({ book: 'ROM', chapter: 8, start: 28, end: 28 })).toBe(
      'ROM.8.28-ROM.8.28',
    )
  })
})

describe('selectPassages', () => {
  it('returns merged passage IDs and reports rejected items', () => {
    const result = selectPassages([
      { book: 'PSA', chapter: 23, start: 1, end: 4 },
      { book: 'PSA', chapter: 23, start: 3, end: 6 },
      { book: 'NOPE', chapter: 1, start: 1 },
    ])

    expect(result.passageIds).toEqual(['PSA.23.1-PSA.23.6'])
    expect(result.rejected).toHaveLength(1)
    expect(result.overLimit).toEqual([])
  })

  it('caps the number of passages and reports what was dropped', () => {
    const input = [
      { book: 'PSA', chapter: 23, start: 1 },
      { book: 'ROM', chapter: 8, start: 28 },
      { book: 'JHN', chapter: 3, start: 16 },
    ]

    const result = selectPassages(input, 2)

    expect(result.passageIds).toEqual([
      'PSA.23.1-PSA.23.1',
      'ROM.8.28-ROM.8.28',
    ])
    expect(result.overLimit).toEqual([
      { book: 'JHN', chapter: 3, start: 16, end: 16 },
    ])
  })

  it('uses five passages by default', () => {
    const input = ['PSA', 'ROM', 'JHN', 'ACT', 'HEB', 'JAS'].map((book, i) => ({
      book,
      chapter: 1,
      start: i + 1,
    }))

    const result = selectPassages(input)

    expect(result.passageIds).toHaveLength(5)
    expect(result.overLimit).toHaveLength(1)
  })

  it('returns an empty selection for empty input', () => {
    expect(selectPassages([])).toEqual({
      passageIds: [],
      rejected: [],
      overLimit: [],
    })
  })
})
