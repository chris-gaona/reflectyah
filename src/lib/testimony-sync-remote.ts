import { Directory, File, Paths } from 'expo-file-system'

import { supabase } from './supabase'
import { photoFileName, photoFileUri } from './testimony-local-files'
import {
  MissingPhotoFileError,
  type RemotePhotoRow,
  type RemotePhotoWrite,
  type RemoteTestimonyRow,
  type RemoteTestimonyWrite,
  type RemoteTombstone,
  type TestimonyRemote,
  type TombstoneReason,
} from './testimony-sync'

const TABLE = 'testimonies'
const MEDIA_TABLE = 'testimony_media'
const TOMBSTONE_TABLE = 'testimony_tombstones'
const BUCKET = 'testimony-media'
// A signed URL is only used for the download that follows it, so an hour is plenty.
const SIGNED_URL_SECONDS = 60 * 60

// PostgREST returns at most 1000 rows per request by default. Id listing pages through that limit.
const ID_PAGE_SIZE = 1000

const ROW_COLUMNS =
  'id, title, body, occurred_year, occurred_month, created_at, updated_at'

// Postgres timestamps can carry microseconds. The device stores milliseconds, so truncate to match.
export function normalizeTimestamp(value: string): string {
  return new Date(value).toISOString()
}

function toRemoteRow(raw: RemoteTestimonyRow): RemoteTestimonyRow {
  return {
    ...raw,
    created_at: normalizeTimestamp(raw.created_at),
    updated_at: normalizeTimestamp(raw.updated_at),
  }
}

function assertNoError(error: { message: string } | null): void {
  if (error !== null) {
    throw new Error(error.message)
  }
}

// The Supabase implementation of TestimonyRemote. Each call runs as the signed-in user, so RLS
// limits it to their own rows. The user id is also filtered, as a second check.
export function createSupabaseTestimonyRemote(userId: string): TestimonyRemote {
  return {
    async upsert(row: RemoteTestimonyWrite) {
      const { data, error } = await supabase
        .from(TABLE)
        .upsert({ ...row, user_id: userId }, { onConflict: 'id' })
        .select('updated_at')

      assertNoError(error)

      const first = (data as { updated_at: string }[] | null)?.[0]

      if (first === undefined) {
        throw new Error('Testimony upsert returned no row')
      }

      return normalizeTimestamp(first.updated_at)
    },

    async update(row: RemoteTestimonyWrite) {
      const { data, error } = await supabase
        .from(TABLE)
        .update({
          title: row.title,
          body: row.body,
          occurred_year: row.occurred_year,
          occurred_month: row.occurred_month,
        })
        .eq('id', row.id)
        .eq('user_id', userId)
        .select('updated_at')

      assertNoError(error)

      const first = (data as { updated_at: string }[] | null)?.[0]

      if (first === undefined) {
        return { status: 'missing' }
      }

      return {
        status: 'updated',
        updatedAt: normalizeTimestamp(first.updated_at),
      }
    },

    async deleteCopy(id: string, reason: TombstoneReason) {
      // Storage objects can't be removed by SQL, so list the photo paths first.
      const { data: media, error: mediaError } = await supabase
        .from(MEDIA_TABLE)
        .select('storage_path')
        .eq('testimony_id', id)
        .eq('user_id', userId)

      assertNoError(mediaError)

      const paths = ((media ?? []) as { storage_path: string }[]).map(
        item => item.storage_path,
      )

      if (paths.length > 0) {
        const { error: storageError } = await supabase.storage
          .from(BUCKET)
          .remove(paths)

        assertNoError(storageError)
      }

      // The RPC deletes the row, which cascades to the media rows, and records the tombstone with the reason.
      const { error } = await supabase.rpc('delete_testimony_copy', {
        p_id: id,
        p_reason: reason,
      })

      assertNoError(error)
    },

    async listIds() {
      const ids: string[] = []

      for (let from = 0; ; from += ID_PAGE_SIZE) {
        const { data, error } = await supabase
          .from(TABLE)
          .select('id')
          .eq('user_id', userId)
          .order('id')
          .range(from, from + ID_PAGE_SIZE - 1)

        assertNoError(error)

        const page = (data ?? []) as { id: string }[]
        ids.push(...page.map(item => item.id))

        if (page.length < ID_PAGE_SIZE) {
          return ids
        }
      }
    },

    async listTombstones(afterSeq: number, limit: number) {
      const { data, error } = await supabase
        .from(TOMBSTONE_TABLE)
        .select('seq, testimony_id, reason')
        .eq('user_id', userId)
        .gt('seq', afterSeq)
        .order('seq', { ascending: true })
        .limit(limit)

      assertNoError(error)

      return (
        (data ?? []) as {
          seq: number | string
          testimony_id: string
          reason: TombstoneReason
        }[]
      ).map((row): RemoteTombstone => ({
        // bigint columns can come back as strings, so convert before the device stores the cursor.
        seq: Number(row.seq),
        testimonyId: row.testimony_id,
        reason: row.reason,
      }))
    },

    async listChanged(since: string | null, limit: number) {
      let query = supabase.from(TABLE).select(ROW_COLUMNS).eq('user_id', userId)

      if (since !== null) {
        query = query.gt('updated_at', since)
      }

      const { data, error } = await query
        .order('updated_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(limit)

      assertNoError(error)

      return ((data ?? []) as RemoteTestimonyRow[]).map(toRemoteRow)
    },

    async removeStoragePaths(paths: string[]) {
      const { error } = await supabase.storage.from(BUCKET).remove(paths)

      assertNoError(error)

      // Storage objects can't cascade, so drop the photo rows that point at them. Otherwise the next
      // photo for the testimony would clash with the old row's position.
      const { error: rowError } = await supabase
        .from(MEDIA_TABLE)
        .delete()
        .eq('user_id', userId)
        .in('storage_path', paths)

      assertNoError(rowError)
    },

    async uploadPhoto(storagePath: string, fileName: string) {
      // Read the prepared JPEG from the device. The upload replaces any earlier object at this path.
      const file = new File(photoFileUri(fileName))

      if (!file.exists) {
        throw new MissingPhotoFileError(fileName)
      }

      const bytes = new Uint8Array(await file.arrayBuffer())

      const { error } = await supabase.storage
        .from(BUCKET)
        .upload(storagePath, bytes, { contentType: 'image/jpeg', upsert: true })

      assertNoError(error)
    },

    async listPhotos() {
      // PostgREST returns at most 1000 rows per request. That covers one photo per testimony for now.
      const { data, error } = await supabase
        .from(MEDIA_TABLE)
        .select(
          'id, testimony_id, storage_path, width, height, blurhash, focus_x, focus_y',
        )
        .eq('user_id', userId)

      assertNoError(error)

      return (
        (data ?? []) as {
          id: string
          testimony_id: string
          storage_path: string
          width: number | null
          height: number | null
          blurhash: string | null
          focus_x: number
          focus_y: number
        }[]
      ).map((row): RemotePhotoRow => ({
        id: row.id,
        testimonyId: row.testimony_id,
        storagePath: row.storage_path,
        width: row.width,
        height: row.height,
        blurhash: row.blurhash,
        focusX: row.focus_x,
        focusY: row.focus_y,
      }))
    },

    async downloadPhoto(mediaId: string, storagePath: string) {
      const { data, error } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(storagePath, SIGNED_URL_SECONDS)

      assertNoError(error)

      const signedUrl = data?.signedUrl

      if (signedUrl === undefined) {
        throw new Error('Photo signed URL was not returned')
      }

      // Same folder as the photos this device prepares, so the file is found the same way.
      const directory = new Directory(Paths.document, 'testimony-media')
      directory.create({ intermediates: true, idempotent: true })

      const fileName = photoFileName(mediaId)
      const destination = new File(photoFileUri(fileName))
      if (destination.exists) {
        destination.delete()
      }

      await File.downloadFileAsync(signedUrl, destination)

      return fileName
    },

    async savePhoto(row: RemotePhotoWrite) {
      const { error } = await supabase.from(MEDIA_TABLE).upsert(
        {
          id: row.id,
          testimony_id: row.testimonyId,
          user_id: userId,
          position: 0,
          kind: 'image',
          storage_path: row.storagePath,
          width: row.width,
          height: row.height,
          blurhash: row.blurhash,
          focus_x: row.focusX,
          focus_y: row.focusY,
        },
        { onConflict: 'id' },
      )

      assertNoError(error)
    },
  }
}
