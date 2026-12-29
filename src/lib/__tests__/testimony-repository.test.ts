import type { DatabaseSync } from 'node:sqlite'

import {
  migrateTestimonyDatabase,
  TESTIMONY_SCHEMA_VERSION,
} from '../testimony-schema'
import {
  buildSearchQuery,
  countTestimoniesByDate,
  createTestimony,
  deleteAllLocalTestimonyData,
  deleteTestimonyDraft,
  deleteUnsyncedTestimonies,
  getLastNewStorage,
  keepStaleTestimony,
  getTestimony,
  listAnniversaryRows,
  listTestimonies,
  listUnsyncedTestimonyIds,
  loadTestimonyDraft,
  NEW_DRAFT_KEY,
  removeTestimonyPhoto,
  saveTestimonyDraft,
  searchHighlights,
  setLastNewStorage,
  setTestimonyPhoto,
  setTestimonyPhotoFocus,
  setTestimonyStorage,
  softDeleteTestimony,
  TestimonyValidationError,
  updateTestimony,
} from '../testimony-repository'
import {
  deletedFiles,
  fakeFiles,
  resetFakeFiles,
} from '../../test-utils/fake-expo-file-system'
import { createTestDb } from '../../test-utils/testimony-test-db'
import type { TestimonyDb } from '../testimony-types'

jest.mock('expo-file-system', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy require inside a hoisted jest.mock factory
  require('../../test-utils/fake-expo-file-system'),
)

const USER = 'user-1'
const OTHER_USER = 'user-2'
const T1 = '2026-12-01T10:00:00.000Z'
const T2 = '2026-12-02T10:00:00.000Z'
const T3 = '2026-12-03T10:00:00.000Z'

const input = {
  title: 'My job',
  body: 'I was given work after a long search.',
  occurredYear: 2024,
  occurredMonth: 3,
}

describe('testimony repository', () => {
  let db: TestimonyDb
  let raw: DatabaseSync

  beforeEach(async () => {
    const created = createTestDb()
    db = created.db
    raw = created.raw
    await migrateTestimonyDatabase(db)
    resetFakeFiles()
  })

  afterEach(() => {
    raw.close()
  })

  describe('migrations', () => {
    it('sets user_version and is safe to run twice', async () => {
      await migrateTestimonyDatabase(db)

      const row = raw.prepare('PRAGMA user_version').get() as {
        user_version: number
      }
      expect(row.user_version).toBe(TESTIMONY_SCHEMA_VERSION)
    })
  })

  describe('createTestimony', () => {
    it('stores the row dirty, synced, and not deleted', async () => {
      await createTestimony(db, {
        id: 'a',
        userId: USER,
        input,
        storage: 'synced',
        now: T1,
      })

      const testimony = await getTestimony(db, USER, 'a')

      expect(testimony).toMatchObject({
        id: 'a',
        userId: USER,
        title: 'My job',
        body: 'I was given work after a long search.',
        occurredYear: 2024,
        occurredMonth: 3,
        storage: 'synced',
        createdAt: T1,
        updatedAt: T1,
        deletedAt: null,
        dirty: true,
        syncError: null,
        photo: null,
      })
    })

    it('allows a testimony with no title and no date', async () => {
      await createTestimony(db, {
        id: 'a',
        userId: USER,
        input: {
          title: null,
          body: 'Just the story.',
          occurredYear: null,
          occurredMonth: null,
        },
        storage: 'device_only',
        now: T1,
      })

      expect(await getTestimony(db, USER, 'a')).toMatchObject({
        title: null,
        occurredYear: null,
        occurredMonth: null,
        storage: 'device_only',
      })
    })

    it('rejects invalid input before writing', async () => {
      await expect(
        createTestimony(db, {
          id: 'a',
          userId: USER,
          input: { ...input, body: '' },
          storage: 'synced',
          now: T1,
        }),
      ).rejects.toBeInstanceOf(TestimonyValidationError)

      expect(await listTestimonies(db, USER)).toEqual([])
    })
  })

  describe('listTestimonies sort, year filter, and search', () => {
    type Seed = {
      id: string
      userId?: string
      title?: string | null
      body: string
      year?: number | null
      month?: number | null
      now: string
    }

    async function seed({
      id,
      userId = USER,
      title = null,
      body,
      year = null,
      month = null,
      now,
    }: Seed) {
      await createTestimony(db, {
        id,
        userId,
        input: { title, body, occurredYear: year, occurredMonth: month },
        storage: 'synced',
        now,
      })
    }

    async function seedSample() {
      await seed({ id: 'undated', body: 'Losing my job was hard.', now: T3 })
      await seed({
        id: 'mar-2024',
        body: 'Prayer changed things.',
        year: 2024,
        month: 3,
        now: T1,
      })
      await seed({
        id: 'dec-2025',
        title: 'Answered prayer',
        body: 'We prayed together.',
        year: 2025,
        month: 12,
        now: T2,
      })
    }

    it('sorts by happened date, newest first, with undated testimonies last', async () => {
      await seedSample()

      const ids = (await listTestimonies(db, USER)).map(t => t.id)

      expect(ids).toEqual(['dec-2025', 'mar-2024', 'undated'])
    })

    it('breaks ties within a month by created date, newest first', async () => {
      await seed({ id: 'first', body: 'x', year: 2024, month: 3, now: T1 })
      await seed({ id: 'second', body: 'x', year: 2024, month: 3, now: T2 })

      const ids = (await listTestimonies(db, USER)).map(t => t.id)

      expect(ids).toEqual(['second', 'first'])
    })

    it('lists only live, dated testimonies for the anniversary reminders', async () => {
      await seed({ id: 'dated', body: 'x', year: 2019, month: 12, now: T1 })
      await seed({ id: 'undated', body: 'x', year: null, month: null, now: T1 })
      await seed({ id: 'gone', body: 'x', year: 2019, month: 12, now: T1 })
      await seed({
        id: 'theirs',
        userId: OTHER_USER,
        body: 'x',
        year: 2019,
        month: 12,
        now: T1,
      })
      await softDeleteTestimony(db, { id: 'gone', userId: USER, now: T2 })

      const rows = await listAnniversaryRows(db, USER)

      expect(rows).toEqual([
        {
          id: 'dated',
          occurredYear: 2019,
          occurredMonth: 12,
          createdAt: T1,
          deletedAt: null,
        },
      ])
    })

    it('sorts by created date when asked, ignoring happened dates', async () => {
      await seedSample()

      const ids = (await listTestimonies(db, USER, { sort: 'created' })).map(
        t => t.id,
      )

      expect(ids).toEqual(['undated', 'dec-2025', 'mar-2024'])
    })

    it('filters to one happened year, or to undated testimonies', async () => {
      await seedSample()

      expect(
        (await listTestimonies(db, USER, { year: 2024 })).map(t => t.id),
      ).toEqual(['mar-2024'])
      expect(
        (await listTestimonies(db, USER, { year: 'undated' })).map(t => t.id),
      ).toEqual(['undated'])
    })

    it('matches typed prefixes of words in the title or body', async () => {
      await seedSample()

      expect(
        (await listTestimonies(db, USER, { search: 'pray' })).map(t => t.id),
      ).toEqual(['dec-2025', 'mar-2024'])
      expect(
        (await listTestimonies(db, USER, { search: 'prayer' })).map(t => t.id),
      ).toEqual(['dec-2025', 'mar-2024'])
      expect(
        (await listTestimonies(db, USER, { search: 'losi' })).map(t => t.id),
      ).toEqual(['undated'])
    })

    it('requires every word to match', async () => {
      await seedSample()

      expect(
        (await listTestimonies(db, USER, { search: 'answered prayer' })).map(
          t => t.id,
        ),
      ).toEqual(['dec-2025'])
      expect(
        await listTestimonies(db, USER, { search: 'answered job' }),
      ).toEqual([])
    })

    it('combines search with the year filter and the sort', async () => {
      await seed({ id: 'a', body: 'prayer one', year: 2024, month: 1, now: T1 })
      await seed({ id: 'b', body: 'prayer two', year: 2024, month: 6, now: T2 })
      await seed({
        id: 'c',
        body: 'prayer three',
        year: 2025,
        month: 2,
        now: T3,
      })

      const ids = (
        await listTestimonies(db, USER, { search: 'prayer', year: 2024 })
      ).map(t => t.id)

      expect(ids).toEqual(['b', 'a'])
    })

    it('hides other users’ and soft-deleted testimonies from search', async () => {
      await seed({ id: 'mine', body: 'a quiet kitchen', now: T1 })
      await seed({
        id: 'theirs',
        userId: 'user-2',
        body: 'a quiet kitchen',
        now: T1,
      })
      await seed({ id: 'gone', body: 'a quiet kitchen', now: T1 })
      await softDeleteTestimony(db, { id: 'gone', userId: USER, now: T2 })

      const ids = (await listTestimonies(db, USER, { search: 'kitchen' })).map(
        t => t.id,
      )

      expect(ids).toEqual(['mine'])
    })

    it('reflects edits made after the index was built', async () => {
      await seed({ id: 'a', body: 'kitchen table', now: T1 })
      await updateTestimony(db, {
        id: 'a',
        userId: USER,
        input: {
          title: null,
          body: 'garden table',
          occurredYear: null,
          occurredMonth: null,
        },
        now: T2,
      })

      expect(
        (await listTestimonies(db, USER, { search: 'kitchen' })).map(t => t.id),
      ).toEqual([])
      expect(
        (await listTestimonies(db, USER, { search: 'garden' })).map(t => t.id),
      ).toEqual(['a'])
    })

    it('treats blank search as no search', async () => {
      await seedSample()

      expect((await listTestimonies(db, USER, { search: '   ' })).length).toBe(
        3,
      )
    })
  })

  describe('buildSearchQuery', () => {
    it('makes only the last word a prefix', () => {
      expect(buildSearchQuery('Job loss')).toBe('"Job" "loss"*')
    })

    it('drops stop words when other words remain', () => {
      expect(buildSearchQuery('the goodness of God')).toBe('"goodness" "God"*')
      expect(buildSearchQuery('God and the')).toBe('"God"*')
    })

    it('keeps stop words when they are the only words', () => {
      expect(buildSearchQuery('the')).toBe('"the"*')
      expect(buildSearchQuery('of the')).toBe('"of" "the"*')
    })

    it('ignores case when checking stop words', () => {
      expect(buildSearchQuery('The Goodness')).toBe('"Goodness"*')
    })

    it('removes quotes and drops words with no letters or digits', () => {
      expect(buildSearchQuery('"job" -- (: "')).toBe('"job"*')
    })

    it('returns null when nothing searchable is left', () => {
      expect(buildSearchQuery('')).toBeNull()
      expect(buildSearchQuery('   ')).toBeNull()
      expect(buildSearchQuery('"-(')).toBeNull()
    })
  })

  describe('countTestimoniesByDate', () => {
    it('counts live testimonies per happened month, newest first, undated last', async () => {
      await createTestimony(db, {
        id: 'a',
        userId: USER,
        input: { title: null, body: 'x', occurredYear: 2024, occurredMonth: 3 },
        storage: 'synced',
        now: T1,
      })
      await createTestimony(db, {
        id: 'b',
        userId: USER,
        input: { title: null, body: 'x', occurredYear: 2024, occurredMonth: 3 },
        storage: 'synced',
        now: T2,
      })
      await createTestimony(db, {
        id: 'c',
        userId: USER,
        input: { title: null, body: 'x', occurredYear: 2025, occurredMonth: 1 },
        storage: 'synced',
        now: T2,
      })
      await createTestimony(db, {
        id: 'd',
        userId: USER,
        input: {
          title: null,
          body: 'x',
          occurredYear: null,
          occurredMonth: null,
        },
        storage: 'synced',
        now: T3,
      })
      await createTestimony(db, {
        id: 'e',
        userId: USER,
        input: { title: null, body: 'x', occurredYear: 2025, occurredMonth: 1 },
        storage: 'synced',
        now: T3,
      })
      await createTestimony(db, {
        id: 'other',
        userId: 'user-2',
        input: { title: null, body: 'x', occurredYear: 2024, occurredMonth: 3 },
        storage: 'synced',
        now: T1,
      })
      await softDeleteTestimony(db, { id: 'e', userId: USER, now: T3 })

      expect(await countTestimoniesByDate(db, USER)).toEqual([
        { year: 2025, month: 1, count: 1 },
        { year: 2024, month: 3, count: 2 },
        { year: null, month: null, count: 1 },
      ])
    })
  })

  describe('listTestimonies', () => {
    it('returns the user’s live testimonies, newest created first', async () => {
      await createTestimony(db, {
        id: 'old',
        userId: USER,
        input,
        storage: 'synced',
        now: T1,
      })
      await createTestimony(db, {
        id: 'new',
        userId: USER,
        input,
        storage: 'synced',
        now: T3,
      })
      await createTestimony(db, {
        id: 'mid',
        userId: USER,
        input,
        storage: 'synced',
        now: T2,
      })

      const ids = (await listTestimonies(db, USER)).map(t => t.id)

      expect(ids).toEqual(['new', 'mid', 'old'])
    })

    it('hides other users’ testimonies and soft-deleted ones', async () => {
      await createTestimony(db, {
        id: 'mine',
        userId: USER,
        input,
        storage: 'synced',
        now: T1,
      })
      await createTestimony(db, {
        id: 'theirs',
        userId: OTHER_USER,
        input,
        storage: 'synced',
        now: T1,
      })
      await createTestimony(db, {
        id: 'gone',
        userId: USER,
        input,
        storage: 'synced',
        now: T1,
      })
      await softDeleteTestimony(db, { id: 'gone', userId: USER, now: T2 })

      const ids = (await listTestimonies(db, USER)).map(t => t.id)

      expect(ids).toEqual(['mine'])
    })

    it('includes the first photo for each row', async () => {
      await createTestimony(db, {
        id: 'a',
        userId: USER,
        input,
        storage: 'synced',
        now: T1,
      })
      await setTestimonyPhoto(db, {
        testimonyId: 'a',
        userId: USER,
        mediaId: 'm1',
        localUri: 'file:///photo.jpg',
        width: 800,
        height: 600,
        blurhash: null,
        now: T2,
      })

      const [row] = await listTestimonies(db, USER)

      expect(row.photo).toEqual({
        id: 'm1',
        localUri: 'file:///docs/testimony-media/photo.jpg',
        storagePath: null,
        width: 800,
        height: 600,
        blurhash: null,
        focusX: 0.5,
        focusY: 0.5,
      })
    })
  })

  describe('updateTestimony', () => {
    it('changes the fields, sets updated_at, and marks the row dirty', async () => {
      await createTestimony(db, {
        id: 'a',
        userId: USER,
        input,
        storage: 'synced',
        now: T1,
      })

      const changed = await updateTestimony(db, {
        id: 'a',
        userId: USER,
        input: {
          title: null,
          body: 'Edited.',
          occurredYear: null,
          occurredMonth: null,
        },
        now: T2,
      })

      expect(changed).toBe(true)
      expect(await getTestimony(db, USER, 'a')).toMatchObject({
        title: null,
        body: 'Edited.',
        occurredYear: null,
        updatedAt: T2,
        createdAt: T1,
        dirty: true,
      })
    })

    it('returns false for another user’s testimony and does not change it', async () => {
      await createTestimony(db, {
        id: 'a',
        userId: USER,
        input,
        storage: 'synced',
        now: T1,
      })

      const changed = await updateTestimony(db, {
        id: 'a',
        userId: OTHER_USER,
        input: { ...input, body: 'Hijacked.' },
        now: T2,
      })

      expect(changed).toBe(false)
      expect((await getTestimony(db, USER, 'a'))?.body).toBe(
        'I was given work after a long search.',
      )
    })

    it('returns false for a soft-deleted testimony', async () => {
      await createTestimony(db, {
        id: 'a',
        userId: USER,
        input,
        storage: 'synced',
        now: T1,
      })
      await softDeleteTestimony(db, { id: 'a', userId: USER, now: T2 })

      expect(
        await updateTestimony(db, { id: 'a', userId: USER, input, now: T3 }),
      ).toBe(false)
    })
  })

  describe('softDeleteTestimony', () => {
    it('sets deleted_at and keeps the row for sync', async () => {
      await createTestimony(db, {
        id: 'a',
        userId: USER,
        input,
        storage: 'synced',
        now: T1,
      })

      expect(
        await softDeleteTestimony(db, { id: 'a', userId: USER, now: T2 }),
      ).toBe(true)

      const row = raw
        .prepare('SELECT deleted_at, dirty FROM testimonies WHERE id = ?')
        .get('a') as {
        deleted_at: string
        dirty: number
      }
      expect(row).toEqual({ deleted_at: T2, dirty: 1 })
    })

    it('returns false when already deleted', async () => {
      await createTestimony(db, {
        id: 'a',
        userId: USER,
        input,
        storage: 'synced',
        now: T1,
      })
      await softDeleteTestimony(db, { id: 'a', userId: USER, now: T2 })

      expect(
        await softDeleteTestimony(db, { id: 'a', userId: USER, now: T3 }),
      ).toBe(false)
    })
  })

  describe('unsynced testimonies', () => {
    const photo = {
      mediaId: 'm1',
      localUri: 'file:///docs/testimony-media/m1.jpg',
      width: 10,
      height: 10,
      blurhash: null,
    }

    beforeEach(async () => {
      // New, not yet uploaded.
      await createTestimony(db, {
        id: 'new',
        userId: USER,
        input,
        storage: 'synced',
        now: T1,
      })
      // Synced, then edited.
      await createTestimony(db, {
        id: 'edited',
        userId: USER,
        input,
        storage: 'synced',
        now: T1,
      })
      await db.runAsync('UPDATE testimonies SET dirty = 0 WHERE id = ?', [
        'edited',
      ])
      await updateTestimony(db, {
        id: 'edited',
        userId: USER,
        input,
        now: T2,
      })
      // Synced and clean, but its photo is still waiting to upload.
      await createTestimony(db, {
        id: 'photo-waiting',
        userId: USER,
        input,
        storage: 'synced',
        now: T1,
        photo,
      })
      await db.runAsync('UPDATE testimonies SET dirty = 0 WHERE id = ?', [
        'photo-waiting',
      ])
      // Clean: already on the server.
      await createTestimony(db, {
        id: 'clean',
        userId: USER,
        input,
        storage: 'synced',
        now: T1,
      })
      await db.runAsync('UPDATE testimonies SET dirty = 0 WHERE id = ?', [
        'clean',
      ])
      // Device-only: never sent to the server.
      await createTestimony(db, {
        id: 'private',
        userId: USER,
        input,
        storage: 'device_only',
        now: T1,
      })
      // Pending delete: already chosen, so it isn't offered again.
      await createTestimony(db, {
        id: 'deleting',
        userId: USER,
        input,
        storage: 'synced',
        now: T1,
      })
      await softDeleteTestimony(db, { id: 'deleting', userId: USER, now: T2 })
      // Another user's unsynced testimony.
      await createTestimony(db, {
        id: 'theirs',
        userId: OTHER_USER,
        input,
        storage: 'synced',
        now: T1,
      })
    })

    it('lists synced testimonies with changes the server does not have', async () => {
      const ids = await listUnsyncedTestimonyIds(db, USER)

      expect(ids.sort()).toEqual(['edited', 'new', 'photo-waiting'])
    })

    it('deleteUnsyncedTestimonies deletes only those, and leaves the rest alone', async () => {
      const count = await deleteUnsyncedTestimonies(db, {
        userId: USER,
        now: T3,
      })

      expect(count).toBe(3)
      expect(await listUnsyncedTestimonyIds(db, USER)).toEqual([])
      expect((await getTestimony(db, USER, 'clean'))?.storage).toBe('synced')
      expect((await getTestimony(db, USER, 'private'))?.storage).toBe(
        'device_only',
      )
      expect(
        await db.getFirstAsync<{ deleted_at: string | null }>(
          'SELECT deleted_at FROM testimonies WHERE id = ?',
          ['theirs'],
        ),
      ).toEqual({ deleted_at: null })
    })
  })

  describe('setTestimonyStorage', () => {
    it('moving to device_only marks the server copy for removal', async () => {
      await createTestimony(db, {
        id: 'a',
        userId: USER,
        input,
        storage: 'synced',
        now: T1,
      })

      await setTestimonyStorage(db, {
        id: 'a',
        userId: USER,
        storage: 'device_only',
        now: T2,
      })

      expect(await getTestimony(db, USER, 'a')).toMatchObject({
        storage: 'device_only',
        dirty: true,
      })
      const row = raw
        .prepare('SELECT server_remove_pending FROM testimonies WHERE id = ?')
        .get('a') as {
        server_remove_pending: number
      }
      expect(row.server_remove_pending).toBe(1)
    })

    it('moving back to synced clears the removal mark', async () => {
      await createTestimony(db, {
        id: 'a',
        userId: USER,
        input,
        storage: 'device_only',
        now: T1,
      })
      await setTestimonyStorage(db, {
        id: 'a',
        userId: USER,
        storage: 'device_only',
        now: T2,
      })

      await setTestimonyStorage(db, {
        id: 'a',
        userId: USER,
        storage: 'synced',
        now: T3,
      })

      const row = raw
        .prepare(
          'SELECT storage, server_remove_pending FROM testimonies WHERE id = ?',
        )
        .get('a') as {
        storage: string
        server_remove_pending: number
      }
      expect(row).toEqual({ storage: 'synced', server_remove_pending: 0 })
    })
  })

  describe('photos', () => {
    beforeEach(async () => {
      await createTestimony(db, {
        id: 'a',
        userId: USER,
        input,
        storage: 'synced',
        now: T1,
      })
    })

    it('replacing the photo records the old server path for removal', async () => {
      await setTestimonyPhoto(db, {
        testimonyId: 'a',
        userId: USER,
        mediaId: 'm1',
        localUri: 'file:///one.jpg',
        width: 1,
        height: 1,
        blurhash: null,
        now: T2,
      })
      // Simulate sync having uploaded the first photo.
      raw
        .prepare("UPDATE testimony_media SET storage_path = ? WHERE id = 'm1'")
        .run(`${USER}/a/m1.jpg`)

      await setTestimonyPhoto(db, {
        testimonyId: 'a',
        userId: USER,
        mediaId: 'm2',
        localUri: 'file:///two.jpg',
        width: 2,
        height: 2,
        blurhash: null,
        now: T3,
      })

      const photos = raw
        .prepare('SELECT id FROM testimony_media WHERE testimony_id = ?')
        .all('a') as { id: string }[]
      const removals = raw
        .prepare('SELECT storage_path FROM testimony_media_removals')
        .all() as {
        storage_path: string
      }[]

      expect(photos.map(p => p.id)).toEqual(['m2'])
      expect(removals.map(r => r.storage_path)).toEqual([`${USER}/a/m1.jpg`])
    })

    it('keeps only one photo per testimony', async () => {
      for (const mediaId of ['m1', 'm2', 'm3']) {
        await setTestimonyPhoto(db, {
          testimonyId: 'a',
          userId: USER,
          mediaId,
          localUri: `file:///${mediaId}.jpg`,
          width: null,
          height: null,
          blurhash: null,
          now: T2,
        })
      }

      const count = raw
        .prepare('SELECT COUNT(*) AS n FROM testimony_media')
        .get() as { n: number }
      expect(count.n).toBe(1)
    })

    it('refuses to attach a photo to another user’s testimony', async () => {
      await expect(
        setTestimonyPhoto(db, {
          testimonyId: 'a',
          userId: OTHER_USER,
          mediaId: 'm1',
          localUri: 'file:///x.jpg',
          width: null,
          height: null,
          blurhash: null,
          now: T2,
        }),
      ).rejects.toThrow('Testimony not found')

      const count = raw
        .prepare('SELECT COUNT(*) AS n FROM testimony_media')
        .get() as { n: number }
      expect(count.n).toBe(0)
    })

    it('removeTestimonyPhoto deletes the photo and records its server path', async () => {
      await setTestimonyPhoto(db, {
        testimonyId: 'a',
        userId: USER,
        mediaId: 'm1',
        localUri: 'file:///one.jpg',
        width: null,
        height: null,
        blurhash: null,
        now: T2,
      })
      raw
        .prepare("UPDATE testimony_media SET storage_path = ? WHERE id = 'm1'")
        .run(`${USER}/a/m1.jpg`)

      expect(
        await removeTestimonyPhoto(db, {
          testimonyId: 'a',
          userId: USER,
          now: T3,
        }),
      ).toBe(true)

      expect((await getTestimony(db, USER, 'a'))?.photo).toBeNull()
      const removals = raw
        .prepare('SELECT COUNT(*) AS n FROM testimony_media_removals')
        .get() as { n: number }
      expect(removals.n).toBe(1)
    })

    it('replacing the photo deletes the old device file', async () => {
      fakeFiles.add('file:///docs/testimony-media/one.jpg')
      await setTestimonyPhoto(db, {
        testimonyId: 'a',
        userId: USER,
        mediaId: 'm1',
        localUri: 'file:///one.jpg',
        width: null,
        height: null,
        blurhash: null,
        now: T2,
      })

      await setTestimonyPhoto(db, {
        testimonyId: 'a',
        userId: USER,
        mediaId: 'm2',
        localUri: 'file:///two.jpg',
        width: null,
        height: null,
        blurhash: null,
        now: T3,
      })

      expect(deletedFiles).toEqual(['file:///docs/testimony-media/one.jpg'])
    })

    it('adding a photo clears a missing-photo flag', async () => {
      raw
        .prepare(
          "UPDATE testimonies SET sync_error = 'photo_missing' WHERE id = 'a'",
        )
        .run()

      await setTestimonyPhoto(db, {
        testimonyId: 'a',
        userId: USER,
        mediaId: 'm1',
        localUri: 'file:///one.jpg',
        width: null,
        height: null,
        blurhash: null,
        now: T2,
      })

      expect((await getTestimony(db, USER, 'a'))?.syncError).toBeNull()
    })

    it('removeTestimonyPhoto deletes the device file', async () => {
      fakeFiles.add('file:///docs/testimony-media/one.jpg')
      await setTestimonyPhoto(db, {
        testimonyId: 'a',
        userId: USER,
        mediaId: 'm1',
        localUri: 'file:///one.jpg',
        width: null,
        height: null,
        blurhash: null,
        now: T2,
      })

      await removeTestimonyPhoto(db, {
        testimonyId: 'a',
        userId: USER,
        now: T3,
      })

      expect(deletedFiles).toEqual(['file:///docs/testimony-media/one.jpg'])
    })
  })

  describe('createTestimony with a photo', () => {
    it('saves the photo row with the testimony', async () => {
      await createTestimony(db, {
        id: 'a',
        userId: USER,
        input,
        storage: 'synced',
        now: T1,
        photo: {
          mediaId: 'm1',
          localUri: 'file:///documents/m1.jpg',
          width: 1600,
          height: 900,
          blurhash: null,
        },
      })

      const saved = await getTestimony(db, USER, 'a')
      expect(saved?.photo).toEqual({
        id: 'm1',
        localUri: 'file:///docs/testimony-media/m1.jpg',
        storagePath: null,
        width: 1600,
        height: 900,
        blurhash: null,
        focusX: 0.5,
        focusY: 0.5,
      })
    })

    it('saves the list crop with the photo', async () => {
      await createTestimony(db, {
        id: 'f',
        userId: USER,
        input: {
          title: null,
          body: 'Story',
          occurredYear: null,
          occurredMonth: null,
        },
        storage: 'device_only',
        now: T1,
        photo: {
          mediaId: 'mf',
          localUri: 'file:///documents/mf.jpg',
          width: 1600,
          height: 900,
          blurhash: null,
          focusX: 0.2,
          focusY: 0.8,
        },
      })

      const saved = await getTestimony(db, USER, 'f')
      expect(saved?.photo?.focusX).toBe(0.2)
      expect(saved?.photo?.focusY).toBe(0.8)
    })
  })

  describe('setTestimonyPhotoFocus', () => {
    it('moves only the crop, and keeps the photo and its sync state', async () => {
      await createTestimony(db, {
        id: 'g',
        userId: USER,
        input: {
          title: null,
          body: 'Story',
          occurredYear: null,
          occurredMonth: null,
        },
        storage: 'device_only',
        now: T1,
        photo: {
          mediaId: 'mg',
          localUri: 'file:///documents/mg.jpg',
          width: 1600,
          height: 900,
          blurhash: null,
        },
      })

      const before = await getTestimony(db, USER, 'g')
      const moved = await setTestimonyPhotoFocus(db, {
        testimonyId: 'g',
        userId: USER,
        focusX: 0.9,
        focusY: 0.1,
      })
      const after = await getTestimony(db, USER, 'g')

      expect(moved).toBe(true)
      expect(after?.photo?.id).toBe(before?.photo?.id)
      expect(after?.photo?.storagePath).toBe(before?.photo?.storagePath)
      expect(after?.photo?.focusX).toBe(0.9)
      expect(after?.photo?.focusY).toBe(0.1)
      expect(after?.dirty).toBe(before?.dirty)
    })

    it('does nothing for another user', async () => {
      const moved = await setTestimonyPhotoFocus(db, {
        testimonyId: 'g',
        userId: 'someone-else',
        focusX: 0,
        focusY: 0,
      })

      expect(moved).toBe(false)
    })
  })

  describe('last new storage', () => {
    it('is null before anything is saved', async () => {
      expect(await getLastNewStorage(db, USER)).toBeNull()
    })

    it('remembers the latest choice per user', async () => {
      await setLastNewStorage(db, USER, 'device_only')
      await setLastNewStorage(db, OTHER_USER, 'synced')
      await setLastNewStorage(db, USER, 'synced')

      expect(await getLastNewStorage(db, USER)).toBe('synced')
      expect(await getLastNewStorage(db, OTHER_USER)).toBe('synced')
    })

    it('ignores a stored value that is not a storage choice', async () => {
      raw
        .prepare(
          "INSERT INTO testimony_sync_state (key, value) VALUES (?, 'bogus')",
        )
        .run(`${USER}:last_new_storage`)

      expect(await getLastNewStorage(db, USER)).toBeNull()
    })
  })

  describe('drafts', () => {
    const NOW = '2026-12-22T10:00:00.000Z'
    const draft = {
      title: 'Half written',
      body: 'Still typing',
      occurredYear: 2026,
      occurredMonth: 3,
      storage: 'device_only' as const,
    }

    it('keeps a draft for a new testimony and returns it on the next load', async () => {
      await saveTestimonyDraft(db, {
        userId: USER,
        draftKey: NEW_DRAFT_KEY,
        baseUpdatedAt: null,
        draft,
        now: NOW,
      })

      expect(
        await loadTestimonyDraft(db, {
          userId: USER,
          draftKey: NEW_DRAFT_KEY,
          baseUpdatedAt: null,
        }),
      ).toEqual(draft)
    })

    it('overwrites the draft with the latest text', async () => {
      await saveTestimonyDraft(db, {
        userId: USER,
        draftKey: NEW_DRAFT_KEY,
        baseUpdatedAt: null,
        draft,
        now: NOW,
      })
      await saveTestimonyDraft(db, {
        userId: USER,
        draftKey: NEW_DRAFT_KEY,
        baseUpdatedAt: null,
        draft: { ...draft, body: 'Typed more' },
        now: NOW,
      })

      const loaded = await loadTestimonyDraft(db, {
        userId: USER,
        draftKey: NEW_DRAFT_KEY,
        baseUpdatedAt: null,
      })

      expect(loaded?.body).toBe('Typed more')
    })

    it('drops an edit draft when the testimony changed since the edit started', async () => {
      await saveTestimonyDraft(db, {
        userId: USER,
        draftKey: 't1',
        baseUpdatedAt: '2026-12-01T10:00:00.000Z',
        draft,
        now: NOW,
      })

      const loaded = await loadTestimonyDraft(db, {
        userId: USER,
        draftKey: 't1',
        baseUpdatedAt: '2026-12-02T10:00:00.000Z',
      })

      expect(loaded).toBeNull()
      expect(
        await db.getAllAsync(
          'SELECT * FROM testimony_drafts WHERE draft_key = ?',
          ['t1'],
        ),
      ).toEqual([])
    })

    it('keeps drafts separate for each user', async () => {
      await saveTestimonyDraft(db, {
        userId: USER,
        draftKey: NEW_DRAFT_KEY,
        baseUpdatedAt: null,
        draft,
        now: NOW,
      })

      expect(
        await loadTestimonyDraft(db, {
          userId: 'user-2',
          draftKey: NEW_DRAFT_KEY,
          baseUpdatedAt: null,
        }),
      ).toBeNull()
    })

    it('marks a testimony with a current draft, and not one whose draft is stale', async () => {
      await createTestimony(db, {
        id: 't1',
        userId: USER,
        input: {
          title: null,
          body: 'Saved',
          occurredYear: null,
          occurredMonth: null,
        },
        storage: 'device_only',
        now: NOW,
      })
      const saved = await getTestimony(db, USER, 't1')

      await saveTestimonyDraft(db, {
        userId: USER,
        draftKey: 't1',
        baseUpdatedAt: saved?.updatedAt ?? null,
        draft: { ...draft, body: 'Edited' },
        now: NOW,
      })
      expect((await listTestimonies(db, USER))[0]?.hasDraft).toBe(true)

      await saveTestimonyDraft(db, {
        userId: USER,
        draftKey: 't1',
        baseUpdatedAt: '1999-01-01T00:00:00.000Z',
        draft: { ...draft, body: 'Edited' },
        now: NOW,
      })
      expect((await listTestimonies(db, USER))[0]?.hasDraft).toBe(false)
    })

    it('deletes a draft', async () => {
      await saveTestimonyDraft(db, {
        userId: USER,
        draftKey: NEW_DRAFT_KEY,
        baseUpdatedAt: null,
        draft,
        now: NOW,
      })
      await deleteTestimonyDraft(db, { userId: USER, draftKey: NEW_DRAFT_KEY })

      expect(
        await loadTestimonyDraft(db, {
          userId: USER,
          draftKey: NEW_DRAFT_KEY,
          baseUpdatedAt: null,
        }),
      ).toBeNull()
    })
  })

  describe('stale testimonies', () => {
    beforeEach(async () => {
      await createTestimony(db, {
        id: 'stale',
        userId: USER,
        input,
        storage: 'device_only',
        now: T1,
      })
      raw
        .prepare('UPDATE testimonies SET needs_review = 1 WHERE id = ?')
        .run('stale')
    })

    it('reports needsReview on the testimony', async () => {
      expect(await getTestimony(db, USER, 'stale')).toMatchObject({
        needsReview: true,
      })
    })

    it('keeping it clears the flag and leaves it device-only', async () => {
      await keepStaleTestimony(db, { id: 'stale', userId: USER })

      expect(await getTestimony(db, USER, 'stale')).toMatchObject({
        needsReview: false,
        storage: 'device_only',
      })
    })

    it('keeping it does not touch another user’s testimony', async () => {
      await keepStaleTestimony(db, { id: 'stale', userId: OTHER_USER })

      expect(await getTestimony(db, USER, 'stale')).toMatchObject({
        needsReview: true,
      })
    })

    it('saving it to the account again clears the flag and marks it for upload', async () => {
      await setTestimonyStorage(db, {
        id: 'stale',
        userId: USER,
        storage: 'synced',
        now: T2,
      })

      expect(await getTestimony(db, USER, 'stale')).toMatchObject({
        needsReview: false,
        storage: 'synced',
        dirty: true,
      })
    })
  })

  describe('deleteAllLocalTestimonyData', () => {
    beforeEach(async () => {
      await createTestimony(db, {
        id: 'a',
        userId: USER,
        input,
        storage: 'synced',
        now: T1,
      })
      await createTestimony(db, {
        id: 'b',
        userId: USER,
        input,
        storage: 'device_only',
        now: T1,
      })
      await createTestimony(db, {
        id: 'other',
        userId: OTHER_USER,
        input,
        storage: 'synced',
        now: T1,
      })
      fakeFiles.add('file:///docs/testimony-media/one.jpg')
      fakeFiles.add('file:///docs/testimony-media/other.jpg')
      await setTestimonyPhoto(db, {
        testimonyId: 'a',
        userId: USER,
        mediaId: 'one',
        localUri: 'file:///one.jpg',
        width: null,
        height: null,
        blurhash: null,
        now: T2,
      })
      await setTestimonyPhoto(db, {
        testimonyId: 'other',
        userId: OTHER_USER,
        mediaId: 'other',
        localUri: 'file:///other.jpg',
        width: null,
        height: null,
        blurhash: null,
        now: T2,
      })
      await saveTestimonyDraft(db, {
        userId: USER,
        draftKey: NEW_DRAFT_KEY,
        baseUpdatedAt: null,
        draft: {
          title: 'Draft',
          body: 'Text',
          occurredYear: 2026,
          occurredMonth: 3,
          storage: 'device_only',
        },
        now: T2,
      })
      await setLastNewStorage(db, USER, 'synced')
      await setLastNewStorage(db, OTHER_USER, 'device_only')
    })

    it('removes the user’s testimonies, photos, drafts, and sync state', async () => {
      await deleteAllLocalTestimonyData(db, USER)

      expect(await listTestimonies(db, USER)).toEqual([])
      expect(
        raw
          .prepare(
            'SELECT COUNT(*) AS n FROM testimony_media WHERE testimony_id = ?',
          )
          .get('a'),
      ).toEqual({ n: 0 })
      expect(
        raw
          .prepare(
            'SELECT COUNT(*) AS n FROM testimony_drafts WHERE user_id = ?',
          )
          .get(USER),
      ).toEqual({ n: 0 })
      expect(await getLastNewStorage(db, USER)).toBeNull()
      expect(deletedFiles).toEqual(['file:///docs/testimony-media/one.jpg'])
    })

    it('leaves other users’ testimonies, photos, and sync state alone', async () => {
      await deleteAllLocalTestimonyData(db, USER)

      expect(await getTestimony(db, OTHER_USER, 'other')).not.toBeNull()
      expect(
        raw
          .prepare(
            'SELECT COUNT(*) AS n FROM testimony_media WHERE testimony_id = ?',
          )
          .get('other'),
      ).toEqual({ n: 1 })
      expect(await getLastNewStorage(db, OTHER_USER)).toBe('device_only')
      expect(deletedFiles).not.toContain(
        'file:///docs/testimony-media/other.jpg',
      )
    })
  })

  describe('search with stop words', () => {
    it('finds a testimony that has the meaningful words but not the stop words', async () => {
      await createTestimony(db, {
        id: 'faithful',
        userId: USER,
        input: {
          title: null,
          body: 'Goodness and God’s faithfulness every morning.',
          occurredYear: null,
          occurredMonth: null,
        },
        storage: 'synced',
        now: T1,
      })

      const ids = (
        await listTestimonies(db, USER, { search: 'the goodness of God' })
      ).map(t => t.id)

      expect(ids).toEqual(['faithful'])
    })
  })

  describe('searchHighlights', () => {
    const OTHER = 'user-2'

    async function seed(
      id: string,
      userId: string,
      input: { title: string | null; body: string },
    ) {
      await createTestimony(db, {
        id,
        userId,
        input: { ...input, occurredYear: null, occurredMonth: null },
        storage: 'synced',
        now: T1,
      })
    }

    it('marks the matched words in the title and body, and leaves a field null when it did not match', async () => {
      await seed('title-match', USER, {
        title: 'Answered prayer',
        body: 'We prayed together.',
      })
      await seed('body-match', USER, {
        title: null,
        body: 'Prayer changed things.',
      })

      const highlights = await searchHighlights(db, USER, 'prayer')

      const titleMatch = highlights.get('title-match')
      expect(titleMatch?.title?.filter(s => s.match).map(s => s.text)).toEqual([
        'prayer',
      ])
      expect(titleMatch?.body).toBeNull()

      const bodyMatch = highlights.get('body-match')
      expect(bodyMatch?.title).toBeNull()
      expect(bodyMatch?.body?.filter(s => s.match).map(s => s.text)).toEqual([
        'Prayer',
      ])
    })

    it('only returns this user’s live testimonies', async () => {
      await seed('mine', USER, { title: null, body: 'Prayer answered.' })
      await seed('theirs', OTHER, { title: null, body: 'Prayer answered.' })
      await seed('deleted', USER, { title: null, body: 'Prayer answered.' })
      await softDeleteTestimony(db, { id: 'deleted', userId: USER, now: T3 })

      const ids = [...(await searchHighlights(db, USER, 'prayer')).keys()]

      expect(ids).toEqual(['mine'])
    })

    it('returns no highlights for a blank search', async () => {
      await seed('one', USER, { title: null, body: 'Prayer answered.' })

      expect((await searchHighlights(db, USER, '   ')).size).toBe(0)
    })

    it('has an entry for every testimony the list returns for the same search', async () => {
      await seed('one', USER, { title: 'Prayer', body: 'x' })
      await seed('two', USER, { title: null, body: 'Prayers answered.' })
      await seed('three', USER, { title: null, body: 'Nothing here.' })

      const listed = (
        await listTestimonies(db, USER, { search: 'prayer' })
      ).map(t => t.id)
      const highlighted = [
        ...(await searchHighlights(db, USER, 'prayer')).keys(),
      ].sort()

      expect(highlighted).toEqual([...listed].sort())
    })
  })
})
