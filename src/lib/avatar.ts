import * as Sentry from '@sentry/react-native'
import { Image } from 'expo-image'

import { supabase } from './supabase'

// Profile photos. The bucket is private, so every read goes through a signed URL.
// Object layout and row rules are set in supabase/migrations/20261220130000_avatars.sql.
// The blurhash column is added in supabase/migrations/20261221120000_avatar_blurhash.sql.

const AVATAR_BUCKET = 'avatars'

// One hour. The hook re-signs before this runs out.
export const AVATAR_URL_TTL_SECONDS = 60 * 60

// Blurhash detail: 4 across and 3 down. Small enough to store, detailed enough to hint at the photo.
const AVATAR_BLURHASH_COMPONENTS: [number, number] = [4, 3]

export type AvatarProfile = {
  avatarPath: string | null
  // Null when the photo has no placeholder hash (for example, one saved before hashing existed).
  avatarBlurhash: string | null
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
    .select('avatar_path, avatar_blurhash, updated_at')
    .eq('id', userId)
    .maybeSingle()

  if (error) {
    throw error
  }
  if (!data) {
    return null
  }
  return {
    avatarPath: data.avatar_path,
    avatarBlurhash: data.avatar_blurhash,
    updatedAt: data.updated_at,
  }
}

// Computes the placeholder hash on the device from the cropped photo's file URI.
// It is optional: if hashing fails, the photo still uploads and the placeholder is skipped.
export async function generateAvatarBlurhash(
  fileUri: string,
): Promise<string | null> {
  try {
    return await Image.generateBlurhashAsync(
      fileUri,
      AVATAR_BLURHASH_COMPONENTS,
    )
  } catch (error) {
    Sentry.captureException(error, { tags: { feature: 'avatar-blurhash' } })
    return null
  }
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

// Uploads a 512 px JPEG (base64) and points the profile at it, with its placeholder hash.
// The object goes up first, so the profile never points at a file that doesn't exist.
export async function uploadAvatar(
  userId: string,
  jpegBase64: string,
  blurhash: string | null,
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
    .upsert(
      { id: userId, avatar_path: path, avatar_blurhash: blurhash },
      { onConflict: 'id' },
    )
    .select('updated_at')
    .single()
  if (error) {
    throw error
  }

  notifyAvatarChanged()
  return {
    avatarPath: path,
    avatarBlurhash: blurhash,
    updatedAt: data.updated_at,
  }
}

// Clears the profile pointer first, then deletes the object. If the object delete
// fails, the user sees no photo and the file is overwritten on the next upload.
export async function removeAvatar(userId: string): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({ avatar_path: null, avatar_blurhash: null })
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
