#!/usr/bin/env node
/**
 * Blocker 1 — prove the fixture actually serves all 38 Gcalls routes.
 *
 * The route list comes from the SHIPPED registry
 * (`gcalls-react-shell/routes.json`), never from a list typed here, so a route
 * added to the product cannot pass this audit by being forgotten in it.
 *
 * A 200 is not evidence. The previous responsive run scored a clean 152/152
 * against WordPress's not-found template, which returns a perfectly healthy
 * 200-shaped page for a URL the Shell never claimed. So each route must show
 * the React root, the Shell bootstrap config, and a `data-route` matching the
 * route it was asked for — and must NOT show the 404 template.
 *
 * The Shell takes a request over by URI, so it renders without a WordPress
 * page — but the DOCUMENT around it does not. With no page matching the URL
 * the main query is a 404 and `wp_head()` emits "Page not found" as the title,
 * which is what 37 of 38 routes were serving. Live has real pages for these
 * paths, so the fixture creates them too, idempotently by path.
 *
 * Usage: node scripts/fixture-route-verify.mjs [--json]
 */
import fs from 'node:fs'
import { assertFixture, INCONCLUSIVE } from '../wordpress/scripts/lib/fixture-guard.mjs'
import { auditProvenance, sourceVersions } from './lib/audit-provenance.mjs'

/*
 * One base convention across every fixture audit: --base, or
 * GCALLS_FIXTURE_BASE. No implicit port — an audit that guesses where to look
 * is how three of them ended up testing another project's WordPress.
 */
const BASE = (() => {
  const a = process.argv.slice(2)
  const eq = a.find((x) => x.startsWith('--base='))
  if (eq) return eq.slice(7).replace(/\/$/, '')
  const i = a.indexOf('--base')
  if (i >= 0 && a[i + 1]) return a[i + 1].replace(/\/$/, '')
  return (process.env.GCALLS_FIXTURE_BASE || '').replace(/\/$/, '')
})()

{
  const fx = await assertFixture(BASE, {
    marker: process.env.GCALLS_FIXTURE_MARKER || undefined,
    commit: process.env.GCALLS_FIXTURE_COMMIT || undefined,
    // The versions this tree declares — never a literal that goes stale at a bump.
    versions: (({ contentStudio, reactShell }) => ({ contentStudio, reactShell }))(sourceVersions()),
  })
  if (!fx.ok) process.exit(INCONCLUSIVE)
}

const registry = JSON.parse(
  fs.readFileSync('wordpress/wp-content/plugins/gcalls-react-shell/routes.json', 'utf8'),
)
const ROUTES = Array.isArray(registry) ? registry : registry.routes ?? []

const normalize = (p) => {
  const t = `/${String(p).replace(/^\/|\/$/g, '')}`
  return t === '/' ? '/' : `${t}/`
}

const NOT_FOUND = /Page not found|error404|not-found|Không tìm thấy trang/i

const rows = []
for (const route of ROUTES) {
  const path = normalize(route.path)
  const url = `${BASE}${path}`
  const row = { key: route.key, path, status: 0, hasRoot: false, hasConfig: false, routeMatches: false, is404: false, error: null }
  try {
    const res = await fetch(url, { redirect: 'follow' })
    row.status = res.status
    const html = await res.text()
    row.hasRoot = /<div\s+id="root"/.test(html)
    row.hasConfig = html.includes('__GCALLS_SHELL_CONFIG__')
    const m = html.match(/data-route="([^"]*)"/)
    row.routeMatches = !!m && normalize(m[1]) === path
    row.is404 = NOT_FOUND.test(html)
  } catch (e) {
    row.error = e.message.slice(0, 80)
  }
  rows.push(row)
}

const expected = ROUTES.length
const ok200 = rows.filter((r) => r.status === 200).length
const rootPass = rows.filter((r) => r.hasRoot && r.hasConfig && r.routeMatches && !r.is404).length
const notFound = rows.filter((r) => r.is404 || r.status === 404).length

// Measured, not asserted: ask WordPress how many published pages resolve to
// each route slug. Seeding twice must not produce a second page for a path.
let dupeCount = 0
let dupeDetail = {}
try {
  const res = await fetch(`${BASE}/?gcalls_fixture_pagecount=1`)
  const j = await res.json()
  dupeCount = j.duplicateCount ?? 0
  dupeDetail = j.duplicates ?? {}
} catch {
  dupeCount = -1 // unknown is not zero
}

console.log(`fixture-route-verify: ${BASE}`)
console.log(`  FIXTURE_ROUTES_EXPECTED  ${expected}`)
console.log(`  FIXTURE_ROUTES_RESOLVED  ${ok200}/${expected}`)
console.log(`  FIXTURE_ROUTES_200       ${ok200}/${expected}`)
console.log(`  FIXTURE_REACT_ROOT_PASS  ${rootPass}/${expected}`)
console.log(`  FIXTURE_404              ${notFound}`)
console.log(`  DUPLICATE_FIXTURE_PAGES  ${dupeCount}`)

const bad = rows.filter((r) => !(r.status === 200 && r.hasRoot && r.hasConfig && r.routeMatches && !r.is404))
if (bad.length) {
  console.log(`\nFAIL — ${bad.length} route(s):`)
  for (const r of bad.slice(0, 12)) {
    console.log(`  ✗ ${r.path.padEnd(34)} status=${r.status} root=${r.hasRoot} config=${r.hasConfig} routeMatch=${r.routeMatches} is404=${r.is404}${r.error ? ' err=' + r.error : ''}`)
  }
}

if (process.argv.includes('--json')) {
  fs.writeFileSync('scripts/fixture-route-results.json', JSON.stringify({ provenance: auditProvenance(BASE), base: BASE, expected, ok200, rootPass, notFound, rows }, null, 2))
}

if (dupeCount !== 0) {
  console.log(`\nFAIL — duplicate fixture pages: ${JSON.stringify(dupeDetail)}`)
  process.exit(1)
}
if (bad.length) process.exit(1)
console.log('\nPASS — every registry route is served by the Shell with a live React root.')
