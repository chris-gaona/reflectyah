import { DatabaseSync } from 'node:sqlite'

import {
  deletedFiles,
  fakeFiles,
  resetFakeFiles,
} from '../../test-utils/fake-expo-file-system'
import {
  deleteUnreferencedPhotoFiles,
  fileNameOf,
  localPhotoFileNamesFor,
  photoFileName,
  photoFileUri,
} from '../testimony-local-files'
import { migrateTestimonyDatabase } from '../testimony-schema'
import type { SqlParam, TestimonyDb } from '../testimony-types'

jest.mock('expo-file-system', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy require inside a hoisted jest.mock factory
  require('../../test-utils/fake-expo-file-system'),
)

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

function addPhotoRow(raw: DatabaseSync, id: string, fileName: string): void {
  raw
    .prepare(
      `INSERT INTO testimony_media (id, testimony_id, position, local_file_name, storage_path, dirty)
       VALUES (?, 't1', 0, ?, NULL, 0)`,
    )
    .run(id, fileName)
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
    resetFakeFiles()
  })

  afterEach(() => {
    raw.close()
  })

  describe('file names and paths', () => {
    it('names a photo file from its media id', () => {
      expect(photoFileName('m1')).toBe('m1.jpg')
    })

    it('keeps only the file name of a full path', () => {
      expect(
        fileNameOf('file:///var/mobile/Containers/Data/App/Documents/m1.jpg'),
      ).toBe('m1.jpg')
      expect(fileNameOf('m1.jpg')).toBe('m1.jpg')
    })

    it('builds the full path from the name in the photo folder', () => {
      expect(photoFileUri('m1.jpg')).toBe('file:///docs/testimony-media/m1.jpg')
    })

    it('keeps an empty name empty, for a photo not downloaded yet', () => {
      expect(photoFileUri('')).toBe('')
    })
  })

  describe('localPhotoFileNamesFor', () => {
    it('returns the file names of a testimony’s photo rows, skipping rows still downloading', async () => {
      addPhotoRow(raw, 'm1', 'm1.jpg')
      addPhotoRow(raw, 'm2', '')

      expect(await localPhotoFileNamesFor(db, 't1')).toEqual(['m1.jpg'])
    })
  })

  describe('deleteUnreferencedPhotoFiles', () => {
    it('deletes a file that no row names', async () => {
      fakeFiles.add('file:///docs/testimony-media/gone.jpg')

      await deleteUnreferencedPhotoFiles(db, ['gone.jpg'])

      expect(deletedFiles).toEqual(['file:///docs/testimony-media/gone.jpg'])
      expect(fakeFiles.has('file:///docs/testimony-media/gone.jpg')).toBe(false)
    })

    it('keeps a file that a row still names', async () => {
      fakeFiles.add('file:///docs/testimony-media/kept.jpg')
      addPhotoRow(raw, 'm1', 'kept.jpg')

      await deleteUnreferencedPhotoFiles(db, ['kept.jpg'])

      expect(deletedFiles).toEqual([])
      expect(fakeFiles.has('file:///docs/testimony-media/kept.jpg')).toBe(true)
    })

    it('ignores empty names, missing files, and duplicates', async () => {
      fakeFiles.add('file:///docs/testimony-media/once.jpg')

      await deleteUnreferencedPhotoFiles(db, [
        '',
        'missing.jpg',
        'once.jpg',
        'once.jpg',
      ])

      expect(deletedFiles).toEqual(['file:///docs/testimony-media/once.jpg'])
    })
  })
})
