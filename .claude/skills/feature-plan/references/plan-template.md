# Plan template

Copy this skeleton into `docs/<feature>-plan.md`. Delete any section that doesn't apply, and say in one line why it was left out. Keep the order: the decisions come early so a reader can see what is settled before the details.

```markdown
# <Feature name>: feature plan

Status: planned, not built. No code yet. Last updated YYYY-MM-DD. Part of the ideas in [engagement-ideas.md](engagement-ideas.md).

## What it is

Two or three sentences: who it is for, what it does, and what it deliberately does not do.

## Decisions

- **Decided YYYY-MM-DD: <decision in one sentence>.** Reason in a few words, if the reason isn't obvious.
- **Decided YYYY-MM-DD: ...**

## Open questions

1. **<Question>?** Recommendation: <answer>. Reason: <one line>.
2. ...

## Third-party terms (only if an outside service or content is used)

- **<Service>:** <what the terms say about caching, offline use, display limits, attribution, commercial use>. Source: <link>. Unverified: <what is still to check>.

## Data model

### Device (expo-sqlite)

- Table, columns, keys, and any `dirty` or cache flags. Note the migration version it lands in (`PRAGMA user_version`).

### Server (Supabase)

- Table, columns, primary key, `updated_at` trigger. RLS: owner only, anonymous blocked with the `is_anonymous` claim. Grants to `authenticated`.

## Sync

- What is pushed and pulled, and the cursor used.
- Conflict rule (last edit wins by server `updated_at`, or a stated exception).
- Triggers: save, reconnect, foreground.
- Expired session while offline: keep rows dirty, never drop them.

## UX

- Where it lives in the app (tab, screen, card), and when it is hidden.
- Key copy in quotes. No guilt wording.
- Empty, signed-out, anonymous, and offline states.

## Accessibility and text

- Role, label, and state for each interactive element.
- Touch targets: 44 pt iOS, 48 dp Android.
- Text scaling: wraps and grows; any cap explained.
- Screen reader order and announcements.

## Reminders or notifications (only if used)

- Local or server push, and why.
- Time, frequency, stop rule, and permission timing (asked when the user opts in, never on first launch).
- Lock-screen copy: generic.

## Build order

1. Decisions and third-party checks confirmed.
2. Local store and migration, with tests.
3. Server migration, RLS, and grants.
4. Sync module.
5. Screens.
6. Account deletion and retention, if the feature stores user data.
7. Device checks on iOS and Android (and web, if it applies).

## Testing

- Unit tests for pure logic (queues, schedules, matchers).
- Sync cases: edit versus edit, offline then reconnect, two devices.
- Server: RLS owner-only and anonymous blocking.
- Device: the flows above on iOS and Android, with VoiceOver and TalkBack.

## Costs

- Each service and its cost, stated before it is recommended. "No new service" if none.
```
