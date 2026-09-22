#!/usr/bin/env node
/**
 * Runs every fixture-backed suite against a fixture THIS run owns.
 *
 * The suites write content (harness cases, published media, drafts), so none
 * of them may run against the demo fixture a person is inspecting on :9777.
 * This boots its own on a port from the suite range, passes that --base to
 * every suite, and tears down exactly that PID on exit, error or interrupt.
 *
 * Each suite gets a FRESH fixture. One long-lived Playground instance crashed
 * mid-run with a PHP-WASM "memory access out of bounds" after a few hundred
 * page loads, and every later suite then measured a dead port; a fixture per
 * suite also stops one suite's published content leaking into the next.
 *
 * Usage: node scripts/run-fixture-suites.mjs [--port=<free port>]
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { bootOwnedFixture, teardownOwnedFixture } from './lib/owned-fixture.mjs'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const portArg = process.argv.find((a) => a.startsWith('--port='))
const b = '--base=<owned>'
const SUITES = [
  ['responsive sweep (38 × 3)', ['scripts/fixture-responsive-sweep.mjs', b]],
  ['responsive sweep control', ['scripts/fixture-responsive-sweep.mjs', b, '--break=overflow']],
  ['fixture routes', ['scripts/fixture-route-verify.mjs', b]],
  ['preview UI', ['wordpress/scripts/content-studio-preview-ui-audit.mjs', b]],
  ['unicode round-trip', ['scripts/cs-unicode-roundtrip.mjs', b]],
  ['media matrix', ['scripts/media-matrix-ap.mjs', b]],
  ['composite UI', ['scripts/content-studio-composite-ui.mjs', b]],
  ['child preservation (7 groups, UI)', ['scripts/content-studio-child-preservation.mjs', b]],
  ['child preservation control', ['scripts/content-studio-child-preservation.mjs', b, '--break=materialize-defaults', '--only=home.hero']],
  // Measures media mode only once attachments are published into the slots;
  // it says so and fails ("measured 0") on an unseeded fixture.
  ['media responsive (8 viewports)', ['scripts/media-responsive-audit.mjs'], { GCALLS_FIXTURE: '<owned>' }, '/?gcalls_m7_seed=1'],
]

const results = []
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',')
let fx = null
try {
  for (const [name, rawArgs, rawEnv, seed] of SUITES) {
    if (only && !only.some((o) => name.startsWith(o))) continue
    fx = bootOwnedFixture({ port: portArg ? portArg.split('=')[1] : null })
    console.log(`\nowned fixture ${fx.base} pid ${fx.pid} marker ${fx.marker} commit ${fx.commit}`)
    const args = rawArgs.map((a) => (a === b ? `--base=${fx.base}` : a))
    const env = rawEnv ? Object.fromEntries(Object.entries(rawEnv).map(([k, v]) => [k, v === '<owned>' ? fx.base : v])) : null
    if (seed) spawnSync('curl', ['-fsS', '--max-time', '300', `${fx.base}${seed}`], { stdio: 'ignore' })
    const t0 = Date.now()
    const r = spawnSync('node', args, { cwd: ROOT, encoding: 'utf8', env: { ...process.env, ...(env ?? {}) }, timeout: 1_800_000, maxBuffer: 64 * 1024 * 1024 })
    const tail = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split('\n').slice(-6).join('\n')
    const alive = spawnSync('curl', ['-fsS', '--max-time', '10', `${fx.base}/?gcalls_fixture_identity=1`]).status === 0
    teardownOwnedFixture()
    results.push({ name, fixture: { port: fx.port, pid: fx.pid, marker: fx.marker, commit: fx.commit, aliveAtEnd: alive }, exit: r.status, seconds: Math.round((Date.now() - t0) / 1000), tail })
    console.log(`\n=== ${r.status === 0 ? 'PASS' : `FAIL (exit ${r.status})`} ${name} [${Math.round((Date.now() - t0) / 1000)}s]\n${tail}`)
  }
} finally {
  teardownOwnedFixture()
}
if (!only) fs.writeFileSync(path.join(ROOT, 'scripts/fixture-suites-results.json'), JSON.stringify({ results }, null, 2) + '\n')
const failed = results.filter((r) => r.exit !== 0)
console.log(`\n${results.length - failed.length}/${results.length} suites passed, each on its own fixture (all torn down)`)
process.exit(failed.length ? 1 : 0)
