# Bible reading plan (1 year): feature plan

Status: Phases 1–5 built; Phase 5 screens tested by the developer on 2026-12-31. Phases 6 (reminders) and 7 (device verification and release) not started. Last updated 2026-12-31. Part of the ideas in [engagement-ideas.md](engagement-ideas.md), section "Bible reading plan (1 year first)". The attributes plan follows this one and reuses its screens and rules.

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

- **Decided 2026-12-30: verse cap of 105 per day** (the generator's default). The lowest cap that fits 365 days.
- **Decided 2026-12-31: stopping the plan clears its progress** (check-offs, resume points, and the card's day), and starting again begins unchecked with no prompt. Replaces the 2026-12-30 "keep check-offs" choice. Progress is not kept across a stop because a restart should begin clean. The stop confirmation says so.
- **Decided 2026-12-30: the verse-count source can be used** (developer confirmed). It is a third-party dataset with no licence stated in its repo, so keep the source note in the schedule file.

**Proposed 2026-12-30, awaiting confirmation: phase 1 is online-only for passage text.** See the Online-only section. Progress check-off still works offline.

## API.Bible terms that shape the design

Checked 2026-12-29 and re-checked 2026-12-30 against the Terms page itself. The full Terms still need a read by the developer, and so does the translation's IP holder licence (the developer's step 0.1).

- **Caching and offline storage are allowed, with a refresh rule.** Section 11: "If you store API.Bible Content and/or Third Party IP Content offline, you must keep it up to date," and "You are required to check at least every 30 days for content updates." The caching page adds that cached content "must be refreshed at least once every 30 days. This is a contractual obligation," and recommends clearing the cache every 14 days or less. Sources: [API.Bible Terms and Conditions](https://api.bible/terms-and-conditions) and [API.Bible caching content](https://care.api.bible/article/401-caching-content). A 14-day rolling window meets both.
- **Printing limit: 100 verses (Section 12).** The Terms say the DRM requirement "restricts printing the property more than 100 verses." The app doesn't print, but this is the only numeric limit in the Terms, so it is the figure the schedule uses as its reference. The Terms say nothing about on-screen display length.
- **The "500 consecutive verses" limit from the earlier draft is not supported.** It doesn't appear in the Terms or the [API.Bible FAQ](https://docs.api.bible/common-questions). It is withdrawn. Nothing in the design depends on it now.
- **Copyright page and attribution (Sections 7.1 and 7.2).** The app must link to a copyright page from within the app, and attribution must be given for all content from API.Bible. The copyright line on the day screen and the About or Settings notice both cover this.
- **Request quota.** API.Bible's common-questions page gives monthly quotas, not per-second limits: the Starter plan allows 5,000 API calls a month, Pro allows 150,000, and unused calls don't roll over. Source: [API.Bible common questions](https://docs.api.bible/common-questions). A passage ID is one contiguous range, so a day takes one request per contiguous run. Measured on the schedule (2026-12-30): a day has 1 or 2 runs, 1.69 on average, so a full-year reader uses about 620 requests a year, roughly 51 a month. Starter covers about 100 full-year readers with no cache.
- **Integrity of the text.** The Terms and the common-questions page both say the Scriptures must be shown as provided, and modifying them isn't permitted. The app shows whole verses as written, never edited or paraphrased.
- **Sub-licensing is not permitted.** This came from API.Bible's licensing notes found in search, not from the Terms text, so confirm it in the full Terms. Passing the text to another service or party is out of scope.
- **AI rules (Section 9.2).** AI training on the content is only allowed where the licence permits it. This plan doesn't train on the text. The Claude search function uses reference lookup only. Check it against this rule before any launch.
- **Commercial use needs a paid license.** Any revenue, ads, paid upgrades, or subscriptions count as commercial and move the app onto a commercial plan (Section 9.3 and the Commercial Agreement). This is already in `docs/bible-search-plan.md`. Donations need the same check.
- **Some translations need a separate license** from the rights holder. Check the translation we use before launch.

## Caching design (superseded 2026-12-30 by Offline use)

Kept for the record. The rolling window below is replaced by saving opened days and chosen days (see Offline use).

Your 14-day idea works and fits the rules. Changes I recommend:

- **Fill the window incrementally, not by redoing it.** Each online session fetches only the days that enter the window (one new day each day). Redoing all 14 days on every open would multiply API calls by about 14 for no gain. The 14-day window is already refreshed well inside the 30-day rule.
- **Evict on read and on age.** A cached day is removed once it's checked off, or once it's 14 days old. Nothing older than 14 days is shown from cache, which keeps us well inside the 30-day obligation even if the device is offline for weeks.
- **The window is anchored to the queue.** It starts at today's reading (the next unchecked day) and runs 14 days forward. A user who falls behind refills the window the next time they're online.
- **When offline and the day isn't cached,** the card says "Connect to the internet to read today's passage" and the check-off still works, so progress isn't lost.
- **Size is small.** 14 days is about 46 chapters, roughly 1,000 to 1,500 verses. At an average of about 26 verses a chapter, that's around 40 KB of plain text (estimate).
- **Calls:** one passage request per contiguous run per day per active reader. That's about 51 a month for a full-year reader, so the Starter quota covers about 100 readers with no cache, and a per-device cache alone is enough at that size.
- **Decision needed: shared server cache (recommended at scale).** The text is the same for every reader. The server fetches each day's passage once, stores it, and refreshes it within 30 days. Calls then don't grow with the number of readers, and devices read from our own server. The 14-day device window still applies for offline use. Storage is small: the whole canon is roughly 4 to 5 MB of plain text (estimate, not measured). Confirm that a shared server cache is within the Terms (Section 11 covers any offline or stored content, so it likely is, but check).

## Stopping mid-passage (answer to the stopping question)

The aim is for a day to end at a natural break, and for a stopped reader to return to the same spot, not the next day. Three parts:

1. **Days end at story and section breaks.** The schedule is built so a day ends at the end of a story, a parable, a discourse, or a psalm, not partway through one. Day length can flex from 1 to 5 chapters (a split chapter counts as one unit) to reach a break. The schedule builder works from a hand-made list of break points, reviewed by hand, because the API.Bible text doesn't reliably mark section headings in the plain text we fetch. Whether the structured content has headings is unverified. Check it before building.
2. **Resume position is saved.** If a reader leaves a day partway through, the app stores the last chapter and verse they reached. Reopening the day goes back there. The day stays "in progress," and the queue doesn't advance until the day is checked off.
3. **Check-off is explicit.** Nothing is checked off automatically. The reader taps "Mark as read" when they finish, so an interrupted day can't be marked complete by accident.

Because the Terms give 100 verses as the only numeric limit, the schedule caps each day at 105 verses (see Phase 1 status). The cap is a parameter of the generator, so it can change without rewriting the plan.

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

`reading_saved_day` (replaces `reading_cache`; see Offline use):

- `plan_id`, `day`, `payload` (the verses for that day, as returned), `fetched_at`
- Each saved day expires 14 days after it was saved. At most 14 days are saved at once.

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
- **Passage span (confirmed in the API.Bible docs, 2026-12-30).** A passage ID is two verse IDs joined by a hyphen, such as `GEN.1.1-GEN.3.24`, and it can span chapters and books. So a day takes one request per contiguous run, and a day has at most two runs (1.69 on average, measured 2026-12-30). Passages are capped at 200 verses. A longer range doesn't error: the API returns the first 200 and reports the range it served in the `id` field. The app must compare that `id` with the request and fail loudly if they differ. A day is at most 105 verses, so the cap doesn't bite. Source: [API.Bible passages guide](https://docs.api.bible/guides/passages).
- **Response options.** `include-verse-numbers` and `include-titles` both default to `true`. The `bible-search` function turns verse numbers off, so the new function must not reuse its setting. Section titles also come back, which helps with break points. The response includes the copyright string. Confirm all of this on the dev key (step 0.2).
- The day's text is saved on the device for 14 days (see Offline use).
- Copyright and attribution as listed under API.Bible terms.

## Launch note: no shared cache at launch (decided 2026-12-30)

- **Launch without the shared server cache.** Each online read calls API.Bible directly, through `reading-passage`. Device copies cover offline reading for 14 days.
- **Capacity:** about 51 requests a month per full-year reader. The Starter plan (5,000 a month) covers about 100 full-year readers, less what `bible-search` uses. Search draws on the same quota.
- **Quota alert before launch:** alert when monthly API.Bible use passes 60% of the quota. Check it daily and act on the first alert.
- **Trigger to build the cache:** either the 60% alert fires, or the plan needs more readers than Starter covers. Whichever comes first. The alert gives time to build the cache (or move plans) before readers get quota errors.
- **Cache build when triggered:** the design is in the shared server cache section below. It's additive. It changes only the function, not the app, and it needs one migration and a test.
- **Still required at launch, cache or not:** the Section 10.2 purge wording and the in-app copyright link (Section 7.1). Confirm both before release.
- **Not verified:** the current price of the Pro plan. Confirm it on the API.Bible site before recommending a move.

## Online-only text and the shared server cache (deferred 2026-12-30: not needed for the first release)

Revisit when readers approach about 100 on the Starter plan, or when moving to Pro. The rest of this section is kept as the design for that point.

### Why online-only for phase 1

- **It removes the riskiest licence question.** The device never stores passage text, so the offline storage rules in Section 11 don't apply to the device. The server still stores text, so the 30-day refresh rule still applies (see the cache design below).
- **It removes the device text cache from phase 3.** Offline use (below) brings back saved days, but without a rolling window.
- **It keeps the part that matters offline.** Check-offs and resume positions are the user's own data. They still queue on the device and sync when online, as the rest of the plan does.
- **The cost is a break from offline-first for scripture text.** The testimonies work is offline-first. The reading card would say "Connect to the internet to read today's passage" when offline, as the earlier design already said for uncached days. Name this as an exception in the product decisions.
- **It depends on the shared cache at scale.** Without one, every online read goes to API.Bible: about 51 requests a month per full-year reader, so the Starter quota covers about 100 readers. Past that, the shared cache is needed. Online-only and the shared cache go together for a wide launch.

### Shared server cache: plan

**What it stores.** One row per passage run for the translation in use: the translation ID, the passage ID (a contiguous run, such as `GEN.1.1-GEN.3.24`), the verses as returned (with verse numbers and titles), the copyright string, `fetched_at`, and `refresh_after` (the target date). There are about 617 runs in the year, since a day has one or two. The function's canon check runs before a row is written. Each run is shared by every reader who reads that day.

**Where.** Supabase Postgres, in a new migration. RLS is on with no grants to `anon` or `authenticated`. Only the service role reads and writes it, through the function below. Clients never query the table directly.

**How the app reads it.** One Edge Function, `reading-passages`. The client sends one passage ID, one run of a day (a day has at most two). The function:

1. Requires a signed-in, non-anonymous user (the `is_anonymous` check, as elsewhere).
2. Checks the passage ID against the canon (`BOOK_CHAPTER_COUNTS`), so only real chapters and verse ranges are accepted.
3. Returns the cached run. If it's missing or stale, it calls API.Bible, stores the result, then returns it.
4. Returns the copyright and attribution strings with the text, so the day screen can show them.

The client never holds the API.Bible key. Nothing in the logs contains verse text (the same rule as the `bible-search` function).

**How it stays fresh (refresh rule).**

- **Target: refresh each run every 14 days.** This is the API.Bible recommendation, and it keeps the cache well inside the 30-day obligation.
- **Hard limit: never serve a run older than 30 days.** If a refresh has failed for 30 days, the function returns "temporarily unavailable" for that run. The copy never goes stale silently.
- **Lazy refresh at launch (recommended).** A run is fetched when a reader asks for it and it's missing or older than 14 days. Runs nobody reads in a 14-day window cost nothing, so the cache costs less while the audience is small. It doesn't need to be warm before launch.
- **Scheduled refresh later, if needed.** A `pg_cron` job would refresh the oldest runs first, up to a daily call budget. Add it once readers cover most days and lazy refresh approaches the scheduled figure. Supabase's cron limits (under 8 concurrent jobs, under 10 minutes per job) are fine for this. Check the exact `cron.schedule` syntax before building (the testimonies plan flags this as a spike).
- **Daily call cap** as a backstop either way, so one spike can't use the whole quota.

**Call budget.** The cache is shared, so the cost is set by the number of passage runs, not the number of readers. The figures use about 617 runs for the year (365 days at 1.69 runs a day), one translation, and a 30-day month.

- Warm-up: about 617 calls, once. Lazy fill can skip this.
- Steady state at a 14-day refresh, if every run is kept fresh: about 44 a day, roughly 1,320 a month.
- Steady state at a 25-day refresh: about 25 a day, roughly 740 a month. It still meets the 30-day rule with margin.
- With lazy refresh, the cost is the number of runs actually read after going stale, so it sits below these figures while readers are few and approaches them as readers cover most days. Each reader's own requests stop being the cost driver.
- On the Starter plan (5,000 a month), a 14-day refresh leaves about 3,700 for `bible-search` and any other use. A 25-day refresh leaves about 4,260. Search also draws on the same quota, so count its calls too.
- Without the cache, each full-year reader costs about 51 requests a month, so the cache matters once readers number more than about 25 whose reading isn't overlapping. Readers who read the same day share one copy.
- The daily call budget is a setting in the function's config, not a hard-coded number.

**Limits and abuse.**

- Per-user rate limit on the function (for example, 30 requests an hour), so a signed-in user can't drain the quota by hitting new chapters.
- Only canon passage IDs are accepted, one run per request.

**Terms obligations to confirm before building.**

- Section 11: keep stored content up to date, at least every 30 days. Covered by the refresh rule.
- Section 10.2 (paraphrased in our notes, not read in full): content must be removed within 72 hours after the API access ends. The function needs a purge command for that case. Confirm the exact wording first.
- Attribution: the copyright page must be linked from inside the app (Section 7.1). The response carries the string; the About or Settings page carries the link.

**Monitoring.**

- Count API.Bible calls per day, failures, and the oldest `fetched_at` in the cache. Alert if the oldest run passes 21 days, so there's time to act before the 30-day limit.

**Tests (when built).**

- Canon validation: rejects unknown books, chapter 0, a chapter over the book's count, and a verse range over the verse cap.
- Cache hit, miss, and stale paths, with a fake API.Bible.
- Hard limit: a run older than 30 days is never returned.
- RLS: no client can read the table directly. Anonymous users are blocked.
- Rate limit returns a clear error.

**Build order (after confirmation).**

1. Confirm the Section 10.2 wording and the copyright page requirement.
2. Migration for the cache table and its RLS.
3. Edge Function with the canon check, cache, and API.Bible fetch, tested with a fake client.
4. Refresh job, with the daily budget and the 21-day alert.
5. Developer runs the warm-up, then checks the cache against a sample of chapters.

**Changes this causes elsewhere in the plan.** Deferred with the shared cache. The Offline use section sets the phase 2 and phase 3 work for the first release.

## Offline use (proposed 2026-12-30, replaces the earlier download proposals)

No shared server cache in the first release. Offline reading comes from saving days on the device. The aim is the fewest requests and the least for the reader to manage.

### Principles

- **Save what the reader opens.** No separate download step for the day they're reading.
- **Each saved copy lasts 14 days** from when it was saved, so the device never keeps scripture longer than that. This keeps the copy inside Section 11's "keep it up to date" rule.
- **Never fetch a day twice on one device** while the saved copy is still valid.

### What gets saved

1. **Opened days save automatically.** When a reader opens a day online, its text is saved for 14 days. The request was going to happen anyway, so this adds no API calls. Reading today online means it still works offline for 14 days.
2. **Chosen days can be saved ahead.** On the day screen or in the plan list, "Save for offline" saves that one day (one or two requests, one per run), for example before a trip. Saving is one day at a time. There is no "save all" control.

### Limits

- **At most 14 saved days per device.** Each one expires 14 days after it was saved.
- **When the limit is reached,** an opened day replaces the oldest automatically saved day. Chosen saves are never dropped automatically. If all 14 are chosen saves, the reader is asked to remove one first.
- **Storage is small.** The text is about 10 KB a day (estimate), so about 150 KB for a full set of 14.

### What the reader sees

- **Plan list:** a small label on saved days, such as "Saved until 12 Jan", with an accessible label. Other days show nothing extra.
- **Offline, day saved:** the day reads in full, with a quiet "Saved for offline" note.
- **Offline, day not saved:** the reference still shows (for example "Genesis 1–3; Matthew 1"), so a reader with a printed Bible can keep going. Under it: "Not saved on this device. Connect to the internet to read this day." Check-off still works and syncs later. The reference comes from the bundled schedule, so it needs no network.
- **Expiry:** saved copies that run out are removed without a message. No nagging.
- **Plan list:** each saved day has a saved icon. Tapping it asks for confirmation, then removes this device's copy. Removing is allowed. Downloading all is not. Built 2026-12-31 as the plan list action; the Settings list and "Remove all saved days" are not built.
- **Check-off doesn't remove the saved copy.** The reader may want to read it again within the 14 days.

### When 14 days are saved by hand

Decided 2026-12-30: auto-save of opened days is on, and an opened day replaces the oldest opened day when the set is full. The full-set case below covers only chosen saves.

- **Built version (2026-12-31).** When the set is full, the save action shows an inline message: "Remove one in the reading plan to make room." There is no sheet. The reader removes a saved day from the plan list (saved icon, then confirm), then saves again. Nothing is saved without their action.
- **Not built: the save-control sheet** described in earlier drafts ("You have 14 days saved for offline…", listing the 14 days with a Remove button each). Drop it unless the developer asks for it.
- **Plan list.** Each saved day shows a saved icon. No count appears in the list. The "Saved until 12 Jan" label is a planned addition, not confirmed as built.
- **Not built: Settings, "Saved for offline".** The count heading, the per-day list, and "Remove all saved days" are not built. The plan list is the only place to remove saved days.
- **Opened day while the set is full of chosen saves.** Nothing auto-saves, because chosen saves are never dropped automatically. The day screen shows one quiet line the first time it happens: "Not saved offline. Your 14 saved days are full." The plan list explains the same. The line doesn't repeat for the same day.
- **Expiry frees a slot silently.** A chosen save that runs out drops off the list with no message, as in the expiry rule above.
- **Offline.** Save and remove work from the saved list (removing is local). Saving a new day needs a connection. If it fails: "Couldn't save this day. Connect to the internet and try again."
- **Screen reader.** When a removal finishes, VoiceOver and TalkBack announce "13 of 14 days saved." (Not built yet; there is no sheet to move focus into.)

### Efficiency

- **Requests per reader stay at about one or two per day read.** Saving an opened day adds no requests. A chosen save adds requests only for a day that would otherwise have been read online later, so a saved day read offline costs one or two requests in total.
- **No repeated fetches within the window.** A saved day is read from the device.
- **Repeats happen only on reinstall, a second device, or after expiry.** These are the only ways the same day is fetched twice.

### Server

- **One function, no cache.** Requests each contiguous run of one day's passage from API.Bible (one request per run, at most two a day). Signed-in users only, with a per-user rate limit. It checks that the returned `id` matches the request and fails loudly if not, since a long range is silently cut to 200 verses.
- **Usage tracking (fumsToken): skip for the initial release.** API.Bible's docs say you can skip the usage-tracking section "if you only use API.Bible for your mobile app (ie an app you download from the Apple App Store of Google Play Store and has no user-accessible web functionality)." Web is not part of the initial release, so the initial app meets that condition. Two conditions to keep: the web build must not be publicly hosted with Bible search or passages while it's excluded, and web must be revisited before any web release, when `fumsToken` handling is needed. The developer should still confirm the exemption against the full Terms.
- **Kill switch for removed access.** Section 10.2 (paraphrased, to confirm) says content must be removed within 72 hours after API access ends. The app checks a small server flag on launch and sync, and clears saved days when a translation is switched off. The flag is a config row, not a cache.

### Data

- **Device table `reading_saved_day`:** `plan_id`, `day`, `passage_id`, `payload` (verses, verse numbers, titles, copyright), `saved_at`, `expires_at`, and `source` (`opened` or `chosen`). The repository enforces the 14-day limit and the replacement order.
- This replaces the `reading_cache` and `reading_download` tables in earlier drafts.

### Build order (after confirmation)

1. Developer confirms the Section 10.2 wording and whether `fumsToken` must be returned.
2. Phase 2: the `reading_saved_day` table, with tests for expiry, the 14-day limit, and replacement order.
3. Phase 3: the passage function (validation, rate limit, `id` check), tested with a fake API.Bible, and the client fetch.
4. Save rules on opened days and chosen days, plus the day screen states and plan list labels.
5. Settings list with remove controls.
6. Sign-out and account deletion clear saved days.
7. Device checks: open a day online then read it offline; save a day ahead; hit the 14-day limit; expiry with a short test clock; sign-out.

### Decisions

1. **Auto-save opened days:** decided 2026-12-30 (yes).
2. **When full, the oldest opened day is replaced automatically:** decided 2026-12-30 (yes). Chosen saves are never dropped automatically.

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
- The day is 1 to 5 chapters and at most 105 verses, so the screen scrolls.
- Built 2026-12-31: a "Plan" button in the header (top right) returns to the plan screen with `dismissTo('/reading-plan')`. The in-content plan button is gone.
- Built 2026-12-31: "Mark as read" sits above the header, not at the bottom. (Replaces the bottom placement above.)
- Built: "Previous" and "Next" controls move between days.
- Built 2026-12-31: tapping a verse highlights it. A floating toolbar at the bottom offers Pin, Copy, Share, and an X to close. It reuses the search helpers (`pinPassage`, `copyPassage`, `sharePassage`). Colours are inverted from the page (page text as the fill, page background as the text), matching the search tip, not the gold accent. Pinning replaces any existing pin, since a device holds one pin.
- The copyright line once at the bottom.
- If the reader left partway through, the screen opens at the saved resume point. Scrolling back to the top saves verse 1 as the resume point. Unchecking a day clears its resume point, as does checking it.
- Offline with no cached text: "Connect to the internet to read today's passage." The check-off still works.

### Plan screen (Account, "Reading plan")

- Start a plan (start date defaults to today).
- All 365 days in a virtualized list (FlashList, since the list is long). Each day row has:
  - Tapping the label opens the day.
  - A checkbox marks the day as read.
  - A download button, shown when online and the day isn't saved.
  - A green saved icon when the day is saved. Tapping it asks to confirm removal, and removal deletes only this device's copy.
  - The list's bottom padding uses the safe-area inset. The last day (365) has no bottom hairline.
- "Switch plan" and "Stop plan". Stopping clears the plan's progress: check-offs, resume points, and the card's day. A confirmation says so before the stop. Starting again begins with every day unchecked, with no start prompt. Other devices get the cleared progress on their next sync.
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

**Status, 2026-12-30.** Phase 0 is partly done and Phase 1 is built, pending developer review. Nothing is committed.

- **0.1 API.Bible terms:** the Terms page was read (see the terms section above). Still open for the developer: the full licence, the translation's IP holder licence, and a decision on the shared server cache.
- **0.2 Structured content:** partly confirmed (developer check, 2026-12-30, via the `/passage` path in the app).
  - Verse numbers and section titles come back, but their formatting is wrong in the app. **Open:** exact formatting problem not yet described.
  - Copyright string is present in the response.
  - Two separate runs in one day: looks as expected.
  - Truncation: not tested. The plan's verse cap of 105 limits requests, so truncation past it is not expected. The 200-verse API cap is not exercised.
  - Rate limits: not tested.
- **0.3 Docs check:** done for expo-sqlite and expo-notifications (SDK 58 docs). FlashList not checked yet. Findings:
  - `withExclusiveTransactionAsync` uses its own connection, so `PRAGMA foreign_keys` has no effect inside it. Use `withTransactionAsync` for the reading plan's writes where foreign keys matter. This differs from the testimony sync note, which should be rechecked.
  - `DailyTriggerInput` (type `DAILY`, hour, minute) has `delivery` set to `'bestEffort'` by default. A reminder can arrive late. Set delivery explicitly, and tell users the time is approximate.
  - Android 8+ needs a notification channel before any notification. On Android 13+ the channel must exist before the permission prompt.
  - Local-only notifications don't need the APNs entitlement when `enableRemoteNotifications` is false.
- **1.1 Verse counts:** done. Source: [bkuhl/bible-verse-counts-per-chapter](https://github.com/bkuhl/bible-verse-counts-per-chapter), a copy in `tools/bible-schedule/source/`. The repo shows no licence. The developer confirmed on 2026-12-31 that the verse counts are fine to ship. The counts were checked against `BOOK_CHAPTER_COUNTS`: 66 books, 1,189 chapters, 31,102 verses.
- **1.2 Generator:** done. `tools/bible-schedule/generate.mjs`, run with the Node path in `.claude-tmp/node-path`.
- **1.3 Break points:** generated, not reviewed. 260 days end at a book boundary. 104 days end mid-book and are marked `review`. Psalm 119 is split at verse 88, which falls on a stanza boundary. Developer review is pending.
- **1.4 Schedule data:** written to `src/data/bible-1-year-schedule.json`, with tests in `src/lib/__tests__/bible-schedule.test.ts` (8 passing). Nothing committed.
- **Verse cap: 105, not 100.** The generator tested caps of 100 through 130. At 100 there is no way to fit 365 days, because the average day is about 85 verses and contiguous packing needs room. 105 is the lowest cap tested that fits. Days run 46 to 105 verses. Five days have one unit, all forced by the cap: Numbers 7, Mark 14, 1 Chronicles 2, 1 Chronicles 6, and Psalm 119:1–88. The developer can raise or lower the cap with `--cap`.
- **Layout:** New Testament chapters are spread through the year (111 days have none, 248 have one, 6 have two or more). Each day reads in canonical order, so Old Testament units come before New Testament units.
- **Checks:** Jest (8 schedule tests), TypeScript, and ESLint pass on the new files. Prettier fails on `.claude/skills/feature-plan/references/plan-template.md` (the sandbox blocks writes to `.claude/skills`, so it couldn't be formatted) and on `docs/email-templates-plan.md`, which was already failing before this work.

- **Phase 2, local store (built 2026-12-30, not committed):** `src/lib/reading-plan-schema.ts` (migration 1: `reading_plan`, `reading_progress`, `reading_saved_day`), `src/lib/reading-plan-repository.ts` (queue, check-off, resume, plan choice, saved days, clear-on-sign-out), `src/lib/reading-plan-database.ts` (native opener), and `src/lib/__tests__/reading-plan-repository.test.ts` (25 tests). The reading plan uses its own file, `reading-plan.db`, with its own `user_version`, instead of the testimonies database. This changes step 2.4: the developer confirms the file is included in the backup rules (Android `database` domain, and iOS app data), not that the tables share a file. Saved days are limited to 14 per device across all plans and users. The day-count rule for a chosen save with all 14 full returns `full`, and the UI shows an inline message (see "When 14 days are saved by hand").
- **Phase 2 gap, now closed:** saved days have a fetch path (Phase 3). The repository is still not wired to any screen (Phase 5).
- **Phase 3, passage text (built 2026-12-30, not committed, not deployed):** 3.1 is `supabase/functions/reading-passage/` (handler, index, config, 16 tests). Content options are provisional until 0.2 confirms them. 3.2 is `src/lib/reading-passage-client.ts` and `reading-passage-result.ts`. 3.3 is `src/lib/reading-day.ts` (open and save logic, 13 tests). The 14-day and 14-slot rules are in the Phase 2 repository. 3.4 (copyright line on the day screen) is not started, since there's no day screen yet.
- **Phase 4, sync and server (built 2026-12-30, not committed, migration not applied):**
  - 4.1: `supabase/migrations/20261230130000_reading_plan.sql` holds one choice row per user (`plan_id` is null when stopped), plus `reading_progress`, with owner-only RLS, the anonymous block, and grants. The developer applies it.
  - 4.2: done 2026-12-30. `supabase/checks/reading-plan-access.sql` ran on the dev project: 10 of 10 PASS (owner-only reads and writes, anonymous block, no client delete, quota table closed, quota countdown). It's for the dev project only and rolls back on every run.
  - 4.3: `src/lib/reading-plan-sync.ts` (push choice, pull choice, push progress, pull progress), `reading-plan-sync-remote.ts` (Supabase adapter), and migration 2 for the local `reading_sync_state` table. `startPlan` and `stopPlan` set the dirty flag. Tests run two devices against a fake server (13 tests).
  - 4.4: built 2026-12-30. `src/hooks/use-reading-plan-sync.ts` runs on sign-in, launch, reconnect, and foreground, and is mounted in `src/app/_layout.tsx`. Screens call `notifyReadingPlanChanged()` after a check-off, start, stop, or save. The check-off trigger does nothing until the Phase 5 screens call it. The hook itself has no unit tests. The engine it calls is tested.
  - 4.5: done 2026-12-30. The three reading tables reference `auth.users` with `on delete cascade`, so `delete-account` needs no change. The access check deletes a test account and confirms its plan, progress, and quota rows are gone. That check still needs a re-run on the dev project.
  - Sync caveats: the pull uses `>=` on the cursor, because Postgres `now()` is the transaction start time, so a slow write can commit with an older timestamp. Re-reading the boundary row is harmless. A row with an unsent local change is never overwritten by a pull.
- **Current checks, 2026-12-30:** Jest 595 tests in 44 suites pass. `tsc --noEmit` passes. ESLint and Prettier pass on the touched files.

Original step list:

Each step lists who does it and what "done" means. "Developer" means the steps the agent can't run (installs, `pod install`, EAS builds, reading licence terms, reviewing break points). The agent never runs `npm`, `npx`, `bun`, or `pod`, and never commits.

### Phase 0: Gates (no app code)

- **0.1 API.Bible terms.** Developer reads the full Terms and Conditions (Section 9.1), the caching and offline rules, and the translation's IP holder licence. Done when the caching, offline, and display rules are written into this doc with links. Blocks release, not development.
- **0.2 Structured content spike.** Developer (or a throwaway dev-only function on the hosted dev project) fetches one day's passage (a span across books), using the default options. Checks: the returned `id` matches the request, verse numbers and titles are present, the copyright string is present, the response shape, and the rate limits. Done when the answers are recorded here. Blocks Phase 3 and the day screen's numbering.
- **0.3 Docs check.** Agent reads the SDK 58 docs for `expo-sqlite` (migrations, `withExclusiveTransactionAsync`), `expo-notifications` (local scheduling, channels, permission), and FlashList (365-row list). Done when each page used is cited in the plan.

### Phase 1: Schedule data (pure data, no runtime dependencies)

- **1.1 Verse count table.** Agent builds a per-chapter verse count table for the 66 books from a source the developer picks (the verse counts are facts, but the source must be recorded). Done when the total matches the commonly cited 31,102 verses for the Protestant canon. Verse numbering can differ between translations, so the table must match the translation we use (confirm in 0.2).
- **1.2 Generate the schedule.** Agent writes a one-off generator script in a separate tools folder (not `src/`), from `BOOK_CHAPTER_COUNTS` and the verse table. Output: 365 days, each with a list of chapter ranges, a verse count, and a break-point flag.
- **1.3 Break points.** Developer reviews the generated days for breaks inside a story, parable, discourse, or psalm, and adjusts them by hand. Done when every day ends at a reviewed break.
- **1.4 Commit the schedule data.** Agent saves the reviewed schedule as a data file (location to be chosen, for example `src/data/bible-1-year-schedule.json`). Jest tests check: every chapter exactly once, in canonical order; no empty day; every day at or under the verse cap (105); 1 to 5 units per day, with one-unit days only where the cap forces them.

### Phase 2: Local store (depends on Phase 1)

- **2.1 Migration.** Agent adds a new expo-sqlite migration (next `user_version`, never editing earlier ones) for `reading_plan`, `reading_progress`, and `reading_saved_day`, as in the Data model section.
- **2.2 Repository.** Agent writes start plan, current day (next unchecked day), check-off, uncheck, save and read resume position, switch plan, and stop plan. Pure logic is kept separate from the database calls so it can be tested.
- **2.3 Tests.** Jest covers: next unchecked day with out-of-order checks and unchecks; a plan started on a later day; a day left partway through does not advance the queue; switching plans keeps the other plan's progress.
- **2.4 Backup check.** Developer confirms the new tables sit in the same database file, so they're included in the existing backup rules. Done when confirmed on device.

### Phase 3: Passage text and saved days (depends on 0.2 and Phase 2)

- **3.1 Server function.** Agent adds a new Edge Function (for example `bible-passages`) that takes a day's chapter ranges and returns the verses. It holds the API.Bible key, rejects anonymous tokens (`is_anonymous` claim), uses a timeout, and does not use the Claude search quota.
- **3.2 Client fetch.** Agent adds a fetch module with timeouts and error mapping, returning a clear "offline" or "unavailable" result.
- **3.3 Saved days.** Agent saves opened days automatically and chosen days on request. Each expires 14 days after it was saved. At most 14 days are saved, with the replacement order from Offline use. Jest with a fake clock covers saving, expiry, the limit, and the offline path.
- **3.4 Copyright and attribution.** Agent shows the copyright line once on the day screen, reusing `passage-credit.tsx`, and adds the About or Settings notice once the developer confirms the wording in 0.1.

### Phase 4: Sync and server (can start in parallel with Phases 2 and 3)

- **4.1 Server migration.** Agent adds `reading_plans` and `reading_progress` with the primary keys, the `updated_at` trigger, owner-only RLS, the restrictive `is_anonymous` policy, and grants (checklist in `supabase/README.md`). The developer applies it to the hosted dev project.
- **4.2 RLS tests.** Agent adds owner-only and anonymous-blocked tests, following the existing function tests in `supabase/functions/tests/`.
- **4.3 Sync module.** Agent adds a sync module modelled on `testimony-sync.ts`: push dirty rows, pull by cursor, last edit wins by server `updated_at`, and keep rows dirty when the session has expired.
- **4.4 Sync triggers.** Agent wires sync to check-off, reconnect (`use-is-online`), and app foreground.
- **4.5 Account deletion.** Agent extends `delete-account` to remove plan rows, with a test.

### Phase 5 status (built 2026-12-30; screens tested by the developer 2026-12-31)

- Built: the Today row on the Search tab (`src/components/reading-today-row.tsx`, mounted in `src/app/(tabs)/index.tsx`). It sits at the bottom of the Search screen, just above the tabs, and is hidden while results show, while a search runs, and while the keyboard is up. The day screen (`src/app/reading-day.tsx`). The plan screen (`src/app/reading-plan.tsx`) with start, a 365-day FlashList, mark, download, remove, and stop. The Account entry "Reading plan" (always opens the plan screen; the row only shows when signed in). The signed-out state for the plan and day screens (`src/components/reading-plan-signed-out.tsx`, kept on purpose and reached only by a direct or deep link).
- Built 2026-12-31 after the first pass: resume point (see the day screen), verse selection with the Pin, Copy, and Share toolbar, the Plan header button, and stop-clears-progress with no start prompt.
- Multi-run days: a day is one or two contiguous runs, and each run is one passage request. The day's saved text is a list of passages (`src/lib/reading-day.ts`, `parseStoredDay`), and a failure on any run saves nothing. Schedule helpers are in `src/lib/reading-today.ts` (including `bookNameOf`), with the canonical book order in `src/lib/bible-book-order.ts`, which a test checks against the server's book table. Passage parsing is in `src/lib/passage-blocks.ts` (`verseKey`, `verseSegments`, `verseUnits`).
- Tests: Jest 641 tests in 50 suites pass, including the schedule, multi-run day, and verse-selection tests (`src/lib/__tests__/verse-selection.test.ts`). `tsc --noEmit` passes; ESLint and Prettier pass on the touched files.
- Deviations from the UX section:
  - Full set of saved days: an inline message says to remove one in the reading plan. The remove action is on each saved day in the plan list, behind a confirmation. The day-screen sheet described above is not built.
  - "Mark as read" sits above the header, not at the bottom.
  - Switch plan: not shown, because only one plan exists yet. It appears with the attributes plan.
  - 5.5 reminder time setting: deferred to Phase 6, where the scheduler is built. The setting is only useful once the notifications run.
  - Verse numbers: the day shows the passage content as returned. Numbering depends on the 0.2 check.
- Known open items:
  - `READING_TRANSLATION` in `src/lib/reading-day.ts` is still empty, so copied, shared, and pinned verses have no translation in brackets until the developer supplies the abbreviation.
  - The "database is locked" error on the resume write has a root cause not yet found; the write retries 3 times.
  - The Supabase `current_at` sync on the dev project is not verified.
  - Passage truncation and API rate limits (0.2) are not verified.
  - VoiceOver and TalkBack behaviour on the verse segments (nested `Text`) may not announce them as buttons. Confirm with a screen reader.
- Device behaviour was tested by the developer on 2026-12-31. Phase 7 (VoiceOver, TalkBack, large text, reduce motion, two-device sync) still needs its full pass.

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

### Phase 6 status (built 2026-12-31, not committed, not run on a device)

- **6.1 done:** `expo-notifications` is already installed (~58.1.12), so no install step.
- **6.2:** the Android status-bar icon is already in `android/app/src/main/AndroidManifest.xml`. The reading reminder uses its own channel, `reading` ("Reading reminders"), set in code like the anniversary channel. The developer needs to check it on Android.
- **6.3 Scheduler:** `src/lib/reading-reminder-schedule.ts`, a pure function `planReadingReminders`. Inputs: the clock, the setting, the active plan's start date, the reminder time, the local dates with a check-off, the last app open, and an injected wall-clock-to-instant function. It plans one notification per unchecked day for the next 7 days. The shell is `src/lib/reading-reminders.ts`, which reads the active plan and its check-offs from the repository and applies the plan through `expo-notifications`. Identifiers are `reading-reminder-YYYY-MM-DD`.
- **Pause rule (as built):** two unread days in a row pause the reminders. A pause starts when the second unread day ends and lasts until the app is next opened. An open on or before the first day of a pair lifts it, so a daily opener is never paused, and a reader who stops opening is paused after two unread days.
- **Rescheduling:** on launch, on each foreground, after each sync, after each check-off or plan change (`notifyReadingPlanChanged`), when the time changes, and on sign-out (cleared). Rescheduling runs offline too, since check-offs are local. Time-zone and daylight-saving changes are picked up at the next open or sync, because the times are recomputed from local wall-clock time.
- **No reminders for an inactive plan.** A stopped or never-started plan has none.
- **6.4 Permission:** asked only when the user turns the switch on (`src/app/account.tsx`, Reading plan group). If refused, the switch stays off and a toast says why.
- **UI (Account, Reading plan group, signed in only, not web):** a "Daily reading reminder" switch, and a time picker (default 8:00 pm) shown as a row under it while the switch is on. The anniversary group on the same screen is now titled "Anniversary reminders" (it was "Notifications"). The picker is the community `DateTimePicker` from `@expo/ui/community/datetime-picker`, which wraps its own `Host`.
- **Tap:** a tap opens today's day (`src/hooks/use-reading-reminder-tap.ts`, mounted in `src/app/_layout.tsx`). The day is looked up at tap time. With no active plan, or with every day checked off, it opens the plan screen. A launch tap before sign-in is held until the user is ready.
- **Plan-start offer (decided 2026-12-31):** after a plan starts, a bottom sheet asks "Remind you each evening?" with "Remind me each evening" and "Not now". It's shown once per device (`reading-reminder-offered` in the local store), and not at all when the reminder is already on or the phone has blocked notifications for the app (`shouldOfferReadingReminder`, tested). "Remind me" turns the reminder on and asks for permission if needed. The sheet is `src/components/reading-reminder-sheet.tsx`, shown from `src/app/reading-plan.tsx`. The reminder is never turned on without the user tapping "Remind me".
- **Copy:** "ReflectYah" and "Today's reading is ready." Nothing on the lock screen names a passage.
- **Tests:** `src/lib/__tests__/reading-reminder-schedule.test.ts` covers the pure scheduler: the schedule, off, no plan, before the start, today's time passed, check-off cancels, the chosen time, the wall-clock request for each day (for daylight saving), pause, resume on open, unread days not in a row, and a check-off breaking a run. Jest: 664 tests in 51 suites pass. `tsc --noEmit` passes. ESLint and Prettier pass on the touched files.
- **Verified on iOS and Android (developer, 2026-12-31):** the daily notification fires and works.
- **Not yet tested on a device:** the Android time dialog, the tap routing, and daylight-saving changes.
- **Search screen padding (2026-12-31):** while the Today row shows, the scroll area's bottom padding adds the row's measured height, so the last items scroll above it (`src/app/(tabs)/index.tsx`).
- **Decided 2026-12-31:** a separate Android channel for reading reminders. No reminders when no plan is active.

### Phase 7: Verification and release

- **7.1 Automated checks.** Run the `verify` skill (typecheck, Jest, ESLint, Prettier) after each phase.
- **7.2 Device checks, iOS and Android.** Floating row above the tabs, with the keyboard up, with search results on screen, and with a scroll on the day screen. Offline: a cached day reads, an uncached day shows the offline message, and check-off still works. Sync: two devices, offline check-off then reconnect. Reminders as in 6.5.
- **7.3 Accessibility.** VoiceOver on iOS and TalkBack on Android: checkbox state, verse order, floating row. Large text: the floating row wraps, and a 5-chapter day scrolls.
  - **Read-only pass (2026-12-31):** done. Fixed: the Today row title and plan list day labels now wrap at large text (committed as `91d8036`); the verse actions toolbar is announced when a verse is selected, and the duplicate "Mark as read" control under the passage is hidden from screen readers (uncommitted, `src/app/reading-day.tsx`).
  - **Still to do on device (not yet fixed):**
    - The iOS reminder time picker in Account has no accessible name. The installed `@expo/ui` community `DateTimePicker` types expose no accessibility props, so VoiceOver may announce it unnamed. Check with VoiceOver, then choose a fix.
    - Each verse on the day screen is a nested `Text` with `onPress`. VoiceOver and TalkBack may skip nested text spans, so the verse-button role may not be reached. Check on both platforms; if they're skipped, the verses need a different structure.
    - Large text on device, colour contrast of the theme colours, and reading order are not checked yet.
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
- API.Bible requests: one passage request per contiguous run per day per active reader. About 51 a month for a full-year reader. Check the plan's request limit before launch.
- Reminders are local notifications, so no push cost.
