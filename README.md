# reflectyah

Expo bare workflow mobile app (Android is the highest priority platform). Backend is Supabase.

## Environment variables

Local values go in `.env.local`, which is git-ignored. Do not put secrets in any `EXPO_PUBLIC_*` variable, because they are compiled into the app.

```
EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_<key>
```

- Use the **publishable** key only. The app refuses to start with a secret key (`sb_secret_...`) or a `service_role` JWT.
- `EXPO_PUBLIC_APP_ENV` is set by EAS profiles (`development`, `preview`, `production`) and defaults to `development` locally.

### Supabase projects

The free tier allows two projects:

- **Dev:** used for local development and EAS `preview` builds.
- **Production:** created near launch. Do not point a `production` build at the dev project.

Set the Supabase variables for each EAS profile with EAS environment variables, not in `eas.json`.

## Commands

Run these in your own terminal. Agent sessions cannot run `npx`.

```bash
npx expo install <package>  # install packages (SDK-compatible versions)
npx expo start --clear      # start the dev server; --clear picks up .env changes
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # dependency and config diagnostics
npm test                    # Jest
```

Native changes (`ios/`, `android/`) are edited by hand. This is a bare workflow project, so config plugins do not run.
