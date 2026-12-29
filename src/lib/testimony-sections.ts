import { MONTH_NAMES } from './testimony-format'
import type { Testimony } from './testimony-types'

// The title of the section for testimonies with no happened date.
export const NO_DATE_TITLE = 'No date'

export type TestimonySection = {
  // Stable across reloads, and unique within one list. Used as the section's key.
  key: string
  // "March 2024", "2024" when only the year is known, or "No date".
  title: string
  testimonies: Testimony[]
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

// The key of the happened-date section for a year and month. The jump sheet uses it too, so the two can't drift apart.
export function happenedSectionKey(
  year: number | null,
  month: number | null,
): string {
  if (year === null) {
    return 'undated'
  }

  return month === null ? `${year}` : `${year}-${pad2(month)}`
}

// Groups a list into month and year sections, keeping the order the list already has.
// The input must already be in the order the screen shows, as listTestimonies returns it.
//
// 'happened': sections follow the happened date. A year-only testimony gets a year section after that year's months.
// Testimonies with no year go in one "No date" section at the end, wherever they fall in the input.
// 'created': sections follow the local month the testimony was written. Every testimony has one, so there is no "No date" section.
export function groupTestimoniesIntoSections(
  testimonies: Testimony[],
  sort: 'happened' | 'created',
): TestimonySection[] {
  const sections: TestimonySection[] = []
  const byKey = new Map<string, TestimonySection>()
  const undated: TestimonySection = {
    key: 'undated',
    title: NO_DATE_TITLE,
    testimonies: [],
  }

  function add(key: string, title: string, testimony: Testimony) {
    const existing = byKey.get(key)

    if (existing !== undefined) {
      existing.testimonies.push(testimony)
      return
    }

    const section: TestimonySection = { key, title, testimonies: [testimony] }
    byKey.set(key, section)
    sections.push(section)
  }

  for (const testimony of testimonies) {
    if (sort === 'created') {
      const written = new Date(testimony.createdAt)
      const year = written.getFullYear()
      const month = written.getMonth() + 1

      add(
        `${year}-${pad2(month)}`,
        `${MONTH_NAMES[month - 1]} ${year}`,
        testimony,
      )
      continue
    }

    const { occurredYear: year, occurredMonth: month } = testimony

    if (year === null) {
      undated.testimonies.push(testimony)
    } else if (month === null) {
      add(happenedSectionKey(year, null), `${year}`, testimony)
    } else {
      add(
        happenedSectionKey(year, month),
        `${MONTH_NAMES[month - 1]} ${year}`,
        testimony,
      )
    }
  }

  if (undated.testimonies.length > 0) {
    sections.push(undated)
  }

  return sections
}

export type TestimonyListRow =
  | { kind: 'header'; key: string; sectionKey: string; title: string }
  | { kind: 'testimony'; key: string; testimony: Testimony }
  // The "This month in past years" card. It sits above the first month, so it scrolls with the list.
  | { kind: 'anniversary'; key: string }

export type TestimonyListLayout = {
  rows: TestimonyListRow[]
  // Row indices of the section headers, for FlashList's sticky headers.
  stickyHeaderIndices: number[]
}

// Flattens sections into the rows FlashList renders: an optional leading card, then a header row and one row per testimony
// for each section. The card is a data row so the scrubber, sticky headers and month jumps share one set of indices.
export function buildTestimonyListLayout(
  sections: TestimonySection[],
  { leadingCard = false }: { leadingCard?: boolean } = {},
): TestimonyListLayout {
  const rows: TestimonyListRow[] = []
  const stickyHeaderIndices: number[] = []

  if (leadingCard) {
    rows.push({ kind: 'anniversary', key: 'anniversary' })
  }

  for (const section of sections) {
    stickyHeaderIndices.push(rows.length)
    rows.push({
      kind: 'header',
      key: `header-${section.key}`,
      sectionKey: section.key,
      title: section.title,
    })

    for (const testimony of section.testimonies) {
      rows.push({
        kind: 'testimony',
        key: `testimony-${testimony.id}`,
        testimony,
      })
    }
  }

  return { rows, stickyHeaderIndices }
}

// The index of the nearest header at or above a row. A row before any header (there are none in practice) returns its own index.
// Scrolling to this header keeps the month title pinned at the top, with the row just below it.
export function sectionHeaderIndexFor(
  rows: TestimonyListRow[],
  index: number,
): number {
  for (let current = index; current >= 0; current -= 1) {
    if (rows[current].kind === 'header') {
      return current
    }
  }

  return index
}

// The month each row belongs to, by section index. A header row belongs to the month it starts.
// Rows before the first header (there are none in practice) count as section 0.
export function rowSectionIndices(rows: TestimonyListRow[]): number[] {
  const indices: number[] = []
  let section = -1

  for (const row of rows) {
    if (row.kind === 'header') {
      section += 1
    }

    indices.push(Math.max(section, 0))
  }

  return indices
}

// The section at the top of the screen, given the rows FlashList reports as viewable.
// Returns null when nothing is viewable.
export function topSectionIndex(
  viewableRowIndices: (number | null)[],
  rowSectionIndex: number[],
): number | null {
  let topRow: number | null = null

  for (const index of viewableRowIndices) {
    if (index !== null && (topRow === null || index < topRow)) {
      topRow = index
    }
  }

  return topRow === null ? null : (rowSectionIndex[topRow] ?? 0)
}
