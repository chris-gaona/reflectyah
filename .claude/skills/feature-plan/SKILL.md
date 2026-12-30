---
name: feature-plan
description: Plan a new feature for the reflectyah Expo app as a docs/*-plan.md document, before any code is written. Use this whenever the user asks to plan, scope, design, spec, or think through a feature, screen, sync behaviour, reminder, schedule, data model, or anything they want written down before building, even if they don't say "plan" or name a doc. Also use it when they ask to add to or update an existing plan doc, or to answer an open question in one. It captures the house format (dated decisions, open questions with recommendations, data model, sync, UX and accessibility, build order, testing, costs), the Expo and third-party checks, and the rule that planning never adds code, installs, or commits.
compatibility: Works in the reflectyah repo. Reads docs/ and package.json. Does not run npm, npx, bun, or pod, and does not commit.
---

# Feature plan

Plans for this app live in `docs/<feature>-plan.md`. Each plan is a decision record: the team writes down what was decided, when, and what is still open, so a later session can pick up the work without re-deciding it. Use the shape in `references/plan-template.md`. Read a recent plan (for example `docs/bible-reading-plan.md`) as a worked example of tone and detail.

## Ground rules for planning

- **No code, no installs, no commits.** A plan is a document. Don't create source files, migrations, or tests, and don't run `npm`, `npx`, `bun`, or `pod`. If a plan needs a package, write down the command for the developer to run (for example `npx expo install expo-notifications`) and stop there. Never stage or commit.
- **Read before you plan Expo APIs.** Check the major version of `expo` in `package.json` (currently SDK 58, `"expo": "~58.1.4"`). Then read `https://docs.expo.dev/versions/v<major>.0.0/` for the relevant API, and use `https://docs.expo.dev/llms.txt` to find pages for anything else. Training-data knowledge of Expo is often out of date, so cite the page you used in the plan.
- **Check third-party terms before relying on them.** If a feature depends on an outside service or content (for example API.Bible for Bible text), find its terms on caching, offline storage, display limits, attribution, and commercial use. Record what you found, the link, and what is still unverified. Don't assume a license.
- **Check costs before adopting a service.** State any paid cost in the plan before recommending it (see the keep-costs-low memory note in `MEMORY.md`). Prefer free or built-in options.
- **Follow the existing patterns and say so.** Local data uses expo-sqlite with the `PRAGMA user_version` migration pattern (`src/lib/testimony-schema.ts`). Server data uses Supabase migrations with RLS, owner-only policies, and the `is_anonymous` claim check. Native config is hand-edited in `ios/` and `android/` (bare workflow, no config plugins). Reminders are local notifications unless the plan explains why it needs server push.
- **Respect the product rules already decided.** Read `docs/engagement-ideas.md` and the feature's neighbours (testimonies, anniversary prompts, meditation) before deciding. Privacy, offline-first, and no-guilt rules apply across features unless a plan says otherwise.

## Workflow

1. **Find the feature's place.** Check `docs/engagement-ideas.md` and the other `docs/*-plan.md` files for overlap, and cross-link instead of repeating.
2. **Write down the decisions the user has already made**, each dated with the day they were made (`Decided YYYY-MM-DD`). Don't paraphrase a decision into something weaker.
3. **List the open questions.** Each open question gets a recommendation and a one-line reason. Ask the user only for choices they can't make from the context; otherwise write the recommendation and mark it as proposed.
4. **Fill the sections** in the template: what it is, decisions, third-party terms (if any), data model (device and server), sync, UX and accessibility, build order, testing, costs. Leave out a section only if it truly doesn't apply, and say why in one line.
5. **Update `docs/engagement-ideas.md`** so its entry for the feature links to the plan and its decided or open items match the plan. Don't leave the two docs contradicting each other.
6. **Set the status line** to `Status: planned, not built. No code yet. Last updated YYYY-MM-DD.` Use today's date from the environment.

## Writing style

- Use plain sentences and short bullets. Name real files and functions when they exist, and check that they still exist before naming them.
- Explain the reason behind each rule in a few words. A rule with its reason survives the next change better than a bare rule.
- Keep UX copy in quotes and keep it warm. Avoid guilt wording, streaks, and counts of missed items unless the plan explains a deliberate exception.
- Accessibility is part of the design, not a final step. For each interactive element, say its role, label, and state, and the minimum touch target (44 pt iOS, 48 dp Android). Say how text scaling is handled.

## Checks before handing back

- Every decision the user made in this conversation is in the plan with its date.
- Every open question has a recommendation.
- Every Expo API named in the plan was checked against the versioned docs, and the source is cited.
- Every third-party service or content source has its terms recorded, or is listed as unverified.
- No code, migration files, or package installs were created.
- `docs/engagement-ideas.md` links to the plan and agrees with it.
- Nothing was committed or staged.
