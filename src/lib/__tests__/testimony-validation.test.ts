import {
  codePointLength,
  hasTestimonyErrors,
  normalizeTestimonyInput,
  TESTIMONY_BODY_MAX,
  TESTIMONY_TITLE_MAX,
  validateTestimonyInput,
} from '../testimony-validation'
import type { TestimonyInput } from '../testimony-types'

const base: TestimonyInput = {
  title: null,
  body: 'I was given a job after a long search.',
  occurredYear: null,
  occurredMonth: null,
}

describe('normalizeTestimonyInput', () => {
  it('turns a blank title into null and trims the body', () => {
    const result = normalizeTestimonyInput({
      ...base,
      title: '   ',
      body: '  hello  ',
    })

    expect(result.title).toBeNull()
    expect(result.body).toBe('hello')
  })

  it('trims a real title', () => {
    expect(normalizeTestimonyInput({ ...base, title: '  Job  ' }).title).toBe(
      'Job',
    )
  })
})

describe('validateTestimonyInput', () => {
  it('accepts a body with no title and no date', () => {
    expect(hasTestimonyErrors(validateTestimonyInput(base))).toBe(false)
  })

  it('rejects an empty body', () => {
    const errors = validateTestimonyInput({ ...base, body: '' })

    expect(errors.body).toBeDefined()
  })

  it('rejects a body over the limit', () => {
    const errors = validateTestimonyInput({
      ...base,
      body: 'a'.repeat(TESTIMONY_BODY_MAX + 1),
    })

    expect(errors.body).toBeDefined()
  })

  it('accepts a body exactly at the limit', () => {
    expect(
      validateTestimonyInput({ ...base, body: 'a'.repeat(TESTIMONY_BODY_MAX) }),
    ).toEqual({})
  })

  it('counts emoji as one character, like Postgres char_length', () => {
    // 🙏 is one code point but two UTF-16 units.
    const body = '🙏'.repeat(TESTIMONY_BODY_MAX)

    expect(codePointLength(body)).toBe(TESTIMONY_BODY_MAX)
    expect(validateTestimonyInput({ ...base, body })).toEqual({})
  })

  it('rejects a title over the limit', () => {
    const errors = validateTestimonyInput({
      ...base,
      title: 'a'.repeat(TESTIMONY_TITLE_MAX + 1),
    })

    expect(errors.title).toBeDefined()
  })

  it('requires both month and year, or neither', () => {
    expect(
      validateTestimonyInput({
        ...base,
        occurredYear: 2024,
        occurredMonth: null,
      }).occurred,
    ).toBeDefined()
    expect(
      validateTestimonyInput({ ...base, occurredYear: null, occurredMonth: 3 })
        .occurred,
    ).toBeDefined()
  })

  it('accepts a valid month and year', () => {
    expect(
      validateTestimonyInput({ ...base, occurredYear: 2024, occurredMonth: 3 }),
    ).toEqual({})
  })

  it('rejects a month outside 1 to 12', () => {
    expect(
      validateTestimonyInput({ ...base, occurredYear: 2024, occurredMonth: 13 })
        .occurred,
    ).toBeDefined()
    expect(
      validateTestimonyInput({ ...base, occurredYear: 2024, occurredMonth: 0 })
        .occurred,
    ).toBeDefined()
  })

  it('rejects a year outside the database range', () => {
    expect(
      validateTestimonyInput({ ...base, occurredYear: 1899, occurredMonth: 1 })
        .occurred,
    ).toBeDefined()
    expect(
      validateTestimonyInput({ ...base, occurredYear: 2101, occurredMonth: 1 })
        .occurred,
    ).toBeDefined()
  })
})
