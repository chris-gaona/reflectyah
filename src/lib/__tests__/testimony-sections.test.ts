import {
  buildTestimonyListLayout,
  groupTestimoniesIntoSections,
  happenedSectionKey,
  rowSectionIndices,
  topSectionIndex,
} from '../testimony-sections'
import type { Testimony } from '../testimony-types'

function testimony(
  id: string,
  occurredYear: number | null,
  occurredMonth: number | null,
  createdAt = '2026-01-01T12:00:00.000Z',
): Testimony {
  return {
    id,
    userId: 'user-1',
    title: null,
    body: id,
    occurredYear,
    occurredMonth,
    storage: 'synced',
    createdAt,
    updatedAt: createdAt,
    deletedAt: null,
    dirty: false,
    hasDraft: false,
    syncError: null,
    needsReview: false,
    photo: null,
  }
}

// Returns the ids in each section, in order, so tests can read the grouping at a glance.
function ids(sections: ReturnType<typeof groupTestimoniesIntoSections>) {
  return sections.map(section => ({
    title: section.title,
    ids: section.testimonies.map(item => item.id),
  }))
}

describe('groupTestimoniesIntoSections with the happened sort', () => {
  it('makes one section per happened month, in list order', () => {
    // The repository returns newest happened first.
    const sections = groupTestimoniesIntoSections(
      [
        testimony('a', 2024, 3),
        testimony('b', 2024, 3),
        testimony('c', 2024, 1),
        testimony('d', 2023, 12),
      ],
      'happened',
    )

    expect(ids(sections)).toEqual([
      { title: 'March 2024', ids: ['a', 'b'] },
      { title: 'January 2024', ids: ['c'] },
      { title: 'December 2023', ids: ['d'] },
    ])
  })

  it('keys each section by its year and month', () => {
    const sections = groupTestimoniesIntoSections(
      [testimony('a', 2024, 3), testimony('b', 2024, 12)],
      'happened',
    )

    expect(sections.map(section => section.key)).toEqual(['2024-03', '2024-12'])
  })

  it('gives a year-only testimony a year section after that year’s months', () => {
    const sections = groupTestimoniesIntoSections(
      [
        testimony('a', 2024, 6),
        testimony('b', 2024, null),
        testimony('c', 2023, 2),
      ],
      'happened',
    )

    expect(ids(sections)).toEqual([
      { title: 'June 2024', ids: ['a'] },
      { title: '2024', ids: ['b'] },
      { title: 'February 2023', ids: ['c'] },
    ])
  })

  it('puts undated testimonies in one "No date" section at the end', () => {
    // Undated rows can sit anywhere in the input. They still end up last.
    const sections = groupTestimoniesIntoSections(
      [
        testimony('u1', null, null),
        testimony('a', 2024, 3),
        testimony('u2', null, null),
        testimony('b', 2023, 5),
      ],
      'happened',
    )

    expect(ids(sections)).toEqual([
      { title: 'March 2024', ids: ['a'] },
      { title: 'May 2023', ids: ['b'] },
      { title: 'No date', ids: ['u1', 'u2'] },
    ])
    expect(sections[sections.length - 1]?.key).toBe('undated')
  })

  it('omits the "No date" section when every testimony is dated', () => {
    const sections = groupTestimoniesIntoSections(
      [testimony('a', 2024, 3)],
      'happened',
    )

    expect(sections.map(section => section.title)).toEqual(['March 2024'])
  })

  it('returns no sections for an empty list', () => {
    expect(groupTestimoniesIntoSections([], 'happened')).toEqual([])
  })
})

describe('groupTestimoniesIntoSections with the created sort', () => {
  it('groups by the local month the testimony was written, ignoring happened dates', () => {
    const december = new Date(2026, 11, 20, 12).toISOString()
    const november = new Date(2026, 10, 2, 12).toISOString()

    const sections = groupTestimoniesIntoSections(
      [
        testimony('a', 2019, 4, december),
        testimony('b', null, null, december),
        testimony('c', 2024, 1, november),
      ],
      'created',
    )

    expect(ids(sections)).toEqual([
      { title: 'December 2026', ids: ['a', 'b'] },
      { title: 'November 2026', ids: ['c'] },
    ])
  })

  it('never makes a "No date" section', () => {
    const sections = groupTestimoniesIntoSections(
      [testimony('a', null, null, new Date(2026, 0, 5, 12).toISOString())],
      'created',
    )

    expect(sections.map(section => section.title)).toEqual(['January 2026'])
  })
})

describe('buildTestimonyListLayout', () => {
  it('puts a header row before each section and records the header indices', () => {
    const { rows, stickyHeaderIndices } = buildTestimonyListLayout(
      groupTestimoniesIntoSections(
        [
          testimony('a', 2024, 3),
          testimony('b', 2024, 3),
          testimony('c', 2023, 5),
        ],
        'happened',
      ),
    )

    expect(
      rows.map(row => (row.kind === 'header' ? row.title : row.key)),
    ).toEqual([
      'March 2024',
      'testimony-a',
      'testimony-b',
      'May 2023',
      'testimony-c',
    ])
    expect(stickyHeaderIndices).toEqual([0, 3])
  })

  it('gives every row a unique key', () => {
    const { rows } = buildTestimonyListLayout(
      groupTestimoniesIntoSections(
        [testimony('a', 2024, 3), testimony('b', null, null)],
        'happened',
      ),
    )

    const keys = rows.map(row => row.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('returns no rows and no headers for an empty list', () => {
    expect(buildTestimonyListLayout([])).toEqual({
      rows: [],
      stickyHeaderIndices: [],
    })
  })
})

describe('happenedSectionKey', () => {
  it('matches the keys the happened grouping uses', () => {
    const sections = groupTestimoniesIntoSections(
      [
        testimony('a', 2024, 3),
        testimony('b', 2024, null),
        testimony('c', null, null),
      ],
      'happened',
    )

    expect(sections.map(section => section.key)).toEqual([
      happenedSectionKey(2024, 3),
      happenedSectionKey(2024, null),
      happenedSectionKey(null, null),
    ])
  })
})

describe('rowSectionIndices', () => {
  it('maps each row to the month it belongs to, with a header row counting as its own month', () => {
    const layout = buildTestimonyListLayout(
      groupTestimoniesIntoSections(
        [
          testimony('a', 2024, 3),
          testimony('b', 2024, 3),
          testimony('c', 2023, 1),
        ],
        'happened',
      ),
    )

    // Rows: header(0), a, b, header(1), c
    expect(rowSectionIndices(layout.rows)).toEqual([0, 0, 0, 1, 1])
  })

  it('returns no indices for an empty list', () => {
    expect(rowSectionIndices([])).toEqual([])
  })
})

describe('topSectionIndex', () => {
  const rowSections = [0, 0, 0, 1, 1]

  it('uses the highest-up viewable row, whatever order FlashList reports them in', () => {
    expect(topSectionIndex([4, 3, 2], rowSections)).toBe(0)
    expect(topSectionIndex([4, 3], rowSections)).toBe(1)
  })

  it('ignores null indices', () => {
    expect(topSectionIndex([null, 3, null], rowSections)).toBe(1)
  })

  it('returns null when nothing is viewable', () => {
    expect(topSectionIndex([], rowSections)).toBeNull()
    expect(topSectionIndex([null], rowSections)).toBeNull()
  })
})

describe('buildTestimonyListLayout with a leading card', () => {
  const sections = groupTestimoniesIntoSections(
    [testimony('a', 2024, 3), testimony('b', 2024, 2)],
    'happened',
  )

  it('adds the card as the first row, before the first month header', () => {
    const { rows } = buildTestimonyListLayout(sections, { leadingCard: true })

    expect(rows[0]).toEqual({ kind: 'anniversary', key: 'anniversary' })
    expect(rows[1].kind).toBe('header')
  })

  it('shifts sticky header indices by one, so they still point at the headers', () => {
    const { rows, stickyHeaderIndices } = buildTestimonyListLayout(sections, {
      leadingCard: true,
    })

    expect(stickyHeaderIndices).toEqual([1, 3])
    for (const index of stickyHeaderIndices) {
      expect(rows[index].kind).toBe('header')
    }
  })

  it('keeps the card out of the sticky headers', () => {
    const { stickyHeaderIndices } = buildTestimonyListLayout(sections, {
      leadingCard: true,
    })

    expect(stickyHeaderIndices).not.toContain(0)
  })

  it('leaves the layout unchanged when the card is off', () => {
    expect(buildTestimonyListLayout(sections)).toEqual(
      buildTestimonyListLayout(sections, { leadingCard: false }),
    )
    expect(buildTestimonyListLayout(sections).rows[0].kind).toBe('header')
  })

  it('counts the card as the top section, so the scrubber starts at the first month', () => {
    const { rows } = buildTestimonyListLayout(sections, { leadingCard: true })

    expect(rowSectionIndices(rows)[0]).toBe(0)
    expect(topSectionIndex([0], rowSectionIndices(rows))).toBe(0)
  })
})
