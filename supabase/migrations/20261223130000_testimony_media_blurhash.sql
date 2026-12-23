-- Blurhash placeholder for testimony photos. The app computes a short hash from the prepared photo
-- and shows it while the real image loads, the same way profile photos do.
-- Apply with `supabase db push --remote` (see supabase/README.md). Don't edit the table in the dashboard.

-- Adds the column to the existing testimony_media table. Null means no hash (hashing failed, or the photo was saved before hashing existed).
alter table public.testimony_media
  -- The hash string from expo-image's generateBlurhashAsync at 4x3, about 28 characters.
  add column blurhash text,
  -- Same length rule as profile photos. The app only produces 4x3 hashes, so 100 leaves room.
  add constraint testimony_media_blurhash_length check (
    blurhash is null or char_length(blurhash) between 6 and 100
  );
