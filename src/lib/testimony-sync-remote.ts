import { supabase } from './supabase'
import type {
  RemoteTestimonyRow,
  RemoteTestimonyWrite,
  TestimonyRemote,
} from './testimony-sync'

const TABLE = 'testimonies'
const MEDIA_TABLE = 'testimony_media'
const BUCKET = 'testimony-media'

// PostgREST returns at most 1000 rows per request by default. Id listing pages through that limit.
const ID_PAGE_SIZE = 1000

const ROW_COLUMNS =
  'id, title, body, occurred_year, occurred_month, created_at, updated_at, deleted_at'

// Postgres timestamps can carry microseconds. The device stores milliseconds, so truncate to match.
export function normalizeTimestamp(value: string): string {
  return new Date(value).toISOString()
}

function toRemoteRow(raw: RemoteTestimonyRow): RemoteTestimonyRow {
  return {
    ...raw,
    created_at: normalizeTimestamp(raw.created_at),
    updated_at: normalizeTimestamp(raw.updated_at),
    deleted_at:
      raw.deleted_at === null ? null : normalizeTimestamp(raw.deleted_at),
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
        .select('updated_at, deleted_at')

      assertNoError(error)

      const first = (
        data as { updated_at: string; deleted_at: string | null }[] | null
      )?.[0]

      if (first === undefined) {
        return { status: 'missing' }
      }

      if (first.deleted_at !== null) {
        return { status: 'deleted' }
      }

      return {
        status: 'updated',
        updatedAt: normalizeTimestamp(first.updated_at),
      }
    },

    async softDelete(id: string, deletedAt: string) {
      const { error } = await supabase
        .from(TABLE)
        .update({ deleted_at: deletedAt })
        .eq('id', id)
        .eq('user_id', userId)

      assertNoError(error)
    },

    async deleteCopy(id: string) {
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

      // Deleting the row cascades to the media rows.
      const { error } = await supabase
        .from(TABLE)
        .delete()
        .eq('id', id)
        .eq('user_id', userId)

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
    },
  }
}
