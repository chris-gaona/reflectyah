# Testimonies plan

Status: most of the app is built. The list screen's search, filters, jump-to sheet, and scrubber are built and need device checks. Sharing hasn't started. See Build order. Last updated 2026-12-26.

## Product decisions (confirmed)

- **Offline first.** A testimony is created and saved on the device first. The device copy is the working copy. Sync to Supabase happens when online.
- **Sync is on by default** for signed-in users. A global setting ("Sync new testimonies") sets the default for new testimonies. The user can turn it off.
- **Storage is per testimony.** Each testimony is either saved to the account (synced) or kept only on this device. Labels confirmed 2026-12-21: "Saved to my account" and "Only on this device". The developer found "private" misleading.
- **Moving a testimony to "Only on this device" removes its server copy** (text and media) from Supabase.
- **Creating testimonies requires a real (non-anonymous) account.** Once signed in, creating and reading offline works from a cached session.
- **Web is view-only.** Users can read testimonies on web but can't create or edit them. The web app points users to mobile to create one. Private testimonies never reach web, since they exist only on the device (and its OS backup).
- **Private testimonies are included in OS backups,** so they restore on a new device. The app can't delete the backup copy, so that limit goes in the privacy text.
- **Text limit: 10,000 characters** for now. Revisit after testing.
- **Title is optional.** The story (body) is required.
- **One image per testimony for now.** The schema keeps a list of media so more images can be added later, possibly for paid users. A limit of one is enforced in the app and can be raised without a schema change.
- **Video playback** comes after images.
- **List order is by the "happened" date, newest first** (decided 2026-12-26). The default sort uses `occurred_year` and `occurred_month`. Testimonies with no happened date are grouped under "No date" at the end, sorted by created date, newest first. A toggle switches the list to created date. Within the same month, ties sort by created date, newest first.
- **Scrubber and jump:** a draggable scrubber on the list scrubs by the active sort date (happened date by default). A "jump to" sheet lists years and months with counts. Both are offered so the list works for touch and for screen readers.
- **Search is offline keyword search** over title and story, using SQLite FTS5 on the device. **Semantic (embedding) search is dropped for now** (decided 2026-12-26). Revisit only as an online-only option after the privacy text is updated.
- **Expected volume:** about 30 testimonies per user per year (±20). Keeping all text on the device is fine for many years. Loading card fields for the whole list is fine at this size.

## Step 2: docs findings (2026-12-21)

Checked against the current Expo SDK 58 docs and Supabase docs. Items marked **spike** must be tested on a device before we rely on them.

**Local database (expo-sqlite)**

- Use `openDatabaseAsync`, `execAsync`, `runAsync`, `getAllAsync`, and `getFirstAsync`.
- `withTransactionAsync` is not exclusive, so concurrent queries can land inside the transaction. Use `withExclusiveTransactionAsync` for writes in the sync engine. It runs on its own connection, so re-apply `PRAGMA foreign_keys = ON` there.
- No migration framework. Use the `PRAGMA user_version` pattern in `SQLiteProvider`'s `onInit`.
- The database location isn't documented. The Android backup rules already include the `database` domain. **Spike:** confirm the file's path and that it's restored on a new device.

**Photos (expo-image-picker, expo-image-manipulator)**

- Picker: `launchImageLibraryAsync` and `launchCameraAsync`, with `mediaTypes: 'images'`. Don't use the deprecated `MediaTypeOptions`. Set `exif: false` and `quality` on the picker.
- Bare workflow: add `NSPhotoLibraryUsageDescription` and `NSCameraUsageDescription` to `Info.plist` by hand. Android adds its camera and storage permissions automatically. The config plugin is not used.
- Manipulator: `ImageManipulator.manipulate(source)` returns a context. Chain `resize`, then `renderAsync()`, then `saveAsync({ format: SaveFormat.JPEG, compress })`. The old `manipulateAsync` is deprecated.
- **Spike result (2026-12-22):** re-encoding to JPEG with `saveAsync` removes GPS on both platforms. iPhone HEIC input (picker reports GPS keys) gave a JPEG with no GPS pointer and no "GPS" text. Android JPEG input (GPS keys present) gave the same result. The output keeps the EXIF block (camera and capture metadata), and Android's output also has XMP with no "GPS" text. The picker's `exif: false` is not what strips location; the re-encode is.

**Share page (EAS Hosting)**

- API routes are `+api.ts` files in `src/app`. Dynamic segments like `[token]+api.ts` arrive as the second argument.
- Responses use the standard `Response` object, so we can set `Content-Type: text/html` and status codes.
- Server routes can read all environment variables. Secrets in `+api.ts` files stay out of the client bundle only if `expo/metro-config` is set up in `metro.config.js`.
- The docs don't say whether HTML from an API route works for OG crawlers, or how COOP/COEP headers are set. **Spike:** deploy one route that returns OG-tagged HTML, then test it with a messaging app's link preview.
- Deploy: `npx expo export --platform web`, then `eas deploy`. Production is `--prod`.
- Web output has to be `server` (not `static`) for API routes, and the `apiRoutes` option is needed for static output. Check `app.json` before building.

**Anonymous users (Supabase)**

- The claim is `is_anonymous`. Anonymous users have the `authenticated` role, so signed-in policies also match them.
- Block anonymous users with a restrictive policy plus permissive policies, using `(auth.jwt()->>'is_anonymous')::boolean is false`.
- **Caution:** after an anonymous user links an email, the claim is stale until the session refreshes. Their requests fail with `42501` until then. Refresh the session after conversion.

**Purge job (Supabase)**

- Supabase Cron uses `pg_cron`. Jobs can run SQL or make an HTTP call to an Edge Function. Limits: keep under 8 concurrent jobs, and each job under 10 minutes.
- The exact `cron.schedule` syntax isn't on the page I checked. **Spike:** create a test job in dev and remove it afterwards.

**Backups and retention (Supabase)**

- Pro: 7 days of daily backups. Team: 14 days. Enterprise: up to 30 days. Point-in-time recovery is an add-on for paid plans with 7, 14, or 28 days of retention.
- Free: the docs don't list automatic backups, and recommend regular exports with `supabase db dump`.
- **Impact:** a purged testimony can remain in Supabase backups for the backup window, so the privacy text must say that. The 30-day purge doesn't cover backups.

**Limits and pricing (Supabase)**

|                     | Free    | Pro       |
| ------------------- | ------- | --------- |
| Database            | 500 MB  | 8 GB      |
| File storage        | 1 GB    | 100 GB    |
| Egress              | 5 GB    | 250 GB    |
| Edge Function calls | 500,000 | 2 million |

- Overage on Pro: storage $0.0213/GB, egress $0.09/GB.
- Photo math at 2 MB per photo, worst case: 1 GB of storage holds about 500 photos. Three photos per testimony would fill it after about 170 testimonies. One photo per testimony is about 3 times cheaper per testimony. The pricing page didn't show a monthly price, so check it before launch.
- Egress: each photo view counts. At 1 MB per view, the free 5 GB is about 5,000 views per month.

## Open questions

1. ~~Sharing payment.~~ Decided 2026-12-22: sharing is free, since shared links are a growth channel for the app. Paid features elsewhere still need their own store-rules check.
2. ~~OS backups keep private testimonies.~~ Decided: included, so they restore on a new device. See the Backups section.
3. ~~Does a "private" testimony stay private across devices?~~ Decided 2026-12-22: privacy beats edit. A device-only change stays device-only, even if another device edited the testimony. Sync rules: last edit wins (the write that reaches the server last), and a delete always wins over an edit. If device A made it private and device B still has an older synced copy, device B must not push it back up.
4. ~~Do Supabase backups keep private testimonies?~~ Answered in Step 2: yes, for the backup window (Pro: 7 days). The privacy text must say so.
5. ~~Should "No date" mean no happened year?~~ Decided 2026-12-26: yes. "No date" is `occurred_year IS NULL`.
6. ~~Should the jump list merge into a filters sheet?~~ Decided 2026-12-26: no. The jump sheet stays separate.
7. ~~Should a selected year block the jump?~~ Decided 2026-12-26: no. Opening the jump sheet clears the year. Only an active search blocks it.
8. ~~Should search apply on web?~~ Decided 2026-12-26: no, for now. See Web: view-only.
9. **Should the list header shrink on scroll, and where does the account button go if it does?** Open. Animating the header height on scroll moved the list under the finger, so a shrinking header is the option being considered.
10. **Should a sparse year's scrubber be spaced by testimony count instead of evenly?** Open, and currently left as even spacing.
11. **Is the search stop-word list right, and is exact matching for earlier words the right trade-off?** Open until a device check. The alternative is prefixes on every word.

## Backups on the device (OS backups)

- Uninstalling the app deletes its local files, including the testimonies database. That is the app's data, not the backup's.
- **iCloud and Google backups are separate copies.** They can still hold the local database after uninstall, and a new phone can restore it. The app can't delete those copies.
- Android: `android/app/src/main/res/xml/backup_rules.xml` and `data_extraction_rules.xml` include the `file`, `database`, and `sharedpref` domains. So the testimonies database is currently included in Google backups.
- **Decided:** the testimonies database stays in OS backups (the current Android setup). Private testimonies restore on a new device.
- Trade-offs the privacy text must state:
  - Uninstalling deletes the app's local files, but the iCloud or Google backup copy stays until the backup is replaced or deleted. The app can't delete it.
  - Deleting the account removes server copies, but not copies already in OS backups.
  - Private testimonies are only as safe as the user's backup account.
- iOS: iCloud backup includes app data by default. Confirm the database file's location and backup behavior on device before building.

## Sharing

Sharing is one-way and read-only: the author sends a link, and the recipient views the testimony on the web. There are no comments, likes, or in-app sharing.

**Decided: share a link to a read-only web page, for synced testimonies only.**

- Only testimonies saved to the account can be shared. "Only on this device" testimonies have no share option, since they have no server copy.
- The app creates a share link through the server. The link holds a random token (long and unguessable), so the URL can't be guessed.
- The share sheet sends the link with a short message: "[Title or first line] — shared from Reflectyah". The receiving app unfurls the link into a card using the page's OG tags.
- The web page fetches the testimony by token through an Edge Function and shows it read-only, with the title, the story, the month and year (if set), and the photo.
- The author's name is not shown. The page is marked `noindex`.
- **Sharing is free.** The public page includes a "Get Reflectyah" button with App Store and Play Store links. Keep it out of the reading flow.
- **Rate limits:** cap how many links one account can create per day, and rate-limit the public page by IP to limit scraping and spam.
- **Expiry:** each link expires 30 days after it's created. The author can change the default in Account settings (see Settings). Expired links show a "This link has expired" page.
- **Stop sharing:** the author can revoke a link from the testimony's detail screen. A revoked link shows a "no longer shared" page.
- **Report:** the web page has a "Report" action, to meet the store's user-generated-content rules.
- Messaging apps cache link previews, so a revoked or expired link can still show its card for a while. The app can't change that.
- Web needs an EAS Hosting server route, since crawlers read the raw HTML for OG tags and don't run JavaScript. A static export won't work. Check the `eas-hosting` skill and docs before building.
- Usage and cost: each view calls the server and reads the database. Check the included limits for the Supabase and EAS Hosting plans before launch.
- First version: a branded default OG image with the title and excerpt in the text tags. A generated image per testimony can come later.

Targeted group sharing stays in the later group chat phase.

## Web: view-only

- **Web doesn't create, edit, or keep a local copy in phase 1.** Testimonies on web come from the server, and the web app links users to mobile to create one.
- This removes the hardest web problems: no OPFS database, no multi-tab write conflicts, no unsynced data that a browser can lose.
- Private testimonies are not visible on web, because they never reach the server.
- Web caching of synced testimonies for offline viewing is optional. If added later, read-only caching is enough.
- Web needs the same auth as mobile (a real account) to see the owner's testimonies. Confirm whether web sign-in works the same way as native.
- **Search on web is out of scope for now.** The web list has no search field, year chips, jump, or result count. Options were reviewed (no search, in-memory filtering of the loaded list, server-side Postgres search, a custom SQLite build with FTS5), and none is planned. Revisit when the wider web work is scheduled.

### Earlier web notes (for when web editing is considered)

- **Local database:** on web, `expo-sqlite` runs SQLite compiled to WebAssembly, in a Web Worker. The persistent storage uses the browser's Origin Private File System (OPFS), from the source in `node_modules/expo-sqlite/web/`. The docs don't describe this, so verify it on device.
- **Headers:** the Expo docs say production hosts need `Cross-Origin-Embedder-Policy` and `Cross-Origin-Opener-Policy` headers so `SharedArrayBuffer` works. On EAS Hosting, set them through the `expo-router` plugin's `headers` option. Metro also needs `wasm` added to asset extensions.
- **Multi-tab risk:** OPFS sync access handles are exclusive. Two open tabs may conflict over the same database. The source doesn't show how that case is handled, so test it (two tabs, same account). The likely fix is one leader tab that owns the database.
- **Browser storage can be cleared** by the user or by the browser under storage pressure. Request persistent storage (`navigator.storage.persist()`) and verify browser support before relying on it. The developer should decide what happens if web data is lost: sync covers synced testimonies, but private ones have no copy.
- **Session:** the current web session is stored in browser `localStorage` (the `expo-sqlite/localStorage` install is a no-op on web). A cached session persists as long as the browser keeps site data.
- **Images:** on web, `expo-image` uses the browser cache. Offline availability of images isn't guaranteed the way it is on native, so test it.
- **Sync on web** works the same as native once the database is open: push and pull over the network, with the same last-edit-wins rules. The database is separate from the native app's database.
- **Test plan for web:** create offline, reload while offline, reopen in a second tab, clear site data, and check the headers in production.

## UX

### Testimony list (Testimonies tab)

A list of the user's own testimonies as cards, sorted by happened date, newest first (see Product decisions). This is not a social feed: no likes, comments, or followers yet.

```
Testimonies                         [+]  (avatar)
[Search 🔍]
[2026] [2025] [2024] [No date] [Jump to date]
┌─────────────────────────────────────────┐
│ 2026                                    │  ← sticky header
│ December                                │  ← sticky header
│ A year of answered prayer          🔒   │
│ First two lines of the story…           │
│ 2 photos · Happened Dec 2026            │
├─────────────────────────────────────────┤
│ My job loss                        ☁️   │
│ First two lines of the story…           │
│ Written Dec 3 · Waiting to sync         │
└─────────────────────────────────────────┘                    ┃ ← scrubber
```

- **Sections:** cards are grouped under sticky month and year headers, based on the active sort date. Undated testimonies sit under a "No date" header at the end.
- **No sort toggle:** the list is always sorted by happened date, newest first. The "Written" sort was removed from the UI at the developer's request. The repository still supports the `created` sort and its tests remain. Undated testimonies sit under "No date" at the end.
- **Add button:** a plus button in the header, left of the account avatar. Shown only to signed-in users on the device list, not on web or for signed-out or anonymous users. There is no floating button.
- **Filter chips:** one chip per year that has testimonies, a "No date" chip, and a "Jump to date" chip. Chips are generated from the data, so empty years don't appear. Tapping a selected chip clears it.
- **Jump to date is disabled while a search is on**, because the jump list can only scroll to months that are showing. Opening it while a year is selected clears the year first. The hint explains this.
- **Search:** a search field above the list. It matches title and story on the device, so it works offline. Results show the same cards and match the active filter. Empty results have their own message.
- **Search terms:** every word must match. Common stop words ("the", "of", "and", etc.) are dropped when the search has other words, so "the goodness of God" searches for "goodness" and "God". Only the last word is a prefix, so the search narrows as the user types, and earlier words must match exactly. The stop-word list is in `src/lib/testimony-repository.ts`.
- **Result count:** shown inside the search field on the right ("12 results", "1 result", "No results") while a search is typed. Hidden for a blank search and while loading.
- **Highlighted matches:** while a search is on, each card shows the matched words. The heading shows the matched title, or for a story-only match the matched excerpt. The preview shows the matched excerpt from the story. Matches use the accent colour, the same as a selected chip. Highlights come from FTS5 `snippet()` in `searchHighlights`, with the same query as the list.
- **Year chips:** round pills, 36 pt tall, with 48 pt hit areas via `hitSlop`. The jump button stays 48 pt.
- **Scrubber:** a thin draggable bar on the right edge, centred on the list, stopping 24 pt short of the top and bottom so the ends are easy to grab. Its touch area covers the full list height. While dragging, a bubble shows the current month and year. The thumb follows the top visible month, and moves to a month as soon as it's scrubbed or jumped to. Tapping a header scrolls to it.
- **Scrubber drag (Android fixes):** the track doesn't take touches, so the strip is the only touch target. The first touch sets the strip's top on screen, and later moves use screen position, so a finger leaving the strip doesn't send the list elsewhere. Scrolls triggered by the scrubber or jump sheet run one at a time with only the newest kept (`src/lib/latest-only.ts`). FlashList's `scrollToIndex` can't be cancelled, so overlapping scrolls could land on an earlier month.
- **New search or year resets the list:** the list is keyed by the search and year, so each new result set starts at the top. Scrolling the existing list instead left it blank until touched.
- **Pull to refresh (Android):** the spinner is moved down 24 pt with `progressViewOffset`, because its top half was clipped below the filter row. iOS is unchanged.
- **Jump to:** a sheet that lists years, each expanding into months with counts (for example "2024 (12) › March (3)"). Use it instead of the scrubber when the scrubber is hard to use.
- **Card layout:** card shows the title if present, otherwise the first two lines of the story.
- Storage icon: "Only on this device" or "Saved to my account". Sync state is shown only when it isn't obvious: "Waiting to sync" or "Sync failed".
- Optional thumbnail of the first image on the right.
- Empty state: one line and a "Write your first testimony" button.
- Signed-out or anonymous users see a short explanation and a "Sign in" button.
- Rows are at least 48 pt tall. Text wraps and grows with system text size.
- **Scrubber accessibility:** the scrubber uses `accessibilityRole="adjustable"`, with increment and decrement moving one month at a time. The jump-to sheet is the screen reader route to any date. The scrubber keeps a 48 dp touch target, even though the bar is thinner.
- **Scrubber build:** plain React Native in an absolutely positioned overlay, not Reanimated or the keyboard-controller library (AGENTS.md). Check `package.json` for gesture-handler before choosing between `PanResponder` and Gesture Handler.
- **Spike:** confirm FlashList v2 sticky headers and `scrollToIndex` against its docs before building the sections.
- **Device run (sticky headers, 2026-12-26):** sticky headers and `stickyHeaderIndices` work on device. "Scroll to 2024" stopped short of the top only because the spike list ran out of rows, so `scrollToIndex` clamped at the end. That's acceptable: when there isn't enough content to bring a header to the top, it stays where the list can put it. No trailing spacer is needed.
- **Typing gap:** the installed FlashList types don't declare `stickyHeaderIndices`, although the runtime reads it. The spike passes it with a cast. Check again before relying on it, since a FlashList update could change the behavior.

### Search verification (2026-12-26)

- **Native (iOS and Android): FTS5 is compiled in.** expo-sqlite 58.0.19 builds its vendored SQLite 3.53.3 with `SQLITE_ENABLE_FTS5=1` and FTS4 by default. The flag is off only if `expo.sqlite.enableFTS` is `false`, and this project doesn't set it (checked `ios/Podfile.properties.json` and `android/gradle.properties`). The FTS5 source is in both vendored `sqlite3.c` files. This is verified from source, not by running a query.
- **Web: FTS5 is not in the default build.** The bundled `web/wa-sqlite/wa-sqlite.wasm` has no FTS5 strings. The expo-sqlite changelog says a custom wasm (`configureWeb()` with `wasmURL`) is needed for FTS. Web is view-only in phase 1 and has no local database, so this doesn't block phase 1. If web search is wanted later, it needs a server query or a custom wasm build.
- **Tokenizer (changed 2026-12-26, migration 11):** the index uses plain `unicode61 remove_diacritics 2`, with each typed word as a prefix. Porter was dropped. With porter, a longer prefix could return more results: "pray*" missed "Prayer" while "prayer*" matched it. Plain prefix matching only narrows as the user types. The example in the product decisions still holds: "prayer" finds "prayers". The trade-off: "lose" doesn't find "losing", so the search copy shouldn't promise stemming.
- **Spike screen:** `src/app/fts-spike.tsx` was dev-only and has been removed now that step 1 is recorded.
- **Device run 1 (2026-12-26):** all FTS5 checks passed except "Porter: prayer finds prayers". The spike's expectation was wrong: row 1 says "praying" and row 2 says "prayed", both of which stem to "pray", so only row 3 ("prayers") should match "prayer". Porter behaves as intended. The spike check was corrected, and the rerun passed every check. The new "pray" check documents the limit: "pray" finds "praying" and "prayed", but not "prayer(s)".
- **Still to confirm on a device** (dev build): `PRAGMA compile_options` lists `ENABLE_FTS5`, and a test query matches "prayer" against "prayers" with diacritics folded.

### Create and edit (full-screen modal)

```
[Cancel]        New testimony          [Save]
─────────────────────────────────────────────
Title (optional)
[                                           ]
Your story
[                                           ]
[                                           ]
Photos                         [+ Add photo]
[img] [img]
─────────────────────────────────────────────
Privacy
  Sync to my account          ✓  >
  Only on this device
```

- Full-screen modal, not a bottom sheet. Long text is easier to write in a full screen.
- "Save" is disabled until the story has text.
- Draft autosaves locally, so a crash or interruption doesn't lose text.
- Closing with unsaved changes asks "Discard changes?". This also covers the iOS swipe-to-dismiss.
- Character count appears when the user is within 500 characters of the 10,000 limit.
- Privacy row uses the shared `SettingsRow` pattern. The default comes from the global sync setting.
- Edit reuses the same form, pre-filled.
- Changing from "Saved to my account" to "Only on this device" shows a confirmation: "This removes the copy from your account. Other devices keep their copy until they sync." (Wording to confirm, see Open question 3.)

### Detail (push screen)

- Full text and any images. Images open full-screen with pinch to zoom.
- Month and year the testimony happened (if given), and the date it was written. Privacy state and sync state.
- Sync feedback: a visible status on each testimony and a notice when items are waiting. No background sync, so the app syncs on open, on reconnect, and on return to the foreground.
- Header actions: "Edit", "Share" (synced testimonies only), and a menu with "Delete" and "Stop sharing" (if a link is active), plus "Only on this device" / "Save to my account" as applicable.
- Share shows the expiry date of the link once created.
- Delete asks for confirmation.

### Signed-out and anonymous users

- The Testimonies tab is not available to them. Tapping it opens a bottom sheet to sign up or sign in. The tab doesn't change, and the user stays where they were.
- The tab's "+" follows the same rule: no form until the user has a real account.

### Date fields

- The "happened" date is month and year only (e.g. "March 2024"). Store it as two nullable integers (`occurred_year`, `occurred_month`) so it isn't read as a day.
- The created date is set automatically. The list and detail views show both when the happened date is set.
- **Sort key:** the happened date sorts by `occurred_year` then `occurred_month`, descending, with undated rows last. The local index should cover `(user_id, occurred_year DESC, occurred_month DESC, created_at DESC)`, plus the created-date index already in the schema.

### Prayer tab

- Hide the Prayer tab for the first release by commenting it out of `src/app/(tabs)/_layout.tsx`. Keep `prayer.tsx` in place.
- Update copy that mentions prayer requests: `src/app/account.tsx` (line ~327) and `src/components/account-sheet.tsx` (line ~94).

### Sign-out

If unsynced testimonies exist, offer: "Sync now", "Keep on this device" (hidden until the user signs in again), or "Delete". "Only on this device" testimonies are never removed by sign-out.

### Settings (Account screen)

- "Sync new testimonies" toggle, default on. Lives beside the existing sync note on the account screen.
- "Share link expiry" setting, default 30 days. Options: 1 day, 7 days, 30 days, never. It applies to links created after the change.

## Offline caching

- **The local database is the cache.** Every testimony the user owns is stored on the device, so viewing works offline without a separate cache.
- **Text** is small (up to 10k characters), so keeping all of it locally is fine. At about 30 a year (±20), a user reaches hundreds only after many years. Revisit then.
- **Images created on this device** are kept locally until synced and then remain cached.
- **Images from other devices** download on first view and are cached by the image library's disk cache, so they load offline after that.
- **Offline behavior:** create, edit, and view work with no network. Delete and privacy changes are queued and applied on sync. The UI shows an offline banner (reuse `offline-banner.tsx`).

## Data model

### Device (expo-sqlite)

`testimonies`:

- `id` (UUID, generated on the device so it works offline)
- `user_id` (scoped per user)
- `title` (nullable), `body`
- `storage` (`synced` | `device_only`)
- `occurred_year`, `occurred_month` (both nullable; the happened date, month and year only)
- `created_at`, `updated_at` (local edit time)
- `server_updated_at` (last server timestamp seen)
- `dirty` (needs push), `deleted_at` (a pending delete until the server confirms; not an undo feature)

`testimonies_fts` (FTS5, created in migration 10 and rebuilt with the plain tokenizer in migration 11): a standalone table with `id UNINDEXED`, `title`, and `body`, using `unicode61 remove_diacritics 2`. Kept in sync by insert, update (title or body only), and delete triggers on `testimonies`. Not external content: `testimonies` has a text primary key, so its rowid isn't stable across VACUUM. Search queries must filter out `deleted_at IS NOT NULL` and other users' rows. Index `testimonies_occurred_idx` on `(user_id, occurred_year DESC, occurred_month DESC, created_at DESC)` covers the default sort. Undated rows sort last because SQLite puts NULLs last in DESC order.

- `needs_review` (a synced copy the server lost with no tombstone; see Deletion and retention)

`testimony_sync_state` (key/value): the tombstone cursor and last sync time, keyed by user.

`testimony_media`:

- `id`, `testimony_id`, `position`, `kind` (`image` now, `video` later)
- `local_uri`, `storage_path` (null until uploaded), `width`, `height`, `dirty`

### Server (Supabase, new migration)

`testimonies`:

- `id uuid primary key`, `user_id uuid references auth.users on delete cascade`
- `title text null` with a length check, `body text not null` with a 10,000 character check
- `created_at`, `updated_at` (set by a trigger, same pattern as the avatars migration)
- `share_token text unique null` (random, long, unguessable; null when not shared)
- `share_expires_at timestamptz null` (30 days after creation by default; checked on every request)

`testimony_media`:

- `id`, `testimony_id` references `testimonies` on delete cascade, `user_id`, `position`, `kind`, `storage_path`, `width`, `height`, `created_at`

RLS:

- Owner only for select, insert, and update, with `user_id = auth.uid()`.
- Block anonymous users on the server: check the `is_anonymous` claim, not only the UI (to verify against Supabase docs).
- Grants to `authenticated` for each table (checklist in `supabase/README.md`).

Storage: a private bucket (e.g. `testimony-media`) with objects at `{user_id}/{testimony_id}/{media_id}.jpg`. Same policy pattern as the avatars bucket.

## Deletion and retention

- **Delete is a hard delete.** The server row and its media rows are removed. The sync adapter removes the storage objects before the row, so no file outlives its testimony. The device removes its local row once the server confirms.
- **No undo.** Delete asks for confirmation, then takes effect. There is no recovery window.
- **Tombstones.** A trigger on `testimonies` writes a row to `testimony_tombstones` in the same transaction as the delete: `id`, `user_id`, `removed_at`, and `reason` (`deleted` or `device_only`). The reason comes from the trigger's source (a delete, or a move to "Only on this device"). The table has no foreign key to `auth.users`, so account deletion can't cascade into it.
- **Retention.** Tombstones are kept for one year after `removed_at`. The purge function `purge_old_testimony_tombstones()` exists but is not scheduled. The developer decides after a few releases whether to schedule it with pg_cron (check Supabase docs first). Account deletion clears the user's tombstones.
- **Move to "Only on this device"** removes the server row, media rows, and storage objects right away, and writes a `device_only` tombstone. Other devices use the tombstone to demote their copy.
- **Stale devices.** A device offline longer than the tombstone retention can't learn about deletes it missed. When it reconnects, a synced local row with no server row and no tombstone is treated as device-only. The user sees a warning before the copy is kept, so nothing is dropped or restored silently. (Proposed, not yet confirmed.)
- **Account deletion** removes all local and remote testimonies, media, storage objects, and tombstones. This extends the existing `delete-account` function.

## Sync

- Push dirty rows (upsert) and pending deletes (hard delete on the server). Pull rows changed since the last cursor (`server_updated_at`), and read tombstones after a separate tombstone cursor. Both cursors live in a local `testimony_sync_state` table (new local migration, never editing v1).
- Last-edit-wins using the server's `updated_at`, so the device clock isn't trusted.
- **Delete always wins.** An edit to a row the server has deleted (a `deleted` tombstone) drops the local copy. An older edit can't bring a deleted testimony back.
- **Privacy beats edit.** A `device_only` tombstone demotes the local copy to device-only. The device doesn't push its edit back.
- **Moving back to synced wins over an older device-only move.** If a device uploads a testimony again after it was made device-only, the other devices take the new upload back as synced. A device-only copy never deletes a server copy it finds during a pull. This was found in device testing (2026-12-22).
- **Known case: edit on one device, delete on another.** Found in device testing (2026-12-22). The edit saves locally with no error, then the testimony disappears on that device at its next sync. The edit is lost without a message. Accepted for now because it's uncommon. Revisit if users report it: a notice on the device that discarded the edit would be the fix.
- Pulls skip dirty local rows. Push runs first, so a dirty row means the push failed or a new edit landed mid-sync.
- Media: upload dirty images after the testimony row is saved. Retry if an upload fails.
- Triggers: after each save when sync is on, on reconnect (`use-is-online`), on app foreground, and with backoff on failure.
- Expired session while offline: keep rows dirty until the session refreshes. Never drop them.
- Sync state per testimony: `synced`, `waiting`, `failed`.

## Images (phase 1 of media)

- One image per testimony. Pick from the library or camera (`expo-image-picker`, check SDK 58 docs first).
- Resize and compress on the device before saving. Convert to JPEG, including HEIC from iPhones (check `expo-image-manipulator` docs first). Set a size limit (e.g. 2 MB). Tune after testing.
- Cost: storage and bandwidth scale with the number of photos, so 3 photos cost about 3 times 1 photo. At small scale both fit in Supabase's included storage. Confirm current pricing before launch, since it changes.
- A limit of one is enforced in the app. Raising it later (possibly for paid users) changes only the limit, not the schema.
- **Strip location (EXIF GPS) data** before upload.
- Store `width` and `height` so the list reserves space before the image loads.

## Video (later phase)

- Not built now. Needs a duration limit, a size limit, and transcoding or compression on the device.
- Cost: video storage and bandwidth are the largest costs in this feature. Check the cost before building (see `project-keep-costs-low`).

## Build order

Status as of 2026-12-26. "Built" means the code is in the repo. Those steps were not re-checked against this spec, and device checks are still open.

1. **Decide the open questions.** Done. All are decided in the Open questions section.
2. **Migration** for `testimonies` and `testimony_media`. Built. Supabase migrations from `20261222130000_testimonies` onward, and local migrations 1–11.
3. **Local store and repository.** Built. Search and sort queries (`listTestimonies` with `sort`, `year`, and `search`, plus `countTestimoniesByDate`) are done in step 3 of the search work.
4. **Screens.**
   - **Create/edit and detail:** built, and confirmed working.
   - **List:** built. Search with stop words, a result count, and highlighted matches. Year and "Jump to date" chips. Sticky month and year sections, the jump-to sheet, the scrubber, and the header add button are in the repo. The sort toggle was dropped; the list is always sorted by happened date. Android fixes for the scrubber drag, the list reset on new results, and the refresh spinner are in. Device checks are open (see step 11).
5. **Auth gating:** built (`testimony-signed-out.tsx`).
6. **Sync engine:** built (`testimony-sync.ts`, `testimony-sync-remote.ts`, `use-testimony-sync.ts`, with sync tests). Status badges and the global sync setting are in place.
7. **Images:** built (picker, focus picker, viewer, blurhash, and media migrations).
8. **Tombstone purge scheduling** (pg_cron): the purge function exists. Scheduling is on hold until the developer decides after a few releases.
9. **Account deletion:** built for testimonies and media (`supabase/functions/delete-account`).
10. **Sharing link:** not started. There's no share migration, Edge Function, or web route yet.
11. **Device checks** on iOS, Android, and web: open. For the list screen, check on iOS and Android: the scrubber track and thumb sit on the right edge, dragging scrolls the list and the thumb stays under the finger after release, the bubble fits its text (for example "September 2024"), the jump sheet opens above the tab bar with its top 16 pt below the status bar, sticky headers hold while scrolling fast, and the header add button and avatar are both reachable. On Android, also check: dragging the scrubber well above or below the line and releasing keeps the list at the expected month (the drag now uses screen position), and quick repeated drags land on the last month reached (the scroll queue). Confirm the pull-to-refresh spinner is fully visible. Also check VoiceOver and TalkBack on the scrubber and filter row, and large text sizes, and check the search count and highlights in light and dark.

## Testing

- Repository and sync logic: Jest, offline and online paths, conflict cases (edit vs edit, edit vs delete, privacy change on two devices).
- Server: RLS tests for owner-only access and anonymous blocking.
- Device: create offline, reconnect and sync, sign out with unsynced items, make private, delete and purge timing, image EXIF stripped.
