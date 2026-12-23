-- The delete-account function reads testimony_media with the service role, to find photo paths before
-- it purges the testimonies. The table was granted only to authenticated, so that read failed with
-- "permission denied" (42501). The service role bypasses row-level security, so it needs only the grant.
grant select on public.testimony_media to service_role;
