-- When the reader last checked or unchecked a day. The card shows the day with the latest value.
-- Synced with the rest of the progress row. Last write wins, as for the other columns.
alter table public.reading_progress add column current_at timestamptz null;
