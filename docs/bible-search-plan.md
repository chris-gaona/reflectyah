# Bible search plan (draft)

Status: draft, not approved. Partly built: the reference validator exists (see section 8). The quota migration (`supabase/migrations/20261219120000_search_usage.sql`) is applied to the dev project (2026-12-20). The `bible-search` function is written and tested locally but not deployed. Licensing gates in section 6 must clear before any build that shows verse text.

## 1. Goal

A user asks a question in plain language and gets relevant Bible passages with their text. The app stores no Bible text. It stores no references either, beyond logs and an optional topic index. Verse text is fetched from a licensed source at display time.

## 2. How it works

1. User submits a question (typed or voice, via `expo-speech-recognition`).
2. App calls a server function (Supabase Edge Function). The app never holds API keys and never parses references.
3. The function sends the question to Claude and asks for structured output: `{ book, chapter, start, end }` items, with `book` chosen from the API.Bible book codes listed in the prompt. Claude does not write verse text.
4. The function validates each item. Unknown books, out-of-range chapters, and inverted ranges are rejected and logged.
5. The function merges overlapping or adjacent ranges within a chapter, then caps the list at 5 passages. Ranges beyond the cap are logged and dropped.
6. The function builds passage IDs (for example `JHN.3.16-JHN.3.19`) and calls API.Bible Get a Passage once per ID. API.Bible has no batch endpoint, so this is one call per passage.
7. A 404 from API.Bible means the reference was wrong; that passage is dropped.
8. The function returns the passages with the translation's required credit. The app shows them, with explicit offline and error states.

## 3. What is stored

- Supabase: no Bible text.
- Optional: a `topics` table with the user's own short topic summaries and their references, if we want a topic index.
- No passage cache. Each search fetches what it needs. If caching is added later, API.Bible requires a refresh at least every 30 days.
- Server logs: store the question and returned references for quality review only if the privacy policy allows it. Do not store verse text in logs.

## 4. Translation choice

- Translation is set by the licensing outcome, not by this plan.
- Candidates depend on the answers in section 6: API.Bible translations (commercial plan needed for paid features), or NIV/NLT via direct license.
- Do not use Claude output as verse text under any circumstance.

## 5. Quality checks

- Reference validation: every reference must resolve before display. Invalid references are dropped and logged.
- Relevance check: run a fixed set of test questions (20-50, covering topics like anxiety, grief, forgiveness) and have a human rate whether the returned passages fit. Track this before launch. The validator checks that references exist, not that they fit the question.
- Accuracy test: compare a sample of Claude's references against the source text to confirm the fetched text matches the reference.

## 6. Licensing gates (must clear before release)

Development can proceed without these answers. They must be settled before the app ships publicly.

1. **AI in the loop.** Ask support@api.bible whether AI-suggested references followed by a text fetch are allowed under Section 9.1 of the Terms. Ask Biblica and Tyndale the same question if their translations are used.
2. **Monetization.** Free plan is non-commercial only. Any ads, subscriptions, purchases, or donations need a commercial plan or a direct license. Confirm whether donations count.
3. **Translation.** Confirm which translation(s) are allowed in a free app and in a paid app. NIV is not commercially available via API.Bible. ESV is not on API.Bible.
4. **Display.** Confirm the required credit line and whether quotes shown on screen have a length limit.

## 7. Server and cost

- Per search: 1 Claude call, plus up to 5 API.Bible Get a Passage calls (one per merged passage). Typical is 3-5 API.Bible calls.
- Budget a per-user daily search quota (see project-search-auth-plan).
- Rate-limit API.Bible calls on the server to protect the key and the quota.
- API.Bible's 200-verse passage limit is not a concern: ranges are single-chapter, and the longest chapter (Psalm 119) has 176 verses.

## 8. Code layout and testing

- The reference validator is pure TypeScript with no imports and no network calls. It lives at `supabase/functions/_shared/bible-references.ts`, with its tests at `supabase/functions/tests/bible-references.test.ts`. The tests run under the repo's existing Jest setup, so Deno is not installed.
- Supabase's docs put shared code in `_shared` and tests in `tests/`. They use Deno's runner for tests, so if a Deno-only test is needed later (request handling, for example), install Deno then.
- Keep the validator free of Deno-specific imports so it stays runnable under Jest.
- The function's Claude and API.Bible calls get mocked responses in tests. No real keys in tests.
- Manual test on Android first: online search, offline state, invalid reference dropped, API failure state, screen reader reads passage with its reference.

## 9. Accessibility

- Passage text scales with system font size. No fixed-height containers.
- Each passage has a label with the reference and translation name.
- Voice input has a visible, accessible stop control.

## 10. Open questions

1. Free tier: which translation, and is it reference-only or text-displaying?
2. Monetization: donations, subscription, or one-time purchase? (Deferred per project memory.)
3. Do we keep a topic index at all, or search by Claude reference only?
4. Logging: may we store questions for quality review?
5. Deno: not needed for the validator. Decide whether to install it once the function's request handling needs its own tests.
