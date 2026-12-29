# Engagement ideas for the first release

Status: ideas only. Nothing here is built or decided yet. Last updated 2026-12-27.

These ideas are meant to bring people back and grow the app without breaking the product decisions in [testimonies-plan.md](testimonies-plan.md). In particular: offline first, privacy per testimony, sharing as a free read-only link, and no comments, likes, or in-app social features.

## Reasons to come back (private, no social features)

- **Anniversary and "on this day" prompts.** Surface testimonies from the same month in past years, using the happened date (`occurred_year`, `occurred_month`) that is already stored. Best fit for the list, since it uses existing data.
- **Gentle reminders.** An opt-in weekly or monthly nudge, such as "Any new testimony this month?" Keep the copy warm and make it easy to turn off. Needs notification permission.
- **Quiet counts.** For example, "12 testimonies this year." Avoid streaks with loss pressure, since that can make a faith journal feel like a chore.
- **Year in review.** A recap screen, or a shareable image at year end. Pairs with the jump-by-year sheet and the scrubber.

## Meditation tracking and milestones

- **Session log.** Record one row per session with the date and the minutes actually spent. A session ended early records the time spent, not the planned `sessionMinutes`.
- **Sync to the account.** Decided direction: the log syncs to the account, so history survives a reinstall or a new device. It is never visible to anyone else.
- **Private, no ranking.** No leaderboards, comparisons, or sharing of meditation totals. Milestones are personal only.
- **Milestone rewards.** Examples: "100 minutes total" or "7 days of practice." Prefer a badge or short message over points or currency, since points invite gaming.
- **Minimum session length.** A session must reach a minimum length to count, so starting and leaving it running can't inflate the total.
- **Avoid streak-loss pressure.** Same reasoning as the quiet-counts idea above.
- **Decided: no pause; leaving the app ends the session.** A phone call, the lock screen, or switching apps ends it at once. A brief inactive moment gets a 10-second grace period. The logged time should be the time spent before ending. Implemented in `src/app/meditation.tsx` (AppState listener). Still to check on device: the time spent is recorded only once the session log exists.
- **Open: store rules.** If rewards ever gate content or turn into a purchasable currency, check the store rules first.

## Bible reading plan (1 year first)

- **Decided: start with a 1-year plan only.** A 1-month plan (about 40 chapters a day) is left for later.
- **Content is references only at first.** Each day lists the chapters to read. Our own schedule, built from the canon's book and chapter list, so there is no published plan to license.
- **"Today's reading" card with a check-off.** Missed days roll forward without a penalty. No "behind schedule" messages.
- **Progress is private.** Stored on the device and synced to the account, like the meditation log. No ranking or sharing.
- **Decided: Protestant canon** (66 books, 1,189 chapters). Catholic and Orthodox are not planned for this plan.
- **Decided: alternate Old and New Testament days where it makes sense.** Not every day has to switch, since some readings belong together (for example, a Gospel and the Old Testament passage it draws on).
- **Open: canonical or chronological order** for the Old Testament and the rest of the schedule.
- **Decided: show verse numbers.** Each verse shows its number, so Matthew 5:6-7 shows 6 beside its verse and 7 beside the next. Today's passages come back as plain text with no numbers (`include-verse-numbers` is `false` in the `bible-search` function), so this needs the structured content from API.Bible, which marks each verse. This also changes search results unless search keeps a plain option. Not started.
- **Decided: show the verses each day, with the reference.** Use the same text source and display as the pinned verse and other passages, so no new translation license is needed.
- **Open: how much text on the day's card.** Full chapters, or a short preview with a "read the rest" link. A day can be 3 to 4 chapters, so a full display needs a scrollable reader.

## Growth through sharing (fits the decided link design)

- **Share prompt after a save.** Ask once, after the first synced testimony, whether to share it. Do not prompt on every save.
- **Per-testimony OG image (later).** The plan starts with a default branded image. A generated image with the title and first line gives people a reason to tap the link. Needs a non-expiring path (see [[project-signed-url-og]] in memory).
- **Recipient onboarding.** Give people who open a shared link a short first-run path after they tap "Get Reflectyah".
- **"Share with a friend" entry.** Add it to the empty state so new users know the share option exists.

## Making the app feel alive

- **Prompts for empty states.** Suggested questions such as "When did you first notice God answering a prayer?" to help a first-time writer start.
- **Search discovery.** Keyword search is already planned. On an empty search screen, show a few recent or suggested words so it doesn't look blank.
- **Optional private tags or themes.** They make the list easier to browse and give the year-in-review more to work with. Stay on the device unless the user syncs the testimony.

## Onboarding and retention

- **Short first-run explanation.** Explain offline first and the "Saved to my account" vs "Only on this device" choice in plain language. This reduces early privacy confusion.
- **Restore reassurance.** After a sign-in on a new device, say briefly that testimonies were restored from backup. Private testimonies come back through OS backups (see the Backups section of the plan).

## Suggested launch priority

1. Anniversary prompts. They use data the app already stores.
2. Share prompt after the first synced save. It drives the free growth channel already decided.
3. Empty-state prompts. They are cheap and help first-time writers.

## Checks before building

- Reminders need notification permission. Check the copy against store rules.
- In-app prompts must match the privacy text.
- Any new cost (push service, image generation for OG images) needs its cost stated before it is adopted (see [[project-keep-costs-low]] in memory).
