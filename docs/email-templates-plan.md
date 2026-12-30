# Email templates: brand upgrade plan

Status: parked. Not started. Come back to this when we're ready to restyle the auth emails.

## Current state

Auth emails are HTML files in `supabase/templates/`, wired up in `supabase/config.jsonc` under `auth.email.template`. The file is pushed to the hosted project with `supabase config push`, which the developer runs (see `docs/supabase-settings.md`).

| Email               | Where it's used                                                | Template            | Has `{{ .Token }}` | Has link fallback |
| ------------------- | -------------------------------------------------------------- | ------------------- | ------------------ | ----------------- |
| Change email (code) | Sign-up, when a guest converts to an account, and change email | `email_change.html` | Yes                | Yes               |
| Password reset      | Forgot password                                                | `recovery.html`     | Yes                | No                |
| Sign-in code        | Sign in with an email code                                     | `magic_link.html`   | Yes                | No                |

Known problem: sign-up has no template of its own. It reuses the change-email template, so a new user receives "Confirm your new email address." That wording is wrong for someone creating an account.

Auth emails are sent through Resend (`smtp.resend.com`), with sender `ReflectYah <no-reply@mail.reflectyah.com>`.

## Brand inputs

From `src/theme/colors.ts`, `src/theme/typography.ts`, and `assets/brand/`:

- Colors: sun `#F2A93B` (accent and button fill), navy `#1E3A5F` (text), cream `#FFF8EE` (background), white surface `#FFFFFF`, border `#E4DCCD`, muted text `#4A5B70`.
- Type: Nunito 700 for headings, Inter 400 for body. Email clients often ignore web fonts, so each needs a fallback (Georgia for headings, Arial for body).
- Logo: `assets/brand/full-logo.png` (and `full-logo-dark.png`).
- Tone: "Dawn over water" from the palette comment. Warm and plain. Short sentences.

## Email client constraints

- Images must load from a public HTTPS URL. Local app assets can't be used. The logo needs a host first (open question below).
- Use inline styles. Many clients strip `<style>` blocks.
- Keep the layout narrow (about 560px) and use tables or simple blocks that survive Outlook and Gmail.
- Text contrast: navy on cream or white is fine. Sun works as a button or background with navy text on top, the same pairing the app uses. Don't use sun as body text on white.
- Every email should read well as plain text, since some clients and screen readers show only that.

## Plan

### Phase 1: fix the content

1. Add a sign-up confirmation template. Either configure Supabase's confirm-signup template if sign-up moves to `signUp`, or keep the change-email template and make its copy generic enough for both cases. Decide which in the first step below.
2. Rewrite the subject lines for each email. Examples:
   - Sign-up: "Your ReflectYah verification code"
   - Sign-in: "Your ReflectYah sign-in code"
   - Reset: "Your ReflectYah password reset code" (keep as is)
   - Email change: "Confirm your new ReflectYah email"
3. Give every email the same structure: a short purpose line, the code (largest element), how long it lasts, and what to do if they didn't ask for it.
4. Add a link fallback to the sign-in and reset emails, matching the change-email template.

### Phase 2: brand the layout

1. Build one shared layout: cream background, white card, sun header strip, navy text, the logo at the top.
2. Use the same HTML shell for all four emails, so a change to the look is made once.
3. Add a footer with the app name and a line that the message was automated.
4. Add dark-mode-safe colors only if the clients we care about need them. Start in light mode.

### Phase 3: test and push

1. Send each email to a test address and check Gmail, Outlook, and Apple Mail on desktop and iOS. Check plain text too.
2. Confirm `{{ .Token }}` renders as the 6-digit code in every email.
3. Run `supabase config push` after reviewing the diff. Developer runs this, not the agent.
4. Check the dashboard shows the new templates and subjects.

## Open questions

- **Logo hosting:** where should the public logo URL come from? Options: the web build of the app, or a public storage bucket (that needs a migration, so it goes through the migration rules).
- **Sign-up template:** should we move sign-up to Supabase's confirm-signup template, or keep the shared change-email template and make the copy work for both?
- **Link fallbacks:** do we want links in all emails, or only where a code might get lost?
- **Brand mark:** is `full-logo.png` the right image for a small email header, or does a smaller mark exist?

## Related

- `docs/supabase-settings.md`: how config changes are pushed.
- `src/theme/colors.ts`, `src/theme/typography.ts`: brand tokens.
