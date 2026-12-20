# Bible search: licensing and open questions

Status: the `bible-search` function is deployed to the hosted dev project. Code lives in `supabase/functions/bible-search/`. This doc tracks only what must be settled outside the code. The licensing gates must clear before any public release.

## 1. Licensing gates (must clear before release)

Development can proceed without these answers. They must be settled before the app ships publicly.

1. **AI in the loop.** Ask support@api.bible whether AI-suggested references followed by a text fetch are allowed under Section 9.1 of the Terms. Ask Biblica and Tyndale the same question if their translations are used. Commentary is AI-written text shown to users, so this matters more now.
2. **Monetization.** The free plan is non-commercial only. Any ads, subscriptions, purchases, or donations need a commercial plan or a direct license. Confirm whether donations count.
3. **Translation.** Confirm which translation(s) are allowed in a free app and in a paid app. NIV is not commercially available via API.Bible. ESV is not on API.Bible. Do not use Claude output as verse text under any circumstance.
4. **Display.** Confirm the credit line and whether quotes shown on screen have a length limit. The app shows API.Bible's per-passage copyright once, below the passages.

## 2. Open questions

1. Free tier: which translation, and is it reference-only or text-displaying?
2. Monetization: donations, subscription, or one-time purchase? (Deferred per project memory.)
3. Do we keep a topic index at all, or search by Claude reference only?
4. Logging: may we store questions for quality review? Verse text must never go into logs.
