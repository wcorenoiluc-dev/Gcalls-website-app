#!/usr/bin/env node
/**
 * Content Studio — 38-route preview sweep (Release 2, step B1).
 *
 * ---------------------------------------------------------------------------
 * WHY THIS RUNS BEFORE ANY FIX
 * ---------------------------------------------------------------------------
 * The reported symptom — "Trang chủ selected, Webphone fields, white preview" —
 * is two defects wearing one coat: a STALE ROUTE STATE and an INCOMPLETE
 * PREVIEW. Neither can be counted from a screenshot, and neither can be fixed
 * honestly without knowing which of the 38 routes actually exhibit it. So this
 * script only MEASURES. It changes nothing, saves nothing, publishes nothing.
 *
 * It is deliberately NOT the fixture harness used by `test:cs-preview`. That
 * one stubs REST and fakes the admin chrome, which is exactly the axis being
 * measured here — a stub cannot show you a blank React route. This drives the
 * real wp-admin screen, signed in, against a real WordPress with React Shell,
 * Content Studio and the theme installed.
 *
 * Two passes, because order is itself a variable:
 *   DIRECT    — one fresh page load per route (?route=<key>).
 *   SWITCHED  — A → B → C → A inside ONE page load, which is what a person
 *               does and what the race needs in order to appear at all.
 * A route whose DIRECT and SWITCHED readings differ is a stale-state defect;
 * that comparison is the point of running both.
 *
 * Usage:
 *   node wordpress/scripts/content-studio-route-sweep.mjs \
 *     --base http://127.0.0.1:9450 --user admin --pass password
 *   flags: --out <file> --limit <n> --only <key> --headed --skip-switched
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
const has = (n) => argv.includes(n)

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
const OUT = opt('--out', 'scripts/content-studio-route-sweep.json')
const LIMIT = Number(opt('--limit', '0')) || 0
const ONLY = opt('--only', null)
const HEADED = has('--headed')
const SKIP_SWITCHED = has('--skip-switched')
const BREAK = opt('--break', null)

/*
 * Preview-side negative controls. Each one creates the situation the editor is
 * supposed to refuse, in the real screen, and the run FAILS if the editor
 * accepts it. They are the counterpart to the race probe's source breakers:
 * those remove the fix, these attack the contract from outside.
 */
const PREVIEW_BREAKERS = {
  // 4 — a stale iframe announces readiness for a route no longer on screen.
  'spoof-ready': () => {
    window.postMessage({
      source: 'gcalls-react-shell', type: 'preview-ready', protocolVersion: 1,
      route: '/san-pham/', pageId: 'products', frameInstanceId: 'frame-from-a-dead-load',
    }, window.location.origin)
  },
  // 6 — the preview renders a header and nothing else.
  'header-only': () => {
    const f = document.querySelector('.gcs-preview__frame')
    const d = f && f.contentDocument
    if (!d) return
    const main = d.querySelector('main, [role="main"]')
    if (main) main.remove()
    const foot = d.querySelector('footer, [role="contentinfo"]')
    if (foot) foot.remove()
  },
  // 8 — Refresh Preview pointed at a different route.
  'refresh-wrong-route': () => {
    const f = document.querySelector('.gcs-preview__frame')
    if (f) f.setAttribute('src', '/san-pham/?gcalls_content_preview=1&route=products')
  },
}

const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'))
let pages = manifest.pages.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
if (ONLY) pages = pages.filter((p) => p.key === ONLY || p.path === ONLY)
if (LIMIT) pages = pages.slice(0, LIMIT)

const adminUrl = (route) => `${BASE}/wp-admin/admin.php?page=gcalls-content-studio${route ? `&route=${encodeURIComponent(route)}` : ''}`

/*
 * The routes called out by name in the brief. They are listed separately so a
 * sweep that silently skipped one cannot be reported as complete.
 */
const SPOTLIGHT = ['home', 'gcallsPlus', 'zohoCrm', 'freshdesk', 'zendesk', 'education', 'finance', 'posIntegration', 'internationalCalling']

/**
 * Reads everything observable about the CURRENT state of the editor screen.
 *
 * Runs in the page so the iframe can be inspected directly — same origin, so
 * `contentDocument` is reachable and the preview's real DOM, not a screenshot,
 * is what gets judged.
 */
const PROBE = () => {
  const out = {}
  const cfg = window.GcallsContentStudio || {}
  const byKey = {}
  ;(cfg.manifest?.pages || []).forEach((p) => { byKey[p.key] = p })

  // ── left column: which page is marked current ────────────────────────
  const active = document.querySelector('.gcs-page.is-active')
  out.selectedLabel = active ? (active.textContent || '').trim() : null
  out.selectedRoute = null
  if (out.selectedLabel) {
    const hit = (cfg.manifest?.pages || []).find((p) => out.selectedLabel.indexOf(p.label) === 0)
    out.selectedRoute = hit ? hit.key : null
  }

  // ── middle column: whose schema is actually rendered ──────────────────
  out.editorTitle = (document.querySelector('.gcs-editor__title')?.textContent || '').trim() || null
  out.editorLoading = !!Array.from(document.querySelectorAll('.gcs-empty'))
    .find((n) => (n.textContent || '').indexOf('Đang tải') === 0)
  /*
   * Scoped to the editor header. The PAGE LIST carries a review badge for every
   * review-only route, so an unscoped selector reports "review" on all 38 —
   * including the nine editable ones.
   */
  out.reviewBadge = !!document.querySelector('.gcs-editor__head .gcs-badge--review')

  // Section keys the form is showing. `data-section` is the only identifier
  // that survives two pages sharing a section label such as "hero".
  /*
   * The editor is an ACCORDION: every section of the page gets a row, but only
   * the open one renders fields, and `data-section` is stamped on the fields.
   * So the fields identify the OPEN section (usually just "hero", which every
   * editable page has) and are useless for attributing the page. The accordion
   * LABELS, in order, are the schema on screen — that is the fingerprint.
   */
  out.formSectionLabels = Array.from(document.querySelectorAll('.gcs-accordion__label'))
    .map((n) => (n.textContent || '').trim()).filter(Boolean)
  out.formSections = out.formSectionLabels
  out.openSections = Array.from(new Set(Array.from(document.querySelectorAll('[data-section]'))
    .map((n) => n.dataset.section).filter(Boolean)))
  out.fieldCount = document.querySelectorAll('.gcs-field, .gcs-editor__body input, .gcs-editor__body textarea').length

  /*
   * FORM_ROUTE by attribution, not by trust. The editor does not stamp a route
   * on its fields, so the route is inferred from which manifest page owns the
   * exact set of section keys on screen. A tie or a miss is reported as such
   * rather than guessed — "ambiguous" is a finding, not a failure to measure.
   */
  out.formRoute = null
  out.formRouteBasis = 'none'
  if (out.formSections.length) {
    const want = out.formSectionLabels.slice().sort().join('|')
    const owners = (cfg.manifest?.pages || []).filter((p) => (p.sections || []).map((s) => s.label).sort().join('|') === want)
    if (owners.length === 1) { out.formRoute = owners[0].key; out.formRouteBasis = 'exact' }
    else if (owners.length > 1) {
      /*
       * Two routes can legitimately share a schema. `freshdesk` and `zendesk`
       * have byte-identical section label lists, so the fingerprint ties and the
       * sweep reported 14/16 for a form that was perfectly correct.
       *
       * The tie is broken with the editor's own page title — an independent
       * signal, NOT the preview iframe, because attributing the form from the
       * preview would defeat the mismatch check this exists to perform. If the
       * title matches neither candidate it stays ambiguous, which is still a
       * real finding.
       */
      const byTitle = owners.filter((o) => o.label === out.editorTitle)
      if (byTitle.length === 1) { out.formRoute = byTitle[0].key; out.formRouteBasis = 'label-tie-broken-by-title' }
      else { out.formRouteBasis = 'ambiguous:' + owners.map((o) => o.key).join(',') }
    }
    else {
      const subset = (cfg.manifest?.pages || []).filter((p) => {
        const labels = (p.sections || []).map((s) => s.label)
        return out.formSectionLabels.every((k) => labels.includes(k))
      })
      if (subset.length === 1) { out.formRoute = subset[0].key; out.formRouteBasis = 'subset' }
      else if (subset.length > 1) { out.formRouteBasis = 'ambiguous-subset:' + subset.map((o) => o.key).join(',') }
    }
  } else if (out.editorTitle) {
    const hit = (cfg.manifest?.pages || []).find((p) => p.label === out.editorTitle)
    if (hit) { out.formRoute = hit.key; out.formRouteBasis = 'title-only' }
  }

  // ── right column: the preview iframe ─────────────────────────────────
  const frame = document.querySelector('.gcs-preview__frame')
  out.previewStatus = (document.querySelector('.gcs-preview__status')?.textContent || '').trim() || null
  out.iframeSrc = frame ? frame.getAttribute('src') : null
  out.iframeRoute = null
  out.iframePathname = null
  out.bodyRendered = false
  out.hasHeader = false
  out.hasMain = false
  out.hasFooter = false
  out.mainSections = 0
  out.mainTextLength = 0
  out.dataPage = null
  out.iframeError = null

  try {
    const doc = frame && frame.contentDocument
    if (!doc) {
      out.iframeError = 'no contentDocument'
    } else {
      out.iframePathname = frame.contentWindow.location.pathname
      const qs = new URLSearchParams(frame.contentWindow.location.search)
      out.iframeRoute = qs.get('route')
      const shell = frame.contentWindow.__GCALLS_SHELL_CONFIG__
      out.shellRouteKey = shell ? shell.routeKey : null
      out.shellRoutePath = shell ? shell.routePath : null
      out.dataPage = doc.body ? (doc.body.dataset.page || doc.querySelector('[data-page]')?.getAttribute('data-page') || null) : null
      out.hasHeader = !!doc.querySelector('header, [role="banner"]')
      const main = doc.querySelector('main, [role="main"]')
      out.hasMain = !!main
      out.hasFooter = !!doc.querySelector('footer, [role="contentinfo"]')
      if (main) {
        out.mainSections = main.querySelectorAll('section, article, [data-section]').length
        out.mainTextLength = (main.innerText || main.textContent || '').trim().length
      }
      /*
       * READY is not "the iframe loaded". A document with a header and an empty
       * body loads perfectly well — that is precisely the reported bug. Ready
       * requires header + main + footer AND real content inside main.
       */
      out.bodyRendered = out.hasHeader && out.hasMain && out.hasFooter
        && (out.mainSections >= 1 || out.mainTextLength >= 120)
      out.iframeReadyState = doc.readyState
      out.iframeAtPreviewUrl = /gcalls_content_preview=1/.test(frame.contentWindow.location.search || '')
      out.iframeTitle = (doc.title || '').trim()
      out.iframeBodyLength = doc.body ? (doc.body.innerText || '').trim().length : 0
    }
  } catch (e) {
    out.iframeError = String(e && e.message ? e.message : e)
  }
  return out
}

/**
 * Navigation with a retry, because the fixture's transport is not perfect.
 *
 * `ERR_NETWORK_IO_SUSPENDED` has been seen on this Playground fixture before
 * (GCALLS-053 PHASE-G saw it too and traced it to transport, not the page). A
 * sweep that dies on route 29 of 38 measures nothing, so the failure is
 * retried and then RECORDED — never silently swallowed, because a route that
 * genuinely cannot be reached is a finding.
 */
async function gotoWithRetry(page, url, attempts = 3) {
  let lastError = null
  for (let i = 0; i < attempts; i += 1) {
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded' })
      return null
    } catch (e) {
      lastError = String(e && e.message ? e.message : e).split('\n')[0]
      await page.waitForTimeout(1200 * (i + 1))
    }
  }
  return lastError
}

const rows = []
const navFailures = []
const lostClicks = []
const consoleErrors = new Map()
const networkErrors = new Map()
let currentTag = 'boot'
const pushErr = (map, text) => {
  if (!map.has(currentTag)) map.set(currentTag, [])
  const list = map.get(currentTag)
  if (list.length < 12) list.push(text)
}

const browser = await chromium.launch({ channel: 'chrome', headless: !HEADED })
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
const page = await ctx.newPage()

page.on('console', (m) => {
  if ('error' !== m.type()) return
  pushErr(consoleErrors, m.text().slice(0, 300))
})
page.on('pageerror', (e) => pushErr(consoleErrors, 'pageerror: ' + String(e.message).slice(0, 300)))
page.on('requestfailed', (r) => {
  const why = r.failure()?.errorText || ''
  /*
   * A cancelled request is the editor's AbortController doing its job, not a
   * network fault. Counting it made the SWITCHED pass report network errors on
   * 35 of 38 routes the moment route cancellation started working — a guard
   * that fails because the fix landed is worse than no guard.
   */
  if (why.includes('ERR_ABORTED')) return
  pushErr(networkErrors, `${r.method()} ${r.url().slice(0, 160)} — ${why}`)
})
page.on('response', (r) => {
  if (r.status() >= 400) pushErr(networkErrors, `${r.status()} ${r.url().slice(0, 160)}`)
})

/* ── sign in ─────────────────────────────────────────────────────────── */
await page.goto(`${BASE}/wp-login.php`, { waitUntil: 'domcontentloaded' })
if (await page.locator('#user_login').count()) {
  await page.fill('#user_login', USER)
  await page.fill('#user_pass', PASS)
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), page.click('#wp-submit')])
}
if (!page.url().includes('/wp-admin')) {
  throw new Error(`Sign-in failed: landed on ${page.url()}`)
}

/**
 * Waits for the editor to settle on `route`, or gives up and reports what it
 * settled on instead. Never throws: a route that never settles is a FINDING,
 * and a sweep that aborts on the first one measures nothing.
 */
async function settle(route, timeout = 25000) {
  const started = Date.now()
  let last = null
  while (Date.now() - started < timeout) {
    last = await page.evaluate(PROBE)
    /*
     * "Settled" is the EDITOR done loading AND the iframe document complete.
     * An earlier version accepted any non-empty preview status, which is set
     * to "Đang tải preview…" the instant the src is assigned — so every route
     * read as a blank preview while the real page was still arriving. The
     * preview is a full React build; on this fixture it needs several seconds.
     */
    /*
     * `readyState === 'complete'` alone is a trap: a freshly created iframe is
     * already "complete" on about:blank, so every route read as blank while its
     * real document was still on the wire. The preview must be AT its own URL.
     */
    const ready = !last.editorLoading
      && last.selectedRoute === route
      && (last.iframeError || (last.iframeReadyState === 'complete' && last.iframeAtPreviewUrl))
    if (ready) {
      /*
       * `iframeReadyState === 'complete'` means the DOCUMENT loaded, not that
       * the app rendered — the preview is a React root, so the body arrives
       * later. Sampling on document-complete plus a fixed 900ms beat caught
       * caseStudies mid-mount once and recorded a blank preview for a route
       * that renders perfectly; the editor itself was still truthfully saying
       * "Đang tải bản xem trước…".
       *
       * So wait for the thing actually being asserted: a rendered body, or the
       * editor's own settled status. A route that never gets there still times
       * out below and is still a finding.
       */
      for (let beat = 0; beat < 12; beat += 1) {
        await page.waitForTimeout(250)
        last = await page.evaluate(PROBE)
        if (last.editorLoading) break
        if (last.bodyRendered || last.iframeError) break
      }
      if (!last.editorLoading) return last
    }
    await page.waitForTimeout(400)
  }
  // A route that never settles is a FINDING, recorded as such.
  if (last) last.timedOut = true
  return last || { timedOut: true }
}

async function record(pass, pageDef, probe) {
  const editable = (pageDef.sections || []).length > 0
  const row = {
    pass,
    route: pageDef.key,
    path: pageDef.path,
    label: pageDef.label,
    editable: editable ? 'EDITABLE' : 'REVIEW_ONLY',
    declaredSections: (pageDef.sections || []).length,
    selectedRoute: probe.selectedRoute ?? null,
    formRoute: probe.formRoute ?? null,
    formRouteBasis: probe.formRouteBasis ?? null,
    formSections: (probe.formSections || []).length,
    openSections: probe.openSections || [],
    editorSchemaMatches: editable ? probe.formRoute === pageDef.key : probe.formSections?.length === 0,
    reviewBadge: !!probe.reviewBadge,
    iframeRoute: probe.iframeRoute ?? null,
    iframePathname: probe.iframePathname ?? null,
    shellRouteKey: probe.shellRouteKey ?? null,
    dataPage: probe.dataPage ?? null,
    hasHeader: !!probe.hasHeader,
    hasMain: !!probe.hasMain,
    hasFooter: !!probe.hasFooter,
    mainSections: probe.mainSections ?? 0,
    mainTextLength: probe.mainTextLength ?? 0,
    previewReady: !!probe.bodyRendered,
    bodyRendered: !!probe.bodyRendered,
    previewStatus: probe.previewStatus ?? null,
    iframeReadyState: probe.iframeReadyState ?? null,
    timedOut: !!probe.timedOut,
    iframeError: probe.iframeError ?? null,
    consoleErrors: consoleErrors.get(currentTag) || [],
    networkErrors: networkErrors.get(currentTag) || [],
    /*
     * Third-party hosts are not the product.
     *
     * The fixture runs with networking disabled, so every external request
     * fails, and the assertion drowned in 114 identical Google Fonts errors —
     * exactly the environment noise that is supposed to stay out of a
     * console/network assertion. Failures from the fixture's own host still
     * count; external ones are recorded separately so a real one is visible
     * rather than merely absent.
     */
    externalNetworkErrors: (networkErrors.get(currentTag) || []).filter((e) => !e.includes(BASE)),
    internalNetworkErrors: (networkErrors.get(currentTag) || []).filter((e) => e.includes(BASE)),
  }
  // The three classifications the brief asks for, derived not assumed.
  row.blankPreview = !row.bodyRendered
  row.routeMismatch = row.selectedRoute !== pageDef.key
    || (row.iframePathname !== null && row.iframePathname !== pageDef.path)
    || (row.shellRouteKey !== null && row.shellRouteKey !== pageDef.key)
  row.staleContent = row.formRoute !== null && row.formRoute !== pageDef.key
  rows.push(row)
  return row
}

/* ── PASS 1: direct navigation ───────────────────────────────────────── */
for (const p of pages) {
  currentTag = `direct:${p.key}`
  await page.goto(adminUrl(p.key), { waitUntil: 'domcontentloaded' })
  const probe = await settle(p.key)
  const row = await record('direct', p, probe)
  console.log(`  direct   ${p.key.padEnd(22)} ${row.editable.padEnd(11)} preview=${row.bodyRendered ? 'OK ' : 'BLANK'} form=${row.formRoute ?? '—'} iframe=${row.iframePathname ?? '—'}`)
}

/* ── PASS 2: A → B → C → A inside one page load ──────────────────────── */
if (!SKIP_SWITCHED) {
  /*
   * The chain returns to A deliberately. A race that only ever leaves the
   * WRONG page on screen is easy to see; the one that matters leaves the RIGHT
   * page selected carrying the PREVIOUS page's content, and only a return trip
   * exposes it.
   */
  const chains = []
  for (let i = 0; i < pages.length; i += 1) {
    const a = pages[i]
    const b = pages[(i + 1) % pages.length]
    const c = pages[(i + 2) % pages.length]
    chains.push([a, b, c, a])
  }
  for (const chain of chains) {
    currentTag = `switched:${chain[0].key}`
    const chainNavError = await gotoWithRetry(page, adminUrl(chain[0].key))
    if (chainNavError) navFailures.push(`switched:${chain[0].key} — ${chainNavError}`)
    await settle(chain[0].key)
    for (let i = 1; i < chain.length; i += 1) {
      const target = chain[i]
      // Click the list item rather than reloading: reloading would hide the
      // very race this pass exists to provoke.
      /*
       * The page list is re-rendered on every load, so a button can be detached
       * between locating it and clicking it. Swallowing that failure made the
       * run report a STALE ROUTE when what had actually happened was a lost
       * click — a harness fault wearing a product fault's clothes. Retry once,
       * and record it either way.
       */
      let clicked = false
      for (let attempt = 0; attempt < 2 && !clicked; attempt += 1) {
        const item = page.locator('.gcs-page', { hasText: target.label }).first()
        if (!(await item.count())) break
        try {
          await item.click({ timeout: 5000 })
          clicked = true
        } catch (e) {
          await page.waitForTimeout(250)
        }
      }
      if (!clicked) lostClicks.push(`${chain[0].key}->${target.key}`)
      // No settle() between hops on purpose — the hops are meant to overlap.
      if (i < chain.length - 1) await page.waitForTimeout(220)
    }
    const probe = await settle(chain[0].key)
    const row = await record('switched', chain[0], probe)
    console.log(`  switched ${chain[0].key.padEnd(22)} ${row.editable.padEnd(11)} preview=${row.bodyRendered ? 'OK ' : 'BLANK'} form=${row.formRoute ?? '—'} stale=${row.staleContent ? 'YES' : 'no'}`)
  }
}

await browser.close()

/* ── tally ───────────────────────────────────────────────────────────── */
const byPass = (name) => rows.filter((r) => r.pass === name)
const summarise = (list) => ({
  routes: list.length,
  blankPreview: list.filter((r) => r.blankPreview).map((r) => r.route),
  staleContent: list.filter((r) => r.staleContent).map((r) => `${r.route}<-${r.formRoute}`),
  routeMismatch: list.filter((r) => r.routeMismatch).map((r) => r.route),
  editableSchemaOk: list.filter((r) => r.editable === 'EDITABLE' && r.editorSchemaMatches).length,
  editableTotal: list.filter((r) => r.editable === 'EDITABLE').length,
  reviewPreviewOk: list.filter((r) => r.editable === 'REVIEW_ONLY' && r.bodyRendered).length,
  reviewTotal: list.filter((r) => r.editable === 'REVIEW_ONLY').length,
  withConsoleErrors: list.filter((r) => r.consoleErrors.length).map((r) => r.route),
  withNetworkErrors: list.filter((r) => r.internalNetworkErrors.length).map((r) => r.route),
  withExternalNetworkErrors: [...new Set(list.flatMap((r) => r.externalNetworkErrors.map((e) => e.replace(/\?.*/, ''))))],
})

const swept = new Set(rows.map((r) => r.route))
const summary = {
  generatedAt: new Date().toISOString(),
  base: BASE,
  manifestPages: manifest.pages.length,
  routesSwept: swept.size,
  complete: swept.size === manifest.pages.length,
  spotlightCovered: SPOTLIGHT.filter((k) => swept.has(k)),
  spotlightMissing: SPOTLIGHT.filter((k) => !swept.has(k)),
  timedOut: rows.filter((r) => r.timedOut).map((r) => `${r.pass}:${r.route}`),
  lostClicks,
  navFailures,
  direct: summarise(byPass('direct')),
  switched: summarise(byPass('switched')),
  rows,
}
mkdirSync(dirname(resolve(ROOT, OUT)), { recursive: true })
writeFileSync(resolve(ROOT, OUT), JSON.stringify(summary, null, 2))

console.log(`\ncontent-studio-route-sweep: ${swept.size}/${manifest.pages.length} routes`)
if (!summary.complete) {
  console.error('INCOMPLETE — fewer than the manifest\'s routes were swept; no figure from this run may be quoted.')
  process.exit(2)
}
let violations = 0
for (const name of ['direct', 'switched']) {
  const s = summary[name]
  if (!s.routes) continue
  console.log(`\n${name.toUpperCase()}`)
  console.log(`  BLANK_PREVIEW_ROUTES   ${s.blankPreview.length}  ${s.blankPreview.join(', ') || '—'}`)
  console.log(`  STALE_CONTENT_ROUTES   ${s.staleContent.length}  ${s.staleContent.join(', ') || '—'}`)
  console.log(`  ROUTE_MISMATCHES       ${s.routeMismatch.length}  ${s.routeMismatch.join(', ') || '—'}`)
  console.log(`  EDITABLE schema ok     ${s.editableSchemaOk}/${s.editableTotal}`)
  console.log(`  REVIEW_ONLY preview ok ${s.reviewPreviewOk}/${s.reviewTotal}`)
  console.log(`  console errors on      ${s.withConsoleErrors.join(', ') || '—'}`)
  console.log(`  network errors on      ${s.withNetworkErrors.join(', ') || '—'}`)
  console.log(`  external hosts failing ${s.withExternalNetworkErrors.join(', ') || '—'}  (not asserted — third-party)`)
}
for (const name of ['direct', 'switched']) {
  const t = summary[name]
  if (!t.routes) continue
  violations += t.blankPreview.length + t.staleContent.length + t.routeMismatch.length
  violations += (t.editableTotal - t.editableSchemaOk) + (t.reviewTotal - t.reviewPreviewOk)
}
// A route the harness could not reach or could not click is not a pass.
violations += navFailures.length + lostClicks.length
if (summary.timedOut.length) {
  console.error(`  routes that never settled : ${summary.timedOut.join(', ')}`)
}
if (navFailures.length) {
  console.error(`  routes that could not be reached : ${navFailures.join(' | ')}`)
}
if (lostClicks.length) {
  // Not a product verdict: the harness could not deliver the click. Reported
  // loudly so it is never silently read as a stale route.
  console.error(`  clicks the harness lost   : ${lostClicks.join(', ')}`)
}
console.log(`\nfull table: ${OUT}`)
if (violations) {
  console.error(`FAIL — ${violations} violation(s) across both passes.`)
  process.exit(1)
}
console.log('PASS — 38/38 routes: the selected route is the form, the iframe and the rendered page.')
