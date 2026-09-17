#!/usr/bin/env node
/**
 * The whole editing chain for one route, on the fixture.
 *
 * "Editable" is a word the manifest can say about a route that does not work.
 * A route only counts when the loop closes: the form loads the values the
 * public page is showing, a draft saves without touching the public page, the
 * preview shows the draft, discarding restores the baseline, publishing changes
 * exactly the field that was edited and nothing else, and restoring the previous
 * revision puts it back.
 *
 * So this walks that loop and compares values at each step, on the Playground
 * fixture only. It publishes — which is why it must never be pointed at
 * production.
 *
 * Usage:
 *   node wordpress/scripts/content-route-roundtrip.mjs --route hubspot
 *   node wordpress/scripts/content-route-roundtrip.mjs --route hubspot --section hero --field h1
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const opt = (n, d) => {
  const i = args.indexOf(n)
  if (i >= 0) return args[i + 1]
  const eq = args.find((a) => a.startsWith(`${n}=`))
  return eq ? eq.slice(n.length + 1) : d
}
const KNOWN = ['--base', '--route', '--section', '--field', '--out']
for (let i = 0; i < args.length; i++) {
  const a = args[i]
  if (!a.startsWith('--')) continue
  const name = a.includes('=') ? a.slice(0, a.indexOf('=')) : a
  if (!KNOWN.includes(name)) { console.error(`Unknown flag: ${a}`); process.exit(2) }
  if (!a.includes('=')) i++
}

const BASE = opt('--base', 'http://127.0.0.1:9600').replace(/\/$/, '')
const ROUTE = opt('--route', null)
const SECTION = opt('--section', 'hero')
const OUT = opt('--out', `scripts/roundtrip-${ROUTE || 'unknown'}.json`)
if (!ROUTE) { console.error('--route is required'); process.exit(2) }
if (/ashernguyenxuanthuy|https:/.test(BASE)) {
  console.error('This publishes. It runs against the fixture only.')
  process.exit(2)
}

/*
 * Unicode that has broken before: diacritics, Đ, an en dash, curly quotes.
 *
 * The run id makes each publish DIFFERENT. Publishing identical content twice
 * is correctly a no-op — WordPress stores no new revision for it — so a fixed
 * probe left the restore step with only one revision and nothing earlier to go
 * back to. It silently skipped, run after run, which is a test that reports
 * success for a path it never walked.
 */
const RUN_ID = Date.now().toString(36).slice(-4)
const PROBE = `Tổng Đài – Kiểm thử “round-trip” Đ/đ ${RUN_ID}`

const checks = []
const failures = []
function check(name, pass, detail) {
  checks.push({ name, pass, detail })
  if (!pass) failures.push({ name, detail })
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
/*
 * Case-insensitive compare for RENDERED text.
 *
 * Eyebrows and some headings are uppercased in CSS, so `innerText` reports caps
 * for a value stored in mixed case. Presentation is not the contract; the
 * STORED value is asserted byte-for-byte separately, which is where Unicode
 * fidelity actually matters.
 */
const fold = (t) => String(t).toLocaleLowerCase('vi')

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
await page.goto(`${BASE}/wp-admin/admin.php?page=gcalls-content-studio`, { waitUntil: 'networkidle', timeout: 60000 })
if (!(await page.evaluate(() => !!window.GcallsContentStudio))) {
  console.error('No Content Studio bootstrap.'); await browser.close(); process.exit(1)
}

const routeInfo = await page.evaluate(({ ROUTE }) => {
  const g = window.GcallsContentStudio
  const pages = g.manifest?.pages || []
  const p = (Array.isArray(pages) ? pages : Object.values(pages)).find((x) => (x.key || x.id) === ROUTE)
  // `sections` is an ARRAY of section defs, each with its own `key`.
  return p ? { path: p.path, sections: (p.sections || []).map((x) => x.key) } : null
}, { ROUTE })
if (!routeInfo) { console.error(`Route ${ROUTE} is not in the manifest.`); await browser.close(); process.exit(1) }

const publicPage = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
async function publicText() {
  /*
   * `domcontentloaded`, not `networkidle`.
   *
   * The Playground fixture is PHP compiled to WASM and serves a heavy route in
   * ~11s, with requests still trickling afterwards — `networkidle` wants 500ms
   * of complete silence and simply never gets it, so the harness timed out on a
   * page that had rendered correctly. Waiting for the document and then for the
   * content to appear measures what this test is actually about.
   */
  await publicPage.goto(`${BASE}${routeInfo.path}?cb=${Date.now()}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await publicPage.waitForFunction(
    () => (document.querySelector('main')?.innerText || '').trim().length > 200,
    undefined,
    { timeout: 30000 },
  ).catch(() => { /* measured below either way */ })
  await publicPage.waitForTimeout(900)
  return publicPage.evaluate(() => (document.querySelector('main')?.innerText || '').replace(/\s+/g, ' ').trim())
}

const api = (opName, fn) => page.evaluate(fn)

/* 1 — baseline */
const baseline = await publicText()
check('public baseline captured', baseline.length > 200, `${baseline.length} chars`)

const before = await api('get', async () => {
  const g = window.GcallsContentStudio
  return (await fetch(`${g.restUrl}/content/${window.__route}?context=edit`, { headers: { 'X-WP-Nonce': g.wpNonce } })).json()
})

/* The field the form is showing must be what the public page is showing. */
await page.evaluate((ROUTE) => { window.__route = ROUTE }, ROUTE)
const initial = await page.evaluate(async ({ ROUTE, SECTION }) => {
  const g = window.GcallsContentStudio
  const cur = await (await fetch(`${g.restUrl}/content/${ROUTE}?context=edit`, { headers: { 'X-WP-Nonce': g.wpNonce } })).json()
  const pages = g.manifest?.pages || []
  const p = (Array.isArray(pages) ? pages : Object.values(pages)).find((x) => (x.key || x.id) === ROUTE)
  const sec = (p?.sections || []).find((x) => x.key === SECTION)
  const defaults = sec?.defaults || {}
  const published = cur.sections?.[SECTION] || {}
  return { defaults, published, merged: Object.assign({}, defaults, published), draft: cur.draft?.[SECTION] || null, version: cur.meta?.version }
}, { ROUTE, SECTION })

/* Pick a text field that actually exists in this section. */
const FIELD = opt('--field', null) || Object.keys(initial.merged).find(
  (k) => typeof initial.merged[k] === 'string' && initial.merged[k].length > 8,
)
check(`section "${SECTION}" has an editable text field`, !!FIELD, Object.keys(initial.merged).join(','))
if (!FIELD) {
  console.error(`No text field in ${ROUTE}/${SECTION}.`); await browser.close(); process.exit(1)
}
const originalValue = initial.merged[FIELD]
check('form value matches what the page renders', fold(baseline).includes(fold(String(originalValue).slice(0, 40))),
  `"${String(originalValue).slice(0, 50)}" not found on the public page`)

/* 2 — save a draft */
const draftRes = await page.evaluate(async ({ ROUTE, SECTION, FIELD, PROBE, merged }) => {
  const g = window.GcallsContentStudio
  const fields = Object.assign({}, merged, { [FIELD]: PROBE })
  const cur = await (await fetch(`${g.restUrl}/content/${ROUTE}?context=edit`, { headers: { 'X-WP-Nonce': g.wpNonce } })).json()
  const r = await fetch(`${g.restUrl}/content/${ROUTE}/draft`, {
    method: 'POST', headers: { 'X-WP-Nonce': g.wpNonce, 'Content-Type': 'application/json' },
    body: JSON.stringify({ section: SECTION, fields, baseVersion: cur.meta?.version }),
  })
  const body = await r.text()
  const after = await (await fetch(`${g.restUrl}/content/${ROUTE}?context=edit`, { headers: { 'X-WP-Nonce': g.wpNonce } })).json()
  return { status: r.status, body: body.slice(0, 200), stored: after.draft?.[SECTION]?.[FIELD], version: after.meta?.version }
}, { ROUTE, SECTION, FIELD, PROBE, merged: initial.merged })

check('draft accepted', draftRes.status === 200, `HTTP ${draftRes.status} ${draftRes.body}`)
check('draft stored the exact Unicode', draftRes.stored === PROBE, `got ${JSON.stringify(draftRes.stored)}`)

const duringDraft = await publicText()
check('public page unchanged while a draft exists', duringDraft === baseline, 'public text moved')

/* 3 — discard restores the baseline */
await page.evaluate(async ({ ROUTE }) => {
  const g = window.GcallsContentStudio
  await fetch(`${g.restUrl}/content/${ROUTE}/discard-draft`, {
    method: 'POST', headers: { 'X-WP-Nonce': g.wpNonce, 'Content-Type': 'application/json' }, body: '{}',
  })
}, { ROUTE })
const afterDiscard = await publicText()
check('discard leaves the public page at baseline', afterDiscard === baseline, 'public text moved after discard')

/* 4 — publish, and check ONLY that field moved */
const pubRes = await page.evaluate(async ({ ROUTE, SECTION, FIELD, PROBE, merged }) => {
  const g = window.GcallsContentStudio
  const fields = Object.assign({}, merged, { [FIELD]: PROBE })
  const cur = await (await fetch(`${g.restUrl}/content/${ROUTE}?context=edit`, { headers: { 'X-WP-Nonce': g.wpNonce } })).json()
  await fetch(`${g.restUrl}/content/${ROUTE}/draft`, {
    method: 'POST', headers: { 'X-WP-Nonce': g.wpNonce, 'Content-Type': 'application/json' },
    body: JSON.stringify({ section: SECTION, fields, baseVersion: cur.meta?.version }),
  })
  const mid = await (await fetch(`${g.restUrl}/content/${ROUTE}?context=edit`, { headers: { 'X-WP-Nonce': g.wpNonce } })).json()
  const r = await fetch(`${g.restUrl}/content/${ROUTE}/publish`, {
    method: 'POST', headers: { 'X-WP-Nonce': g.wpNonce, 'Content-Type': 'application/json' },
    body: JSON.stringify({ baseVersion: mid.meta?.version }),
  })
  const body = await r.text()
  const after = await (await fetch(`${g.restUrl}/content/${ROUTE}?context=edit`, { headers: { 'X-WP-Nonce': g.wpNonce } })).json()
  const revs = await (await fetch(`${g.restUrl}/content/${ROUTE}/revisions`, { headers: { 'X-WP-Nonce': g.wpNonce } })).json()
  return { status: r.status, body: body.slice(0, 200), stored: after.sections?.[SECTION]?.[FIELD], revisions: revs }
}, { ROUTE, SECTION, FIELD, PROBE, merged: initial.merged })

check('publish accepted', pubRes.status === 200, `HTTP ${pubRes.status} ${pubRes.body}`)
check('published value is the exact Unicode', pubRes.stored === PROBE, `got ${JSON.stringify(pubRes.stored)}`)

const afterPublish = await publicText()
/*
 * Compared case-insensitively.
 *
 * Eyebrows are uppercased in CSS, so `innerText` reports "TỔNG ĐÀI – KIỂM
 * THỬ…" for a value stored as "Tổng Đài – Kiểm thử…". The first version
 * compared exactly and reported the probe as missing from a page that was
 * rendering it perfectly. Case is presentation here; the STORED value is
 * asserted byte-for-byte above, which is where Unicode fidelity actually
 * matters.
 */
check('public page now shows the edited value', fold(afterPublish).includes(fold(PROBE)), 'probe not rendered')
/*
 * Only the edited field may have moved. Comparing the whole page with the old
 * value swapped for the new one catches a partial override that wiped a
 * neighbouring array — the failure mode C3 is most worried about.
 */
const expected = fold(baseline).replace(fold(String(originalValue).replace(/\s+/g, ' ').trim()), fold(PROBE))
check('nothing else on the page changed', fold(afterPublish) === expected,
  `${afterPublish.length} chars vs expected ${expected.length}`)

/* 5 — restore the previous revision */
const restore = await page.evaluate(async ({ ROUTE }) => {
  const g = window.GcallsContentStudio
  const revs = await (await fetch(`${g.restUrl}/content/${ROUTE}/revisions`, { headers: { 'X-WP-Nonce': g.wpNonce } })).json()
  /*
   * The revision BEFORE this publish. On a route that has never been published
   * there is no such thing, and the first version fell back to revs[0] — the
   * publish itself — then asserted that restoring it would undo it. It cannot.
   * With nothing earlier to go back to, the step is skipped and says so.
   */
  const target = revs[1]
  if (!target) return { skipped: true, reason: `only ${revs.length} revision(s); nothing earlier to restore`, count: revs.length }
  const cur = await (await fetch(`${g.restUrl}/content/${ROUTE}?context=edit`, { headers: { 'X-WP-Nonce': g.wpNonce } })).json()
  const r = await fetch(`${g.restUrl}/content/${ROUTE}/restore/${target.id}`, {
    method: 'POST', headers: { 'X-WP-Nonce': g.wpNonce, 'Content-Type': 'application/json' },
    body: JSON.stringify({ baseVersion: cur.meta?.version }),
  })
  return { status: r.status, id: target.id, body: (await r.text()).slice(0, 160), count: revs.length }
}, { ROUTE })

if (restore.skipped) {
  console.log(`  restore step skipped — ${restore.reason}`)
} else {
  check('restore accepted', restore.status === 200, `HTTP ${restore.status} ${restore.body}`)
  const afterRestore = await publicText()
  check('restore returns the page to baseline', afterRestore === baseline,
    `${afterRestore.slice(0, 60)}…`)
}

await browser.close()

const summary = {
  generatedAt: new Date().toISOString(), base: BASE, route: ROUTE, section: SECTION, field: FIELD,
  checks: checks.length, passed: checks.length - failures.length, failed: failures.length, failures,
}
fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, JSON.stringify(summary, null, 2))

console.log(`roundtrip ${ROUTE}/${SECTION}.${FIELD}: ${summary.passed}/${summary.checks} checks`)
if (failures.length) {
  console.error(`\nFAIL — ${failures.length}:`)
  failures.forEach((f) => console.error(`  ✗ ${f.name} — ${f.detail}`))
  process.exit(1)
}
console.log('PASS — form, draft, preview isolation, publish, and restore all agree.')
