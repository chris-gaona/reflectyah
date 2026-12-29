# Anniversary prompts plan

Status: planned, not built. Last updated 2026-12-28. Part of the ideas in [engagement-ideas.md](engagement-ideas.md).

## What it does

For the current month, find testimonies whose happened month matches this month and whose happened year is before this year. Example: in December 2026, a testimony dated December 2019 shows as "7 years ago this month."

Two surfaces:

1. **In-app card on the testimonies list only.** Shows "This month in past years" with the matches. Shown only when there is at least one match. Can be dismissed for the month. Not on the home screen, which is search-first.
   - The card is the first row of the list, so it scrolls with the list and the scrubber's indices stay correct.
   - Headline: describes the highlighted testimonies, not every match. When they are all from one year, the gap ("2 years ago this month"). When they span years, a count of those shown ("2 testimonies from this month"). The "more" line covers the rest.
   - The highlighted testimony shows its photo (if it has one, in the list's 16:9 crop), its title (if any), the first lines of its story, and its month and year. Tapping it opens the testimony. The reminder button sits under it, and the "N more" line is a small footnote at the bottom.
   - Highlights one match. The window moves each year (the year modulo the number of matches), so over time every testimony in a month gets a turn. It stays the same within a year.
   - "Remind me each month" on the card asks for notification permission (see Decisions).
2. **Optional monthly notification.** Off by default. Opt-in from a settings row.

The card is the core of the feature. It needs no permission and no cost. The notification is a reminder layered on top.

## Matching rules

- Include a testimony only if both `occurred_year` and `occurred_month` are set, and the year is before the current year.
- Exclude a year-only testimony (no month). It may fit a yearly prompt later.
- Exclude "No date" testimonies (`occurred_year IS NULL`).
- Exclude deleted testimonies.
- Include device-only ("Only on this device") testimonies. Matching runs on the device, so they are available.
- Month boundaries use the device's local time.
- The matcher is a plain function over local rows, so it can be unit tested without a device.

## Notification

- **Local notifications only.** Scheduled on the device. No server push, no cost.
- **Fixed time: 9:00 local time**, on the first of each month. We store month and year, not a day, so the notification doesn't try to land on an anniversary date.
- **Only when there is a match.** Recompute on app open and after each save. Cancel the scheduled notification when nothing matches. Keep the rescheduling logic in one place.
- **Generic copy.** The lock screen may show the notification, and testimony content is private. For example: "You have 3 testimonies from this month in past years." No titles or text.
- **Tapping the reminder** opens the testimonies list with the card shown. The list clears its year filter and search text and scrolls to the top. The card shows even if it was dismissed this month, because the tap clears that month's dismissal.
- **Off by default.** The user turns it on in two places: a "Remind me each month" button on the card (shown while reminders are off), and a "Monthly reminder" switch in a Reminders group on the account screen, built with `SettingsGroup` and `SettingsSwitchRow` (see AGENTS.md). Permission is asked only at that moment, never on first launch. The card is the main route, since it shows the reason with the ask. iOS shows the system prompt once, so a first-launch ask that's refused can't be re-asked.
- No general reminders when there are no matches. Other prompts for writing testimonies are handled separately in the engagement work.

## Packages and native setup

- `expo-notifications` is not installed. The developer runs `npx expo install expo-notifications`. The agent does not run it.
- Before writing code, read the Expo SDK 58 docs for `expo-notifications`, as AGENTS.md requires.
- Bare workflow: Android notification permission and the notification icon are set by hand in the native projects, not through config plugins.
- Local notifications need no iOS entitlement, per the SDK 58 docs (the entitlement is for remote push).
- The Android notification icon is `android/app/src/main/res/drawable-xxxhdpi/notification_icon.png` (white, transparent, 96×96). `AndroidManifest.xml` points at it with `expo.modules.notifications.default_notification_icon`. Notification permission comes from expo-notifications' own manifest.
- If the phone's notification permission is turned off, the setting turns off when the Account screen opens, and the reminders are cancelled.

## Testing

- Unit tests for the matcher: no date, year only, month only, current year excluded, December, deleted rows, and device-only rows.
- Device tests on iOS and Android:
  - The permission prompt appears only when the user turns the setting on.
  - A scheduled notification fires (test with a short delay first).
  - No notification is scheduled when nothing matches.
  - The lock screen shows only the generic text.
  - The card appears on the list only when there is a match, and dismissing it holds for the month.

## Decisions

1. Notification time: 9:00 local time. Decided.
2. Card location: testimonies list only. A reminder tap opens the list with the card shown. Decided.
3. No general reminder when there are no matches. Decided. Writing prompts are handled elsewhere in the engagement work.
4. Permission ask: from the card's "Remind me each month" button, and from the account switch. Never on first launch. Decided.
5. The card highlights one testimony, rotated yearly. It is not a way to browse every testimony in a month, so there is no month filter and no "See all" link. The list keeps its existing year filter, search, and jump to a month. Decided.

## Open

- Copy for the card headline and the notification (wording to be agreed). The card's gratitude line was removed.
