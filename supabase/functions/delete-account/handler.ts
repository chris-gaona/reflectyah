// Request handling for delete-account. No Deno APIs and no network code here:
// the entry point passes in the real Supabase clients, and tests pass in fakes.
// Order of work: method check, token check, look up the caller, remove their avatar and testimony photos,
// clear their testimony rows, delete the caller.

export type DeleteAccountDeps = {
  // Returns the user ID for a session token, or null if the token isn't a valid session.
  userIdForToken: (token: string) => Promise<string | null>
  // Removes the user's profile photo from the private avatars bucket. Storage files don't
  // cascade when the auth user is deleted, so this has to run first.
  removeAvatar: (userId: string) => Promise<void>
  // Removes the user's testimony photos from the private testimony-media bucket. Same reason as the avatar.
  removeTestimonyMedia: (userId: string) => Promise<void>
  // Deletes the user's testimony rows and tombstones without leaving new tombstones. Must run before deleteUser.
  purgeTestimonyData: (userId: string) => Promise<void>
  // Deletes that auth user. Related rows such as search_usage and profiles cascade on delete.
  deleteUser: (userId: string) => Promise<void>
}

export type DeleteAccountResponse =
  | { status: 200; body: { deleted: true } }
  | { status: 401 | 405; body: { error: string } }

// Only the caller's own account is deleted: the ID comes from their verified token, never from the request body.
export async function handleDeleteAccount(
  input: { method: string; authHeader: string | null },
  deps: DeleteAccountDeps,
): Promise<DeleteAccountResponse> {
  if (input.method !== 'POST') {
    return { status: 405, body: { error: 'method_not_allowed' } }
  }

  const token = input.authHeader?.replace(/^Bearer\s+/i, '') ?? ''
  if (token.length === 0) {
    return { status: 401, body: { error: 'unauthorized' } }
  }

  const userId = await deps.userIdForToken(token)
  if (userId === null) {
    return { status: 401, body: { error: 'unauthorized' } }
  }

  // Photos first. If one can't be removed, the account stays, so no photo is left behind.
  // Testimony photos are listed from their rows, so they go before the rows are purged.
  await deps.removeAvatar(userId)
  await deps.removeTestimonyMedia(userId)
  await deps.purgeTestimonyData(userId)
  await deps.deleteUser(userId)
  return { status: 200, body: { deleted: true } }
}
