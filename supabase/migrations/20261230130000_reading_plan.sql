-- Reading plan progress and the active plan choice, for a signed-in user's account.
-- The app is offline-first: rows are written on the device and pushed here when online.
-- Apply with `supabase db push --remote` (see supabase/README.md).
--
-- Passage text is never stored here. It comes from API.Bible through the reading-passage function.

-- The active plan for a user, or none once it's stopped. One row per user, so switching plans is
-- a single upsert. Progress for every plan stays in reading_progress.
create table public.reading_plan_choice (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan_id text null,
  constraint reading_plan_choice_plan_id check (plan_id is null or char_length(plan_id) between 1 and 64),
  start_date date null,
  constraint reading_plan_choice_pair check ((plan_id is null) = (start_date is null)),
  -- Set by the trigger below on every change. Last write wins, so the device clock isn't trusted.
  updated_at timestamptz not null default now()
);

-- Check-offs and resume points. A row exists once a day has been checked off or has a resume point.
create table public.reading_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_id text not null,
  constraint reading_progress_plan_id check (char_length(plan_id) between 1 and 64),
  day integer not null,
  constraint reading_progress_day_range check (day >= 1),
  completed_at timestamptz null,
  resume_chapter integer null,
  resume_verse integer null,
  constraint reading_progress_resume_pair check (
    (resume_chapter is null and resume_verse is null)
    or (resume_chapter >= 1 and resume_verse >= 1)
  ),
  updated_at timestamptz not null default now(),
  primary key (user_id, plan_id, day)
);

-- Lists changes since a cursor when the device pulls.
create index reading_progress_user_updated_idx on public.reading_progress (user_id, updated_at);

-- Sets updated_at to the server time on every change.
create or replace function public.set_reading_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger reading_plan_choice_set_updated_at
  before insert or update on public.reading_plan_choice
  for each row execute function public.set_reading_updated_at();

create trigger reading_progress_set_updated_at
  before insert or update on public.reading_progress
  for each row execute function public.set_reading_updated_at();

alter table public.reading_plan_choice enable row level security;
alter table public.reading_progress enable row level security;

-- Anonymous users can't use the reading plan. Same rule as testimonies: only an explicit true blocks.
create policy "reading_plan_choice_block_anonymous"
  on public.reading_plan_choice as restrictive for all to authenticated
  using ((auth.jwt() ->> 'is_anonymous')::boolean is not true)
  with check ((auth.jwt() ->> 'is_anonymous')::boolean is not true);

create policy "reading_plan_choice_select_own"
  on public.reading_plan_choice for select to authenticated
  using (user_id = auth.uid());

create policy "reading_plan_choice_insert_own"
  on public.reading_plan_choice for insert to authenticated
  with check (user_id = auth.uid());

create policy "reading_plan_choice_update_own"
  on public.reading_plan_choice for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "reading_progress_block_anonymous"
  on public.reading_progress as restrictive for all to authenticated
  using ((auth.jwt() ->> 'is_anonymous')::boolean is not true)
  with check ((auth.jwt() ->> 'is_anonymous')::boolean is not true);

create policy "reading_progress_select_own"
  on public.reading_progress for select to authenticated
  using (user_id = auth.uid());

create policy "reading_progress_insert_own"
  on public.reading_progress for insert to authenticated
  with check (user_id = auth.uid());

create policy "reading_progress_update_own"
  on public.reading_progress for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Grants: RLS only filters rows, so each table needs a grant as well (supabase/README.md).
-- No delete grant: progress is never removed by the app. Account deletion cascades from auth.users.
grant select, insert, update on public.reading_plan_choice to authenticated;
grant select, insert, update on public.reading_progress to authenticated;
