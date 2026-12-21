import { supabase } from './supabase'

// Profile photos. The bucket is private, so every read goes through a signed URL.
// Object layout and row rules are set in supabase/migrations/20261220130000_avatars.sql.

const AVATAR_BUCKET = 'avatars'

// One hour. The hook re-signs before this runs out.
export const AVATAR_URL_TTL_SECONDS = 60 * 60

export type AvatarProfile = {
  avatarPath: string | null
  updatedAt: string
}

export function avatarPathFor(userId: string): string {
  return `${userId}/avatar.jpg`
}

// Decodes base64 into bytes without a native dependency. Hermes provides atob.
function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

// Anything that shows the avatar subscribes here, so an upload or removal in one
// place (the account screen) refreshes every other place (the search header).
const listeners = new Set<() => void>()

export function subscribeToAvatarChanges(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function notifyAvatarChanged() {
  listeners.forEach(listener => listener())
}

// Returns null when the user has no profile row yet.
export async function fetchAvatarProfile(
  userId: string,
): Promise<AvatarProfile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('avatar_path, updated_at')
    .eq('id', userId)
    .maybeSingle()

  if (error) {
    throw error
  }
  if (!data) {
    return null
  }
  return { avatarPath: data.avatar_path, updatedAt: data.updated_at }
}

export async function createAvatarSignedUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from(AVATAR_BUCKET)
    .createSignedUrl(path, AVATAR_URL_TTL_SECONDS)

  if (error) {
    throw error
  }
  return data.signedUrl
}

// Uploads a 512 px JPEG (base64) and points the profile at it. The object goes up
// first, so the profile never points at a file that doesn't exist.
export async function uploadAvatar(
  userId: string,
  jpegBase64: string,
): Promise<AvatarProfile> {
  const path = avatarPathFor(userId)

  const { error: uploadError } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(path, base64ToBytes(jpegBase64), {
      contentType: 'image/jpeg',
      upsert: true,
    })
  if (uploadError) {
    throw uploadError
  }

  const { data, error } = await supabase
    .from('profiles')
    .upsert({ id: userId, avatar_path: path }, { onConflict: 'id' })
    .select('updated_at')
    .single()
  if (error) {
    throw error
  }

  notifyAvatarChanged()
  return { avatarPath: path, updatedAt: data.updated_at }
}

// Clears the profile pointer first, then deletes the object. If the object delete
// fails, the user sees no photo and the file is overwritten on the next upload.
export async function removeAvatar(userId: string): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({ avatar_path: null })
    .eq('id', userId)
  if (error) {
    throw error
  }

  const { error: removeError } = await supabase.storage
    .from(AVATAR_BUCKET)
    .remove([avatarPathFor(userId)])
  if (removeError) {
    throw removeError
  }

  notifyAvatarChanged()
}
