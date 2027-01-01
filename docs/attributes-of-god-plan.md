# Attributes of God reading plan: feature plan

Status: planned, not built. No code yet. Last updated 2027-01-01. Part of the ideas in [engagement-ideas.md](engagement-ideas.md), section "Attributes of God plan". It reuses the screens, sync, privacy, and offline rules of [bible-reading-plan.md](bible-reading-plan.md).

## What it is

A 182-day plan (26 weeks, about 6 months). Each week looks at one attribute of God, such as Holy or Faithful, through short passages: one verse range a day, about 3 to 8 verses. It is private in the same way as the 1-year plan. Progress stays on the device and syncs to the account, and nothing is shared or ranked. Only signed-in (non-anonymous) users can use it. It deliberately has no chapter reader, no streaks, and no "behind schedule" messages.

## Decisions

Decisions from [engagement-ideas.md](engagement-ideas.md). That file doesn't record dates for them, so the date below is when they were recorded here.

- **Decided (date not recorded; recorded here 2027-01-01): a second plan of about 6 months, built after the 1-year plan ships.** It focuses on passages about the attributes of God.
- **Decided (recorded 2027-01-01): start on any day,** the same as the 1-year plan. Missed days roll forward with no penalty.
- **Decided (recorded 2027-01-01): one attribute per week.** 26 attributes × 7 days = 182 days. "Week" means a block of 7 plan days counted from the start day, not a calendar week.
- **Decided (recorded 2027-01-01): one short passage a day,** about 3 to 8 verses, shown in full on the card. Verse ranges, not chapters.
- **Decided (recorded 2027-01-01): each week's shape.** Day 1 is a defining passage. Days 2 to 6 are 2 Old Testament, 2 New Testament, and 1 Psalm. Day 7 is a praise passage.
- **Decided (recorded 2027-01-01): the attribute order** (anchor passage in brackets; the order is still open, see below):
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
- **Decided (recorded 2027-01-01): progress and privacy** work like the 1-year plan: private, on the device and synced to the account, with no ranking or sharing.
- **Decided (recorded 2027-01-01): one active plan at a time.** The Today card shows only the active plan. Switching plans is a user choice, and the other plan's progress is kept.
- **Decided 2026-12-29 (in the 1-year plan, applies here): signed-in users only,** and missed days roll forward with no "behind" messages.
- **Decided 2026-12-31 (in the 1-year plan, applies here): stopping a plan clears its progress.** Switching does not stop the plan in that sense; see open question 1.

## Open questions

1. **Does switching plans keep the other plan's progress?** Recommendation: yes. Switching should call the start path (`startPlan` → `applyPlanChoice`), which already keeps progress for every plan, and not `stopPlan`, which clears it. Reason: the engagement doc says switching keeps progress, and stopping clears it (2026-12-31).
2. **What does the Today row show?** The engagement doc says the passage is "shown in full on the card". The Today row is a single-line row above the tab bar, so full text there would cover the Search tab. Recommendation: the row shows the week and attribute ("Week 3 · Faithful"), the reference, and the check-off. Tapping opens the day screen with the full text. Reason: keeps the row small, and the full text stays one tap away. This changes the wording "shown in full on the card", so please confirm.
3. **Does this plan store resume points?** Recommendation: no. The passages are short, and the day screen doesn't scroll far enough to need one. Reason: fewer writes, and the scroll-restore code isn't needed here. The `resume_*` columns stay null for this plan.
4. **Does the saved-day limit count across both plans?** Recommendation: yes, one shared limit of 14. Reason: `countSavedDays` already counts across every plan and user, and a second limit would be harder to explain.
5. **Does one reminder setting cover both plans?** Recommendation: yes. The reminder follows the active plan and uses generic copy with no plan name. Reason: only one plan is active at a time.
6. **What does each day show about its week?** Recommendation: a week line ("Week 3 of 26: Faithful") and one short description of the attribute, written by us, on each day. Reason: a 6-month plan needs context, and the description must be our own text (no licence covers other wording). The developer reviews each description before build.
7. **How does the plan list look?** Recommendation: group the 182 days under 26 week headers, instead of one flat list. Reason: the list stays scannable, and headers give screen reader users a way to jump between weeks.
8. **Verse numbers are a prerequisite.** Short passages need the numbers to be readable, and the 1-year plan's verse-number work isn't started (see [bible-reading-plan.md](bible-reading-plan.md), Passage text). Recommendation: finish verse numbers before this plan's screens are built.
9. **Is the attribute order final?** Still open, as listed in [engagement-ideas.md](engagement-ideas.md). Recommendation: keep the list as written, and lock it before the passages are chosen, since each week depends on its position.
10. **Plan ID.** Recommendation: lock `attributes-26-week` now, before any sync rows exist. Reason: `plan_id` is stored on the device and on the server, and renaming it later would need a migration. The bible plan doc already uses this name.

## Third-party terms

- **API.Bible (same translation and service as the 1-year plan):** nothing new. The terms, caching rules, attribution, and the unverified items in [bible-reading-plan.md](bible-reading-plan.md) (API.Bible terms section) apply unchanged. Unverified: the translation's licence holder (developer step 0.1).
- **Content written by us:** the week and attribute descriptions are our own text, so they need no outside licence. Unverified: none, but the developer should review the wording for theology and tone.

## Data model

The schedule is the new part. The current schedule is chapter-based: `src/lib/reading-today.ts` reads `src/data/bible-1-year-schedule.json`, with `ScheduleUnit` holding a chapter and verse range. This plan needs one verse range per day, with a week and an attribute on each day. So the schedule shape has to change, or a second schedule type has to be added.

### Device (expo-sqlite)

- **No new tables and no new migration** for the progress data. `reading_plan`, `reading_progress`, and `reading_saved_day` already key rows by `plan_id`.
- `reading_progress.resume_chapter` and `resume_verse` stay null for this plan (open question 3).
- **New schedule data (proposed):** a bundled file such as `src/data/attributes-of-god-schedule.json`, with 182 days. Each day holds `day`, `week` (1 to 26), `attribute`, `passage_id` (for example `PSA.145.8-PSA.145.13`), `verses`, and `label`. It's a reviewed data file, like the 1-year schedule, and the app doesn't compute it.
- **New plan registry (proposed, file does not exist yet):** a small module mapping each `plan_id` to its title, day count, schedule, and how to display a day. Today `BIBLE_PLAN_ID` and `PLAN_DAYS` in `src/lib/reading-today.ts` are single constants, and `src/app/reading-plan.tsx` and `src/hooks/use-reading-reminder-tap.ts` use them directly. Each of those call sites needs the plan passed in.

### Server (Supabase)

- **No new tables.** `reading_plans` and `reading_progress` are keyed by `plan_id`, and their RLS and grants already apply.
- **Check, not yet verified:** whether `supabase/functions/reading-passage` accepts only passage IDs from the 1-year schedule. If it does, the attribute IDs need the same allowance. Verify before build.

## Sync

- No change. The sync already works per `plan_id` (`src/lib/reading-plan-sync.ts`), and the write queue applies unchanged.
- Cursors and the dirty flag work the same way.
- Triggers and session rules are as in the 1-year plan.

## UX

- **Where it lives:** the Account screen's "Reading plan" entry. The plan screen gets a "Switch plan" row. The bible plan doc already says it appears once a second plan exists.
- **Today row (Search tab):** shows the active plan's next unchecked day, per open question 2. The row is hidden under the same conditions as now (search active, keyboard up, signed out, web).
- **Start copy:** "Each week looks at one attribute of God through a short passage. Start on any day. Missed days wait for you."
- **Day screen:** the same screen as the 1-year plan, with one passage. The week line sits above the reference. The copyright line stays at the bottom.
- **Plan screen:** 182 days grouped by week (open question 7). Each day row has the same label, check-off, save-offline, and saved-icon controls as the 1-year plan.
- **Switch plan:** a row on the plan screen. Choosing a plan that isn't active makes it active and keeps the other plan's progress (open question 1). Copy: "Switch to Attributes of God? Your Bible reading progress is kept."
- **Stop plan:** unchanged. The confirmation says progress is cleared.
- **Empty and signed-out states:** as in the 1-year plan. Anonymous users see the sign-in prompt from the Account screen.
- **Offline:** check-off works offline and syncs later. A day that isn't saved shows its reference and week, plus "Not saved on this device. Connect to the internet to read this day." The reference comes from the bundled schedule, so it works offline.

## Accessibility and text

- **Today row:** the row is a button labelled with the week, attribute, and reference. The check-off stays a checkbox, labelled "Mark Week 3, Faithful, Lamentations 3:22-26 as read", with `accessibilityState={{ checked }}`.
- **Week headers on the plan list:** `accessibilityRole="header"`, labelled "Week 3 of 26: Faithful".
- **Switch plan row:** `accessibilityRole="button"`, labelled "Switch plan. Current plan: Bible reading, 1 year", with a hint such as "Makes Attributes of God the active plan".
- **Touch targets:** 44 pt iOS and 48 dp Android, as in the 1-year plan.
- **Text scaling:** the week line, attribute description, and reference wrap and grow. The Today row's height follows the text, so the row doesn't clip at large sizes.
- **Screen reader order:** week line, then reference, then text, then copyright. Verse numbers read as numbers, as in the 1-year plan.

## Reminders

- **Reused from the 1-year plan:** opt-in, off by default, the same time picker, the same two-unread-days pause rule, and permission asked when the user opts in.
- **Change (open question 5):** the reminder follows the active plan, and its copy is generic, for example "Today's reading is ready." It doesn't name the plan.
- **Stop rule:** as in the 1-year plan. Stopping the active plan cancels its reminders.

## Build order

0. **Gates (no app code):**
   - Verse numbers decided and built for the 1-year plan (open question 8).
   - Attribute order and descriptions confirmed (open questions 6 and 9).
   - The 182-day passage list drafted, then reviewed by hand. Of the 182 passages, 26 are listed above. The other 156 (130 in days 2 to 6 and 26 day-7 praise passages) still need choosing.
   - Each passage ID checked against API.Bible on the dev key, and the `reading-passage` check above resolved.
   - Plan ID locked (open question 10).
1. **Plan registry:** refactor `src/lib/reading-today.ts` so the plan is passed in. Keep the 1-year plan's behaviour unchanged, and cover it with tests.
2. **Schedule data and tests:** the 182-day file, with tests for the rules below.
3. **Screens:** Today row for the active plan, the day screen's week line, the week-grouped plan list, and the Switch plan row.
4. **Reminders:** active-plan copy and cancel-on-stop.
5. **Device checks:** iOS and Android, with VoiceOver and TalkBack. Check switching keeps progress, the Today row at large text, and offline reading of a saved day.

## Testing

- **Schedule data:** 182 days; every attribute appears for exactly 7 consecutive days; each week has one defining day 1 and one praise day 7; each passage is within the verse cap; each passage ID is well formed; no day is empty.
- **Plan registry:** the 1-year plan behaves exactly as before.
- **Switching:** switching keeps the other plan's progress; stopping clears only the stopped plan's progress.
- **Queue:** the next unchecked day is the active plan's day, and missed days roll forward.
- **Saved days:** the shared limit of 14 counts both plans.
- **Sync:** two plans synced together, with the cursor per plan.
- **Device:** the flows above on iOS and Android, with VoiceOver and TalkBack.

## Costs

- **No new service.** The passages use the same API.Bible setup and the same Supabase tables.
- **API.Bible quota (estimate):** one passage a day is one request, so an attributes reader uses about 30 requests a month. A reader is on one plan at a time, so the combined use per reader is at most about 51 a month (the 1-year figure). The Starter quota of 5,000 a month covers roughly 100 full-year readers, or about 165 attributes readers. Unverified: the Pro plan price (already noted in [bible-reading-plan.md](bible-reading-plan.md)).
- **Alert and cache trigger:** the 60% alert and the cache trigger in the 1-year plan stay as written. Recalculate them once this plan ships.
