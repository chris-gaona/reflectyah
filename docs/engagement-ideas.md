# Engagement ideas for the first release

Status: ideas only. Nothing here is built or decided yet. Last updated 2026-12-29.

These ideas are meant to bring people back and grow the app without breaking the product decisions in [testimonies-plan.md](testimonies-plan.md). In particular: offline first, privacy per testimony, sharing as a free read-only link, and no comments, likes, or in-app social features.

## Reasons to come back (private, no social features)

- **Anniversary and "on this day" prompts.** Surface testimonies from the same month in past years, using the happened date (`occurred_year`, `occurred_month`) that is already stored. Best fit for the list, since it uses existing data.
- **Gentle reminders.** An opt-in weekly or monthly nudge, such as "Any new testimony this month?" Keep the copy warm and make it easy to turn off. Needs notification permission.
- **Quiet counts.** For example, "12 testimonies this year." Avoid streaks with loss pressure, since that can make a faith journal feel like a chore.
- **Year in review.** A recap screen, or a shareable image at year end. Pairs with the jump-by-year sheet and the scrubber.

## Meditation tracking and milestones

Feature plan: [meditation-plan.md](meditation-plan.md). Planned 2027-01-01, not built. Its open questions (minimum counted length, grace-period counting, deletion, wording, milestone numbers, anonymous users, weekly goal) are listed there.

- **Session log.** Record one row per session with the date and the minutes actually spent. A session ended early records the time spent, not the planned `sessionMinutes`.
- **Sync to the account.** Decided direction: the log syncs to the account, so history survives a reinstall or a new device. It is never visible to anyone else.
- **Private, no ranking.** No leaderboards, comparisons, or sharing of meditation totals. Milestones are personal only.
- **Milestone rewards.** Examples: "100 minutes total" or "7 days of practice." Prefer a badge or short message over points or currency, since points invite gaming.
- **Minimum session length.** A session must reach a minimum length to count, so starting and leaving it running can't inflate the total.
- **Avoid streak-loss pressure.** Same reasoning as the quiet-counts idea above.
- **Decided: no pause; leaving the app ends the session.** A phone call, the lock screen, or switching apps ends it at once. A brief inactive moment gets a 10-second grace period. The logged time should be the time spent before ending. Implemented in `src/app/meditation.tsx` (AppState listener). Still to check on device: the time spent is recorded only once the session log exists.
- **Open: store rules.** If rewards ever gate content or turn into a purchasable currency, check the store rules first.

## Bible reading plan (1 year first)

Feature plan: [bible-reading-plan.md](bible-reading-plan.md).

- **Decided: build the 1-year plan first.** The attributes plan (below) follows soon after. A 1-month plan (about 40 chapters a day) is left for later.
- **Our own schedule.** Built from the canon's book and chapter list, so there is no published plan to license. Each day lists its chapters and shows their verses.
- **Decided 2026-12-29: "Today's reading" is a floating row above the bottom tabs on the Search tab,** shown only when no search is active and the keyboard is down. Mobile only in v1. Web hides it.
- **Decided 2026-12-29: missed days roll forward.** "Today's reading" is the next unchecked day (a queue), so no day is skipped and the plan finishes later. No "behind schedule" messages.
- **Decided 2026-12-29: only signed-in users can use the plan.** Anonymous users see a sign-in prompt from the Account screen, the same as Testimonies.
- **Decided 2026-12-29: one active plan at a time.** Switching plans keeps the other plan's progress.
- **Progress is private.** Stored on the device and synced to the account, like the meditation log. No ranking or sharing. Opt-in daily reminders are in v1 (see the feature plan's Reminders section).
- **Decided: Protestant canon** (66 books, 1,189 chapters). Catholic and Orthodox are not planned for this plan.
- **Decided 2026-12-29: no strict Old and New Testament alternation.** The Old Testament has 929 chapters and the New Testament 260, so strict alternation would overload the Old Testament days. Each day stays near 3 to 4 chapters, the New Testament is spread through the year, and readings are paired where they relate (for example, a Gospel and the Old Testament passage it draws on).
- **Decided 2026-12-29: canonical order** within each testament. Chronological order is not planned for v1.
- **Decided 2026-12-29: days end at story and section breaks,** not partway through one. A day can run 1 to 5 chapters (at most 105 verses) to reach a break. A stopped reader resumes at the same spot, and the queue doesn't advance until the day is checked off.
- **Decided: show verse numbers.** Each verse shows its number, so Matthew 5:6-7 shows 6 beside its verse and 7 beside the next. Today's passages come back as plain text with no numbers (`include-verse-numbers` is `false` in the `bible-search` function), so this needs the structured content from API.Bible, which marks each verse. This also changes search results unless search keeps a plain option. Not started.
- **Decided: show the verses each day, with the reference.** Use the same text source and display as the pinned verse and other passages, so no new translation license is needed.
- **Decided 2026-12-29: the whole day's text is shown** in a scrolling day screen, not a preview. Proposed 2026-12-30 (awaiting confirmation): no shared server cache in the first release. Opened days are saved on the device for 14 days, up to 14 days at a time, and the reader can save a chosen day ahead. Progress works offline. Details in [bible-reading-plan.md](bible-reading-plan.md). This meets API.Bible's rule to refresh cached content within 30 days, and its advice to clear the cache every 14 days or less. Each day stays at or under 105 verses, the lowest cap that fits 365 days (the only published API.Bible figure is 100, for printing). Details and sources are in [bible-reading-plan.md](bible-reading-plan.md).

### Attributes of God plan (6 months, next after the 1-year plan)

Feature plan: [attributes-of-god-plan.md](attributes-of-god-plan.md). Planned 2027-01-01, not built.

- **Decided: a second plan of about 6 months.** It focuses on passages about the attributes of God, and it is built after the 1-year plan ships.
- **Decided: start on any day,** the same as the 1-year plan. Missed days roll forward with no penalty.
- **Decided: one attribute per week.** 26 attributes × 7 days = 182 days, about 6 months.
- **Decided: one short passage a day** (about 3 to 8 verses), shown in full on the card. Verse ranges, not chapters, so no scrollable reader is needed for this plan.
- **Decided: each week's shape.** Day 1 is a defining passage, days 2 to 6 are 2 Old Testament, 2 New Testament, and 1 Psalm, and day 7 is a praise passage.
- **Decided: attributes, in this order** (anchor passage in brackets):
  1. Holy (Isaiah 6:1-3)
  2. Love (1 John 4:7-16)
  3. Faithful (Lamentations 3:22-26)
  4. Good (Psalm 145:8-13)
  5. Merciful and gracious (Exodus 34:6-7)
  6. Just and righteous (Deuteronomy 32:3-4)
  7. Judge (Psalm 96:10-13)
  8. Sovereign (Daniel 4:34-35)
  9. Almighty (Jeremiah 32:17, 26-27)
  10. All-knowing and wise (Psalm 139:1-6)
  11. Present everywhere (Psalm 139:7-12)
  12. Truthful (Numbers 23:19)
  13. Patient (2 Peter 3:8-9)
  14. Unchanging (Malachi 3:6, Hebrews 13:8)
  15. Compassionate (Psalm 103:8-14)
  16. Forgiving (Micah 7:18-19)
  17. Light (1 John 1:5-7)
  18. Provider (Genesis 22:13-14, Philippians 4:19)
  19. Shepherd (Ezekiel 34:11-16)
  20. Peace (Isaiah 26:3-4)
  21. Refuge (Psalm 46:1-3)
  22. Redeemer (Isaiah 43:1-3)
  23. Healer (Exodus 15:26)
  24. Father (Psalm 68:5-6)
  25. I AM (Exodus 3:13-15)
  26. Creator (Isaiah 40:26-28)
- **Decided: progress and privacy** work like the 1-year plan: private, on the device and synced to the account, with no ranking or sharing.
- **Decided: one active plan at a time.** The Today card shows only the active plan. Switching plans is a user choice, and the other plan's progress is kept.
- **Open: whether the attribute order should change.** The list above is the proposed order.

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

## Home screen widget

Feature plan: [home-widget-plan.md](home-widget-plan.md).

- **Proposed 2027-01-01: two widgets, "Pinned verse" and "Today's reading".** Read-only in v1, showing only what is already stored on the device. Hand-written native code (bare workflow), not `expo-widgets`.
- **Open:** whether verse text appears on the reading widget, and whether check-off from the widget comes later. See the plan's open questions.

## Suggested launch priority

1. Anniversary prompts. They use data the app already stores.
2. Share prompt after the first synced save. It drives the free growth channel already decided.
3. Empty-state prompts. They are cheap and help first-time writers.

## Checks before building

- Reminders need notification permission. Check the copy against store rules.
- In-app prompts must match the privacy text.
- Any new cost (push service, image generation for OG images) needs its cost stated before it is adopted (see [[project-keep-costs-low]] in memory).
