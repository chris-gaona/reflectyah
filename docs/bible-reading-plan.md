# Bible reading plan (1 year): feature plan

Status: planned, not built. No code yet. Last updated 2026-12-29. Part of the ideas in [engagement-ideas.md](engagement-ideas.md), section "Bible reading plan (1 year first)". The attributes plan follows this one and reuses its screens and rules.

## What it is

A 365-day plan that takes the reader through all 66 Protestant books (1,189 chapters) in about 3 to 4 chapters a day. It is private: progress stays on the device and syncs to the user's account, and nothing is shared or ranked. Only signed-in (non-anonymous) users can use it.

## Decisions already made

- 1-year plan first. The attributes plan (26 weeks, one attribute a week) follows soon after.
- Protestant canon: 66 books, 1,189 chapters. Verified against `BOOK_CHAPTER_COUNTS` in `supabase/functions/_shared/bible-references.ts`.
- The schedule is our own, built from the canon's book and chapter list. No published plan is licensed.
- Each day shows its verses, using the same text source and display as the pinned verse and other passages.
- Verse numbers are shown beside each verse. This needs structured verse content from API.Bible. The search function currently turns numbers off (`include-verse-numbers: 'false'`, `supabase/functions/bible-search/index.ts`), so search keeps a plain option.
- "Today's reading" card with a check-off. Missed days roll forward with no penalty and no "behind" messages.
- Progress is private, on the device and synced to the account.
- One active plan at a time (applies to the attributes plan too).
- Start on any day.
- **Decided 2026-12-29: anonymous users cannot use the plan.** This replaces the earlier "works locally for anonymous users" idea. Only real accounts can start a plan, which matches testimonies and keeps progress from being lost on reinstall.
- **Decided 2026-12-29: "today's reading" is the next unchecked day** (a queue). Missing a day never skips it, so the whole Bible is covered and the plan finishes later.
- **Decided 2026-12-29: Old and New Testament are not alternated strictly.** Each day stays near 3 to 4 chapters, and the New Testament is spread through the year, paired with Old Testament passages where they relate. Strict alternation would put about 5 Old Testament chapters on Old Testament days and about 1.4 New Testament chapters on New Testament days.
- **Decided 2026-12-29: canonical order** within each testament, with the pairings above. Chronological order is not planned for v1.
- **Decided 2026-12-29: mobile only in v1.** Web has no local database, and the plan's sync isn't built for web yet.
- **Decided 2026-12-29: daily reminders in v1, opt-in and off by default.** See the Reminders section.

## API.Bible terms that shape the design

Checked 2026-12-29. I could not read the full Terms and Conditions (Section 9.1 wasn't returned), so the points below come from API.Bible's support pages. Before launch, read the full Terms and the translation's IP holder license.

- **Caching is allowed, with a refresh rule.** "cached content must be refreshed at least once every 30 days. This is a contractual obligation." The same page recommends clearing the cache every 14 days or less. Source: [API.Bible caching content](https://care.api.bible/article/401-caching-content). A 14-day rolling window meets both.
- **Display limit: no more than 500 consecutive verses at a time**, with the copyright notice for each version shown. Source: the public FAQ and the express licensing notes, found through search: [API.Bible FAQ](https://api.bible/faq) and [Express Licensing FAQs](https://care.api.bible/article/405-express-licensing-faqs). A day is well under 500 verses, but the schedule validator should check it.
- **Attribution.** A notice on the About or Settings page, plus a short citation after quoted text. Source: [Understanding API.Bible Licensing](https://care.api.bible/article/369-understanding-api-bible-licensing) (from search, not opened).
- **Integrity of the text.** "The integrity of the Scriptures must be preserved in all forms of usage," and modifying the text is not permitted. So the app shows whole verses as written, never edited or paraphrased.
- **Sub-licensing is not permitted.** Passing the text to another service or party is out of scope.
- **Commercial use needs a paid license.** Any revenue counts as commercial. This is already in `docs/bible-search-plan.md`. Donations and subscriptions need the same check.
- **Some translations need a separate license** from the rights holder. Check the translation we use before launch.
- **Offline storage is not addressed** by the caching page. The rule that matters is the 30-day refresh. Offline caching is treated as allowed for the 14-day window, pending the full Terms check.

## Caching design (answer to the 14-day idea)

Your 14-day idea works and fits the rules. Changes I recommend:

- **Fill the window incrementally, not by redoing it.** Each online session fetches only the days that enter the window (one new day each day). Redoing all 14 days on every open would multiply API calls by about 14 for no gain. The 14-day window is already refreshed well inside the 30-day rule.
- **Evict on read and on age.** A cached day is removed once it's checked off, or once it's 14 days old. Nothing older than 14 days is shown from cache, which keeps us well inside the 30-day obligation even if the device is offline for weeks.
- **The window is anchored to the queue.** It starts at today's reading (the next unchecked day) and runs 14 days forward. A user who falls behind refills the window the next time they're online.
- **When offline and the day isn't cached,** the card says "Connect to the internet to read today's passage" and the check-off still works, so progress isn't lost.
- **Size is small.** 14 days is about 46 chapters, roughly 1,000 to 1,500 verses, a few tens of kilobytes of text.
- **Calls:** about 3 to 4 chapter requests a day per active user, or fewer if the API accepts passage ranges per day. Check the plan's request limit before launch.

## Stopping mid-passage (answer to the stopping question)

The aim is for a day to end at a natural break, and for a stopped reader to return to the same spot, not the next day. Three parts:

1. **Days end at story and section breaks.** The schedule is built so a day ends at the end of a story, a parable, a discourse, or a psalm, not partway through one. Day length can flex from about 2 to 5 chapters to reach a break. The schedule builder works from a hand-made list of break points, reviewed by hand, because the API.Bible text doesn't reliably mark section headings in the plain text we fetch. Whether the structured content has headings is unverified. Check it before building.
2. **Resume position is saved.** If a reader leaves a day partway through, the app stores the last chapter and verse they reached. Reopening the day goes back there. The day stays "in progress," and the queue doesn't advance until the day is checked off.
3. **Check-off is explicit.** Nothing is checked off automatically. The reader taps "Mark as read" when they finish, so an interrupted day can't be marked complete by accident.

Because of the 500-verse display rule, the schedule validator also caps each day at well under 500 consecutive verses.

## The schedule (data, not code)

- Build the schedule once, from `BOOK_CHAPTER_COUNTS`, and save it as a reviewed data file in the repo. The app reads the file and doesn't compute it on device.
- 1,189 chapters over 365 days is 3.26 a day. Most days have 3 chapters, and about 94 have 4, before the break-point flex.
- A chapter is the smallest unit. A day can split a book between chapters, but never inside one.
- Tests check that every chapter appears exactly once, in order, across 365 days, that no day is empty, and that no day exceeds the verse cap.
- Review by hand for days that split a discourse or a psalm badly.

## Data model

### Device (expo-sqlite, new migration)

Follow the `PRAGMA user_version` pattern in `src/lib/testimony-schema.ts`. Add new migrations, and don't edit earlier ones.

`reading_plan`:
- `user_id`, `plan_id` (for example, `bible-1-year`; the attributes plan will be `attributes-26-week`)
- `start_date` (local calendar day the user started)
- `is_active` (one active plan at a time)

`reading_progress`:
- `user_id`, `plan_id`, `day` (1 to 365)
- `completed_at` (null until checked off)
- `resume_chapter`, `resume_verse` (where the reader stopped, null when not started)
- `dirty` (needs push), `server_updated_at`

`reading_cache`:
- `plan_id`, `day`, `payload` (the verses for that day, as returned), `fetched_at`
- Kept only for the 14-day window. Rows are removed on check-off or when older than 14 days.

### Server (Supabase, new migration)

`reading_plans`:
- `user_id`, `plan_id`, `start_date`, `is_active`, `updated_at` (set by a trigger, same pattern as testimonies)
- Primary key `(user_id, plan_id)`

`reading_progress`:
- `user_id`, `plan_id`, `day`, `completed_at`, `resume_chapter`, `resume_verse`, `updated_at`
- Primary key `(user_id, plan_id, day)`

RLS: owner only, with `user_id = auth.uid()`. Block anonymous users with the `is_anonymous` claim, as testimonies do. Grant to `authenticated` per table (checklist in `supabase/README.md`). The server stores progress only, never verse text, so the cache stays on the device.

No tombstones are needed. Progress is check-off state, not user content, and there is no delete path. Account deletion removes these rows through `delete-account`.

## Sync

- Push dirty progress rows (upsert) and read the active plan from the server.
- Last edit wins, using the server's `updated_at`, so the device clock isn't trusted.
- Check-offs, unchecks, and resume positions are all writes. The last one to reach the server wins.
- Switching plans: last change wins for `is_active`. Progress for the other plan is kept.
- Triggers: on check-off, on reconnect (`use-is-online`), on app foreground. One sync module, similar to `testimony-sync.ts`.
- Session expired while offline: keep rows dirty until the session refreshes. Never drop them.

## Passage text

- Text comes from the server, through the `bible-search` function's API.Bible setup or a sibling function. The API key stays on the server.
- Passage requests use IDs from the schedule. No Claude call is involved, and the plan doesn't use the search quota.
- Verse numbers need the structured content (see Decisions). Confirm the response shape before building.
- The day's text is cached on the device under the rolling window (see Caching design).
- Copyright and attribution as listed under API.Bible terms.

## UX

### Today card (floating row above the tab bar)

- An absolutely positioned row sitting just above the bottom tab bar, on the Search tab. It's a React Native control, not `@expo/ui` (AGENTS.md).
- Shown only when the Search screen has no active search or chat. Hidden when results are on screen and when the keyboard is up, so it doesn't cover typing or results. "No active chat" is read here as "no active search on the Search screen." The codebase has no separate chat screen, so confirm this reading.
- Content: "Today's reading", the reference (for example "Genesis 12 to 14"), a "Mark as read" control, and "Day 42 of 365."
- Tapping the row opens the day screen. The check-off is a separate control with `accessibilityRole="checkbox"` and `accessibilityState={{ checked }}`, labelled "Mark Genesis 12 to 14 as read."
- Height and spacing use `tabBarHeight(insets.bottom)` from `src/theme/tab-bar.ts`, so the row clears the tab bar on iOS and Android.
- Screen content above it gets bottom padding, so the row never covers the last result.
- Hidden for signed-out and anonymous users (see Empty and signed-out states).
- Respect reduce motion for any slide-in. Targets are at least 44 pt on iOS and 48 dp on Android.
- Missed days show nothing special. No counts of missed days and no warnings.
- Web: hidden in v1, since web has no bottom tab bar (`display: none` in the tab layout).

### Day screen

- Reference as the heading, then the verses with verse numbers. Text wraps and grows with system text size.
- The day is 2 to 5 chapters, so the screen scrolls.
- "Mark as read" at the bottom, plus "Previous" and "Next" controls.
- The copyright line once at the bottom.
- If the reader left partway through, the screen opens at the saved resume point, with a short line saying so.
- Offline with no cached text: "Connect to the internet to read today's passage." The check-off still works.

### Plan screen (Account, "Reading plan")

- Start a plan (start date defaults to today).
- All 365 days in a virtualized list (FlatList or FlashList, since the list is long), with a check mark on each completed day.
- "Switch plan" and "Stop plan". Stopping keeps progress, so a restart shows the same checks.
- Count: "120 of 365 days read." Quiet, no streaks (engagement-ideas.md rules out streak pressure).

### Empty and signed-out states

- No plan started: the floating row shows "Start a reading plan" and opens the plan screen.
- Signed-out and anonymous users: the row is hidden. The Account screen's "Reading plan" entry opens the sign-in sheet, the same way the Testimonies tab does.
- Once signed in, the plan works from the cached session offline, as testimonies do.

## Reminders

Decided 2026-12-29: daily reminders are in v1, opt-in and off by default.

- **Default time: 8:00 pm local time.** The user can change it in the plan's settings. The reminder asks whether today's reading is done, so it fires in the evening, after most people have had a chance to read.
- **One local notification per day,** scheduled on the device for the chosen time. Cancelled when today's reading is checked off before that time, and rescheduled whenever the app opens or syncs.
- **Known gap:** a check-off on another device can't cancel a reminder already scheduled on this one until the app syncs. Accepted for v1. Server push would close it, at a cost to be stated before adopting it.
- **Stop after two unread days.** If two days in a row end without a check-off, reminders pause until the user opens the app. This avoids a pile of notifications for a user who has stopped, and it keeps the copy from becoming a reproach.
- **Permission is asked only when the user turns reminders on,** never on first launch. The permission prompt is part of the same flow as the anniversary reminder, so the two share one Reminders group on the Account screen.
- **Copy is generic and warm,** with no reference on the lock screen. For example: "Today's reading is ready." No guilt wording, no counts of missed days.
- **Copy note (decided 2026-12-29):** reminder copy does not use "study" wording, which reads as a task, or "don't forget" wording, which reads as a reproach. Both framings suit different readers, so v1 uses one neutral line. A "reminder style" choice can come later if users ask for it. Test the chosen line with a few real users before release.
- **Time changes:** reschedule after a time-zone change and after daylight saving time. Test both.
- **Off means off:** turning reminders off cancels the scheduled notification at once.
- **Build:** `expo-notifications` is shared with the anniversary plan, so it's installed once. The developer runs `npx expo install expo-notifications`. Android notification channel and icon are set by hand in the native projects, as the anniversary plan notes.
- **Tests:** scheduled for the chosen time, cancelled on check-off, pauses after two unread days, resumes on app open, cancelled when turned off, and rescheduled after a time-zone change.

## Accessibility and text

- Every interactive element has an `accessibilityRole` and a label. Checkboxes announce their state.
- Text scales with system settings. The floating row's text must wrap, not clip, at large sizes. Only tab labels and badges get a scaling cap.
- Verse numbers are read in order by VoiceOver and TalkBack.
- Check contrast for the check mark and the progress count in light and dark modes.

## Build order

Each step lists who does it and what "done" means. "Developer" means the steps the agent can't run (installs, `pod install`, EAS builds, reading licence terms, reviewing break points). The agent never runs `npm`, `npx`, `bun`, or `pod`, and never commits.

### Phase 0: Gates (no app code)

- **0.1 API.Bible terms.** Developer reads the full Terms and Conditions (Section 9.1), the caching and offline rules, and the translation's IP holder licence. Done when the caching, offline, and display rules are written into this doc with links. Blocks release, not development.
- **0.2 Structured content spike.** Developer (or a throwaway dev-only function on the hosted dev project) fetches one chapter with `include-verse-numbers` on, and one multi-chapter range. Checks: verse numbers, section headings, response shape, and rate limits. Done when the answers are recorded here. Blocks Phase 3 and the day screen's numbering.
- **0.3 Docs check.** Agent reads the SDK 58 docs for `expo-sqlite` (migrations, `withExclusiveTransactionAsync`), `expo-notifications` (local scheduling, channels, permission), and FlashList (365-row list). Done when each page used is cited in the plan.

### Phase 1: Schedule data (pure data, no runtime dependencies)

- **1.1 Verse count table.** Agent builds a per-chapter verse count table for the 66 books from a source the developer picks (the verse counts are facts, but the source must be recorded). Done when the total matches the commonly cited 31,102 verses for the Protestant canon. Verse numbering can differ between translations, so the table must match the translation we use (confirm in 0.2).
- **1.2 Generate the schedule.** Agent writes a one-off generator script in a separate tools folder (not `src/`), from `BOOK_CHAPTER_COUNTS` and the verse table. Output: 365 days, each with a list of chapter ranges, a verse count, and a break-point flag.
- **1.3 Break points.** Developer reviews the generated days for breaks inside a story, parable, discourse, or psalm, and adjusts them by hand. Done when every day ends at a reviewed break.
- **1.4 Commit the schedule data.** Agent saves the reviewed schedule as a data file (location to be chosen, for example `src/data/bible-1-year-schedule.json`). Jest tests check: every chapter exactly once, in canonical order; no empty day; every day under the verse cap (well under 500 consecutive verses, with margin); a 2 to 5 chapter range per day.

### Phase 2: Local store (depends on Phase 1)

- **2.1 Migration.** Agent adds a new expo-sqlite migration (next `user_version`, never editing earlier ones) for `reading_plan`, `reading_progress`, and `reading_cache`, as in the Data model section.
- **2.2 Repository.** Agent writes start plan, current day (next unchecked day), check-off, uncheck, save and read resume position, switch plan, and stop plan. Pure logic is kept separate from the database calls so it can be tested.
- **2.3 Tests.** Jest covers: next unchecked day with out-of-order checks and unchecks; a plan started on a later day; a day left partway through does not advance the queue; switching plans keeps the other plan's progress.
- **2.4 Backup check.** Developer confirms the new tables sit in the same database file, so they're included in the existing backup rules. Done when confirmed on device.

### Phase 3: Passage text and rolling cache (depends on 0.2 and Phase 2)

- **3.1 Server function.** Agent adds a new Edge Function (for example `bible-passages`) that takes a day's chapter ranges and returns the verses. It holds the API.Bible key, rejects anonymous tokens (`is_anonymous` claim), uses a timeout, and does not use the Claude search quota.
- **3.2 Client fetch.** Agent adds a fetch module with timeouts and error mapping, returning a clear "offline" or "unavailable" result.
- **3.3 Rolling cache.** Agent fills the 14-day window one day at a time when online, starting from today's reading. Evicts on check-off and at 14 days old. Never shows anything older than 14 days. Jest with a fake clock covers the fill, eviction, and the offline path.
- **3.4 Copyright and attribution.** Agent shows the copyright line once on the day screen, reusing `passage-credit.tsx`, and adds the About or Settings notice once the developer confirms the wording in 0.1.

### Phase 4: Sync and server (can start in parallel with Phases 2 and 3)

- **4.1 Server migration.** Agent adds `reading_plans` and `reading_progress` with the primary keys, the `updated_at` trigger, owner-only RLS, the restrictive `is_anonymous` policy, and grants (checklist in `supabase/README.md`). The developer applies it to the hosted dev project.
- **4.2 RLS tests.** Agent adds owner-only and anonymous-blocked tests, following the existing function tests in `supabase/functions/tests/`.
- **4.3 Sync module.** Agent adds a sync module modelled on `testimony-sync.ts`: push dirty rows, pull by cursor, last edit wins by server `updated_at`, and keep rows dirty when the session has expired.
- **4.4 Sync triggers.** Agent wires sync to check-off, reconnect (`use-is-online`), and app foreground.
- **4.5 Account deletion.** Agent extends `delete-account` to remove plan rows, with a test.

### Phase 5: Screens (depends on Phase 2; the day screen also needs Phase 3)

- **5.1 Floating row.** Agent builds an absolutely positioned React Native row above the tab bar (using `tabBarHeight` from `src/theme/tab-bar.ts`), on the Search tab only. It needs a signal from the Search screen for "search active", and hides when the keyboard is up. Reduce-motion respected. Not `@expo/ui` (AGENTS.md).
- **5.2 Day screen.** Agent builds the scrolling day screen: heading, verses with numbers (once 0.2 confirms them), resume point, "Mark as read", previous and next, and the copyright line.
- **5.3 Plan screen.** Agent builds start (start date defaults to today), the 365-day list in FlashList, switch and stop, and the count. Entry point is the Account screen.
- **5.4 Empty, signed-out, anonymous, and offline states.** Agent covers each state in the spec. Anonymous and signed-out users get the sign-in sheet, not the plan.
- **5.5 Settings.** Agent adds the reminder time setting (default 8 pm) to the Reminders group on the Account screen, built with `SettingsGroup` and `SettingsRow`.

### Phase 6: Reminders (depends on Phase 2; reschedules on Phase 4 sync)

- **6.1 Install.** Developer runs `npx expo install expo-notifications` (shared with the anniversary plan, so skip if already installed).
- **6.2 Native setup.** Developer, by hand in the native projects, sets the Android notification channel and icon, following the anniversary plan. Developer runs `pod install` if the native projects change.
- **6.3 Scheduler.** Agent writes the scheduler as one pure function that decides what to schedule, given the clock, the check-off state, and the unread-day count. The shell calls `expo-notifications`. It schedules one notification a day at the chosen time, cancels on check-off, pauses after two unread days, and resumes on app open.
- **6.4 Permission flow.** Agent asks for permission only when the user turns reminders on. Never on first launch.
- **6.5 Tests.** Jest covers the pure scheduler: check-off cancels, two unread days pause, app open resumes, turning off cancels, and time-zone and DST changes reschedule. Device check covers a real 8 pm notification (test with a short time first).

### Phase 7: Verification and release

- **7.1 Automated checks.** Run the `verify` skill (typecheck, Jest, ESLint, Prettier) after each phase.
- **7.2 Device checks, iOS and Android.** Floating row above the tabs, with the keyboard up, with search results on screen, and with a scroll on the day screen. Offline: a cached day reads, an uncached day shows the offline message, and check-off still works. Sync: two devices, offline check-off then reconnect. Reminders as in 6.5.
- **7.3 Accessibility.** VoiceOver on iOS and TalkBack on Android: checkbox state, verse order, floating row. Large text: the floating row wraps, and a 5-chapter day scrolls.
- **7.4 Privacy and store text.** Developer updates the privacy text for progress sync and offline caching, and the copy for reminders. Done when the text matches the behaviour.
- **7.5 Licence gate.** Developer confirms the 0.1 terms and the translation licence before a public release.

### Dependencies at a glance

- 0.1 and 0.2 gate release and Phase 3 respectively. 0.3 can happen any time.
- Phase 1 can start now, apart from the verse count source (1.1).
- Phase 2 needs Phase 1.
- Phase 3 needs 0.2 and Phase 2.
- Phase 4 can run alongside Phases 2 and 3.
- Phase 5 needs Phase 2, and its day screen needs Phase 3.
- Phase 6 needs Phase 2, and its reschedule-on-sync needs Phase 4.
- Phase 7 comes last.

## Testing

- Schedule: 365 days, 1,189 chapters, each once, in canonical order, no empty days, and no day over the verse cap.
- Queue rule: next unchecked day, with out-of-order checks, unchecks, and a plan started on a later day.
- Resume: leave a day partway, reopen it, and confirm the queue hasn't advanced.
- Cache: window fills one day at a time, entries are removed on check-off and at 14 days, and nothing older than 14 days is shown.
- Sync: edit versus edit (check on two devices), switch plan on two devices, offline check-off then reconnect, expired session with dirty rows.
- Server: RLS owner-only and anonymous blocking.
- Device: start a plan, read partway and leave, go offline, reopen a cached day and an uncached one, reconnect, and sign out with unsynced progress.
- Accessibility: VoiceOver and TalkBack read the checkbox state, and a 5-chapter day scrolls at large text sizes.

## Costs

- No new service. Sync uses existing Supabase tables and auth.
- API.Bible requests: about 3 to 4 chapter requests a day per active user, plus any reopened days. Check the plan's request limit before launch.
- Reminders are local notifications, so no push cost.
