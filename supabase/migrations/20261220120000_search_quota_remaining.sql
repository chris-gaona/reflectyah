-- Changes consume_search_quota to return how many searches the caller has left today.
-- It used to return only true or false. Returns null when the limit is already reached,
-- so the function can tell the app both "allowed, N left" and "denied".
-- The limit is passed in by the caller, so anonymous and signed-in users can get different limits.

drop function if exists public.consume_search_quota(integer);

create or replace function public.consume_search_quota(p_limit integer)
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

  -- Same atomic increment as before. The where clause skips the update once the limit is reached,
  -- so no row comes back and v_count stays null.
  insert into public.search_usage as u (user_id, day, count)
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

revoke execute on function public.consume_search_quota(integer) from public;
grant execute on function public.consume_search_quota(integer) to authenticated;
