# Home screen widget: feature plan

Status: planned, not built. No code yet. Last updated 2027-01-01. Part of the ideas in [engagement-ideas.md](engagement-ideas.md), section "Home screen widget".

## What it is

A home screen widget on iOS and Android that shows either the pinned verse or today's reading from the active reading plan. It is for people who want scripture in view without opening the app. It only displays; it does not sync, check off, or share in v1. Tapping it opens the app at the matching screen.

## Decisions

- **Decided 2027-01-01: the widget shows one of two content types, the pinned verse or today's reading.** The user asked for both options to be planned. The developer picks one per widget in v1 (see open question 1).
- **Proposed 2027-01-01: v1 is read-only.** No check-off from the widget. Reason: a check-off written from the widget would need a local write path outside React and a sync trigger; it can come later.
- **Proposed 2027-01-01: hand-written native widget code in `ios/` and `android/`.** Reason: AGENTS.md says the app is bare workflow and config plugins or `expo prebuild` must not be assumed. See "Why not expo-widgets" below.
- **Proposed 2027-01-01: the widget shows only what the app has already stored on the device.** It never fetches. Reason: widgets refresh on the system's schedule, and a network call from a widget is unreliable and uses quota.
- **Proposed 2027-01-01: a pinned verse disappears from the widget at local midnight,** the same rule as the app's pin (`src/lib/pinned-passage.ts`, `isSameLocalDay`). Reason: the widget must not show a pin the app has already dropped.

## Why not expo-widgets

Checked against the SDK 58 docs (`https://docs.expo.dev/versions/v58.0.0/sdk/widgets.md`, which the `llms.txt` index lists as "Widgets (Expo SDK)"):

- `expo-widgets` is an API for building Android and iOS widgets from React with Expo UI components. It needs a development build and does not run in Expo Go.
- Its documented setup goes through its config plugin, and it says to run `npx expo prebuild` after changing options. The page gives no manual steps for bare projects. AGENTS.md says not to assume config plugins or prebuild apply, so this route conflicts with the repo rules.
- Widget code runs in an isolated runtime. It has no hooks, no imports, no module-scope values, and no async work. It can only render Expo UI components. Data comes through props.
- Android needs `enableAndroid` and `android.package`, and on Android only `updateSnapshot` and `reload` work. Timelines are iOS-only.

Recommendation: write the widgets directly in the native projects, with a small shared-storage bridge. This costs more native code, but it matches the bare-workflow rule and gives control over the widget's data. If the developer would rather use `expo-widgets` anyway, that is a change to AGENTS.md's native-code rule and needs a separate decision.

## Third-party terms

- **API.Bible (verse text):** the widget shows verse text from a device copy. The terms are in [bible-reading-plan.md](bible-reading-plan.md#api-bible-terms-that-shape-the-design). Three points apply to the widget:
  - Stored text must be kept up to date, and the device copy must be refreshed within 30 days (Section 11). The widget's pinned verse is already a device copy that lasts until midnight. The reading-plan snapshot follows the 14-day saved-day rule.
  - The copyright line and attribution must appear in the app. Whether the widget must show the translation abbreviation or the copyright line is **unverified**. Check the full Terms before release.
  - Display on a lock-screen or home-screen widget, where people who have not opened the app can see the text, is **unverified** against the Terms.

## Data model

### Device: shared store (not expo-sqlite)

The app's pin lives in the expo-sqlite `localStorage` shim. A native widget extension cannot read that. Instead the app writes a small snapshot to a store the widget can read:

- **iOS:** an App Group `UserDefaults` suite (for example `group.<app bundle id>`), written from the app and read by the WidgetKit extension. The App Group must be set in both targets' entitlements, by hand in Xcode.
- **Android:** `SharedPreferences` (or a JSON file in app storage) read by the `AppWidgetProvider`. No permission or group is needed because it is the same app.

Snapshot fields:

- `pin`: `{ reference, text, translation, credit, savedAt }` or null. Same shape as `PinnedPassage`.
- `today`: `{ planId, day, dayOfTotal, reference }` or null, where `reference` is the schedule's text (for example "Genesis 12 to 14"). It comes from the bundled schedule, so it needs no network.
- `todayVerses`: the day's text, only when it is saved on the device (`reading_saved_day`). Null otherwise. The widget says "Open the app to read today's passage" when it is null.
- `updatedAt`: when the snapshot was written.

The snapshot is rewritten on every pin, unpin, check-off, plan change, and on launch and foreground. It is not a second source of truth; the app's own stores stay authoritative.

### Why not read expo-sqlite directly

Possible, but it would put the full reading-plan database in a widget process and tie the widget to the app's migrations. A small snapshot keeps the widget's dependencies to the native shared store only.

## Native bridge

- **Proposed: a small local Expo module** (Swift and Kotlin) with two functions: `writeSnapshot(json)` and `reloadWidgets()`. It writes the App Group defaults on iOS and `SharedPreferences` on Android, then asks WidgetKit to reload its timelines (`WidgetCenter.shared.reloadAllTimelines()`) and Android to update its widgets (`AppWidgetManager`). Reason: one place for both platforms, and no third-party package to vet.
- **Alternative:** a community package for shared preferences. Not checked. Its licence, maintenance, and native setup would need a check before adoption, and it would still need the widget code written by hand.
- Check the expo-module docs for SDK 58 before writing it (AGENTS.md rule). The native module is not started.

## Widget content and states

### iOS (WidgetKit, SwiftUI)

- Families: `systemSmall` and `systemMedium` for v1. Lock-screen families are later.
- **Pinned verse:** reference as the title, then the verse text, truncated to fit the family, with the translation abbreviation. No text at all when nothing is pinned; show "Pin a verse in Reflectyah to see it here."
- **Today's reading:** "Today's reading", the reference, and "Day 42 of 365". With saved text, a short first verse. Without it, the reference and "Open the app to read today's passage."
- **Timeline:** one entry now and one entry at local midnight, so the pin and the day change on time. Use `.atEnd` or a fixed date (the system decides the exact time; not guaranteed to the minute).
- Tap opens the app with a deep link, for example `reflectyah://reading/day` or `reflectyah://search?pin=1`. The deep-link route names are not defined yet.
- Set `containerBackground` for iOS 17+ (the system shows a placeholder otherwise). This is the WidgetKit requirement the expo-widgets page also lists, not yet checked against Apple's own docs.

### Android (AppWidgetProvider, RemoteViews)

- Use `RemoteViews` in v1, not Jetpack Glance. Reason: Glance needs a new Gradle dependency and the developer must approve it; RemoteViews needs none. Revisit if layout needs grow.
- Size: one resizable size, small to medium, with text that wraps and a maximum number of lines.
- Midnight: `updatePeriodMillis` has a minimum of 30 minutes (to check against the Android docs), so it can't fire at midnight on its own. Plan: the app reloads the widget on launch and foreground, and a pending alarm at local midnight triggers an update. A stale pin is also checked on read, so the widget never shows a pin from an earlier day even if the update was late.
- Tap opens the app with a `PendingIntent` to the same deep link.

### Shared states

- **Nothing pinned:** "Pin a verse in Reflectyah to see it here."
- **No active plan:** "Start a reading plan to see today's reading here." Tap opens the plan screen.
- **Signed out or anonymous:** the reading-plan widget shows "Sign in to Reflectyah to use your reading plan." Reason: matches the app, where only real accounts use the plan. Pinned verses work for everyone, so the pin widget is unaffected.
- **Stale snapshot** (older than 24 hours, for example after a long time offline): show the content with no special message. No guilt wording.

## Accessibility and text

- The widget's content has one accessible label: the reference and the verse, read in one piece. On iOS, set `accessibilityLabel` on the widget view (WidgetKit uses the view's accessibility). On Android, use `contentDescription` on the `RemoteViews`.
- Tap target: the whole widget is one tap target, so it is larger than 44 pt and 48 dp.
- Text scaling: the widget follows the system text size. Allow the text to wrap and shrink to the widget's size; do not clip in the middle of a word. Test at the largest system text size on both platforms. Cap only if the layout cannot grow.
- Contrast: the widget uses the theme's text and background colours. Check WCAG AA in light and dark modes. Check the widget's background, which the system may set differently from the app's.
- Reduce motion: the widget has no animation.
- VoiceOver and TalkBack: check that the reference and verse are read in order, and that "Open the app" reads as the action.

## UX

- Where it lives: the home screen, added by the user from the system widget picker. Proposed widget names: "Pinned verse" and "Today's reading". "Verse of the day" is not used, since the user chooses the pin.
- Copy is warm and short. No counts of missed days, no streaks.
- The widget does not show passage text on the lock screen in v1. Reason: privacy. The lock-screen copy for reminders already avoids passage names (see the reminders section of [bible-reading-plan.md](bible-reading-plan.md)).

## Build order

1. Developer confirms open questions 1 to 4 below.
2. Third-party check: read the full API.Bible Terms on display in widgets and the attribution line (see Third-party terms).
3. Docs check, cited in this plan: the SDK 58 `expo-modules` docs for the local module (AGENTS.md rule). Apple's WidgetKit and Android `AppWidgetProvider` docs for the API names used here (not yet checked; the widget APIs are not in Expo's docs).
4. Snapshot writer in JS: a pure function that builds the snapshot from the pin and the reading-plan repository. Jest tests for the shape, the midnight rule, and the no-plan and signed-out states.
5. Local native module: write and read the snapshot on both platforms (developer runs `pod install` after the iOS target is added).
6. iOS WidgetKit extension: a new target in Xcode, App Group entitlement on both targets, SwiftUI views for the two widgets. Developer creates the target in Xcode, since the agent can't run Xcode or `pod install`.
7. Android widget: `AppWidgetProvider`, layout XML, `AndroidManifest.xml` receiver entry, and the midnight alarm. Edited by hand in `android/`.
8. Deep links: route the two tap targets to the plan screen and the search screen. Expo Router routes are in `src/app/`.
9. Device checks on iOS and Android: add each widget, pin a verse, cross midnight with a short clock change, sign out, turn text size to the largest, and check VoiceOver and TalkBack.

## Testing

- **Pure logic (Jest):** the snapshot builder: a pin from today is included, a pin from yesterday is dropped, no plan gives `today: null`, signed out gives no reading, and an unreadable pin gives null.
- **Native:** manual checks on device, listed in step 9 above. No native unit tests planned for v1.
- **Deep links:** each tap target opens the right screen, cold and warm start.

## Open questions

1. **Does each widget get its own content type, or does one widget let the user choose?** Recommendation: one widget per content type in v1, so the user picks the widget they want from the picker. Reason: a chooser needs configuration UI, which is more native code on both platforms (iOS configurable widgets need iOS 17).
2. **Should the reading widget show verse text, or only the reference?** Recommendation: show the reference always and the first verse only when the day's text is saved on the device. Reason: keeps the widget offline-safe and the copy inside the 14-day rule.
3. **Should a check-off be possible from the widget later?** Recommendation: defer to a later version. Reason: it needs a write path from the widget and a sync trigger on the next app open; the iOS interactive button (iOS 17+) is an option to check then.
4. **Should the lock-screen widget families ship in v1?** Recommendation: no. Reason: they add another layout per platform and more display questions for the API.Bible Terms.

## Costs

- No new service and no paid API. The widget reads the device's stored data only.
- Store review: a new home screen widget may need a note in the store listing and the privacy text (the privacy text is listed in [bible-reading-plan.md](bible-reading-plan.md), Phase 7.4). No cost.
