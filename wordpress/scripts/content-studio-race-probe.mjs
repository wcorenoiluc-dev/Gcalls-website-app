#!/usr/bin/env node
/**
 * Content Studio — deterministic route-race probe (Release 2, step B1b).
 *
 * ---------------------------------------------------------------------------
 * WHY A SECOND HARNESS
 * ---------------------------------------------------------------------------
 * The 38-route sweep measures the SETTLED screen and, on a local fixture, finds
 * nothing: every route loads in a few hundred milliseconds, so the window in
 * which `loadPage()` can be overtaken never opens. That is a statement about
 * the fixture's latency, not about the code — and reporting "0 stale routes"
 * on that basis would be false comfort.
 *
 * So this probe does not hope for the race. It CAUSES it, by holding route A's
 * content response open until after route B has been selected and has finished
 * loading. `loadPage()` writes `state.published/draft/values/seo/meta/version`
 * from whichever response resolves last, with no check that the response still
 * belongs to the selected page — so A's payload lands on top of B's.
 *
 * What is measured is the reader-visible consequence: the heading field on
 * screen while route B is selected. If it carries A's text, the editor is
 * showing one page's content under another page's name — the exact shape of
 * the reported screenshot.
 *
 * Also measured, separately, is B3's "no fields from the previous route while
 * waiting": the editor is probed DURING the load, not only after it.
 *
 * Read-only. Nothing is saved, published, or written to wp_posts.
 *
 * Usage:
 *   node wordpress/scripts/content-studio-race-probe.mjs \
 *     --base http://127.0.0.1:9600 --user admin --pass password
 *   flags: --delay <ms> --out <file> --headed
 */
import { chromium } from 'playwright-core'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertFixture, INCONCLUSIVE } from './lib/fixture-guard.mjs'
import { sourceVersions } from '../../scripts/lib/audit-provenance.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const MANIFEST = `${ROOT}/wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json`

const argv = process.argv.slice(2)
const opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d }
/*
 * No default base.
 *
 * This used to fall back to http://127.0.0.1:9600, which is a WordPress from
 * another project (Content Studio 0.2.8, React Shell 0.3.10). The audit passed
 * against it for a long time and those passes were quoted as evidence for
 * releases whose code that install had never run. A base must now be given,
 * and the site has to prove it is the tree under test before anything runs.
 */
const BASE = (opt('--base', null) || process.env.GCALLS_FIXTURE_BASE || '').replace(/\/$/, '')

/*
 * Identity check before anything else. Exits 2 (INCONCLUSIVE) rather than 1,
 * so "I could not tell what I was testing" never reads like "I found a defect".
 */
{
  const fx = await assertFixture(BASE, {
    marker: process.env.GCALLS_FIXTURE_MARKER || undefined,
    commit: process.env.GCALLS_FIXTURE_COMMIT || undefined,
    // The versions this tree declares — never a literal that goes stale at a bump.
    versions: (({ contentStudio, reactShell }) => ({ contentStudio, reactShell }))(sourceVersions()),
  })
  if (!fx.ok) process.exit(INCONCLUSIVE)
}

const USER = opt('--user', 'admin')
const PASS = opt('--pass', 'password')
const DELAY = Number(opt('--delay', '2500'))
const OUT = opt('--out', 'scripts/content-studio-race-probe.json')
const HEADED = argv.includes('--headed')

const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'))
const editable = manifest.pages.filter((p) => (p.sections || []).length > 0)
if (editable.length < 2) throw new Error('Need at least two editable routes to race.')

/** Reads the editor's visible identity and its first text value. */
const PROBE = () => {
  const labels = Array.from(document.querySelectorAll('.gcs-accordion__label'))
    .map((n) => (n.textContent || '').trim())
  const openField = document.querySelector('.gcs-accordion__item.is-open [data-section] input[type="text"], .gcs-accordion__item.is-open [data-section] textarea')
  return {
    title: (document.querySelector('.gcs-editor__title')?.textContent || '').trim() || null,
    selected: (document.querySelector('.gcs-page.is-active')?.textContent || '').trim() || null,
    loading: !!Array.from(document.querySelectorAll('.gcs-empty')).find((n) => (n.textContent || '').indexOf('Đang tải') === 0),
    sectionLabels: labels,
    sectionCount: labels.length,
    fieldCount: document.querySelectorAll('.gcs-field').length,
    firstValue: openField ? String(openField.value || '').slice(0, 120) : null,
  }
}

const BREAK = opt('--break', null)

/*
 * NEGATIVE CONTROLS.
 *
 * These do not simulate a defect — they REMOVE THE FIX from the file the plugin
 * actually ships, by rewriting `admin-editor.js` in flight.
 *
 * Each case declares what it EXPECTS, because three of them expect the probe to
 * keep passing, and that is a finding rather than a gap:
 *
 *   `loadPage()` is protected twice over — the AbortController cancels the
 *   superseded request, and the request id refuses a write from a response that
 *   had already resolved. Removing either ALONE leaves the other holding and the
 *   race does not reproduce. Measured, not assumed: the first version of these
 *   controls removed them one at a time, caught nothing, and I took that for a
 *   broken harness until I checked that the interception fired and the pattern
 *   matched. Only `no-guards`, which removes both, brings the defect back.
 *
 * A control that expects `pass` earns its runtime by failing the day somebody
 * deletes the other guard: that is how this file notices that a redundancy has
 * quietly become a single point of failure.
 */
const ABORT_EDIT = [/if \( state\.loadController \) \{\s*state\.loadController\.abort\(\);\s*\}/, '']
const REQUEST_ID_EDIT = [/if \( ! owns\( token \) \) \{\s*return;\s*\}\s*state\.version = body\.version/, 'state.version = body.version']
const SHARED_STATE_EDIT = [/function sectionValues\( key \) \{\s*if \( ! stateIsCurrent\(\) \) \{\s*return \{\};\s*\}/, 'function sectionValues( key ) {']

const SOURCE_BREAKERS = {
  /*
   * Expected to pass on CORRECTNESS. It is not free, though: leaving superseded
   * requests in flight congests the fixture enough that the screen takes
   * noticeably longer to paint, which is measured here as slowness rather than
   * as a wrong page.
   */
  'no-abort': { edits: [ABORT_EDIT], expect: 'pass', why: 'the request id still refuses the late write (at the cost of latency)' },
  'no-request-id': { edits: [REQUEST_ID_EDIT], expect: 'pass', why: 'the AbortController still cancels the superseded request' },
  'shared-state': { edits: [SHARED_STATE_EDIT], expect: 'pass', why: 'nothing stale reaches state while either request guard holds' },
  'no-guards': { edits: [ABORT_EDIT, REQUEST_ID_EDIT], expect: 'fail', why: 'THE reported defect: a late response writes over the selected page' },
  'all-off': { edits: [ABORT_EDIT, REQUEST_ID_EDIT, SHARED_STATE_EDIT], expect: 'fail', why: "the selected page renders the previous page's content verbatim" },
}

let patternMiss = null

const browser = await chromium.launch({ channel: 'chrome', headless: !HEADED })
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
const page = await ctx.newPage()

if (BREAK) {
  const spec = SOURCE_BREAKERS[BREAK]
  if (!spec) throw new Error(`Unknown --break case: ${BREAK}. Known: ${Object.keys(SOURCE_BREAKERS).join(', ')}`)
  await page.route('**/gcalls-content-studio/assets/js/admin-editor.js*', async (route) => {
    const res = await route.fetch()
    let body = await res.text()
    for (const [find, replace] of spec.edits) {
      /*
       * A throw inside a route handler is swallowed by Playwright, so a stale
       * pattern would quietly serve the original file and the control would
       * report green while testing nothing. The miss is flagged and checked in
       * the main script instead.
       */
      if (!find.test(body)) { patternMiss = String(find); continue }
      body = body.replace(find, replace)
    }
    await route.fulfill({ status: 200, headers: { 'content-type': 'application/javascript; charset=UTF-8' }, body })
  })
}

await page.goto(`${BASE}/wp-login.php`, { waitUntil: 'domcontentloaded' })
if (await page.locator('#user_login').count()) {
  await page.fill('#user_login', USER)
  await page.fill('#user_pass', PASS)
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), page.click('#wp-submit')])
}

/**
 * Navigation with a retry. The fixture's transport is not perfect: a plain
 * `page.goto` died with a timeout partway through the baseline walk and took a
 * whole control run with it, reporting a crash where the answer was "try
 * again". The route sweep already had this; the probe did not.
 */
async function gotoWithRetry(url, attempts = 3) {
  let lastError = null
  for (let i = 0; i < attempts; i += 1) {
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded' })
      return null
    } catch (e) {
      lastError = String(e && e.message ? e.message : e).split('\n')[0]
      await page.waitForTimeout(1500 * (i + 1))
    }
  }
  return lastError
}

const results = []
const navFailures = []

/*
 * BASELINES FIRST. Every editable page opens on a section called `hero`, and
 * `hero` is shared by all nine of them — which is exactly why the race is
 * invisible in the schema: `renderEditor()` always draws the SELECTED page's
 * sections, so the section list stays correct while the VALUES underneath it
 * are replaced. Comparing "what is on screen" against "what this page really
 * says" is the only way to see it, so each page's own first value is recorded
 * from a clean, settled load before any race is provoked.
 */
async function settleOn(pageDef, timeout = 20000) {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    const st = await page.evaluate(PROBE)
    if (!st.loading && st.selected && st.selected.indexOf(pageDef.label) === 0 && st.sectionCount) return st
    await page.waitForTimeout(300)
  }
  return await page.evaluate(PROBE)
}

const baseline = {}
for (const p of editable) {
  const navError = await gotoWithRetry(`${BASE}/wp-admin/admin.php?page=gcalls-content-studio&route=${p.key}`)
  if (navError) navFailures.push(`baseline:${p.key} — ${navError}`)
  const st = await settleOn(p)
  baseline[p.key] = st.firstValue
  console.log(`  baseline ${p.key.padEnd(22)} hero first field = ${JSON.stringify(st.firstValue)}`)
}
console.log('')

/*
 * Three routes, not two. The first version started at A and clicked B while the
 * screen was still booting, which raced the BOOT load against the click — a
 * real defect, but a different one, and it masked the defect actually under
 * test by leaving A selected. Settling on a neutral route C first means the only
 * requests in flight are the two this probe starts, in the order it starts them.
 */
for (let i = 0; i < editable.length; i += 1) {
  const A = editable[i]
  const B = editable[(i + 1) % editable.length]
  const C = editable[(i + 2) % editable.length]

  const chainNavError = await gotoWithRetry(`${BASE}/wp-admin/admin.php?page=gcalls-content-studio&route=${C.key}`)
  if (chainNavError) navFailures.push(`chain:${C.key} — ${chainNavError}`)
  // Settle on C so nothing from boot is still on the wire.
  for (let t = 0; t < 40; t += 1) {
    const st = await page.evaluate(PROBE)
    if (!st.loading && st.selected && st.selected.indexOf(C.label) === 0 && st.sectionCount) break
    await page.waitForTimeout(300)
  }

  /*
   * Hold A's content response, and only A's. The delay is on the RESPONSE, so
   * the request is genuinely in flight while B is selected — a slow response
   * and an aborted one are different failures, and this reproduces the slow one.
   */
  await page.route('**/wp-json/**/content/**', async (route) => {
    if (route.request().url().includes(`/content/${A.key}`)) {
      await new Promise((r) => setTimeout(r, DELAY))
    }
    await route.continue()
  })

  const clickPage = async (p) => {
    const item = page.locator('.gcs-page', { hasText: p.label }).first()
    await item.waitFor({ state: 'visible', timeout: 15000 })
    await item.click()
  }

  await clickPage(A)          // starts a request that will resolve LAST
  await page.waitForTimeout(120)
  await clickPage(B)          // the page the editor should now belong to

  // B3: while waiting, the editor must not be showing the previous route.
  const during = []
  for (const ms of [0, 150, 400, 900]) {
    await page.waitForTimeout(ms === 0 ? 30 : ms)
    during.push({ at: ms, ...(await page.evaluate(PROBE)) })
  }

  /*
   * Let A's held response land on top of B — and give it long enough to
   * actually arrive.
   *
   * `DELAY` is how long the RESPONSE is held; it is not the whole latency. The
   * request still has to be served afterwards, and this fixture (PHP in WASM,
   * six workers, with request interception in the way) is slow enough that a
   * held response arrived well outside a `DELAY + 1500` window: instrumenting
   * the page showed route A's `.then` had not run at all twelve seconds after
   * the click, which made a deliberately broken build look correct. The window
   * is now generous, and the screen is read TWICE — once as soon as it settles
   * and once after the late response has had its chance — because a defect that
   * lands after the measurement is a defect that was missed, not absent.
   */
  await page.waitForTimeout(DELAY + 1500)
  /*
   * Then wait for the screen to actually FINISH, bounded.
   *
   * Without this, an editor that is merely still rendering reads as "wrong
   * schema": three pairs in the `no-abort` control reported schema=WRONG with
   * no fields at all, because leaving superseded requests in flight congests
   * the fixture and the screen had not painted inside the fixed wait. That is a
   * latency cost — a real reason to keep the AbortController — but it is not
   * the editor showing the wrong page, and counting it as such would have
   * failed a control that was behaving correctly.
   */
  const early = await settleOn(B, 10000)
  await page.waitForTimeout(DELAY + 6000)
  const late = await page.evaluate(PROBE)

  // Take the WORSE of the two readings: a screen that was right and then went
  // wrong is wrong.
  const bLabelsForPick = (B.sections || []).map((x) => x.label)
  const isGood = (r) => !!r.sectionCount
    && r.sectionLabels.slice().sort().join('|') === bLabelsForPick.slice().sort().join('|')
    && (baseline[B.key] === null || r.firstValue === baseline[B.key])
  const after = isGood(early) ? late : early

  const aLabels = (A.sections || []).map((s) => s.label)
  const bLabels = (B.sections || []).map((s) => s.label)
  const sig = (l) => l.slice().sort().join('|')
  const showsBSchema = sig(after.sectionLabels) === sig(bLabels)
  const showsASchema = sig(after.sectionLabels) === sig(aLabels)
  const selectedIsB = !!after.selected && after.selected.indexOf(B.label) === 0

  const leaked = during.filter((d) => d.sectionLabels.length
    && sig(d.sectionLabels) === sig(aLabels)
    && d.selected && d.selected.indexOf(B.label) === 0)

  results.push({
    a: A.key, b: B.key, settledOn: C.key, delayMs: DELAY,
    selectedAfter: after.selected, selectedIsB, titleAfter: after.title,
    showsBSchema, showsASchema,
    sectionCountAfter: after.sectionCount,
    expectedBSections: bLabels.length,
    expectedASections: aLabels.length,
    firstValueAfter: after.firstValue,
    duringWait: during,
    /* B3 violation — the previous route's fields on screen while B is selected. */
    leakedPreviousFields: leaked.length > 0,
    leakedAt: leaked.map((d) => d.at),
    baselineA: baseline[A.key] ?? null,
    baselineB: baseline[B.key] ?? null,
    /*
     * B2 violation. Schema is NOT the tell — it is always the selected page's.
     * The tell is the value: B is selected and B's schema is drawn, but the
     * field carries A's text, because the late response rewrote `state.values`
     * for the section keys the two pages share.
     */
    /*
     * The requirement is that B shows B's OWN value, not merely that it avoids
     * showing A's. With only the request-id guard removed the field comes back
     * EMPTY rather than stale (the route-scoped read returns {}), and a test
     * looking only for A's text calls that a pass while the editor is visibly
     * broken. Both are recorded, and both count as violations.
     */
    wrongValue: selectedIsB && showsBSchema
      && baseline[A.key] !== null && baseline[B.key] !== null
      && baseline[A.key] !== baseline[B.key]
      && after.firstValue !== baseline[B.key],
    staleValue: selectedIsB && showsBSchema
      && baseline[A.key] !== null && baseline[B.key] !== null
      && baseline[A.key] !== baseline[B.key]
      && after.firstValue === baseline[A.key],
    valueIndeterminate: baseline[A.key] === baseline[B.key],
    lateResponseWon: selectedIsB && showsASchema && !showsBSchema,
    /* Rendered nothing at all within the window — slow, not wrong. */
    notSettled: !after.sectionCount,
    /* The click itself was reverted by an in-flight load. */
    selectionReverted: !selectedIsB,
  })
  const last = results[results.length - 1]
  const verdict = last.notSettled ? 'not-settled' : last.staleValue ? 'STALE ← ' + A.key : last.wrongValue ? 'LOST' : last.valueIndeterminate ? 'indeterminate' : 'ok'
  console.log(`  ${C.key} ▸ ${A.key} ▸ ${B.key}: selected=${selectedIsB ? B.key : '(' + (after.title || '?') + ')'} schema=${showsBSchema ? 'ok' : 'WRONG'} value=${verdict} ${JSON.stringify(after.firstValue)}`)

  await page.unroute('**/wp-json/**/content/**')
}

await browser.close()

const summary = {
  generatedAt: new Date().toISOString(),
  base: BASE,
  delayMs: DELAY,
  pairs: results.length,
  navFailures,
  leakedPreviousFields: results.filter((r) => r.leakedPreviousFields).map((r) => `${r.a}->${r.b}`),
  lateResponseWon: results.filter((r) => r.lateResponseWon).map((r) => `${r.a}->${r.b}`),
  // A screen that never rendered is reported on its own terms, not as a wrong
  // page, so a latency regression and a correctness regression stay legible.
  notSettled: results.filter((r) => r.notSettled).map((r) => `${r.a}->${r.b}`),
  wrongSchemaAfter: results.filter((r) => !r.showsBSchema && !r.notSettled).map((r) => `${r.a}->${r.b}`),
  staleValues: results.filter((r) => r.staleValue).map((r) => `${r.b} showing ${r.a}`),
  lostValues: results.filter((r) => r.wrongValue && !r.staleValue).map((r) => `${r.b} showing neither (${JSON.stringify(r.firstValueAfter)})`),
  indeterminate: results.filter((r) => r.valueIndeterminate).map((r) => `${r.a}->${r.b}`),
  selectionReverted: results.filter((r) => r.selectionReverted).map((r) => `${r.a}->${r.b}`),
  results,
}
mkdirSync(dirname(resolve(ROOT, OUT)), { recursive: true })
writeFileSync(resolve(ROOT, OUT), JSON.stringify(summary, null, 2))

console.log(`\ncontent-studio-race-probe: ${results.length} pairs, response held ${DELAY}ms`)
console.log(`  previous route's fields shown while waiting : ${summary.leakedPreviousFields.length}  ${summary.leakedPreviousFields.join(', ') || '—'}`)
console.log(`  SELECTED PAGE SHOWING ANOTHER PAGE'S VALUES: ${summary.staleValues.length}  ${summary.staleValues.join(', ') || '—'}`)
console.log(`  SELECTED PAGE SHOWING NEITHER PAGE'S VALUES: ${summary.lostValues.length}  ${summary.lostValues.join(', ') || '—'}`)
console.log(`  pairs whose baseline values are identical   : ${summary.indeterminate.length}  ${summary.indeterminate.join(', ') || '—'}`)
console.log(`  late response overwrote the selected page   : ${summary.lateResponseWon.length}  ${summary.lateResponseWon.join(', ') || '—'}`)
console.log(`  screens that never finished rendering      : ${summary.notSettled.length}  ${summary.notSettled.join(', ') || '—'}`)
console.log(`  wrong schema on screen after the race       : ${summary.wrongSchemaAfter.length}  ${summary.wrongSchemaAfter.join(', ') || '—'}`)
console.log(`  selection reverted by an in-flight load    : ${summary.selectionReverted.length}  ${summary.selectionReverted.join(', ') || '—'}`)
console.log(`\nfull record: ${OUT}`)

if (navFailures.length) {
  // A route the harness could not reach proves nothing either way.
  console.error(`\nUNRELIABLE — the fixture could not be reached: ${navFailures.join(' | ')}`)
  process.exit(5)
}

if (patternMiss) {
  console.error(`\n--break ${BREAK}: pattern no longer matches the shipped admin-editor.js — the control was testing nothing:\n  ${patternMiss}`)
  process.exit(4)
}

if (summary.indeterminate.length) {
  // Two pages whose first field reads the same cannot prove or disprove
  // anything, and a guard that counts them as passes is measuring nothing.
  console.error(`INDETERMINATE — ${summary.indeterminate.length} pair(s) share a baseline value.`)
  process.exit(3)
}

const violations = summary.staleValues.length + summary.lostValues.length
  + summary.lateResponseWon.length + summary.wrongSchemaAfter.length
  + summary.selectionReverted.length + summary.leakedPreviousFields.length
  + summary.notSettled.length
const outcome = violations ? 'fail' : 'pass'

if (BREAK) {
  // A control is judged against what it DECLARED, never against "did something
  // break" — treating an expected pass as a caught defect is the same vacuous
  // green as a breaker that changes nothing.
  const spec = SOURCE_BREAKERS[BREAK]
  const ok = outcome === spec.expect
  console.log(`\n--break ${BREAK}: expected ${spec.expect}, got ${outcome} — ${spec.why}`)
  if (!ok) console.error(`CONTROL MISMATCH — ${BREAK} was supposed to ${spec.expect}.`)
  process.exit(ok ? 0 : 1)
}

if (violations) {
  console.error(`\nFAIL — ${violations} violation(s).`)
  process.exit(1)
}
console.log('PASS — every selected page shows its own content, through a forced race.')
