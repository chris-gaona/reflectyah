-- Profile photos. Each signed-in user has at most one avatar, stored in a
-- private bucket at {user_id}/avatar.jpg. Anonymous users have no profile row.
-- Apply with `supabase db push` (see supabase/README.md). Don't edit the bucket in the dashboard.

-- Private bucket: photos are only read through signed URLs.
-- Creates a row in storage.buckets, the table that lists Supabase Storage buckets.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
-- The new bucket's values, in the same column order as the list above:
-- id and name 'avatars'; public false (nothing is readable without a signed URL);
-- a 2 MB size limit (2097152 bytes); and only JPEG uploads allowed.
values ('avatars', 'avatars', false, 2097152, array['image/jpeg'])
-- Makes the statement safe to re-run: if the bucket already exists, do nothing.
on conflict (id) do nothing;

-- The profile table. One row per signed-in user, keyed by their auth user id.
create table public.profiles (
  -- The user's id from auth.users. It is the primary key, so there is at most one row per user.
  -- "references ... on delete cascade" removes this row when the auth user is deleted.
  id uuid primary key references auth.users (id) on delete cascade,
  -- Object path inside the avatars bucket, or null when there is no photo.
  avatar_path text,
  -- When the row last changed. The app adds this to the photo URL so a new photo isn't served from cache.
  updated_at timestamptz not null default now(),
  -- A user can only point at their own avatar object.
  -- Null is allowed (no photo). Otherwise the path must be exactly "<their id>/avatar.jpg".
  constraint profiles_avatar_path_owned check (
    -- Casts the UUID to text so it can be concatenated with the rest of the path.
    avatar_path is null or avatar_path = auth.uid()::text || '/avatar.jpg'
  )
);

-- Turns on row-level security, so the policies below decide who can see or change each row.
-- With it on and no matching policy, a request is denied.
alter table public.profiles enable row level security;

-- Insert, update, and select are limited to the caller's own row. Deletion of
-- the row happens only through the auth.users cascade (delete-account).
-- Lets a signed-in user read only the row whose id matches their own auth id.
create policy "profiles_select_own"
  -- Applies to the profiles table, for SELECT queries only.
  on public.profiles for select
  -- Only the signed-in role. Anonymous (not signed in) requests don't match this policy.
  to authenticated
  -- The row filter: a row is visible only when its id equals the caller's auth id.
  using (id = auth.uid());

-- Lets a signed-in user insert a row only for themselves.
create policy "profiles_insert_own"
  -- Applies to inserts on profiles.
  on public.profiles for insert
  -- Signed-in users only.
  to authenticated
  -- The check for new rows: the id being inserted must be the caller's own id.
  with check (id = auth.uid());

-- Lets a signed-in user change only their own row, and keeps it theirs after the change.
create policy "profiles_update_own"
  -- Applies to updates on profiles.
  on public.profiles for update
  -- Signed-in users only.
  to authenticated
  -- Which existing rows can be updated: only the caller's own row.
  using (id = auth.uid())
  -- The row after the update must still have the caller's id, so a user can't hand their row to someone else.
  with check (id = auth.uid());

-- Keeps updated_at honest so the app can use it to refresh cached avatar URLs.
-- Creates (or replaces) a function that sets updated_at to the current time.
create or replace function public.set_profiles_updated_at()
-- A trigger function must return the special type "trigger".
returns trigger
-- Written in PL/pgSQL, Postgres's procedural language.
language plpgsql
-- Empty search path, so every table and function name must be fully qualified. Protects against hijacking.
set search_path = ''
-- The function body starts here and runs until the matching $$ below.
as $$
begin
  -- For the row being saved (new), set updated_at to the current time.
  new.updated_at := now();
  -- Return the changed row so the update goes through with the new timestamp.
  return new;
end;
$$;

-- Runs the function above before every update to a profile row.
create trigger profiles_set_updated_at
  -- Fires before the update is written, so the change to updated_at is saved with it.
  before update on public.profiles
  -- Once per updated row, not once per statement.
  for each row execute function public.set_profiles_updated_at();

-- Storage: a signed-in user can only touch objects inside their own folder.
-- Read policy on storage.objects (the table that holds every stored file).
create policy "avatars_select_own"
  -- Applies to reads of storage objects.
  on storage.objects for select
  -- Signed-in users only.
  to authenticated
  -- Visible only when the object is in the avatars bucket AND its first folder name is the caller's id.
  using (
    bucket_id = 'avatars'
    -- storage.foldername splits the object path into folder parts. [1] is the first folder, e.g. "<user id>" in "<user id>/avatar.jpg".
    -- Casts the UUID to text so it can be compared with the folder name.
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Upload policy: a user can only create files in their own folder.
create policy "avatars_insert_own"
  -- Applies to new objects.
  on storage.objects for insert
  -- Signed-in users only.
  to authenticated
  -- The new object must be in the avatars bucket and inside the caller's own folder.
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Replace policy: a user can only overwrite files in their own folder (upsert uses this).
create policy "avatars_update_own"
  -- Applies to changes to existing objects.
  on storage.objects for update
  -- Signed-in users only.
  to authenticated
  -- Which existing objects can be changed: only files in the caller's own folder in the avatars bucket.
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  -- The object after the change must still be in the caller's folder.
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Delete policy: a user can only remove files from their own folder (remove-photo uses this).
create policy "avatars_delete_own"
  -- Applies to deletes of storage objects.
  on storage.objects for delete
  -- Signed-in users only.
  to authenticated
  -- Only files in the caller's own folder in the avatars bucket can be deleted.
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
