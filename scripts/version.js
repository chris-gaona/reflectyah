#!/usr/bin/env node
/*
 * Keeps the user-facing app version in sync across app.json and the native projects.
 *
 * app.json `expo.version` is the source of truth. It is copied to:
 *   - package.json                    version
 *   - android/app/build.gradle        versionName
 *   - ios/reflectyah/Info.plist       CFBundleShortVersionString
 *   - ios/reflectyah.xcodeproj        MARKETING_VERSION
 *
 * Build numbers (versionCode, CFBundleVersion, CURRENT_PROJECT_VERSION) are managed
 * by EAS (cli.appVersionSource "remote") and are never touched here.
 *
 * Usage:
 *   node scripts/version.js sync                        copy app.json version to native files
 *   node scripts/version.js bump [patch|minor|major]    bump app.json version, then sync (default: patch)
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const APP_JSON = path.join(ROOT, 'app.json')
const GRADLE = path.join(ROOT, 'android/app/build.gradle')
const INFO_PLIST = path.join(ROOT, 'ios/reflectyah/Info.plist')
const PBXPROJ = path.join(ROOT, 'ios/reflectyah.xcodeproj/project.pbxproj')
const PACKAGE_JSON = path.join(ROOT, 'package.json')

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/

function readAppConfig() {
  return JSON.parse(fs.readFileSync(APP_JSON, 'utf8'))
}

function readAppVersion() {
  const version = readAppConfig().expo?.version
  if (typeof version !== 'string' || !SEMVER.test(version)) {
    throw new Error(`app.json expo.version must be x.y.z, got "${version}"`)
  }
  return version
}

function bumpVersion(version, level) {
  const [major, minor, patch] = version.split('.').map(Number)
  switch (level) {
    case 'major':
      return `${major + 1}.0.0`
    case 'minor':
      return `${major}.${minor + 1}.0`
    case 'patch':
      return `${major}.${minor}.${patch + 1}`
    default:
      throw new Error(
        `Unknown bump level "${level}". Use patch, minor, or major.`,
      )
  }
}

function writeAppVersion(version) {
  const config = readAppConfig()
  config.expo.version = version
  fs.writeFileSync(APP_JSON, JSON.stringify(config, null, 2) + '\n')
}

// Replaces every match of `pattern` using `replacer`, and fails if the count is wrong.
// Using a function replacer avoids `$1`-style group ambiguity when the version is interpolated.
function updateNative(file, pattern, replacer, expectedCount) {
  const text = fs.readFileSync(file, 'utf8')
  const count = (text.match(pattern) || []).length
  const label = path.relative(ROOT, file)

  if (count === 0) {
    throw new Error(`No version field found in ${label}`)
  }
  if (expectedCount !== null && count !== expectedCount) {
    throw new Error(
      `Expected ${expectedCount} version field(s) in ${label}, found ${count}`,
    )
  }

  fs.writeFileSync(file, text.replace(pattern, replacer))
  console.log(`updated ${label} (${count})`)
}

function syncPackageJson(version) {
  const pkg = JSON.parse(fs.readFileSync(PACKAGE_JSON, 'utf8'))
  if (pkg.version === version) {
    return
  }
  pkg.version = version
  fs.writeFileSync(PACKAGE_JSON, JSON.stringify(pkg, null, 2) + '\n')
  console.log('updated package.json (1)')
}

function syncNative(version) {
  syncPackageJson(version)
  updateNative(
    GRADLE,
    /versionName\s+"[^"]*"/g,
    () => `versionName "${version}"`,
    1,
  )

  updateNative(
    INFO_PLIST,
    /(<key>CFBundleShortVersionString<\/key>\s*<string>)[^<]*(<\/string>)/g,
    (_match, open, close) => open + version + close,
    1,
  )

  // One MARKETING_VERSION per build configuration (Debug and Release), so the count varies.
  updateNative(
    PBXPROJ,
    /MARKETING_VERSION = [^;]*;/g,
    () => `MARKETING_VERSION = ${version};`,
    null,
  )
}

function main() {
  const [command, argument] = process.argv.slice(2)

  if (command === 'sync') {
    const version = readAppVersion()
    syncNative(version)
    console.log(`native files now at ${version}`)
    return
  }

  if (command === 'bump') {
    const next = bumpVersion(readAppVersion(), argument ?? 'patch')
    writeAppVersion(next)
    console.log(`app.json version -> ${next}`)
    syncNative(next)
    console.log(`native files now at ${next}`)
    return
  }

  console.error(
    'Usage:\n  node scripts/version.js sync\n  node scripts/version.js bump [patch|minor|major]',
  )
  process.exit(1)
}

// Only run the CLI when executed directly, so tests can import bumpVersion.
if (require.main === module) {
  main()
}

module.exports = { bumpVersion }
