-- Blurhash placeholder for profile photos. The app computes a short hash from the
-- cropped photo at upload time and shows it while the real image loads.
-- Apply with `supabase db push --remote` (see supabase/README.md). Don't edit the table in the dashboard.

-- Adds the column to the existing profiles table. Null means no hash (no photo, or hashing failed).
alter table public.profiles
  -- The hash string from expo-image's generateBlurhashAsync, for example about 28 characters at 4x3.
  add column avatar_blurhash text,
  -- Keeps the stored value within a sane length. The app only produces 4x3 hashes (about 28 characters), so 100 leaves room.
  add constraint profiles_avatar_blurhash_length check (
    avatar_blurhash is null or char_length(avatar_blurhash) between 6 and 100
  );
