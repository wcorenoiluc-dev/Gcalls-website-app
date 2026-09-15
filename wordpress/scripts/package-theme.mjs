#!/usr/bin/env node
/**
 * Builds the deployable gcalls-theme ZIP.
 *
 * Same rules and the same shared implementation as the plugin packagers: the
 * archive must correspond to a commit, every path and its content is vetted,
 * and the result is verified after it is written. A theme archive must contain
 * exactly one top-level directory, which is what WordPress installs as
 * `wp-content/themes/<that directory>`.
 *
 * The version is read from style.css — that header is what WordPress uses to
 * track theme updates, and `GCALLS_THEME_VERSION` derives from it at runtime,
 * so there is only one place to bump.
 *
 * This script does NOT deploy. It writes an archive and prints its digest.
 *
 * Usage: node wordpress/scripts/package-theme.mjs [--out <path>]
 */
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildZip, describe, verifyZip, vet, writeDigest } from './lib/package.mjs'

const WP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ROOT = path.resolve(WP_DIR, '..')
const SLUG = 'gcalls-theme'
const SOURCE = `wordpress/wp-content/themes/${SLUG}`

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' })

/*
 * ROOT is derived from THIS FILE's location, so running a copy of the script
 * from one checkout against a different worktree silently packages the wrong
 * tree — the archive looks valid and carries the wrong contents. Refuse instead.
 */
if (path.resolve(process.cwd()) !== ROOT) {
  console.error(`package-theme: run from the repository root (${ROOT}), not ${process.cwd()}`)
  console.error('To package another revision, copy this script into that worktree and run it there.')
  process.exit(1)
}

const head = git('rev-parse', 'HEAD').trim()
const shortHead = head.slice(0, 7)
const dirty = git('status', '--porcelain', '--', SOURCE).trim()

if (dirty) {
  console.error(`package-theme: ${SOURCE} has uncommitted changes:\n${dirty}`)
  console.error('Commit or stash them — a deployable ZIP must match a commit.')
  process.exit(1)
}

const tracked = git('ls-files', '-z', '--', SOURCE)
  .split('\0')
  .filter(Boolean)
  .map((file) => path.relative(SOURCE, file))
  .sort()

if (tracked.length === 0) {
  console.error(`package-theme: no tracked files under ${SOURCE}`)
  process.exit(1)
}

const root = path.join(ROOT, SOURCE)
const problems = await vet(root, tracked)

if (problems.length) {
  console.error('package-theme: refusing to build\n')
  for (const problem of problems) console.error(`  FAIL ${problem}`)
  process.exit(1)
}

/* WordPress reads the theme version from the style.css header. */
const style = await readFile(path.join(root, 'style.css'), 'utf8')
const version = style.match(/^\s*Version:\s*(\S+)\s*$/m)?.[1]

if (!version) {
  console.error('package-theme: no "Version:" in style.css — WordPress needs it to track updates')
  process.exit(1)
}

/* A theme without these two files is not installable. */
for (const required of ['style.css', 'index.php']) {
  if (!tracked.includes(required)) {
    console.error(`package-theme: ${required} is missing from the tracked file list`)
    process.exit(1)
  }
}

const outArg = process.argv.indexOf('--out')
const outPath =
  outArg !== -1 && process.argv[outArg + 1]
    ? path.resolve(process.argv[outArg + 1])
    : path.join(WP_DIR, 'dist', `${SLUG}-${version}-${shortHead}.zip`)

await buildZip({ root, relativePaths: tracked, rootName: SLUG, outPath })

const verifyProblems = await verifyZip(outPath, SLUG, tracked)

if (verifyProblems.length) {
  console.error('package-theme: the built archive is not what was intended\n')
  for (const problem of verifyProblems) console.error(`  FAIL ${problem}`)
  process.exit(1)
}

const info = await describe(outPath)
await writeDigest(outPath, info.sha256)

console.log(`package-theme: ${SLUG} ${version} @ ${shortHead}`)
console.log(`  path      ${outPath}`)
console.log(`  size      ${info.bytes} bytes`)
console.log(`  files     ${info.files} (+${info.directories} directory entries)`)
console.log(`  sha256    ${info.sha256}`)
console.log(`  unzip -t  OK`)
console.log(`  root      one (${SLUG}/)`)
