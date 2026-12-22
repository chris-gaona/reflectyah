import type { TestimonyInput } from './testimony-types'

// Title and body limits match the database checks in supabase/migrations/20261222130000_testimonies.sql.
// The happened-year floor is stricter in the app (1970) than in the database (1900), so the database never needs to change for it.
export const TESTIMONY_TITLE_MAX = 200
export const TESTIMONY_BODY_MAX = 10000
export const OCCURRED_YEAR_MIN = 1970
export const OCCURRED_YEAR_MAX = 2100

export type TestimonyFieldErrors = {
  title?: string
  body?: string
  occurred?: string
}

// Counts code points, the same way Postgres char_length does. String.length counts UTF-16 units,
// which gives a different number for emoji.
export function codePointLength(text: string): number {
  return [...text].length
}

// Trims the title and body. A blank title becomes null. The body is stored trimmed.
export function normalizeTestimonyInput(input: TestimonyInput): TestimonyInput {
  const title = input.title?.trim() ?? ''

  return {
    title: title.length > 0 ? title : null,
    body: input.body.trim(),
    occurredYear: input.occurredYear,
    occurredMonth: input.occurredMonth,
  }
}

// Returns an empty object when the input is valid. Call normalizeTestimonyInput first.
export function validateTestimonyInput(
  input: TestimonyInput,
): TestimonyFieldErrors {
  const errors: TestimonyFieldErrors = {}

  if (
    input.title !== null &&
    codePointLength(input.title) > TESTIMONY_TITLE_MAX
  ) {
    errors.title = `Keep the title to ${TESTIMONY_TITLE_MAX} characters or fewer.`
  }

  if (input.body.length === 0) {
    errors.body = 'Write your story before saving.'
  } else if (codePointLength(input.body) > TESTIMONY_BODY_MAX) {
    errors.body = `Keep your story to ${TESTIMONY_BODY_MAX.toLocaleString('en-US')} characters or fewer.`
  }

  const hasYear = input.occurredYear !== null
  const hasMonth = input.occurredMonth !== null

  if (hasYear !== hasMonth) {
    errors.occurred = 'Choose both a month and a year, or leave both empty.'
  } else if (hasYear && hasMonth) {
    const year = input.occurredYear as number
    const month = input.occurredMonth as number
    const yearOk =
      Number.isInteger(year) &&
      year >= OCCURRED_YEAR_MIN &&
      year <= OCCURRED_YEAR_MAX
    const monthOk = Number.isInteger(month) && month >= 1 && month <= 12

    if (!yearOk || !monthOk) {
      errors.occurred = 'Enter a valid month and year.'
    }
  }

  return errors
}

export function hasTestimonyErrors(errors: TestimonyFieldErrors): boolean {
  return Object.keys(errors).length > 0
}
