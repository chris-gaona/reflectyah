---
name: verify
description: Run reflectyah's agent-side verification checks (TypeScript typecheck, Jest tests, ESLint, Prettier format check) using the approved Node executable, temp paths, and cache flags from AGENTS.md. Use this whenever you need to typecheck, test, lint, or format-check this repo, or before declaring any code task done, even if the user only says "run the tests", "does it typecheck", "lint this", or "is it green".
---

# Verify reflectyah

Run the project's checks from the repo root, with the environment rules in `AGENTS.md` ("Local checks and temporary files"). Those rules exist because agent runs must not pick up a different Node or write caches outside `.claude-tmp/`.

## Step 1: Set up the environment

1. Read `.claude-tmp/node-path`. It holds one absolute path to the developer's Node executable. Confirm it is absolute and executable (`test -x "<path>"`). Do not source or evaluate the file.
2. If the file is missing, empty, or points to a non-executable path, stop. Tell the developer to run this in their normal terminal from the repo, then wait:
   ```
   mkdir -p .claude-tmp && command -v node > .claude-tmp/node-path
   ```
   Do not fall back to `node` on `PATH`, another runtime, or a bundled runtime.
3. In the same shell command as each check, set:
   ```
   NODE_BIN="$(cat .claude-tmp/node-path)"
   export OPENSSL_CONF=/dev/null
   export TMPDIR="$PWD/.claude-tmp"
   ```
   Shell state does not persist between calls, so set these every time.

## Step 2: Run the checks

Always invoke the Node binary directly with the quoted path. Never use `npx`.

| Check               | Command                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------ |
| Typecheck           | `"$NODE_BIN" node_modules/typescript/bin/tsc --noEmit -p tsconfig.json`                          |
| Tests               | `"$NODE_BIN" node_modules/jest/bin/jest.js --cacheDirectory=./.claude-tmp/jest --watchman=false` |
| Tests with coverage | add `--coverage --coverageDirectory=./.claude-tmp/coverage` to the Jest command                  |
| Lint                | `"$NODE_BIN" node_modules/eslint/bin/eslint.js --cache-location ./.claude-tmp/eslint.cache .`    |
| Format check        | `"$NODE_BIN" node_modules/prettier/bin/prettier.cjs --check .`                                   |

Run the checks you need. A task that touched code usually needs all four.

Write output to a file in `$TMPDIR` and record the exit code directly. Don't pipe through `head` or `tail`, because that hides the exit status:

```
"$NODE_BIN" node_modules/eslint/bin/eslint.js --cache-location ./.claude-tmp/eslint.cache . > "$TMPDIR/eslint.out" 2>&1; echo "eslint exit: $?"
```

Read the output file to report the failures.

## Step 3: Report

- Give each check's exit code and a one-line summary: pass, or the number of failures and where they are.
- For any failure, quote the relevant lines from the output file. Don't paraphrase them.
- Say which checks you did not run and why.

## Rules

- Never run `npx`, `npm install`, `npm ci`, `yarn`, `pnpm`, `bun`, or `pod install`. If a check fails because a package is missing, tell the developer the exact command. Usually it is `npx expo install <package> --dev`, and the developer runs it. Wait for them to confirm before rerunning.
- Don't put these flags into `package.json` scripts or any tool config. They belong only in agent invocations, so the developer's normal `npm test` keeps its default paths.
- Don't delete `.claude-tmp/` or its existing contents. You may remove only files you created during this run.
- Don't fix failures unless the task asks for it. Report them, and ask before changing code to make a check pass.
- If the Node path stops working during a run, report that. Don't switch runtimes.
