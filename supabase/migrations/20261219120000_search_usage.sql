-- Daily Bible search quota, one row per user per day.
-- Clients cannot read or write this table directly. The only way in is
-- consume_search_quota(), which uses the caller's auth.uid().

create table public.search_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null default current_date,
  count integer not null default 0,
  primary key (user_id, day)
);

alter table public.search_usage enable row level security;

-- No policies on purpose: with RLS on and no policies, anon and
-- authenticated roles cannot touch the table directly.

-- Atomically counts one search for the caller. Returns true if the search
-- is allowed (count is now at or below p_limit), false if the limit is reached.
create or replace function public.consume_search_quota(p_limit integer)
-- Declares that the function will send back a simple true or false to your app.
returns boolean
-- Tells Postgres this function uses PL/pgSQL (Postgres's procedural language, which adds variables and if statements on top of standard SQL).
language plpgsql
-- Runs the function with the privileges of the user who created it (usually the database admin) rather than the user calling it. This lets the function safely update
-- search_usage even when Row Level Security blocks normal users from writing to the table.
security definer
-- A security best practice for security definer functions. It forces every table and function inside the code to use its explicit schema name
-- (like public.search_usage)
set search_path = ''
-- Marks the beginning of the function body (everything between $$ and $$ is treated as the code block).
as $$
-- Starts the section where local variables are defined before the logic runs.
declare
  -- Grabs the currently authenticated user's ID from their Supabase session token and stores it in a variable named v_user
  v_user uuid := auth.uid();
  -- Creates an empty integer variable (null by default) to hold the updated count later.
  v_count integer;
-- Marks the start of the executable logic.
begin
  -- Checks two failure cases upfront: either nobody is logged in (v_user is null), or an invalid limit like 0 or -5 was passed in.
  if v_user is null or p_limit < 1 then
    return false;
  end if;

  -- Prepares to insert a new row into public.search_usage, giving the table a short alias (u) so it's easier to reference below.
  insert into public.search_usage as u (user_id, day, count)
  -- If the user hasn't searched today, inserts a brand-new row with count = 1. 
  values (v_user, current_date, 1)
  -- If a row for (v_user, current_date) already exists, switches to an update instead of throwing a duplicate key error.
  on conflict (user_id, day)
  -- Increments the existing row's count by 1
  do update set count = u.count + 1
  -- The rate-limit gatekeeper. Postgres only performs the do update if the user's current count is strictly less than p_limit.
  -- If u.count is already equal to p_limit, Postgres skips the update completely and leaves the row untouched.
  where u.count < p_limit
  -- If a row was inserted or updated, its new count is saved into v_count. If the where u.count < p_limit condition blocked the update,
  -- zero rows were modified, so v_count remains null.
  returning u.count into v_count;

  -- Converts v_count into a boolean
  -- If v_count is null, the user has reached their limit and the function returns false. If v_count is not null, the user is still under
  -- the limit and the function returns true.
  return v_count is not null;
end;
-- Closes the function definition.
$$;

-- Revokes execute privileges on the function from the public role
revoke execute on function public.consume_search_quota(integer) from public;
-- Grants execute privileges on the function to the authenticated role—meaning users who have signed in and hold a valid JWT session token.
grant execute on function public.consume_search_quota(integer) to authenticated;
