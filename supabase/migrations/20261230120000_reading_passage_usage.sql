-- Daily limit on passage requests for the reading plan, one row per user per day.
-- Same pattern as search_usage. Clients can't read or write this table directly.
-- The only way in is consume_passage_quota(), which uses the caller's auth.uid().

create table public.reading_passage_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null default current_date,
  count integer not null default 0,
  primary key (user_id, day)
);

alter table public.reading_passage_usage enable row level security;

-- No policies on purpose: with RLS on and no policies, anon and authenticated roles
-- cannot touch the table directly.

-- Counts one passage request for the caller. Returns how many are left today,
-- or null when the limit is already reached (or the caller isn't signed in).
create or replace function public.consume_passage_quota(p_limit integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_count integer;
begin
  if v_user is null or p_limit < 1 then
    return null;
  end if;

  insert into public.reading_passage_usage as u (user_id, day, count)
  values (v_user, current_date, 1)
  on conflict (user_id, day)
  do update set count = u.count + 1
  where u.count < p_limit
  returning u.count into v_count;

  if v_count is null then
    return null;
  end if;

  return p_limit - v_count;
end;
$$;

revoke execute on function public.consume_passage_quota(integer) from public;
grant execute on function public.consume_passage_quota(integer) to authenticated;
