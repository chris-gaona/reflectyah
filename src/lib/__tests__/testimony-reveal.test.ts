import {
  takeNewTestimonySaved,
  markNewTestimonySaved,
} from '../testimony-saved-signal'
import {
  buildTestimonyListLayout,
  groupTestimoniesIntoSections,
  sectionHeaderIndexFor,
} from '../testimony-sections'
import type { Testimony } from '../testimony-types'

function testimony(
  id: string,
  occurredYear: number | null,
  occurredMonth: number | null,
): Testimony {
  return {
    id,
    userId: 'user-1',
    title: null,
    body: id,
    occurredYear,
    occurredMonth,
    storage: 'synced',
    createdAt: '2026-01-01T12:00:00.000Z',
    updatedAt: '2026-01-01T12:00:00.000Z',
    deletedAt: null,
    dirty: false,
    hasDraft: false,
    syncError: null,
    needsReview: false,
    photo: null,
  }
}

describe('takeNewTestimonySaved', () => {
  it('returns the marked id once, then null', () => {
    markNewTestimonySaved('abc')

    expect(takeNewTestimonySaved()).toBe('abc')
    expect(takeNewTestimonySaved()).toBeNull()
  })

  it('returns null when nothing was marked', () => {
    expect(takeNewTestimonySaved()).toBeNull()
  })

  it('keeps only the latest marked id', () => {
    markNewTestimonySaved('first')
    markNewTestimonySaved('second')

    expect(takeNewTestimonySaved()).toBe('second')
  })
})

describe('sectionHeaderIndexFor', () => {
  const { rows } = buildTestimonyListLayout(
    groupTestimoniesIntoSections(
      [
        testimony('a', 2026, 3),
        testimony('b', 2026, 3),
        testimony('c', 2025, null),
      ],
      'happened',
    ),
  )

  // Row index of a testimony, and the index of the header that precedes it in the rows.
  function indexOf(id: string): number {
    return rows.findIndex(
      row => row.kind === 'testimony' && row.testimony.id === id,
    )
  }

  it('returns the header above a row in the same section', () => {
    const b = indexOf('b')
    const header = sectionHeaderIndexFor(rows, b)

    expect(rows[header].kind).toBe('header')
    expect(header).toBeLessThan(indexOf('a'))
  })

  it('returns the header itself when given a header index', () => {
    const header = sectionHeaderIndexFor(rows, 0)

    expect(header).toBe(0)
  })

  it('returns the header of the section a later row belongs to', () => {
    const c = indexOf('c')
    const header = sectionHeaderIndexFor(rows, c)

    expect(rows[header].kind).toBe('header')
    expect(header).toBeLessThan(c)
    expect(header).toBeGreaterThan(indexOf('b'))
  })
})
