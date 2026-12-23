import { DatabaseSync } from 'node:sqlite'

import {
  deleteUnreferencedPhotoFiles,
  localPhotoUrisFor,
} from '../testimony-local-files'
import { migrateTestimonyDatabase } from '../testimony-schema'
import type { SqlParam, TestimonyDb } from '../testimony-types'

// Device files: the test records which ones exist and which ones were deleted.
const mockFiles = new Set<string>()
const mockDeleted: string[] = []

jest.mock('expo-file-system', () => ({
  File: class {
    uri: string

    constructor(uri: string) {
      this.uri = uri
    }

    get exists(): boolean {
      return mockFiles.has(this.uri)
    }

    delete(): void {
      mockFiles.delete(this.uri)
      mockDeleted.push(this.uri)
    }
  },
}))

// Real SQL on in-memory SQLite, wrapped in the async interface the app uses.
function createTestDb(): { db: TestimonyDb; raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:')

  const db: TestimonyDb = {
    async execAsync(sql) {
      raw.exec(sql)
    },
    async runAsync(sql, params: SqlParam[] = []) {
      const result = raw.prepare(sql).run(...params)
      return { changes: Number(result.changes) }
    },
    async getAllAsync<T>(sql: string, params: SqlParam[] = []) {
      return raw.prepare(sql).all(...params) as T[]
    },
    async getFirstAsync<T>(sql: string, params: SqlParam[] = []) {
      const row = raw.prepare(sql).get(...params)
      return (row ?? null) as T | null
    },
    async withExclusiveTransactionAsync(task) {
      raw.exec('BEGIN')

      try {
        await task(db)
        raw.exec('COMMIT')
      } catch (error) {
        raw.exec('ROLLBACK')
        throw error
      }
    },
  }

  return { db, raw }
}

function addPhotoRow(raw: DatabaseSync, id: string, localUri: string): void {
  raw
    .prepare(
      `INSERT INTO testimony_media (id, testimony_id, position, local_uri, storage_path, dirty)
       VALUES (?, 't1', 0, ?, NULL, 0)`,
    )
    .run(id, localUri)
}

describe('testimony local files', () => {
  let db: TestimonyDb
  let raw: DatabaseSync

  beforeEach(async () => {
    ;({ db, raw } = createTestDb())
    await migrateTestimonyDatabase(db)
    // The testimony that the photo rows belong to.
    raw
      .prepare(
        `INSERT INTO testimonies (id, user_id, body, storage, created_at, updated_at, dirty)
         VALUES ('t1', 'user-1', 'Body', 'synced', '2026-12-22T10:00:00.000Z', '2026-12-22T10:00:00.000Z', 0)`,
      )
      .run()
    mockFiles.clear()
    mockDeleted.length = 0
  })

  afterEach(() => {
    raw.close()
  })

  describe('localPhotoUrisFor', () => {
    it('returns the files of a testimony’s photo rows, skipping rows still downloading', async () => {
      addPhotoRow(raw, 'm1', 'file:///docs/m1.jpg')
      addPhotoRow(raw, 'm2', '')

      expect(await localPhotoUrisFor(db, 't1')).toEqual(['file:///docs/m1.jpg'])
    })
  })

  describe('deleteUnreferencedPhotoFiles', () => {
    it('deletes a file that no row points at', async () => {
      mockFiles.add('file:///docs/gone.jpg')

      await deleteUnreferencedPhotoFiles(db, ['file:///docs/gone.jpg'])

      expect(mockDeleted).toEqual(['file:///docs/gone.jpg'])
      expect(mockFiles.has('file:///docs/gone.jpg')).toBe(false)
    })

    it('keeps a file that a row still points at', async () => {
      mockFiles.add('file:///docs/kept.jpg')
      addPhotoRow(raw, 'm1', 'file:///docs/kept.jpg')

      await deleteUnreferencedPhotoFiles(db, ['file:///docs/kept.jpg'])

      expect(mockDeleted).toEqual([])
      expect(mockFiles.has('file:///docs/kept.jpg')).toBe(true)
    })

    it('ignores empty paths, missing files, and duplicates', async () => {
      mockFiles.add('file:///docs/once.jpg')

      await deleteUnreferencedPhotoFiles(db, [
        '',
        'file:///docs/missing.jpg',
        'file:///docs/once.jpg',
        'file:///docs/once.jpg',
      ])

      expect(mockDeleted).toEqual(['file:///docs/once.jpg'])
    })
  })
})
