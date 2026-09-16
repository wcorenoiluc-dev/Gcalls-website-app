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

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const MANIFEST = `${ROOT}/wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json`

const argv = process.argv.slice(2)
const opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d }
const BASE = opt('--base', 'http://127.0.0.1:9600').replace(/\/$/, '')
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

const browser = await chromium.launch({ channel: 'chrome', headless: !HEADED })
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
const page = await ctx.newPage()

await page.goto(`${BASE}/wp-login.php`, { waitUntil: 'domcontentloaded' })
if (await page.locator('#user_login').count()) {
  await page.fill('#user_login', USER)
  await page.fill('#user_pass', PASS)
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), page.click('#wp-submit')])
}

const results = []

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
  await page.goto(`${BASE}/wp-admin/admin.php?page=gcalls-content-studio&route=${p.key}`, { waitUntil: 'domcontentloaded' })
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

  await page.goto(`${BASE}/wp-admin/admin.php?page=gcalls-content-studio&route=${C.key}`, { waitUntil: 'domcontentloaded' })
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

  // Let A's held response land on top of B.
  await page.waitForTimeout(DELAY + 1500)
  const after = await page.evaluate(PROBE)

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
    staleValue: selectedIsB && showsBSchema
      && baseline[A.key] !== null && baseline[B.key] !== null
      && baseline[A.key] !== baseline[B.key]
      && after.firstValue === baseline[A.key],
    valueIndeterminate: baseline[A.key] === baseline[B.key],
    lateResponseWon: selectedIsB && showsASchema && !showsBSchema,
    /* The click itself was reverted by an in-flight load. */
    selectionReverted: !selectedIsB,
  })
  const last = results[results.length - 1]
  console.log(`  ${C.key} ▸ ${A.key} ▸ ${B.key}: selected=${selectedIsB ? B.key : '(' + (after.title || '?') + ')'} schema=${showsBSchema ? 'ok' : 'WRONG'} value=${last.staleValue ? 'STALE ← ' + A.key : last.valueIndeterminate ? 'indeterminate' : 'ok'} ${JSON.stringify(after.firstValue)}`)

  await page.unroute('**/wp-json/**/content/**')
}

await browser.close()

const summary = {
  generatedAt: new Date().toISOString(),
  base: BASE,
  delayMs: DELAY,
  pairs: results.length,
  leakedPreviousFields: results.filter((r) => r.leakedPreviousFields).map((r) => `${r.a}->${r.b}`),
  lateResponseWon: results.filter((r) => r.lateResponseWon).map((r) => `${r.a}->${r.b}`),
  wrongSchemaAfter: results.filter((r) => !r.showsBSchema).map((r) => `${r.a}->${r.b}`),
  staleValues: results.filter((r) => r.staleValue).map((r) => `${r.b} showing ${r.a}`),
  indeterminate: results.filter((r) => r.valueIndeterminate).map((r) => `${r.a}->${r.b}`),
  selectionReverted: results.filter((r) => r.selectionReverted).map((r) => `${r.a}->${r.b}`),
  results,
}
mkdirSync(dirname(resolve(ROOT, OUT)), { recursive: true })
writeFileSync(resolve(ROOT, OUT), JSON.stringify(summary, null, 2))

console.log(`\ncontent-studio-race-probe: ${results.length} pairs, response held ${DELAY}ms`)
console.log(`  previous route's fields shown while waiting : ${summary.leakedPreviousFields.length}  ${summary.leakedPreviousFields.join(', ') || '—'}`)
console.log(`  SELECTED PAGE SHOWING ANOTHER PAGE'S VALUES: ${summary.staleValues.length}  ${summary.staleValues.join(', ') || '—'}`)
console.log(`  pairs whose baseline values are identical   : ${summary.indeterminate.length}  ${summary.indeterminate.join(', ') || '—'}`)
console.log(`  late response overwrote the selected page   : ${summary.lateResponseWon.length}  ${summary.lateResponseWon.join(', ') || '—'}`)
console.log(`  wrong schema on screen after the race       : ${summary.wrongSchemaAfter.length}  ${summary.wrongSchemaAfter.join(', ') || '—'}`)
console.log(`  selection reverted by an in-flight load    : ${summary.selectionReverted.length}  ${summary.selectionReverted.join(', ') || '—'}`)
console.log(`\nfull record: ${OUT}`)
