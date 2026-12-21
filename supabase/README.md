# Supabase

This directory holds the local configuration for your Supabase project, along with the migrations, functions, and seed data you add over time. Commit it to version control, but leave out local CLI state such as `.temp/` and any file with secrets, like `functions/.env`.

Run `supabase --help` to see what the CLI can do, or read the [local development guide](https://supabase.com/docs/guides/local-development).

[Supabase](https://supabase.com) is an open source Postgres development platform.

## Database migrations

Schema changes live in `supabase/migrations/` as SQL files, not in the dashboard. Each file name starts with a timestamp, such as `20261220130000_avatars.sql`, and the CLI applies them in that order.

### Rules

- Make every schema change as a new migration file. Don't edit a migration that has already been applied. Make a new one that changes it.
- Don't create tables, policies, or buckets in the dashboard. Dashboard edits drift from the files and can't be reproduced.
- Name files `<YYYYMMDDHHMMSS>_<short_description>.sql` with a timestamp later than every existing migration.
- Only the developer runs `db push`. Agent sessions write the migration file and stop there.
- Every new table needs a `grant` to the role that uses it (for example, `grant select, insert, update on public.<table> to authenticated;`). RLS policies only filter rows. Without a grant, Postgres rejects the query with `42501 permission denied`, even when the policies allow it.
- Check existing migrations for the grant pattern before writing a new one. For example, `20261219120000_search_usage.sql` grants execute on a function to `authenticated`.

### One-time setup

Link the CLI to the hosted dev project. Find the project ref in the dashboard URL:

```
supabase link --project-ref <project-ref>
```

### Applying a migration

1. See which migrations are pending on the remote database:
   ```
   supabase migration list --remote
   ```
   A migration with a local file but no remote entry hasn't been applied yet.
2. Dry run. It lists what would be applied and changes nothing:
   ```
   supabase db push --remote --dry-run
   ```
   If it lists a migration you don't recognize, stop and check the file before continuing.
3. Apply the pending migrations:
   ```
   supabase db push --remote
   ```
4. Check the result in the dashboard. For `avatars`, confirm the bucket exists under Storage and the policies are listed under Storage and Table Editor.

### What doesn't go through migrations

- Auth and project settings live in `config.jsonc`. Push them with `supabase config push`, after reviewing the diff. See `docs/supabase-settings.md`.
- Secrets are set with `supabase secrets set`. They never go in a migration or in the config file.

### Notes

- This project has no local Supabase stack. Every migration command must pass `--remote`. Without it, the CLI targets `127.0.0.1:54322` and fails with `ECONNREFUSED`, because nothing runs locally.
- Commands are run from the repo root, in your own terminal. The CLI needs your Supabase login, which agent sessions can't access.
