-- Hard delete with tombstones. Replaces the soft delete from 20261222130000_testimonies.sql.
-- A delete removes the testimony and its photo rows. A tombstone records the removal, so other devices
-- learn about it on their next sync. Tombstones are kept one year (see purge_old_testimony_tombstones).
-- Apply with `supabase db push --remote` (see supabase/README.md). Storage objects are removed by the
-- app before the row is deleted, since SQL can't remove them.

-- One row per removal. seq only goes up, so a device keeps the last seq it read and asks for newer rows.
-- user_id has no foreign key on purpose: tombstones must not cascade away with the auth user.
create table public.testimony_tombstones (
  -- Identity column: the database assigns 1, 2, 3... on every insert. This is the sync cursor.
  seq bigint generated always as identity primary key,
  -- The id of the testimony that was removed. Not a foreign key, since the testimony row is gone.
  testimony_id uuid not null,
  -- The owner of the removed testimony. Used by RLS and by the device's pull.
  user_id uuid not null,
  -- 'deleted': the user deleted it. 'device_only': the user moved it to "Only on this device".
  reason text not null,
  -- Rejects any reason other than the two values above.
  constraint testimony_tombstones_reason check (reason in ('deleted', 'device_only')),
  -- When the removal happened. Used by the retention function. Defaults to the server time.
  removed_at timestamptz not null default now()
);

-- Speeds up the device's pull: all of one user's tombstones, in seq order, after a given seq.
create index testimony_tombstones_user_seq_idx on public.testimony_tombstones (user_id, seq);

-- Writes a tombstone for every removed testimony. Runs as the table owner so callers don't need insert rights.
create or replace function public.write_testimony_tombstone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Account deletion clears its rows without tombstones (see purge_testimony_data_for_account).
  -- The setting is read with missing_ok = true, so it is empty (not an error) when no one has set it.
  if coalesce(current_setting('reflectyah.skip_testimony_tombstone', true), '') = 'on' then
    -- Returning old lets the delete finish. No tombstone is written.
    return old;
  end if;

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

-- Runs the function above after every row deleted from testimonies, including rows removed by cascades.
create trigger testimonies_write_tombstone
  after delete on public.testimonies
  for each row execute function public.write_testimony_tombstone();

-- Rows soft-deleted by the earlier schema. Deleting them now writes their tombstones.
delete from public.testimonies where deleted_at is not null;

-- Removes the soft-delete column. Nothing reads it after this migration.
alter table public.testimonies drop column deleted_at;

-- The app calls this to remove a testimony and record why. The reason is set for this transaction only.
-- It runs as the caller, so RLS limits it to their own rows, and the photo rows cascade.
create or replace function public.delete_testimony_copy(p_id uuid, p_reason text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Only the two known reasons are accepted. Anything else stops the call with error 22023 (invalid parameter value).
  if p_reason not in ('deleted', 'device_only') then
    raise exception 'invalid tombstone reason' using errcode = '22023';
  end if;

  -- Stores the reason for the rest of this transaction. The trigger reads it when the row is deleted.
  -- The third argument true makes it local to this transaction, so it doesn't leak into other calls.
  perform set_config('reflectyah.tombstone_reason', p_reason, true);

  -- Deletes the caller's own testimony. If the id belongs to someone else, or doesn't exist, nothing is deleted.
  delete from public.testimonies
  where id = p_id and user_id = auth.uid();
end;
$$;

-- Only signed-in users may call this. The public and anonymous roles can't.
revoke execute on function public.delete_testimony_copy(uuid, text) from public, anon;
grant execute on function public.delete_testimony_copy(uuid, text) to authenticated;

-- Account deletion (delete-account function, service role). Removes the user's testimonies and tombstones
-- without writing new tombstones. The auth user's cascade then finds nothing left to delete.
create or replace function public.purge_testimony_data_for_account(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Tells the trigger to skip writing tombstones. The true argument limits it to this transaction.
  perform set_config('reflectyah.skip_testimony_tombstone', 'on', true);

  -- Clears the user's old tombstones, since the account is going away.
  delete from public.testimony_tombstones where user_id = p_user_id;
  -- Removes the user's testimonies. Their photo rows cascade. The trigger skips tombstones because of the setting above.
  delete from public.testimonies where user_id = p_user_id;
end;
$$;

-- Only the service role (the delete-account function) may call this. Signed-in users and anonymous users can't.
revoke execute on function public.purge_testimony_data_for_account(uuid) from public, anon, authenticated;
grant execute on function public.purge_testimony_data_for_account(uuid) to service_role;

-- Retention: removes tombstones older than one year. Deliberately not scheduled. Wire it up with pg_cron
-- later, after a few releases, if the developer decides to. Until then, tombstones are kept.
create or replace function public.purge_old_testimony_tombstones()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Holds how many rows the delete below removed.
  removed bigint;
begin
  -- Deletes every tombstone older than one year.
  delete from public.testimony_tombstones
  where removed_at < now() - interval '1 year';

  -- Stores the number of rows the last statement affected.
  get diagnostics removed = row_count;
  -- Returns that count to the caller.
  return removed;
end;
$$;

-- Not callable by signed-in or anonymous users. Only the database owner, or a scheduler running as it, can run it.
revoke execute on function public.purge_old_testimony_tombstones() from public, anon, authenticated;

-- Row-level security and grants. Devices read tombstones for their own account only.
-- Turns on row-level security, so the policies below decide which rows each role can see.
alter table public.testimony_tombstones enable row level security;

-- Blocks anonymous users from every operation on this table, whatever the other policies allow.
create policy "testimony_tombstones_block_anonymous"
  on public.testimony_tombstones as restrictive for all to authenticated
  -- Anonymous users have is_anonymous = true in their token. Only an explicit true blocks, so this lets everyone else through.
  using ((auth.jwt() ->> 'is_anonymous')::boolean is not true)
  with check ((auth.jwt() ->> 'is_anonymous')::boolean is not true);

-- A signed-in user can read only their own tombstones.
create policy "testimony_tombstones_select_own"
  on public.testimony_tombstones for select to authenticated
  using (user_id = auth.uid());

-- Removes all table rights from the anonymous and signed-in roles first, so nothing is allowed by default.
revoke all on public.testimony_tombstones from anon, authenticated;
-- Then grants read-only access to signed-in users. Writes happen only through the trigger and the RPCs above.
grant select on public.testimony_tombstones to authenticated;
