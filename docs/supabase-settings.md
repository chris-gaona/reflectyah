# Supabase settings: one source of truth

`supabase/config.jsonc` is the source of truth for project and auth settings. The hosted dev project and local development both follow it.

## Rules

1. Change auth and project settings in `supabase/config.jsonc`, through a commit and review. Don't change them in the dashboard.
2. Dashboard edits count as drift. If one is found, copy it into the file or revert it.
3. The developer runs `supabase config push` on purpose, after reviewing the diff. Agents don't run it.
4. Secrets are not in the file. Set them with `supabase secrets set`, and the file only names them.
5. Database schema changes go in `supabase/migrations/`, not in the dashboard.

## First sync (one time)

Before the first push, the file must match the live project. Otherwise the push resets any setting the file leaves out or gets wrong.

1. Check whether the CLI can pull the live config. Run `supabase config --help` and look for a pull or diff command. If it exists, pull into a scratch copy and diff it against `supabase/config.jsonc`.
2. If it doesn't exist, compare the dashboard's Auth settings by hand against the `auth` block. Check at least:
   - Anonymous sign-ins: on
   - Email confirmations: on
   - Signups: on
   - Manual linking: as set in the file
   - Password minimum length and requirements
   - Rate limits, especially `anonymous_users`
   - SMTP and sender details
   - Email templates. The "Change email address" template must include `{{ .Token }}`.
   - Site URL and redirect URLs
   - Captcha: off
3. Update the file to match, then review the full diff.
4. Run `supabase config push` once, and check the dashboard afterward.

## Known exceptions

- **Pooler settings** (`db.pooler.default_pool_size`, `db.pooler.max_client_conn`) can't be pushed by `config push`. Keep them in the file at the live values (15 and 200), and change them in the dashboard if needed. Then update the file to match.
- **Credentials** (`auth.external.apple.secret`, `auth.sms.twilio.auth_token`) are masked by the API, so `config diff` can't compare them. They're read from `env(...)` values, so keep them out of the file.
- **Not compared yet:** the 12 properties that `config diff` lists as outside its comparison scope. Check these by hand or with a wider diff when needed.

## Why

The two-source setup caused a mismatch: the generated file had anonymous sign-ins off, while the dashboard had them on. One source avoids that drift.
