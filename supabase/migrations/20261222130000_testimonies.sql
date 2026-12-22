-- Testimonies saved to a signed-in user's account, plus their single photo.
-- The app is offline-first: rows are created on the device and pushed here when sync is on.
-- Apply with `supabase db push --remote` (see supabase/README.md). Don't edit the bucket in the dashboard.

-- Private bucket for testimony photos. Objects are only read through signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('testimony-media', 'testimony-media', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

-- One row per testimony. The id is generated on the device so a testimony can be created offline.
create table public.testimonies (
  -- Client-generated UUID, so the same id exists on the device before the first sync.
  id uuid primary key,
  -- Owner. Deleting the auth user removes their testimonies.
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Optional title. The length limit is a starting value; tune after testing.
  title text,
  constraint testimonies_title_length check (title is null or char_length(title) between 1 and 200),
  -- The story is required. 10,000 characters for now.
  body text not null,
  constraint testimonies_body_length check (char_length(body) between 1 and 10000),
  -- Month and year the testimony happened. Both are set or both are null.
  occurred_year integer,
  occurred_month integer,
  constraint testimonies_occurred_range check (
    (occurred_year is null and occurred_month is null)
    or (occurred_year between 1900 and 2100 and occurred_month between 1 and 12)
  ),
  -- When the device created the testimony. The device sends it, so it reflects the time the user wrote it.
  created_at timestamptz not null default now(),
  -- Set by the trigger below on every change. Used for last-edit-wins, so the device clock is not trusted.
  updated_at timestamptz not null default now(),
  -- Soft delete. The app hides rows with this set, and a scheduled job purges them later.
  deleted_at timestamptz
);

-- Lists a user's testimonies, newest first.
create index testimonies_user_created_idx on public.testimonies (user_id, created_at desc);

-- One photo per testimony for now. The table allows more, so a later paid tier only changes the limit.
create table public.testimony_media (
  id uuid primary key,
  testimony_id uuid not null references public.testimonies (id) on delete cascade,
  -- Owner, kept on the row so the policies don't need a join.
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Display order within the testimony. 0 is the first photo.
  position integer not null default 0,
  constraint testimony_media_position_range check (position >= 0),
  constraint testimony_media_one_per_position unique (testimony_id, position),
  -- Only photos for now. Video will add another value here.
  kind text not null default 'image',
  constraint testimony_media_kind check (kind in ('image')),
  -- Object path in the bucket. It must sit inside the owner's folder for the testimony.
  storage_path text not null,
  constraint testimony_media_path_owned check (
    storage_path = user_id::text || '/' || testimony_id::text || '/' || id::text || '.jpg'
  ),
  width integer,
  height integer,
  created_at timestamptz not null default now()
);

create index testimony_media_testimony_idx on public.testimony_media (testimony_id);

-- Sets updated_at to the server time on every change, so the server decides which edit is newest.
create or replace function public.set_testimonies_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger testimonies_set_updated_at
  before update on public.testimonies
  for each row execute function public.set_testimonies_updated_at();

-- Row-level security: the policies below decide who can see or change each row.
alter table public.testimonies enable row level security;
alter table public.testimony_media enable row level security;

-- Anonymous users can't use testimonies at all. The claim is missing or false for real accounts,
-- and only an explicit true blocks, so "is not true" is used instead of "is false".
-- Restrictive policies must pass in addition to the permissive ones below.
create policy "testimonies_block_anonymous"
  on public.testimonies as restrictive for all to authenticated
  using ((auth.jwt() ->> 'is_anonymous')::boolean is not true)
  with check ((auth.jwt() ->> 'is_anonymous')::boolean is not true);

create policy "testimonies_select_own"
  on public.testimonies for select to authenticated
  using (user_id = auth.uid());

create policy "testimonies_insert_own"
  on public.testimonies for insert to authenticated
  with check (user_id = auth.uid());

create policy "testimonies_update_own"
  on public.testimonies for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Delete is used when a testimony is moved to "Only on this device". The app removes the server copy then.
create policy "testimonies_delete_own"
  on public.testimonies for delete to authenticated
  using (user_id = auth.uid());

create policy "testimony_media_block_anonymous"
  on public.testimony_media as restrictive for all to authenticated
  using ((auth.jwt() ->> 'is_anonymous')::boolean is not true)
  with check ((auth.jwt() ->> 'is_anonymous')::boolean is not true);

create policy "testimony_media_select_own"
  on public.testimony_media for select to authenticated
  using (user_id = auth.uid());

-- A photo can only be attached to a testimony the caller owns.
create policy "testimony_media_insert_own"
  on public.testimony_media for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.testimonies t
      where t.id = testimony_id and t.user_id = auth.uid()
    )
  );

create policy "testimony_media_update_own"
  on public.testimony_media for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "testimony_media_delete_own"
  on public.testimony_media for delete to authenticated
  using (user_id = auth.uid());

-- Table privileges. RLS only filters rows, so each role also needs these grants (see supabase/README.md).
grant select, insert, update, delete on public.testimonies to authenticated;
grant select, insert, update, delete on public.testimony_media to authenticated;

-- Storage: a signed-in, non-anonymous user can only touch objects in their own folder.
create policy "testimony_media_storage_select_own"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'testimony-media'
    and (storage.foldername(name))[1] = auth.uid()::text
    and (auth.jwt() ->> 'is_anonymous')::boolean is not true
  );

create policy "testimony_media_storage_insert_own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'testimony-media'
    and (storage.foldername(name))[1] = auth.uid()::text
    and (auth.jwt() ->> 'is_anonymous')::boolean is not true
  );

create policy "testimony_media_storage_update_own"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'testimony-media'
    and (storage.foldername(name))[1] = auth.uid()::text
    and (auth.jwt() ->> 'is_anonymous')::boolean is not true
  )
  with check (
    bucket_id = 'testimony-media'
    and (storage.foldername(name))[1] = auth.uid()::text
    and (auth.jwt() ->> 'is_anonymous')::boolean is not true
  );

-- Delete is needed so a photo can be removed when its testimony is moved to "Only on this device".
create policy "testimony_media_storage_delete_own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'testimony-media'
    and (storage.foldername(name))[1] = auth.uid()::text
    and (auth.jwt() ->> 'is_anonymous')::boolean is not true
  );
