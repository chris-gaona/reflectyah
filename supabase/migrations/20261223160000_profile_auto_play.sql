-- Read-results-aloud setting for the account page. Off until the user turns it on.
-- Apply with `supabase db push --remote` (see supabase/README.md). Don't edit the table in the dashboard.

-- Adds the column to the existing profiles table. Not null with a false default, so existing rows get off.
alter table public.profiles
  add column auto_play_search_results boolean not null default false;

-- No new grant is needed: profiles_grants (20261221130000) already grants select, insert, and update
-- on the whole table, and the existing row policies cover the new column.
