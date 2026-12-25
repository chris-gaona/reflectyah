-- Keeps tombstone seq order the same as commit order. Without this, two deletes can commit in the opposite
-- order to their seq values, and a device that pulls between the two commits can skip the earlier tombstone.
-- The fix: the trigger takes a transaction-level lock before it inserts, so tombstone writers queue up and
-- each one commits before the next one starts. The lock is released when the transaction ends.
-- Apply with `supabase db push --remote` (see supabase/README.md). Only the developer runs db push.

-- Replaces the trigger function from 20261223120000_testimony_tombstones.sql. The body is the same apart from the lock.
create or replace function public.write_testimony_tombstone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Account deletion clears its rows without tombstones. It returns before the lock, so it doesn't queue behind other writers.
  if coalesce(current_setting('reflectyah.skip_testimony_tombstone', true), '') = 'on' then
    return old;
  end if;

  -- Takes a lock that lasts until the end of this transaction. Another transaction that deletes a testimony
  -- waits here until this one commits, so its seq is always higher than this one's, and it becomes visible after it.
  -- hashtext turns the name into a number, since advisory locks use numbers. Any fixed number works, as long as
  -- nothing else in the database uses the same one.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('reflectyah.testimony_tombstones'));

  -- Record the removal of the row being deleted (old is the deleted row).
  insert into public.testimony_tombstones (testimony_id, user_id, reason)
  values (
    old.id,
    old.user_id,
    -- The reason comes from the transaction setting. Anything other than 'device_only' is recorded as 'deleted'.
    case
      when coalesce(current_setting('reflectyah.tombstone_reason', true), '') = 'device_only' then 'device_only'
      else 'deleted'
    end
  );

  -- For an AFTER trigger the return value is ignored, but returning old is the usual convention.
  return old;
end;
$$;
