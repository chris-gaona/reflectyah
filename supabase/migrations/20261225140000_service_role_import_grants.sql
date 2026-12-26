-- The service role needs table privileges for the tojisp import (migration/import-testimonies.mjs).
-- It bypasses row-level security, so these grants only add table access for the server key.
-- Without them, Postgres rejects the import with "permission denied" (42501).
-- Kept permanently so the import can be rerun for dev and prod. Supabase grants service_role these by default.
-- Apply with `supabase db push --remote` (see supabase/README.md).

grant select, insert, update on public.profiles to service_role;
grant select, insert, update on public.testimonies to service_role;
grant select, insert, update on public.testimony_media to service_role;
