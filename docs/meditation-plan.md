# Meditation tracking and milestones: feature plan

Status: planned, not built. No code yet. Last updated 2027-01-01. Part of the ideas in [engagement-ideas.md](engagement-ideas.md), section "Meditation tracking and milestones". The screen is called "Reflection" in the app's current UI text (`src/app/meditation.tsx`), and this plan uses "meditation" for the feature. Open question 4 decides the user-facing word.

## What it is

A private log of the time a reader spends on a meditation session on a pinned verse. It shows quiet totals ("42 minutes this month") and a few fixed milestones that show once as a badge or short message. It is for the reader alone: nothing is ranked, compared, or shared, and the log never leaves the account. It deliberately does not include points, currency, leaderboards, streaks, or missed-session counts.

What exists today: the session timer, the 2/5/10/20 minute choice, the "no pause" rule, and the 10-second inactive grace period are built (`src/app/meditation.tsx`, `src/lib/meditation-settings.ts`). Nothing is recorded when a session ends. This plan adds the record.

## Decisions

Decisions recorded in [engagement-ideas.md](engagement-ideas.md). That file gives no dates for them.

- **Decided (undated): the log syncs to the account,** so history survives a reinstall or a new device. It is never visible to anyone else.
- **Decided (undated): private, no ranking.** No leaderboards, comparisons, or sharing of meditation totals. Milestones are personal only.
- **Decided (undated): rewards are a badge or short message, not points,** since points invite gaming.
- **Decided (undated): a session must reach a minimum length to count,** so starting and leaving it running can't inflate the total. The length itself is open question 1.
- **Decided (undated): no streak-loss pressure.** Same reasoning as the quiet counts in the engagement doc.
- **Decided (undated): no pause. Leaving the app ends the session at once,** and a brief inactive moment gets a 10-second grace period. The logged time is the time spent before ending.
- **Proposed 2027-01-01, awaiting confirmation: the log is stored on the device first and synced to the account, following the reading plan's offline-first pattern.** Reason: the reading plan already settled this pattern.
- **Proposed 2027-01-01, awaiting confirmation: the passage reference is not stored in v1.** Totals don't need it, and it adds personal data the log doesn't use.
- **Proposed 2027-01-01, awaiting confirmation: no reminders or notifications in v1.** Meditation reminders are not in the engagement doc. Add them later as a separate decision.

## Open questions

1. **Minimum counted length?** Recommendation: 60 seconds of counted time. Reason: the shortest plan is 2 minutes, so 60 seconds is a clear floor that rules out an accidental tap or a quick exit, and it still counts any real sitting.
2. **Is the 10-second grace period counted?** Recommendation: no. The clock stops at the moment the app went inactive, so the log only holds time spent on the screen. Reason: matches "time spent before ending".
3. **Can users delete log entries in v1?** Recommendation: no. Reason: there is no delete path in the engagement doc, and deletion would need tombstones (as testimonies do) to sync safely. Add it when a user asks for it.
4. **"Meditation" or "Reflection" wording?** Recommendation: "Reflection" in all user-facing copy, since the current screen already says it, and "meditation" in code and file names, as now. Reason: one word in the UI avoids the reader seeing two names for one feature. Confirm before writing the log screen copy.
5. **Milestone numbers?** Recommendation: total minutes at 60, 100, and 500; days practiced at 7, 30, and 100. Reason: the first total and first week come early for a new reader, and the larger numbers reward a long habit without a deadline. These are proposals only.
6. **Can signed-out or anonymous users record sessions?** Recommendation: yes. Sessions are recorded on the device for anonymous users, and sync starts at sign-in. Reason: the meditation screen works today without an account, and the reading plan's rule (no anonymous use) would block a feature that needs no account. Note the loss risk: unsynced anonymous rows are lost on reinstall. Tell the reader that at the first session, or accept the risk and say so in the privacy text. Developer to decide.
7. **Weekly goal: in v1 or later?** Recommendation: later, and off by default. Reason: a weekly target adds pressure, so it waits until the quiet counts and milestones have been tried.

## Data model

### Device (expo-sqlite, new database file)

Use a separate database file, `meditation.db`, with its own `PRAGMA user_version` track, as the reading plan does (`src/lib/reading-plan-schema.ts`). Reason: it keeps meditation migrations apart from the testimony and reading plan files. Never edit an earlier migration.

`meditation_session` (migration 1):

- `id` (text, client-generated UUID, primary key, so a row can be created offline and upserted later)
- `user_id` (text, the signed-in or anonymous user id that was active when the session ran; see open question 6)
- `started_at` (UTC timestamp, ISO text)
- `local_date` (text, `YYYY-MM-DD` in the device's time zone at the time of the session; used for "days practiced")
- `planned_minutes` (integer: 2, 5, 10, or 20)
- `counted_seconds` (integer, time on the clock before the session ended, per open question 2)
- `completed` (integer 0/1: the full time ran out)
- `counts` (integer 0/1: `counted_seconds` reached the minimum in open question 1; stored so totals don't change if the minimum changes later)
- `dirty` (integer 0/1: needs push)
- `server_updated_at` (text, the server's `updated_at` after the last pull)

`meditation_reward_seen` (migration 1, device only):

- `award_id` (text, for example `total-60`, `days-7`), primary key
- `seen_at` (UTC timestamp)

This table is not synced. A second device may show a milestone once more. That is acceptable for a badge and keeps the sync module small. Revisit if users notice.

Sync state (`meditation_sync_state`, migration 1): a cursor row for the pull, as `reading_sync_state` does.

### Server (Supabase, new migration)

`meditation_sessions`:

- `id` (uuid, primary key, from the client)
- `user_id` (uuid, references `auth.users` with `on delete cascade`, as the reading tables do)
- `started_at` (timestamptz), `local_date` (date), `planned_minutes` (smallint), `counted_seconds` (integer), `completed` (boolean), `counts` (boolean)
- `updated_at` (timestamptz, set by a trigger, the same pattern as testimonies and reading progress)
- Check: `counted_seconds >= 0` and `counted_seconds <= planned_minutes * 60`. The database enforces the cap, so a bad client can't inflate the total.
- Check: `planned_minutes in (2, 5, 10, 20)`.

RLS: owner only, `user_id = auth.uid()`. Insert and select only. No update or delete policy in v1, which makes the rows append-only (open question 3). Anonymous access follows open question 6; if it is allowed, the policy is owner-only with no anonymous block, and if it is not, block with the `is_anonymous` claim as testimonies do. Grants to `authenticated` per table (checklist in `supabase/README.md`).

Account deletion: the foreign key with `on delete cascade` removes the rows, so `delete-account` needs no change, as the reading plan found.

## Counting rules

These rules live in one pure function, used by the screen and the tests.

- A session's counted time is the clock time from start to the moment it ended, not `planned_minutes`.
- Ending a session early records the time spent. Finishing it records the full planned time.
- The 10-second grace period is not counted (open question 2). The clock stops when the app goes inactive, and the recorded time is the time up to that moment.
- A session counts toward totals only if `counted_seconds` reaches the minimum (open question 1). Sessions under the minimum are still stored with `counts = false`, so the rule can change without losing data.
- Totals are computed from the rows, not kept as a running number. A sync or a reinstall then gives the same totals.
- "Days practiced" is the number of distinct `local_date` values with at least one counted session. Missing a day never reduces it.

## Sync

- **Push:** insert each dirty row with an upsert on `id`. A row pushed twice has no effect.
- **Pull:** read rows with `updated_at >= cursor`, then insert any row the device doesn't have. The `>=` boundary is the same as the reading plan's (`src/lib/reading-plan-sync.ts`), because `now()` is the transaction start time. Re-reading a boundary row is harmless.
- **Conflicts:** none. Rows are append-only with client-made ids, so two devices never edit the same row. The conflict rule from the reading plan (last edit wins) is not needed here.
- **Triggers:** on session end, on reconnect (`use-is-online`), and on app foreground, following the reading plan's sync hook.
- **Session expired while offline:** keep rows dirty until the session refreshes. Never drop them.
- **Anonymous rows:** if a reader signs in after logging sessions anonymously, the rows must follow the account. Confirm that linking an anonymous account keeps the same user id. If it doesn't, re-own the device rows at sign-in. Unverified; check with Supabase auth docs before building.

## UX

### Where it lives

- **Session end:** the session completion state on `src/app/meditation.tsx` is unchanged. The record is written there, and nothing new appears on the session screen. The three exits are completion, the close control, and the grace-period exit (`router.back()` from the AppState effect). The write must run on all three, so it belongs in a single cleanup path, not in each exit.
- **Quiet counts:** a short section on the Account screen, "Your practice", above the reminders group. Hidden when no session has counted. Also reachable from the meditation settings sheet.
- **Milestones:** shown once, on the next screen the reader opens after reaching a threshold. A small sheet or toast with a short message and a badge. Dismissed by the reader, then stored in `meditation_reward_seen`.

### Key copy (in quotes, warm, no guilt)

- Quiet counts: "42 minutes this month" and "9 days practiced". Never "you missed".
- Empty: "Your sessions will show here." No call to action that implies a goal.
- Milestone: "You've reflected for 100 minutes in total." Short, once, and dismissable.

### States

- **No sessions yet:** the section is hidden. No empty-state nudge.
- **Signed out:** the counts still show from the device's own log. The sync line is hidden. Depends on open question 6.
- **Offline:** everything works; the counts come from the device. Sync waits for the network.
- **Large text:** all counts wrap and grow.

## Accessibility and text

- Each count is a single text element, so a screen reader reads it as one phrase: "42 minutes this month".
- The milestone badge has `accessibilityRole="alert"` when it appears, and its label says the milestone in full. The badge is decorative beside that text.
- The dismiss control has `accessibilityRole="button"` and the label "Dismiss" (or "Close reflection" if the wording decision in open question 4 is "Reflection"). Touch target at least 44 pt on iOS and 48 dp on Android.
- Reduce motion: the milestone appears without animation when reduce motion is on.
- Text scales with system settings with no cap. Counts and copy wrap; they don't clip.
- Contrast: check the count text and the badge in light and dark modes against WCAG AA.
- The existing "Session complete" announcement on the session screen stays as it is.

## Build order

1. **Confirm the open questions** (developer). Blocks the counting rules and the copy.
2. **Local store.** `meditation.db`, migration 1 (`meditation_session`, `meditation_reward_seen`, sync state), with tests for the migration version and the insert path. Follow `src/lib/reading-plan-schema.ts`.
3. **Counting function and repository.** The pure counting rules above, the distinct-day count, and the totals. Tests first, with a fake clock for the day boundary.
4. **Record on session end.** One write, on completion, close, and grace exit. Test with the session screen's three exits; the grace exit must still record the time up to the moment the app went inactive.
5. **Quiet counts UI** on the Account screen, and the milestone sheet, with the reward seen table.
6. **Server migration.** `meditation_sessions` with the check constraints, the updated-at trigger, RLS (owner only, insert and select), and grants. Developer applies it to the dev project first, then prod before release (see the Supabase environments memory). Write a RLS check like `supabase/checks/reading-plan-access.sql`.
7. **Sync module** modelled on `src/lib/reading-plan-sync.ts`, with fake-server tests for two devices.
8. **Sync triggers** on session end, reconnect, and foreground.
9. **Account deletion check.** Confirm the cascade removes the rows, as the reading plan's check does.
10. **Device checks** on iOS and Android (see Testing).

## Testing

- **Counting:** completed session, early end, session under the minimum, session at the minimum exactly, grace-period exit, and a session that crosses midnight (the `local_date` stays at the start).
- **Days practiced:** two sessions on one day count once; a gap of several days doesn't reduce the count; a time-zone change doesn't move a stored session's date.
- **Milestones:** each threshold fires once, the seen flag stops a repeat, and a threshold crossed by two sessions at once fires once.
- **Sync:** two devices each log sessions offline, then sync; the totals match on both; a pull doesn't drop a dirty row.
- **Server:** RLS owner-only on insert and select, no update or delete, and the check constraints reject a count over `planned_minutes * 60`.
- **Device:** start a session and finish it; start and close early; start, then background for more than 10 seconds, and confirm the recorded time; go offline, log, reconnect, and check the totals on a second device; sign out with unsynced rows.
- **Accessibility:** VoiceOver and TalkBack read each count as one phrase and announce the milestone; large text wraps; reduce motion removes the milestone animation.

## Costs

- No new service. Sync uses the existing Supabase auth and one new table.
- Storage is small: one short row per session.
- No push notifications, so no push cost.
