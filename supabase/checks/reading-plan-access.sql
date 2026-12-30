-- Access checks for the reading plan: owner-only rows, anonymous blocking, and the passage quota table.
--
-- Run this by hand in the Supabase SQL editor for the DEV project only. Never run it against production.
-- Everything runs in one transaction, and the last step raises an error on purpose, so nothing is saved.
-- The error text is the report: one PASS or FAIL line per check. Look at every FAIL before launch.
--
-- Users: A and B are signed-in accounts. C is an anonymous account (is_anonymous = true in its token).
-- Setup rows are inserted as the table owner, so RLS doesn't apply to them.

begin;

create schema rls_check_reading;

create function rls_check_reading.record_check(p_name text, p_ok boolean, p_detail text default '')
returns void
language plpgsql
as $fn$
begin
  insert into rls_check_reading.results (name, ok, detail) values (p_name, p_ok, p_detail);
end;
$fn$;

create table rls_check_reading.results (name text, ok boolean, detail text);

-- The checks switch to the authenticated role, which needs access to this schema and table to record results.
-- These grants live only inside this transaction, so they are rolled back with everything else.
grant usage on schema rls_check_reading to authenticated;
grant select, insert on rls_check_reading.results to authenticated;
-- RLS is on, so the table is closed to anon and to any other role. Only the checks' own
-- authenticated session can write to it, and only inside this rolled-back transaction.
alter table rls_check_reading.results enable row level security;
create policy "checks record results" on rls_check_reading.results
  for all to authenticated using (true) with check (true);

-- Setup as the table owner, so RLS doesn't apply to the rows we create.
insert into auth.users (id, email, aud, role, is_anonymous)
values
  ('00000000-0000-0000-0000-00000000000a', 'rp-a@example.test', 'authenticated', 'authenticated', false),
  ('00000000-0000-0000-0000-00000000000b', 'rp-b@example.test', 'authenticated', 'authenticated', false),
  ('00000000-0000-0000-0000-00000000000c', null, 'authenticated', 'authenticated', true);

insert into public.reading_plan_choice (user_id, plan_id, start_date)
values
  ('00000000-0000-0000-0000-00000000000a', 'bible-1-year', '2027-01-01'),
  ('00000000-0000-0000-0000-00000000000b', 'bible-1-year', '2027-01-01');

insert into public.reading_progress (user_id, plan_id, day, completed_at)
values
  ('00000000-0000-0000-0000-00000000000a', 'bible-1-year', 1, now()),
  ('00000000-0000-0000-0000-00000000000b', 'bible-1-year', 1, now());

-- Impersonates a user for the statements that follow. is_anonymous comes from the token, as in production.
create function rls_check_reading.as_user(p_id uuid, p_anonymous boolean default false)
returns void
language plpgsql
as $fn$
begin
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated', 'is_anonymous', p_anonymous)::text,
    true
  );
  perform set_config('role', 'authenticated', true);
end;
$fn$;

-- A reads: sees only their own rows.
select rls_check_reading.as_user('00000000-0000-0000-0000-00000000000a');
select rls_check_reading.record_check(
  'owner A sees only own progress',
  (select count(*) from public.reading_progress) = 1
    and (select count(*) from public.reading_progress where user_id = '00000000-0000-0000-0000-00000000000b') = 0,
  'expected one visible row, owned by A'
);
select rls_check_reading.record_check(
  'owner A sees only own plan choice',
  (select count(*) from public.reading_plan_choice) = 1,
  'expected one visible row'
);

-- A can't write rows for B.
do $$
declare
  v_blocked boolean := false;
begin
  begin
    insert into public.reading_progress (user_id, plan_id, day) values ('00000000-0000-0000-0000-00000000000b', 'bible-1-year', 2);
  exception when others then
    v_blocked := true;
  end;
  perform rls_check_reading.record_check('A cannot insert progress for B', v_blocked, 'expected an error');
end $$;

-- A can't change B's plan choice. The update matches no rows under RLS, so nothing changes.
do $$
declare
  v_changed integer;
begin
  update public.reading_plan_choice set plan_id = 'hacked' where user_id = '00000000-0000-0000-0000-00000000000b';
  get diagnostics v_changed = row_count;
  perform rls_check_reading.record_check('A cannot update B plan choice', v_changed = 0, 'rows changed: ' || v_changed);
end $$;

-- There is no delete grant, so the app can't remove progress directly.
do $$
declare
  v_blocked boolean := false;
begin
  begin
    delete from public.reading_progress where user_id = '00000000-0000-0000-0000-00000000000a';
  exception when others then
    v_blocked := true;
  end;
  perform rls_check_reading.record_check('authenticated cannot delete progress', v_blocked, 'expected permission denied');
end $$;

-- C is anonymous: blocked from every reading table.
select rls_check_reading.as_user('00000000-0000-0000-0000-00000000000c', true);
select rls_check_reading.record_check(
  'anonymous user sees no progress rows',
  (select count(*) from public.reading_progress) = 0,
  'expected zero rows'
);
select rls_check_reading.record_check(
  'anonymous user sees no plan choice rows',
  (select count(*) from public.reading_plan_choice) = 0,
  'expected zero rows'
);

do $$
declare
  v_blocked boolean := false;
begin
  begin
    insert into public.reading_progress (user_id, plan_id, day) values ('00000000-0000-0000-0000-00000000000c', 'bible-1-year', 1);
  exception when others then
    v_blocked := true;
  end;
  perform rls_check_reading.record_check('anonymous user cannot insert progress', v_blocked, 'expected an error');
end $$;

-- The passage quota table is closed to clients. Only the quota function touches it.
select rls_check_reading.as_user('00000000-0000-0000-0000-00000000000a');
do $$
declare
  v_blocked boolean := false;
begin
  begin
    perform 1 from public.reading_passage_usage;
  exception when others then
    v_blocked := true;
  end;
  perform rls_check_reading.record_check('clients cannot read reading_passage_usage', v_blocked, 'expected permission denied');
end $$;

-- The quota function counts down and stops at the limit.
select rls_check_reading.record_check(
  'quota returns remaining, then null at the limit',
  (select public.consume_passage_quota(2)) = 1
    and (select public.consume_passage_quota(2)) = 0
    and (select public.consume_passage_quota(2)) is null,
  'expected 1, 0, then null for a limit of 2'
);

-- Account deletion: deleting the auth user removes that user's plan, progress, and quota rows.
-- Back to the table owner first, since deleting an auth user needs more than the authenticated role.
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
select rls_check_reading.record_check(
  'deleting an account removes its plan, progress and quota rows',
  (select count(*) from public.reading_plan_choice where user_id = '00000000-0000-0000-0000-00000000000a') = 0
    and (select count(*) from public.reading_progress where user_id = '00000000-0000-0000-0000-00000000000a') = 0
    and (select count(*) from public.reading_passage_usage where user_id = '00000000-0000-0000-0000-00000000000a') = 0,
  'expected no rows left for the deleted user'
);

-- Report. The last step always raises, so the transaction rolls back.
do $$
declare
  v_pass integer;
  v_fail integer;
  v_lines text;
begin
  select count(*) filter (where ok), count(*) filter (where not ok) into v_pass, v_fail from rls_check_reading.results;
  select string_agg(case when ok then 'PASS ' else 'FAIL ' end || name || coalesce(' (' || detail || ')', ''), E'\n' order by name)
    into v_lines
    from rls_check_reading.results;
  raise exception E'Reading plan access checks: % passed, % failed.\n%', v_pass, v_fail, v_lines;
end $$;

rollback;
