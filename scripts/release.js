#!/usr/bin/env node
/*
 * Bumps the app version, then builds iOS and Android for the production profile with EAS.
 *
 * Usage:
 *   npm run release -- [patch|minor|major]     (default: patch)
 *
 * Steps:
 *   1. Stops if the git working tree has any uncommitted changes.
 *   2. Bumps the version with scripts/version.js.
 *   3. Stops if anything other than the version files changed.
 *   4. Asks you to review and commit the version bump, then press Enter.
 *   5. Stops if the tree is still dirty, so the build only uses committed code.
 *   6. Runs an EAS production build for both platforms.
 *
 * Store submission is separate and not included here.
 */
const { execFileSync, spawnSync } = require('child_process')
const path = require('path')
const readline = require('readline')

const ROOT = path.join(__dirname, '..')
const LEVELS = ['patch', 'minor', 'major']
const VERSION_FILES = [
  'app.json',
  'package.json',
  'android/app/build.gradle',
  'ios/reflectyah/Info.plist',
  'ios/reflectyah.xcodeproj/project.pbxproj',
]

function changedFiles() {
  const output = execFileSync('git', ['status', '--porcelain'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
  // Each line is "XY path". Slicing from 3 keeps the path.
  return output
    .split('\n')
    .filter(Boolean)
    .map(line => line.slice(3))
}

function fail(message) {
  console.error(message)
  process.exit(1)
}

function ask(question) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  })
  return new Promise(resolve => {
    rl.question(question, () => {
      rl.close()
      resolve()
    })
  })
}

async function main() {
  const level = process.argv[2] ?? 'patch'
  if (!LEVELS.includes(level)) {
    fail(`Unknown bump level "${level}". Use patch, minor, or major.`)
  }

  const dirty = changedFiles()
  if (dirty.length > 0) {
    fail(
      `Commit or stash these changes before releasing:\n  ${dirty.join('\n  ')}`,
    )
  }

  const bump = spawnSync(
    process.execPath,
    [path.join(__dirname, 'version.js'), 'bump', level],
    {
      cwd: ROOT,
      stdio: 'inherit',
    },
  )
  if (bump.status !== 0) {
    fail('Version bump failed. Nothing was built.')
  }

  const unexpected = changedFiles().filter(
    file => !VERSION_FILES.includes(file),
  )
  if (unexpected.length > 0) {
    fail(`The bump changed unexpected files:\n  ${unexpected.join('\n  ')}`)
  }

  console.log('\nVersion files changed:')
  console.log(`  ${changedFiles().join('\n  ')}`)
  console.log('\nReview the diff, then commit the version bump yourself.')
  console.log('Example: git add -A && git commit -m "Release version bump"')
  await ask(
    'Press Enter once the bump is committed to start the build (Ctrl+C to cancel)... ',
  )

  const stillDirty = changedFiles()
  if (stillDirty.length > 0) {
    fail(
      `The tree still has uncommitted changes, so the build was not started:\n  ${stillDirty.join('\n  ')}`,
    )
  }

  console.log('\nStarting EAS production build for iOS and Android...')
  const build = spawnSync(
    'npx',
    ['eas-cli@latest', 'build', '--profile', 'production', '--platform', 'all'],
    { cwd: ROOT, stdio: 'inherit' },
  )
  process.exit(build.status ?? 1)
}

main()
