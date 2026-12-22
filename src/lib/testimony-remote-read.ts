import { normalizeTimestamp } from './testimony-sync-remote'
import { supabase } from './supabase'
import type { Testimony } from './testimony-types'

// Read-only access to a signed-in user's testimonies on the server, used by web.
// Web has no local database and never writes testimonies. Only synced testimonies exist on the server,
// so "Only on this device" testimonies never appear here.

const COLUMNS =
  'id, user_id, title, body, occurred_year, occurred_month, created_at, updated_at'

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

// Photos aren't on web yet, so photo is always null here.
function toTestimony(row: RemoteRow): Testimony {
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
    photo: null,
  }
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

  return ((data ?? []) as RemoteRow[]).map(toTestimony)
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

  return data === null ? null : toTestimony(data as RemoteRow)
}
