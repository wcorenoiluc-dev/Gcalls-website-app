#!/usr/bin/env node
/**
 * Content Studio preview, judged from the wp-admin SCREEN.
 *
 * The existing sweeps ask the preview endpoint for a route and check the
 * response. Every one of them passed, 38/38, while the preview column in
 * wp-admin showed a header and then nothing — because the endpoint was never
 * the broken part. An iframe's viewport height IS its element height, the
 * editor stretched the frame to the measured document height, and the
 * `min-h-screen` hero therefore grew to fill the entire frame and pushed the
 * rest of the page below the fold. Measured live: frame 18759px, hero 18759px,
 * document 36586px.
 *
 * No request-level check can see that. So this drives the real editor, selects
 * each route the way a person does, and then looks at what is actually on
 * screen: is the frame showing the right document, is its viewport a device
 * height rather than the whole document, did the status line say
 * ready, and did anything throw.
 *
 * Read-only: it selects routes and refreshes previews. It never saves a draft,
 * never publishes, and never touches wp_posts.
 *
 * Usage:
 *   node wordpress/scripts/content-studio-preview-ui-audit.mjs
 *   node wordpress/scripts/content-studio-preview-ui-audit.mjs --base http://127.0.0.1:9600
 *   node wordpress/scripts/content-studio-preview-ui-audit.mjs --break vh-runaway
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { assertFixture, INCONCLUSIVE } from './lib/fixture-guard.mjs'
import { auditProvenance, sourceVersions } from '../../scripts/lib/audit-provenance.mjs'

const args = process.argv.slice(2)
const opt = (n, d) => {
  const i = args.indexOf(n)
  if (i >= 0) return args[i + 1]
  const eq = args.find((a) => a.startsWith(`${n}=`))
  return eq ? eq.slice(n.length + 1) : d
}
const KNOWN = ['--base', '--out', '--break', '--limit']
for (let i = 0; i < args.length; i++) {
  const a = args[i]
  if (!a.startsWith('--')) continue
  const name = a.includes('=') ? a.slice(0, a.indexOf('=')) : a
  if (!KNOWN.includes(name)) { console.error(`Unknown flag: ${a}`); process.exit(2) }
  if (!a.includes('=')) i++
}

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

const OUT = opt('--out', 'scripts/content-studio-preview-ui-results.json')
const LIMIT = Number(opt('--limit', '0')) || 0
const BREAK = opt('--break', null)
const BREAK_CASES = [
  'ready-from-blank', 'empty-root', 'route-mismatch', 'stale-message',
  'zero-height', 'vh-runaway', 'preview-500', 'nonce-403',
]
if (BREAK && !BREAK_CASES.includes(BREAK)) {
  console.error(`Unknown --break case: ${BREAK}\nKnown: ${BREAK_CASES.join(', ')}`)
  process.exit(2)
}

/* A real page has far more than this; an empty shell has far less. */
const MIN_BODY_CHARS = 400
const READY_TIMEOUT_MS = 12000
/*
 * The device heights the frame must report as `100vh`.
 *
 * THIS is the assertion the endpoint sweeps could not make, and it is exact.
 * The defect was that the frame got stretched to the document height, so
 * `100vh` inside it became 18759px and the `min-h-screen` hero grew to match.
 * Pinning `innerHeight` to the device height makes that impossible by
 * construction — there is nothing left to measure indirectly.
 *
 * An earlier version instead compared the first section's height against the
 * document's. That was a proxy, and a bad one: it assumed `main`'s first child
 * is the hero, which is only true on the homepage. Every route that wraps its
 * sections in a single div measured the whole page against itself and reported
 * 0.93-0.96 — twenty-one false failures on healthy routes, while `innerVH` sat
 * correctly at 900 on every one of them.
 */
const DEVICE_VH = { desktop: 900, tablet: 1024, mobile: 844 }

const checks = []
const failures = []
function check(name, pass, detail) {
  checks.push({ name, pass, detail })
  if (!pass) failures.push({ name, detail })
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
const page = await context.newPage()

const consoleErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 140)) })
page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e.message).slice(0, 140)))

const netFailures = []
page.on('response', (r) => {
  const u = r.url()
  if (/gcalls\/v1|cs_preview|gcalls-content-studio/.test(u) && r.status() >= 400) {
    netFailures.push(`${r.status()} ${u.slice(0, 110)}`)
  }
})

await page.goto(`${BASE}/wp-admin/admin.php?page=gcalls-content-studio`, { waitUntil: 'networkidle', timeout: 60000 })

if (!(await page.evaluate(() => !!window.GcallsContentStudio))) {
  console.error(`FAIL — no Content Studio bootstrap at ${BASE}.`)
  await browser.close()
  process.exit(1)
}

/* Breakers run INSIDE the page, corrupting the preview the way a defect would. */
if (BREAK) {
  await page.evaluate((BREAK) => {
    const g = window.GcallsContentStudio
    if (BREAK === 'nonce-403') { g.wpNonce = 'invalid-nonce-for-control' }
    if (BREAK === 'preview-500') {
      const of = window.fetch
      window.fetch = (u, o) => (/cs_preview|gcalls\/v1\/content/.test(String(u))
        ? Promise.resolve(new Response('{"error":"boom"}', { status: 500 }))
        : of(u, o))
    }
    window.__csBreak = BREAK
    const applyToFrame = () => {
      const f = document.querySelector('iframe')
      if (!f) return
      if (BREAK === 'zero-height') { f.style.setProperty('height', '0px', 'important') }
      if (BREAK === 'ready-from-blank') { f.setAttribute('src', 'about:blank') }
      if (BREAK === 'empty-root') {
        try { const d = f.contentDocument; if (d && d.body) { d.body.innerHTML = '<header></header><main></main><footer></footer>' } } catch (e) { /* not ready */ }
      }
      if (BREAK === 'route-mismatch') {
        try { const d = f.contentDocument; if (d) { d.body.setAttribute('data-page', 'some-other-route') } } catch (e) { /* not ready */ }
        f.setAttribute('src', new URL('/lien-he/', location.origin).href)
      }
      if (BREAK === 'stale-message') {
        /*
         * A `preview-ready` arriving from a DEAD frame instance. This was in the
         * case list but had no implementation, so the control ran clean and
         * reported "caught" by saying nothing — the third inert control in this
         * work. It now actually posts the stale message.
         */
        window.postMessage({
          type: 'preview-ready',
          frameInstanceId: 'frame-from-a-previous-life',
          protocolVersion: 1,
          routeKey: 'definitely-not-the-current-route',
        }, location.origin)
      }
      if (BREAK === 'vh-runaway') {
        /* Re-create the exact defect: stretch the frame to the document height. */
        try {
          const d = f.contentDocument
          const h = Math.max(d.body.scrollHeight, d.documentElement.scrollHeight)
          f.style.setProperty('height', h + 'px', 'important')
        } catch (e) { /* not ready */ }
      }
    }
    window.__csApplyBreak = applyToFrame
    setInterval(applyToFrame, 300)
  }, BREAK)
}

const routes = await page.evaluate(() => {
  const g = window.GcallsContentStudio
  const m = g.manifest || {}
  const pages = m.pages || m.routes || []
  return (Array.isArray(pages) ? pages : Object.values(pages)).map((p) => ({
    key: p.key || p.id, path: p.path, editable: !!(p.sections && Object.keys(p.sections).length),
  })).filter((p) => p.key && p.path)
})

const wanted = LIMIT ? routes.slice(0, LIMIT) : routes
console.log(`content-studio-preview-ui-audit: ${wanted.length} route(s) from the manifest, base ${BASE}`)

/** Selects a route in the left-hand list exactly as a person would. */
async function selectRoute(key) {
  const clicked = await page.evaluate((key) => {
    const items = [...document.querySelectorAll('.gcs-pagelist button, .gcs-pagelist li, [data-route]')]
    const el = items.find((e) => (e.dataset && e.dataset.route === key))
      || items.find((e) => (e.textContent || '').includes(key))
    if (!el) return false
    ;(el.closest('button') || el).click()
    return true
  }, key)
  return clicked
}

/**
 * Waits for THIS route's verdict, not for any verdict.
 *
 * The first version waited for the status line to read ready-or-error. That
 * returns INSTANTLY when the previous route left an error on screen, so the
 * next route was measured mid-navigation and reported about:blank, 0 nodes and
 * 0 chars — failures that belonged to the guard's timing, not to the product.
 * Three routes failed that way and a fourth measured a half-laid-out document
 * at 96% hero.
 *
 * So the wait is now anchored to the route being asked for: the frame's own
 * pathname must be the expected one AND the status must have settled. A route
 * that genuinely never arrives still times out and is still reported — the
 * difference is that a stale verdict can no longer be mistaken for this one.
 */
async function waitReady(expectedPath, timeout = READY_TIMEOUT_MS) {
  const start = Date.now()
  try {
    /*
     * `{ timeout }` must be the THIRD argument. Passed as the second it is
     * taken as the page-function's ARGUMENT and the real timeout silently falls
     * back to Playwright's 30s default — which is exactly what happened: the
     * review-only routes reported "ready within 12s — 30003ms", a number that
     * cannot occur under a 12s budget and was the tell that the budget was
     * never applied.
     */
    await page.waitForFunction(
      (expected) => {
        const s = document.querySelector('.gcs-preview__status')
        const t = s ? (s.innerText || '') : ''
        const settled = /sẵn sàng|đang hiển thị trang công khai|Không thể tải/i.test(t)
        if (!settled) return false
        if (!expected) return true
        // Settled AND actually showing the route that was asked for. A route
        // that never gets there times out and is reported as the failure it is.
        const f = document.querySelector('iframe')
        let p = ''
        try { p = f && f.contentWindow ? f.contentWindow.location.pathname : '' } catch (e) { p = '' }
        return p === expected
      },
      expectedPath,
      { timeout },
    )
  } catch (e) { /* fall through; measured below */ }
  return Date.now() - start
}

async function measure(routeKey, routePath) {
  return page.evaluate(({ routeKey, routePath }) => {
    const f = document.querySelector('iframe')
    const status = document.querySelector('.gcs-preview__status')
    const statusText = status ? (status.innerText || '').trim() : ''
    if (!f) return { err: 'no iframe', statusText }
    const box = f.getBoundingClientRect()
    let d = null
    try { d = f.contentDocument } catch (e) { return { err: 'cross-origin', statusText } }
    if (!d || !d.body) return { err: 'no document', statusText }
    let href = ''
    try { href = f.contentWindow.location.href } catch (e) { href = '' }
    const main = d.querySelector('main, [role="main"]')
    const first = main ? main.children[0] : null
    const docH = Math.max(d.body.scrollHeight, d.documentElement.scrollHeight)
    const firstH = first ? first.getBoundingClientRect().height : 0
    const root = d.getElementById('root') || d.body
    return {
      statusText,
      href,
      pathname: (() => { try { return f.contentWindow.location.pathname } catch (e) { return '' } })(),
      isBlank: href === 'about:blank' || href === '',
      frameH: Math.round(box.height),
      frameStyleH: f.style.height,
      innerVH: (() => { try { return f.contentWindow.innerHeight } catch (e) { return null } })(),
      rootNodes: root ? root.childNodes.length : 0,
      bodyChars: (d.body.innerText || '').trim().length,
      hasHeader: !!d.querySelector('header, [role="banner"]'),
      hasMain: !!main,
      hasFooter: !!d.querySelector('footer, [role="contentinfo"]'),
      docH,
      firstSectionH: Math.round(firstH),
      firstSectionShare: docH ? +(firstH / docH).toFixed(3) : null,
      shellRouteKey: (() => { try { return f.contentWindow.__GCALLS_SHELL_CONFIG__?.routeKey ?? null } catch (e) { return null } })(),
      expectedRouteKey: routeKey,
      expectedPath: routePath,
    }
  }, { routeKey, routePath })
}

const perRoute = []
for (const r of wanted) {
  consoleErrors.length = 0
  const found = await selectRoute(r.key)
  if (!found) { check(`[${r.key}] route selectable in the list`, false, 'not found in page list'); continue }
  const elapsed = await waitReady(r.path)
  await page.waitForTimeout(900)
  const m = await measure(r.key, r.path)
  perRoute.push({ route: r.key, elapsed, ...m })

  const tag = `[${r.key}]`
  if (m.err) { check(`${tag} preview frame readable`, false, m.err); continue }

  check(`${tag} iframe is not about:blank`, !m.isBlank, m.href.slice(0, 80))
  check(`${tag} iframe shows this route's path`, m.pathname === r.path, `${m.pathname} ≠ ${r.path}`)
  check(`${tag} shell reports this routeKey`, m.shellRouteKey === null || m.shellRouteKey === r.key, `${m.shellRouteKey} ≠ ${r.key}`)
  check(`${tag} root has rendered nodes`, m.rootNodes > 0, `${m.rootNodes} nodes`)
  check(`${tag} body has real text`, m.bodyChars >= MIN_BODY_CHARS, `${m.bodyChars} chars`)
  check(`${tag} header, main and footer present`, m.hasHeader && m.hasMain && m.hasFooter,
    `header ${m.hasHeader}, main ${m.hasMain}, footer ${m.hasFooter}`)
  check(`${tag} frame has non-zero height`, m.frameH > 50, `${m.frameH}px`)
  /*
   * Two different sentences both mean "this preview is done and correct":
   * an editable route says "Bản xem trước đã sẵn sàng", a review-only route
   * says "Chưa cấu hình chỉnh sửa — đang hiển thị trang công khai". The first
   * version only accepted the former and failed six perfectly healthy
   * review-only routes. What must never pass is "Không thể tải".
   */
  check(`${tag} status line reports ready`,
    /sẵn sàng|đang hiển thị trang công khai/i.test(m.statusText) && !/Không thể tải/i.test(m.statusText),
    m.statusText.slice(0, 70))
  check(`${tag} ready within ${READY_TIMEOUT_MS / 1000}s`, elapsed < READY_TIMEOUT_MS, `${elapsed}ms`)
  check(`${tag} frame viewport is the device height, not the document`,
    m.innerVH === DEVICE_VH.desktop,
    `100vh = ${m.innerVH}px, expected ${DEVICE_VH.desktop}px (document is ${m.docH}px)`)
  check(`${tag} no console errors`, consoleErrors.length === 0, consoleErrors.slice(0, 2).join(' | '))
}

/* Rapid switching: the frame must never keep the previous route's document. */
const rapid = []
const seq = wanted.slice(0, 4)
if (seq.length >= 2) {
  const last = seq[seq.length - 1]
  for (const r of seq) { await selectRoute(r.key); await page.waitForTimeout(220) }
  await waitReady(last.path)
  await page.waitForTimeout(1200)
  const m = await measure(last.key, last.path)
  rapid.push(m)
  check('[rapid-switch] settles on the LAST route selected', m.pathname === last.path, `${m.pathname} ≠ ${last.path}`)
  check('[rapid-switch] no stale document retained', !m.isBlank && m.bodyChars >= MIN_BODY_CHARS, `${m.bodyChars} chars`)
}

/* Refresh Preview must rebuild the frame and still land ready. */
const refreshed = await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => /Refresh Preview|Tải lại bản xem/i.test(x.textContent || ''))
  if (!b) return false
  b.click()
  return true
})
if (refreshed) {
  const elapsed = await waitReady(null)
  await page.waitForTimeout(900)
  const cur = wanted.find((r) => r.key === (rapid[0] ? undefined : r.key)) || wanted[0]
  const m = await measure(cur.key, cur.path)
  check('[refresh] preview returns to ready', /sẵn sàng|đang hiển thị trang công khai/i.test(m.statusText), m.statusText.slice(0, 70))
  check('[refresh] frame still shows a real document', !m.isBlank && m.bodyChars >= MIN_BODY_CHARS, `${m.bodyChars} chars`)
  check(`[refresh] ready within ${READY_TIMEOUT_MS / 1000}s`, elapsed < READY_TIMEOUT_MS, `${elapsed}ms`)
} else {
  check('[refresh] Refresh Preview control exists', false, 'button not found')
}

check('no failing preview/content network requests', netFailures.length === 0, netFailures.slice(0, 3).join(' | '))

await browser.close()

const summary = {
  generatedAt: new Date().toISOString(), base: BASE, breakCase: BREAK,
  routes: wanted.length, checks: checks.length,
  passed: checks.length - failures.length, failed: failures.length,
  netFailures, perRoute, failures,
}
fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, JSON.stringify({ provenance: auditProvenance(BASE, { root: process.cwd() }), ...summary }, null, 2))

/*
 * Under --break the question inverts: the defect is deliberate, and the only
 * thing that matters is whether the guard NOTICED. Exit 0 means caught.
 */
if (BREAK) {
  console.log(`preview-ui --break ${BREAK}: ${failures.length} check(s) failed`)
  if (failures.length === 0) {
    console.error(`\nNOT CAUGHT — "${BREAK}" produced a clean run. The guard does not detect it.`)
    process.exit(1)
  }
  console.log('CONTROL OK — the guard failed, as it must:')
  failures.slice(0, 4).forEach((f) => console.log(`  • ${f.name} — ${f.detail}`))
  process.exit(0)
}

console.log(`content-studio-preview-ui-audit: ${summary.passed}/${summary.checks} checks across ${wanted.length} route(s)`)
if (failures.length) {
  console.error(`\nFAIL — ${failures.length}:`)
  failures.slice(0, 25).forEach((f) => console.error(`  ✗ ${f.name} — ${f.detail}`))
  process.exit(1)
}
console.log('PASS — every route renders a real page in the editor preview, at a device-sized viewport.')
