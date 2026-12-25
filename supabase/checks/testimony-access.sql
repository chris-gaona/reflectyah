-- Access checks for testimonies, photos, tombstones, storage, and the delete functions.
--
-- Run this by hand in the Supabase SQL editor for the DEV project only. Never run it against production.
-- Everything happens inside one transaction, and the last step always raises an error on purpose,
-- so nothing is saved. The error text is the report: a count of passed and failed checks, then one
-- PASS or FAIL line per check. Look at every FAIL before launch: it is either an access gap or a check that needs fixing.
--
-- If an error appears before the report, a setup step failed (for example, the auth.users insert).
-- In that case the checks did not run. Fix the setup step first.
--
-- Users: A and B are signed-in accounts. C is an anonymous account (is_anonymous = true in its token).
-- Setup rows are inserted as the table owner, so RLS does not apply to them.

begin;

-- ---------- helpers ----------
-- Created in this transaction only. The final error rolls them back with everything else.
-- They live in the rls_check schema, not public. Supabase exposes public through the API, so the helpers
-- (one of which runs SQL text it is given) must not be reachable by anon or authenticated callers.
create schema rls_check;

create function rls_check.rls_check_record(p_name text, p_ok boolean, p_detail text default '')
returns void
language plpgsql
as $fn$
begin
  perform set_config(
    'reflectyah.check_results',
    coalesce(nullif(current_setting('reflectyah.check_results', true), ''), '')
      || case when p_ok then 'PASS ' else 'FAIL ' end
      || p_name
      || case when coalesce(p_detail, '') = '' then '' else ' (' || p_detail || ')' end
      || E'\n',
    true
  );
end;
$fn$;

-- Switches to a role. For signed-in or anonymous users, the token claims are set to that user.
create function rls_check.rls_check_act_as(p_role text, p_user uuid, p_anonymous boolean)
returns void
language plpgsql
as $fn$
begin
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', p_anonymous)::text,
    true
  );
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  execute format('set local role %I', p_role);
end;
$fn$;

-- Back to the owner role (postgres), which bypasses RLS. Used to read the real state after a check.
create function rls_check.rls_check_as_owner()
returns void
language plpgsql
as $fn$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end;
$fn$;

-- Passes when the count is between p_min and p_max. A permission error passes only when p_min is 0.
create function rls_check.rls_check_count(p_name text, p_sql text, p_min bigint, p_max bigint)
returns void
language plpgsql
as $fn$
declare
  n bigint;
begin
  execute p_sql into n;
  perform rls_check.rls_check_record(p_name, n between p_min and p_max, 'saw ' || n);
exception
  when insufficient_privilege then
    perform rls_check.rls_check_record(p_name, p_min = 0, 'permission denied');
  when others then
    perform rls_check.rls_check_record(p_name, false, sqlstate || ' ' || sqlerrm);
end;
$fn$;

-- Passes when the statement is refused with a permission or policy error (42501).
create function rls_check.rls_check_refused(p_name text, p_sql text)
returns void
language plpgsql
as $fn$
begin
  execute p_sql;
  perform rls_check.rls_check_record(p_name, false, 'was allowed');
exception
  when insufficient_privilege then
    perform rls_check.rls_check_record(p_name, true);
  when others then
    perform rls_check.rls_check_record(p_name, false, sqlstate || ' ' || sqlerrm);
end;
$fn$;

-- Passes when the statement changes no rows, or is refused. For updates and deletes that RLS can filter silently.
create function rls_check.rls_check_no_effect(p_name text, p_sql text)
returns void
language plpgsql
as $fn$
declare
  n bigint;
begin
  execute p_sql;
  get diagnostics n = row_count;
  perform rls_check.rls_check_record(p_name, n = 0, 'changed ' || n || ' row(s)');
exception
  when insufficient_privilege then
    perform rls_check.rls_check_record(p_name, true);
  when others then
    perform rls_check.rls_check_record(p_name, false, sqlstate || ' ' || sqlerrm);
end;
$fn$;

-- Passes when the statement changes exactly one row. These are positive controls: they show
-- the same user can do the thing they should be able to do, so a pass isn't just everything being blocked.
create function rls_check.rls_check_allowed(p_name text, p_sql text)
returns void
language plpgsql
as $fn$
declare
  n bigint;
begin
  execute p_sql;
  get diagnostics n = row_count;
  perform rls_check.rls_check_record(p_name, n = 1, 'changed ' || n || ' row(s)');
exception
  when others then
    perform rls_check.rls_check_record(p_name, false, sqlstate || ' ' || sqlerrm);
end;
$fn$;

-- Runs a call and ignores its outcome. The check reads the data afterwards instead.
create function rls_check.rls_check_call(p_sql text)
returns void
language plpgsql
as $fn$
begin
  execute p_sql;
exception
  when others then
    null;
end;
$fn$;

-- Passes when the call fails with the given error code.
create function rls_check.rls_check_error(p_name text, p_sql text, p_code text)
returns void
language plpgsql
as $fn$
begin
  execute p_sql;
  perform rls_check.rls_check_record(p_name, false, 'no error');
exception
  when others then
    perform rls_check.rls_check_record(p_name, sqlstate = p_code, 'got ' || sqlstate);
end;
$fn$;

-- Ends the run. Always raises, so the transaction is rolled back and the report is shown as the error.
create function rls_check.rls_check_finish()
returns void
language plpgsql
as $fn$
declare
  results text := coalesce(nullif(current_setting('reflectyah.check_results', true), ''), '(no checks ran)');
  total int := (select count(*) from regexp_split_to_table(results, E'\n') l where l <> '');
  failed int := (select count(*) from regexp_split_to_table(results, E'\n') l where l like 'FAIL %');
begin
  raise exception E'Testimony access checks: % passed, % failed. Nothing was saved.\n%',
    total - failed, failed, results;
end;
$fn$;

-- The checks run as anon and authenticated, so those roles need to reach the helpers. The schema is not exposed
-- through the API, so this does not make the helpers callable over HTTP.
grant usage on schema rls_check to anon, authenticated;
grant execute on all functions in schema rls_check to anon, authenticated;

-- ---------- setup (as the table owner) ----------

insert into auth.users (id, aud, role, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'authenticated', 'authenticated', 'rls-check-a@example.test'),
  ('b0000000-0000-0000-0000-00000000000b', 'authenticated', 'authenticated', 'rls-check-b@example.test'),
  ('c0000000-0000-0000-0000-00000000000c', 'authenticated', 'authenticated', null);

insert into public.testimonies (id, user_id, body) values
  ('a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'A own'),
  ('a1000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-00000000000a', 'A second'),
  ('b1000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'B own'),
  ('c1000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', 'C own');

insert into public.testimony_media (id, testimony_id, user_id, position, storage_path) values
  ('a2000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 0,
   'a0000000-0000-0000-0000-00000000000a/a1000000-0000-0000-0000-000000000001/a2000000-0000-0000-0000-000000000001.jpg'),
  ('b2000000-0000-0000-0000-000000000001', 'b1000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 0,
   'b0000000-0000-0000-0000-00000000000b/b1000000-0000-0000-0000-000000000001/b2000000-0000-0000-0000-000000000001.jpg');

insert into public.testimony_tombstones (testimony_id, user_id, reason) values
  ('a1000000-0000-0000-0000-000000000009', 'a0000000-0000-0000-0000-00000000000a', 'device_only'),
  ('b1000000-0000-0000-0000-000000000009', 'b0000000-0000-0000-0000-00000000000b', 'deleted');

insert into storage.objects (bucket_id, name) values
  ('testimony-media', 'b0000000-0000-0000-0000-00000000000b/b1000000-0000-0000-0000-000000000001/b2000000-0000-0000-0000-000000000001.jpg');

-- ---------- user A (signed in): testimonies ----------

select rls_check.rls_check_act_as('authenticated', 'a0000000-0000-0000-0000-00000000000a', false);

select rls_check.rls_check_count('A sees own testimonies',
  $q$select count(*) from public.testimonies where user_id = 'a0000000-0000-0000-0000-00000000000a'$q$, 2, 2);

select rls_check.rls_check_count('A cannot read B or C testimonies',
  $q$select count(*) from public.testimonies where id in ('b1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001')$q$, 0, 0);

select rls_check.rls_check_no_effect('A cannot change B testimony',
  $q$update public.testimonies set body = 'changed by A' where id = 'b1000000-0000-0000-0000-000000000001'$q$);

select rls_check.rls_check_no_effect('A cannot delete B testimony',
  $q$delete from public.testimonies where id = 'b1000000-0000-0000-0000-000000000001'$q$);

select rls_check.rls_check_refused('A cannot add a testimony for B',
  $q$insert into public.testimonies (id, user_id, body) values (gen_random_uuid(), 'b0000000-0000-0000-0000-00000000000b', 'planted')$q$);

select rls_check.rls_check_allowed('A can add own testimony',
  $q$insert into public.testimonies (id, user_id, body) values ('a1000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-00000000000a', 'A new')$q$);

select rls_check.rls_check_allowed('A can edit own testimony',
  $q$update public.testimonies set body = 'A edited' where id = 'a1000000-0000-0000-0000-000000000002'$q$);

-- ---------- user A: photos ----------

select rls_check.rls_check_count('A sees own photos',
  $q$select count(*) from public.testimony_media where user_id = 'a0000000-0000-0000-0000-00000000000a'$q$, 1, 1000);

select rls_check.rls_check_count('A cannot read B photo',
  $q$select count(*) from public.testimony_media where id = 'b2000000-0000-0000-0000-000000000001'$q$, 0, 0);

select rls_check.rls_check_no_effect('A cannot change B photo',
  $q$update public.testimony_media set position = 5 where id = 'b2000000-0000-0000-0000-000000000001'$q$);

select rls_check.rls_check_refused('A cannot add a photo to B testimony',
  $q$insert into public.testimony_media (id, testimony_id, user_id, position, storage_path) values ('a2000000-0000-0000-0000-000000000003', 'b1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 1, 'a0000000-0000-0000-0000-00000000000a/b1000000-0000-0000-0000-000000000001/a2000000-0000-0000-0000-000000000003.jpg')$q$);

select rls_check.rls_check_allowed('A can add a photo to own testimony',
  $q$insert into public.testimony_media (id, testimony_id, user_id, position, storage_path) values ('a2000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 1, 'a0000000-0000-0000-0000-00000000000a/a1000000-0000-0000-0000-000000000001/a2000000-0000-0000-0000-000000000002.jpg')$q$);

-- Expected to FAIL on the current migration: the update policy checks the photo's owner but not the owner of
-- the testimony it is moved to. A photo could be attached to someone else's testimony.
select rls_check.rls_check_no_effect('A cannot move own photo onto B testimony',
  $q$update public.testimony_media set testimony_id = 'b1000000-0000-0000-0000-000000000001', storage_path = 'a0000000-0000-0000-0000-00000000000a/b1000000-0000-0000-0000-000000000001/a2000000-0000-0000-0000-000000000002.jpg' where id = 'a2000000-0000-0000-0000-000000000002'$q$);

-- ---------- user A: tombstones ----------

select rls_check.rls_check_count('A sees own tombstones',
  $q$select count(*) from public.testimony_tombstones where user_id = 'a0000000-0000-0000-0000-00000000000a'$q$, 1, 1000);

select rls_check.rls_check_count('A cannot see B tombstones',
  $q$select count(*) from public.testimony_tombstones where user_id = 'b0000000-0000-0000-0000-00000000000b'$q$, 0, 0);

select rls_check.rls_check_refused('A cannot add a tombstone',
  $q$insert into public.testimony_tombstones (testimony_id, user_id, reason) values (gen_random_uuid(), 'a0000000-0000-0000-0000-00000000000a', 'deleted')$q$);

select rls_check.rls_check_no_effect('A cannot edit tombstones',
  $q$update public.testimony_tombstones set reason = 'device_only'$q$);

select rls_check.rls_check_no_effect('A cannot delete tombstones',
  $q$delete from public.testimony_tombstones$q$);

-- ---------- user A: delete function ----------

-- A tries to delete B's testimony through the function. The check below confirms it is still there.
select rls_check.rls_check_call($q$select public.delete_testimony_copy('b1000000-0000-0000-0000-000000000001', 'deleted')$q$);

select rls_check.rls_check_error('delete function rejects an unknown reason',
  $q$select public.delete_testimony_copy('a1000000-0000-0000-0000-000000000001', 'bogus')$q$, '22023');

-- A deletes its own testimony through the function. The check below confirms it is gone and tombstoned.
select rls_check.rls_check_call($q$select public.delete_testimony_copy('a1000000-0000-0000-0000-000000000003', 'deleted')$q$);

select rls_check.rls_check_as_owner();

select rls_check.rls_check_count('A cannot delete B testimony through the delete function',
  $q$select count(*) from public.testimonies where id = 'b1000000-0000-0000-0000-000000000001'$q$, 1, 1);

select rls_check.rls_check_count('A can delete own testimony through the delete function',
  $q$select count(*) from public.testimonies where id = 'a1000000-0000-0000-0000-000000000003'$q$, 0, 0);

select rls_check.rls_check_count('deleting through the function leaves a deleted tombstone',
  $q$select count(*) from public.testimony_tombstones where testimony_id = 'a1000000-0000-0000-0000-000000000003' and reason = 'deleted'$q$, 1, 1);

-- ---------- user A: account purge and retention (service role only) ----------

select rls_check.rls_check_act_as('authenticated', 'a0000000-0000-0000-0000-00000000000a', false);

select rls_check.rls_check_error('signed-in user cannot run the account purge',
  $q$select public.purge_testimony_data_for_account('b0000000-0000-0000-0000-00000000000b')$q$, '42501');

select rls_check.rls_check_error('signed-in user cannot run tombstone retention',
  $q$select public.purge_old_testimony_tombstones()$q$, '42501');

-- ---------- user A: storage ----------

select rls_check.rls_check_count('A cannot see B photo file',
  $q$select count(*) from storage.objects where bucket_id = 'testimony-media' and name like 'b0000000-0000-0000-0000-00000000000b/%'$q$, 0, 0);

select rls_check.rls_check_refused('A cannot upload into B folder',
  $q$insert into storage.objects (bucket_id, name) values ('testimony-media', 'b0000000-0000-0000-0000-00000000000b/b1000000-0000-0000-0000-000000000001/planted.jpg')$q$);

select rls_check.rls_check_allowed('A can upload into own folder',
  $q$insert into storage.objects (bucket_id, name) values ('testimony-media', 'a0000000-0000-0000-0000-00000000000a/a1000000-0000-0000-0000-000000000001/check.jpg')$q$);

-- ---------- user C (anonymous, signed in with the anonymous claim) ----------

select rls_check.rls_check_act_as('authenticated', 'c0000000-0000-0000-0000-00000000000c', true);

select rls_check.rls_check_refused('anonymous user cannot add a testimony',
  $q$insert into public.testimonies (id, user_id, body) values (gen_random_uuid(), 'c0000000-0000-0000-0000-00000000000c', 'anon')$q$);

select rls_check.rls_check_count('anonymous user cannot read own testimony',
  $q$select count(*) from public.testimonies where user_id = 'c0000000-0000-0000-0000-00000000000c'$q$, 0, 0);

select rls_check.rls_check_count('anonymous user sees no tombstones',
  $q$select count(*) from public.testimony_tombstones$q$, 0, 0);

select rls_check.rls_check_refused('anonymous user cannot upload a photo',
  $q$insert into storage.objects (bucket_id, name) values ('testimony-media', 'c0000000-0000-0000-0000-00000000000c/c1000000-0000-0000-0000-000000000001/check.jpg')$q$);

select rls_check.rls_check_call($q$select public.delete_testimony_copy('c1000000-0000-0000-0000-000000000001', 'deleted')$q$);

select rls_check.rls_check_as_owner();

select rls_check.rls_check_count('anonymous user cannot delete own testimony through the function',
  $q$select count(*) from public.testimonies where id = 'c1000000-0000-0000-0000-000000000001'$q$, 1, 1);

-- ---------- logged-out visitors (anon role, no token) ----------

select rls_check.rls_check_act_as('anon', null, false);

select rls_check.rls_check_count('logged-out visitors cannot read testimonies',
  $q$select count(*) from public.testimonies$q$, 0, 0);

select rls_check.rls_check_error('logged-out visitors cannot call the delete function',
  $q$select public.delete_testimony_copy('c1000000-0000-0000-0000-000000000001', 'deleted')$q$, '42501');

-- ---------- report ----------

select rls_check.rls_check_finish();

-- Not reached: rls_check_finish always raises, which rolls back the whole transaction.
