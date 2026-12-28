# Anniversary prompts plan

Status: planned, not built. Last updated 2026-12-28. Part of the ideas in [engagement-ideas.md](engagement-ideas.md).

## What it does

For the current month, find testimonies whose happened month matches this month and whose happened year is before this year. Example: in December 2026, a testimony dated December 2019 shows as "7 years ago this month."

Two surfaces:

1. **In-app card on the testimonies list only.** Shows "This month in past years" with the matches. Shown only when there is at least one match. Can be dismissed for the month. Not on the home screen, which is search-first.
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
- **Off by default.** The user turns it on from a settings row, built with `SettingsGroup` and `SettingsRow` (see AGENTS.md). Ask for notification permission at that moment, not on first launch.
- No general reminders when there are no matches. Other prompts for writing testimonies are handled separately in the engagement work.

## Packages and native setup

- `expo-notifications` is not installed. The developer runs `npx expo install expo-notifications`. The agent does not run it.
- Before writing code, read the Expo SDK 58 docs for `expo-notifications`, as AGENTS.md requires.
- Bare workflow: Android notification permission and the notification icon are set by hand in the native projects, not through config plugins.
- Confirm in the docs whether local notifications need any iOS entitlement. Don't assume.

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
2. Card location: testimonies list only. Decided.
3. No general reminder when there are no matches. Decided. Writing prompts are handled elsewhere in the engagement work.

## Open

- Copy for the card and the notification (wording to be agreed).
- Whether a dismissed card returns the next month, or after a set period.
