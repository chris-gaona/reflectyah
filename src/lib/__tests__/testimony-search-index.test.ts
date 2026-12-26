import type { DatabaseSync } from 'node:sqlite'

import { migrateTestimonyDatabase } from '../testimony-schema'
import { createTestDb } from '../../test-utils/testimony-test-db'
import type { TestimonyDb } from '../testimony-types'

// Migration 10: the FTS search index, its triggers, and the occurred-date sort index.

const SEARCH_MIGRATION_VERSION = 10

type Row = {
  id: string
  title: string | null
  body: string
  occurredYear?: number | null
  occurredMonth?: number | null
  createdAt?: string
  deletedAt?: string | null
}

function insertRow(raw: DatabaseSync, row: Row) {
  raw
    .prepare(
      `INSERT INTO testimonies
         (id, user_id, title, body, occurred_year, occurred_month, storage, created_at, updated_at, deleted_at)
       VALUES (?, 'user-1', ?, ?, ?, ?, 'device_only', ?, ?, ?)`,
    )
    .run(
      row.id,
      row.title,
      row.body,
      row.occurredYear ?? null,
      row.occurredMonth ?? null,
      row.createdAt ?? '2026-12-01T10:00:00.000Z',
      '2026-12-01T10:00:00.000Z',
      row.deletedAt ?? null,
    )
}

function searchIds(raw: DatabaseSync, query: string) {
  return (
    raw
      .prepare(
        'SELECT id FROM testimonies_fts WHERE testimonies_fts MATCH ? ORDER BY id',
      )
      .all(query) as { id: string }[]
  ).map(row => row.id)
}

describe('testimony search index (migration 10)', () => {
  let db: TestimonyDb
  let raw: DatabaseSync

  beforeEach(async () => {
    const created = createTestDb()
    db = created.db
    raw = created.raw
    await migrateTestimonyDatabase(db)
  })

  afterEach(() => {
    raw.close()
  })

  it('creates the search table, the triggers, and the occurred-date index', () => {
    const objects = raw
      .prepare(
        "SELECT name FROM sqlite_master WHERE type IN ('table', 'trigger', 'index')",
      )
      .all() as { name: string }[]
    const names = objects.map(object => object.name)

    expect(names).toEqual(
      expect.arrayContaining([
        'testimonies_fts',
        'testimonies_fts_insert',
        'testimonies_fts_update',
        'testimonies_fts_delete',
        'testimonies_occurred_idx',
      ]),
    )
  })

  it('indexes testimonies that already existed before the upgrade', async () => {
    // Build a version 9 database, add rows, then run the upgrade.
    raw.close()
    const older = createTestDb()
    raw = older.raw
    db = older.db
    await migrateTestimonyDatabase(db, { upTo: SEARCH_MIGRATION_VERSION - 1 })
    insertRow(raw, {
      id: 'a',
      title: 'Answered prayer',
      body: 'We prayed all night.',
    })
    insertRow(raw, {
      id: 'b',
      title: null,
      body: 'Job loss, then work.',
      deletedAt: '2026-12-02T00:00:00.000Z',
    })

    await migrateTestimonyDatabase(db)

    // Soft-deleted rows are indexed too. Search queries filter them out.
    expect(searchIds(raw, 'prayer')).toEqual(['a'])
    expect(searchIds(raw, 'work')).toEqual(['b'])
  })

  it('matches typed prefixes of each word, and a longer prefix never adds results', () => {
    insertRow(raw, {
      id: 'a',
      title: 'Answered prayer',
      body: 'We prayed all night.',
    })
    insertRow(raw, { id: 'b', title: null, body: 'Prayer changed things.' })
    insertRow(raw, { id: 'c', title: null, body: 'The prayers were answered.' })

    expect(searchIds(raw, '"pray"*')).toEqual(['a', 'b', 'c'])
    expect(searchIds(raw, '"prayer"*')).toEqual(['a', 'b', 'c'])
    expect(searchIds(raw, '"prayers"*')).toEqual(['c'])
  })

  it('folds diacritics, so "cafe" finds "café"', () => {
    insertRow(raw, { id: 'a', title: null, body: 'We met at the café.' })

    expect(searchIds(raw, 'cafe')).toEqual(['a'])
  })

  it('keeps the index in sync on insert, edit, and delete', () => {
    insertRow(raw, { id: 'a', title: 'Old title', body: 'Kitchen table talk.' })
    expect(searchIds(raw, 'kitchen')).toEqual(['a'])

    raw
      .prepare('UPDATE testimonies SET body = ? WHERE id = ?')
      .run('Garden talk.', 'a')
    expect(searchIds(raw, 'kitchen')).toEqual([])
    expect(searchIds(raw, 'garden')).toEqual(['a'])

    raw.prepare('DELETE FROM testimonies WHERE id = ?').run('a')
    expect(searchIds(raw, 'garden')).toEqual([])
  })

  it('keeps the entry when only sync or delete columns change', () => {
    insertRow(raw, { id: 'a', title: null, body: 'Quiet morning.' })

    raw
      .prepare('UPDATE testimonies SET dirty = 0, deleted_at = ? WHERE id = ?')
      .run('2026-12-03T00:00:00.000Z', 'a')

    // Still indexed, because the deleted row is kept for sync. Queries hide it by checking deleted_at.
    expect(searchIds(raw, 'quiet')).toEqual(['a'])
  })

  it('sorts by happened date, newest first, with undated rows last', () => {
    insertRow(raw, {
      id: 'undated-new',
      title: null,
      body: 'x',
      createdAt: '2026-12-10T00:00:00.000Z',
    })
    insertRow(raw, {
      id: 'march-2024',
      title: null,
      body: 'x',
      occurredYear: 2024,
      occurredMonth: 3,
    })
    insertRow(raw, {
      id: 'dec-2025',
      title: null,
      body: 'x',
      occurredYear: 2025,
      occurredMonth: 12,
    })
    insertRow(raw, {
      id: 'undated-old',
      title: null,
      body: 'x',
      createdAt: '2026-12-01T00:00:00.000Z',
    })

    const order = (
      raw
        .prepare(
          `SELECT id FROM testimonies
            WHERE user_id = 'user-1'
            ORDER BY occurred_year DESC, occurred_month DESC, created_at DESC`,
        )
        .all() as { id: string }[]
    ).map(row => row.id)

    expect(order).toEqual([
      'dec-2025',
      'march-2024',
      'undated-new',
      'undated-old',
    ])
  })
})
