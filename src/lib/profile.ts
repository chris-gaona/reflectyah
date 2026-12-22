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
  return data?.full_name ?? null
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
  listeners.forEach(listener => listener())
}
