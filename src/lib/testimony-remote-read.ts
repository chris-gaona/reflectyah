import { normalizeTimestamp } from './testimony-sync-remote'
import { supabase } from './supabase'
import { CENTERED } from './photo-focus'
import type { Testimony, TestimonyPhoto } from './testimony-types'

// Read-only access to a signed-in user's testimonies on the server, used by web.
// Web has no local database and never writes testimonies. Only synced testimonies exist on the server,
// so "Only on this device" testimonies never appear here.
//
// Web can't read the device's photo files, so each photo is shown from a signed URL made on every load.
// On web, a photo's localUri is that signed URL.

const COLUMNS =
  'id, user_id, title, body, occurred_year, occurred_month, created_at, updated_at'
const MEDIA_COLUMNS = 'id, testimony_id, storage_path, width, height, blurhash'
const BUCKET = 'testimony-media'
// Only used while the page is open, and every load makes new URLs, so an hour is plenty.
const SIGNED_URL_SECONDS = 60 * 60

type RemoteRow = {
  id: string
  user_id: string
  title: string | null
  body: string
  occurred_year: number | null
  occurred_month: number | null
  created_at: string
  updated_at: string
}

type RemoteMediaRow = {
  id: string
  testimony_id: string
  storage_path: string
  width: number | null
  height: number | null
  blurhash: string | null
}

function toTestimony(row: RemoteRow, photo: TestimonyPhoto | null): Testimony {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    body: row.body,
    occurredYear: row.occurred_year,
    occurredMonth: row.occurred_month,
    storage: 'synced',
    createdAt: normalizeTimestamp(row.created_at),
    updatedAt: normalizeTimestamp(row.updated_at),
    deletedAt: null,
    dirty: false,
    hasDraft: false,
    // The web copy is read-only and never runs sync, so it has no sync problems to show.
    syncError: null,
    needsReview: false,
    photo,
  }
}

// The first photo of each testimony the user owns, keyed by testimony id. A testimony whose photo
// can't be signed is left without one, rather than failing the whole list.
async function loadPhotos(
  userId: string,
  testimonyId?: string,
): Promise<Map<string, TestimonyPhoto>> {
  let query = supabase
    .from('testimony_media')
    .select(MEDIA_COLUMNS)
    .eq('user_id', userId)
    .eq('position', 0)

  if (testimonyId !== undefined) {
    query = query.eq('testimony_id', testimonyId)
  }

  const { data, error } = await query

  if (error !== null) {
    throw new Error(error.message)
  }

  const rows = (data ?? []) as RemoteMediaRow[]
  const photos = new Map<string, TestimonyPhoto>()

  if (rows.length === 0) {
    return photos
  }

  const { data: signed, error: signError } = await supabase.storage
    .from(BUCKET)
    .createSignedUrls(
      rows.map(row => row.storage_path),
      SIGNED_URL_SECONDS,
    )

  if (signError) {
    throw new Error(signError.message)
  }

  const urlByPath = new Map<string, string>()

  for (const item of signed ?? []) {
    if (item.path !== null && item.signedUrl !== null && item.error === null) {
      urlByPath.set(item.path, item.signedUrl)
    }
  }

  for (const row of rows) {
    const url = urlByPath.get(row.storage_path)

    if (url !== undefined) {
      photos.set(row.testimony_id, {
        id: row.id,
        localUri: url,
        storagePath: row.storage_path,
        width: row.width,
        height: row.height,
        blurhash: row.blurhash,
        // The server doesn't store the list crop yet, so a photo from the server starts centered.
        focusX: CENTERED,
        focusY: CENTERED,
      })
    }
  }

  return photos
}

// Newest first, the same order as the device list.
export async function listRemoteTestimonies(
  userId: string,
): Promise<Testimony[]> {
  const { data, error } = await supabase
    .from('testimonies')
    .select(COLUMNS)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (error !== null) {
    throw new Error(error.message)
  }

  const photos = await loadPhotos(userId)

  return ((data ?? []) as RemoteRow[]).map(row =>
    toTestimony(row, photos.get(row.id) ?? null),
  )
}

// Returns null when the testimony doesn't exist for this user, or it isn't synced.
export async function getRemoteTestimony(
  userId: string,
  id: string,
): Promise<Testimony | null> {
  const { data, error } = await supabase
    .from('testimonies')
    .select(COLUMNS)
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle()

  if (error !== null) {
    throw new Error(error.message)
  }

  if (data === null) {
    return null
  }

  const photos = await loadPhotos(userId, id)

  return toTestimony(data as RemoteRow, photos.get(id) ?? null)
}
