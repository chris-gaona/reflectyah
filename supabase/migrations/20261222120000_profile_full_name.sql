-- Full name for the account page. One free-text field, so names with one part, several parts,
-- or a family name first all fit. The app trims the value before saving.
-- Apply with `supabase db push --remote` (see supabase/README.md). Don't edit the table in the dashboard.

-- Adds the column to the existing profiles table. Null means no name has been set yet.
alter table public.profiles
  add column full_name text,
  -- Keeps the stored name non-empty and within 100 characters. The account form enforces the same limit.
  add constraint profiles_full_name_length check (
    full_name is null or char_length(full_name) between 1 and 100
  );

-- No new grant is needed: profiles_grants (20261221130000) already grants select, insert, and update
-- on the whole table, and the existing row policies cover the new column.
