-- Table privileges for signed-in users on profiles. RLS policies only filter rows;
-- the role also needs these grants, or Postgres rejects the query with "permission denied" (42501).
-- Apply with `supabase db push --remote` (see supabase/README.md).

-- Lets signed-in users read, create, and change profile rows. Row limits come from the RLS policies.
-- Delete is not granted: profile rows are removed only through the auth.users cascade.
grant select, insert, update on public.profiles to authenticated;
