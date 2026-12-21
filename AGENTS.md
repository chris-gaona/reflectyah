# Project Guidelines

This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

This app uses the Expo **bare workflow**: `ios/` and `android/` are checked in and hand-maintained, and `app.config.ts` is intentionally minimal. Do not assume config plugins or `expo prebuild` apply. Native changes (permissions, `Info.plist`, `AndroidManifest.xml`, Podfile, Gradle) must be made directly in the native projects. Android is the highest-priority platform.

# Instruction compliance

Before editing files or running commands, read the applicable AGENTS.md files and briefly identify the rules relevant to this task. Before every verification run, confirm that the runtime, dependencies, temporary paths, caches, and output locations comply with those rules.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

Agent sessions cannot run `npx` commands in this repo, because `.claude/settings.json` denies them. Agents should tell the developer which command to run and wait for the result. The developer runs these commands personally.

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Before declaring any task done, ask the developer to run lint and typecheck, and report the results.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Native UI: React Native first

Build screens and controls in React Native by default. The app's auth screens, sheets, toasts, and settings screens are custom React Native so they share the theme tokens, fonts, and accessibility behavior. Don't reach for `@expo/ui` first.

- **Settings-style screens use the shared components** in `src/components/settings-group.tsx`: `SettingsGroup` for a card of rows with an optional title and footer, and `SettingsRow` for each row. Add new settings rows there rather than inventing a second pattern.
- **Icons come from `@expo/vector-icons`**, which is already installed. On Android, `@expo/ui`'s `Icon` needs `@expo/material-symbols`, so don't add that dependency just for an icon.
- **Use `@expo/ui` only for a control the platform look matters for**, such as a native `Switch`, `Picker`, `Slider`, `BottomSheet`, or date/time picker. Before adopting one:
  - **Check the installed types, not memory.** Confirm the prop exists in `node_modules/@expo/ui` (for example, `TextInput` has no `accessibilityHint`). Confirm the component is universal; `Menu` is not, and exists only in the `swift-ui` and `jetpack-compose` layers.
  - **Keep it out of custom layouts.** Pill inputs, overlaid or absolutely positioned controls, and anything wrapped in Reanimated or `react-native-keyboard-controller` stay on React Native. `@expo/ui` views are native nodes that are hard to style and overlay.
  - **Wrap with `Host`, and test sizing.** Universal components must sit inside `Host` from `@expo/ui`. Check the layout on Android first, because it is the highest-priority platform.
  - **Check native slot rules before passing content.** On iOS, section footers and row slots take SwiftUI nodes, not bare strings or raw layout that doesn't size itself. A crash there is easy to miss in review, so test on a device.
- **Keep lists small in native components.** Native lists render every row. Use `FlatList` or `FlashList` for large or unknown-length data.

# Local checks and temporary files

- These rules apply to verification runs performed by agents. Keep `.claude-tmp/` overrides in the agent's invocation; do not bake them into npm scripts or default tool configuration. Normal developer commands should use the tool's normal paths, including `coverage/` for Jest coverage reports.
- Run tests, linting, formatting, type checks, and other verification from this repository, using its installed dependencies.
- Before running any agent-run Node command, always read `.claude-tmp/node-path` and use the existing Node executable recorded there, even if Node is available on `PATH`. This Git-ignored local file must contain one absolute path to the developer's existing Node executable. Read it as plain text, confirm the path is absolute and executable, and invoke it directly with the path quoted; do not source or evaluate the file. Keep machine-specific paths out of this shared file.
- If `.claude-tmp/node-path` does not exist, ask the user to run `mkdir -p .claude-tmp` followed by `command -v node > .claude-tmp/node-path` from this repository in their normal terminal. Wait for the file before running Node commands; continue independent work when possible. If the file is empty or invalid, ask the user to regenerate it after making Node available in their normal terminal.
- Do not fall back to Node on `PATH`, a different runtime, or a claude bundled runtime, and do not install another Node.
- Set `OPENSSL_CONF=/dev/null` for agent-run Node commands to avoid reading the system OpenSSL configuration. Keep this override out of npm scripts and default tool configuration.
- If this Node executable becomes unavailable, report the problem instead of choosing another runtime.
- Use the repository's `.claude-tmp/` directory for all check-related temporary files, caches, logs, reports, and generated output. Create needed subdirectories there. Do not create separate caches such as `.jest-cache/` at the repository root.
- Before running checks, set `TMPDIR` to the absolute path of this repository's `.claude-tmp/` directory. Also configure tool-specific cache/output flags; `TMPDIR` alone does not redirect every tool.
- For Jest, use `--cacheDirectory=./.claude-tmp/jest --watchman=false`; when collecting coverage, also use `--coverageDirectory=./.claude-tmp/coverage`. These flags can be passed through `npm test --`. For ESLint with caching, use `--cache-location ./.claude-tmp/eslint.cache`. For TypeScript checks, use `--noEmit`; if incremental checking is enabled, use `--tsBuildInfoFile ./.claude-tmp/tsconfig.tsbuildinfo`.
- Keep temporary artifacts inside `.claude-tmp/` when troubleshooting permission failures. Do not delete the entire directory or pre-existing contents; clean up only files created for the current task when needed.

## Dependency and pod installs

- Do not run `npm install` (or any other package install, including `npm ci`, `yarn`, `pnpm`, or `bun` installs) or `pod install` from an agent session. The developer runs these steps personally. If a task needs new or changed dependencies, edit nothing to get around this: stop, tell the developer the exact command to run, and wait for them to confirm before continuing.
- Reading installed packages, `git` inspection, and verification runs that use the existing `node_modules/` are still fine.

## Commits

- Never create git commits for the developer. The developer reviews all code changes personally and commits them themselves. Leave changes in the working tree, and don't stage, commit, amend, or push unless the developer explicitly asks for that specific action.

# Accessibility

We want to maintain accessibility standards across iOS, Android, and web as much as possible. When building or changing UI:

- Give interactive elements an `accessibilityRole` and a meaningful `accessibilityLabel`; use `accessibilityHint` or `accessibilityState` where the action or state isn't obvious.
- Keep touch targets at least 44×44 pt (iOS) and 48×48 dp (Android).
- Meet WCAG AA color contrast for text and essential UI, and don't rely on color alone to convey meaning.
- Support system text scaling (Dynamic Type / font scale) without clipping or breaking layouts. Allow scaling on all text users need to read: titles, headers, body, labels, buttons, inputs, and errors. Let layouts grow with the text (flexible heights, wrapping, no fixed-height text containers). Only cap scaling with `maxFontSizeMultiplier` where a fixed-size container can't grow, such as a tab bar label or a badge, and use a generous cap (around 1.5–2×) rather than turning scaling off. Don't scale decorative glyphs, or text baked into images such as logos.
- Respect reduce-motion settings for non-essential animation.
- Verify screen reader behavior (VoiceOver on iOS, TalkBack on Android), with Android as the highest priority.
- On web (react-native-web or Expo web output), ensure full keyboard operability with a visible focus indicator, use semantic elements and ARIA roles where native roles don't map cleanly, and keep the same labels and roles as native so behavior stays consistent across platforms. Target WCAG 2.2 AA.

# Code style

- Leave a blank line before and after React hook blocks (`useEffect`, `useCallback`, and similar) for readability. Don't reformat unrelated code just to add spacing.
