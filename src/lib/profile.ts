import { supabase } from './supabase'

// Profile fields other than the photo. Row rules and the name limit are set in
// supabase/migrations/20261222120000_profile_full_name.sql.

// Longest full name the form and the database accept.
export const FULL_NAME_MAX_LENGTH = 100

// The account row and the change-name screen both show the name. A save notifies
// subscribers, so the row refreshes when the change-name screen closes.
const listeners = new Set<() => void>()

export function subscribeToFullNameChanges(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// The last name loaded or saved per user, kept in memory and in the expo-sqlite localStorage shim,
// so the account screen shows it at once on a cold start, including offline. null means no name is set.
const STORAGE_PREFIX = 'full-name-cache:'
const nameCache = new Map<string, string | null>()

function readSavedFullName(userId: string): string | null | undefined {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + userId)
    return raw === null ? undefined : (JSON.parse(raw) as string | null)
  } catch {
    return undefined
  }
}

// Returns undefined when no name has been saved for this user on this device yet.
export function getCachedFullName(userId: string): string | null | undefined {
  return nameCache.has(userId)
    ? nameCache.get(userId)
    : readSavedFullName(userId)
}

function saveFullNameCache(userId: string, name: string | null) {
  nameCache.set(userId, name)
  try {
    localStorage.setItem(STORAGE_PREFIX + userId, JSON.stringify(name))
  } catch {
    // Saving is best effort. The name still shows for this session.
  }
}

// Call when the user signs out or deletes the account, so their name isn't left on a shared device.
export function forgetFullName(userId: string) {
  nameCache.delete(userId)
  try {
    localStorage.removeItem(STORAGE_PREFIX + userId)
  } catch {
    // Nothing to remove if storage is unavailable.
  }
}

// Returns null when the user has no profile row yet, or no name has been set.
export async function fetchFullName(userId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('full_name')
    .eq('id', userId)
    .maybeSingle()

  if (error) {
    throw error
  }
  const name = data?.full_name ?? null
  saveFullNameCache(userId, name)
  return name
}

// Creates the profile row if it doesn't exist yet. Only full_name is sent, so the photo columns are left alone.
export async function saveFullName(
  userId: string,
  fullName: string,
): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .upsert({ id: userId, full_name: fullName }, { onConflict: 'id' })

  if (error) {
    throw error
  }
  saveFullNameCache(userId, fullName)
  listeners.forEach(listener => listener())
}
