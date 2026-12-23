-- Where the 16:9 list crop sits in a testimony photo, from 0 to 1 on each axis. 0.5 is centered.
-- The app moves it on one device and every other device shows the same crop.
-- Apply with `supabase db push --remote` (see supabase/README.md). Don't edit the table in the dashboard.

-- Existing photos get the centered default. Table grants already cover new columns, so no grant is needed.
alter table public.testimony_media
  add column focus_x double precision not null default 0.5,
  add column focus_y double precision not null default 0.5,
  add constraint testimony_media_focus_range check (
    focus_x between 0 and 1 and focus_y between 0 and 1
  );
