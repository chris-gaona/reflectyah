-- Closes a gap in testimony_media_update_own. The update policy checked who owns the photo row, but not who
-- owns the testimony the row is moved to. A signed-in user could attach their photo to another user's testimony
-- by changing testimony_id and storage_path together. The insert policy already checks the testimony's owner,
-- and this makes update do the same.
-- Apply with `supabase db push --remote` (see supabase/README.md). Only the developer runs db push.

-- Removes the old update policy. Dropping it first is needed, because create policy won't replace an existing one.
drop policy "testimony_media_update_own" on public.testimony_media;

-- Creates the new update policy. It applies to the update command only, for signed-in users (authenticated role).
create policy "testimony_media_update_own"
  on public.testimony_media for update to authenticated
  -- USING: which existing rows the caller may update. Only photos they own.
  using (user_id = auth.uid())
  -- WITH CHECK: the row as it will look after the update must also pass. This is what closes the gap.
  with check (
    -- The photo must still belong to the caller, as before.
    user_id = auth.uid()
    -- The photo's testimony_id must be a testimony the caller owns, the same rule as the insert policy.
    -- This subquery is itself filtered by testimonies' RLS, so it only finds the caller's own testimonies.
    and exists (
      -- Looks for a testimony whose id matches the photo's new testimony_id...
      select 1 from public.testimonies t
      -- ...and whose owner is the caller. If none is found, the update is refused.
      where t.id = testimony_id and t.user_id = auth.uid()
    )
  );
