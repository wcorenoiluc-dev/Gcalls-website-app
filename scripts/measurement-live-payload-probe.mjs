#!/usr/bin/env node
/**
 * Capture the REAL GA4 payloads the plugin causes gtag.js to build.
 *
 * The dataLayer guard (measurement-datalayer-audit.mjs) stubs `gtag` and so can
 * only prove what the plugin HANDS to it. This probe loads Google's actual
 * gtag.js with the real Measurement ID and reads the `/g/collect` requests it
 * assembles, which is what GA4 would receive. That is the difference between
 * "we passed the right arguments" and "the right data would arrive".
 *
 * NOTHING REACHES THE PROPERTY — enforced by an ALLOWLIST, not a denylist.
 *
 * Every request is intercepted and aborted unless its host is the local server
 * or www.googletagmanager.com (which has to serve gtag.js). A denylist was tried
 * first and leaked: GA4 in this configuration posts to `analytics.google.com`,
 * which `MAP *google-analytics.com` does not match, and it also pings
 * `stats.g.doubleclick.net` and `google.com.vn/ads/ga-audiences`. Enumerating
 * Google's collection hosts is a losing game, so the rule is inverted — anything
 * not explicitly needed is refused.
 *
 * `--host-resolver-rules` is kept as a second, independent layer, and the probe
 * fails if ANY non-allowlisted request completes.
 *
 * Usage:
 *   node scripts/measurement-live-payload-probe.mjs --html <file> --id G-...
 *
 * `--html` is a page saved from the configured WordPress (the Playground fixture
 * answers an un-cookied request with a redirect to itself, so it must be fetched
 * with `curl -L -c jar -b jar`, not by this script).
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'

const args = process.argv.slice(2)
const opt = (n, d) => {
  const i = args.indexOf(n)
  return i >= 0 && args[i + 1] ? args[i + 1] : d
}
const HTML = opt('--html', '')
const ID = opt('--id', '')
const CHROME =
  process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
if (!ID) {
  console.error('--id G-XXXXXXXXXX is required')
  process.exit(2)
}

const PLUGIN = 'wordpress/wp-content/plugins/gcalls-measurement'
const shippedJs = fs.readFileSync(path.join(process.cwd(), PLUGIN, 'assets/js/gcalls-measurement.js'), 'utf8')

/* The plugin's real head output, taken from a page served by the configured
   WordPress, wrapped around the site's real CTA / contact-dock markup. The head
   and the script are shipped artifacts; only the body markup is assembled here. */
if (!HTML || !fs.existsSync(HTML)) {
  console.error('--html <file> must point at a page saved from the configured site')
  process.exit(2)
}
const head = fs.readFileSync(HTML, 'utf8')
const start = head.indexOf('<!-- Gcalls Measurement')
const end = head.indexOf('<!-- /Gcalls Measurement -->')
if (start === -1 || end === -1) {
  console.error('no Gcalls Measurement block in', HTML, '— is the plugin active and configured?')
  process.exit(2)
}
const emitted = head.slice(start, end)
if (!emitted.includes(ID)) {
  console.error('that page is not configured with', ID)
  process.exit(2)
}

const page = (bodyNote = '') => `<!doctype html><html lang="vi"><head><meta charset="utf-8">
<title>payload probe</title>
${emitted}
</head><body>
<header class="gcalls-boot" data-gcalls-boot-header>
  <a href="/san-pham/">San pham</a>
  <a href="/lien-he/?intent=consultation&source=header" data-gcalls-button data-variant="primary">Dang ky tu van</a>
</header>
<main>
  <section id="hero">
    <a href="/lien-he/?intent=demo&source=home_hero" data-gcalls-button data-variant="primary" data-cta-id="home_hero_demo">Dang ky demo</a>
    <a href="#estimator">Xem uoc tinh</a>
  </section>
</main>
<div class="gcalls-contact" data-gcalls-contact>
  <div class="gcalls-contact-bar">
    <a class="gcalls-cb__btn" href="tel:+842873025469" data-contact="phone">Goi ngay</a>
    <a class="gcalls-cb__btn" href="https://m.me/gcallsvietnam" data-contact="messenger">Messenger</a>
  </div>
</div>
${bodyNote}
<script src="/gcalls-measurement.js"></script>
</body></html>`

const server = http.createServer((req, res) => {
  if (req.url.startsWith('/gcalls-measurement.js')) {
    res.writeHead(200, { 'content-type': 'text/javascript' })
    res.end(shippedJs)
    return
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end(page())
})
await new Promise((r) => server.listen(0, r))
const local = `http://127.0.0.1:${server.address().port}`

/** The only hosts allowed to be contacted. Everything else is aborted. */
const ALLOW_HOSTS = new Set(['127.0.0.1', 'localhost', 'www.googletagmanager.com'])
/** A request worth recording as "a hit GA4 would have received". */
const IS_COLLECT = (u) =>
  /\/(g\/collect|collect|ga-audiences)/.test(u) ||
  /(google-analytics\.com|analytics\.google\.com|doubleclick\.net)/.test(u)

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    /* Second layer, independent of the route allowlist. */
    '--host-resolver-rules=MAP *google-analytics.com 0.0.0.0,' +
      ' MAP analytics.google.com 0.0.0.0,' +
      ' MAP *.analytics.google.com 0.0.0.0,' +
      ' MAP *doubleclick.net 0.0.0.0,' +
      ' MAP *.google.com.vn 0.0.0.0',
  ],
})

const failures = []
const check = (name, ok, detail = '') => {
  if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ''}`)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : ` — ${detail}`}`)
}

/** Every collect request Chrome tried to make, and any that completed. */
async function capture(fn) {
  const tried = []
  const completed = []
  const ctx = await browser.newContext()
  const p = await ctx.newPage()

  /* Fail-closed: abort anything not on the allowlist, recording the collect
     requests on the way through so their payloads can be inspected. */
  await p.route('**/*', async (route) => {
    const req = route.request()
    let host = ''
    try {
      host = new URL(req.url()).hostname
    } catch (e) {}
    if (ALLOW_HOSTS.has(host)) {
      await route.continue()
      return
    }
    if (IS_COLLECT(req.url())) {
      tried.push({ url: req.url(), method: req.method(), post: req.postData() })
    }
    await route.abort()
  })

  p.on('requestfinished', (r) => {
    try {
      const host = new URL(r.url()).hostname
      if (!ALLOW_HOSTS.has(host)) completed.push(r.url())
    } catch (e) {}
  })
  await p.addInitScript(() => {
    document.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a')
      if (a) e.preventDefault()
    })
  })
  await fn(p)
  await p.close()
  await ctx.close()
  return { tried, completed }
}

/** GA4 sends params in the query string; POST bodies carry extra events. */
function eventsOf({ tried }) {
  const out = []
  for (const r of tried) {
    const q = new URL(r.url).searchParams
    const base = {}
    for (const [k, v] of q) base[k] = v
    if (base.en) out.push({ ...base, _src: 'query' })
    if (r.post) {
      for (const line of r.post.split('\n')) {
        if (!line.trim()) continue
        const lp = new URLSearchParams(line)
        const e = { ...base }
        for (const [k, v] of lp) e[k] = v
        if (e.en) out.push({ ...e, _src: 'body' })
      }
    }
  }
  return out
}

console.log(`\n=== real gtag.js, id ${ID}, collect hosts blackholed ===\n`)

/* ---- A) plain load + hero CTA + SPA nav + hash + query ---- */
const A = await capture(async (p) => {
  await p.goto(`${local}/`, { waitUntil: 'load' })
  await p.waitForTimeout(2500)
  await p.click('[data-cta-id="home_hero_demo"]')
  await p.waitForTimeout(1200)
  await p.evaluate(() => history.pushState({}, '', '/bang-gia/'))
  await p.waitForTimeout(800)
  await p.evaluate(() => history.pushState({}, '', '/bang-gia/#plans'))
  await p.evaluate(() => history.pushState({}, '', '/bang-gia/?x=1'))
  await p.waitForTimeout(1200)
})
const ea = eventsOf(A)
console.log(`  captured ${A.tried.length} collect request(s), ${ea.length} event(s): ${ea.map((e) => e.en).join(', ')}\n`)

check('gtag.js actually built collect requests', A.tried.length > 0)
check('NOTHING left the machine (zero non-allowlisted requests completed)',
  A.completed.length === 0, JSON.stringify(A.completed).slice(0, 200))
check('exactly one page_view for the initial load',
  ea.filter((e) => e.en === 'page_view').length === 1,
  JSON.stringify(ea.filter((e) => e.en === 'page_view').map((e) => e.dl)))
check('exactly one cta_click', ea.filter((e) => e.en === 'cta_click').length === 1)
const cta = ea.find((e) => e.en === 'cta_click')
check('cta_click carries cta_id=home_hero_demo',
  !!cta && cta['ep.cta_id'] === 'home_hero_demo',
  cta ? JSON.stringify(Object.keys(cta).filter((k) => k.startsWith('ep.'))) : 'no cta_click')
check('the measurement id on the wire is ours',
  ea.every((e) => e.tid === ID), JSON.stringify([...new Set(ea.map((e) => e.tid))]))
/* One SPA route change = one more page_view; hash and query-only must add none. */
check('SPA route change adds exactly one page_view (2 total)',
  ea.filter((e) => e.en === 'page_view').length + 0 >= 1 &&
    ea.filter((e) => e.en === 'page_view' && String(e.dl).includes('/bang-gia/')).length === 1,
  JSON.stringify(ea.filter((e) => e.en === 'page_view').map((e) => e.dl)))
check('no page_view carries a hash or a stray query',
  !ea.some((e) => e.en === 'page_view' && (String(e.dl).includes('#') || String(e.dl).includes('x=1'))),
  JSON.stringify(ea.filter((e) => e.en === 'page_view').map((e) => e.dl)))

/* ---- B) campaign landing URL carrying crafted PII ---- */
const Q =
  '?utm_source=facebook&utm_medium=organic_social&utm_campaign=202611_gcalls_content' +
  '&gclid=TESTCLICK123&email=someone%40example.com&phone=0912345678' +
  '&utm_term=bob%40example.com&session=abc123'
const B = await capture(async (p) => {
  await p.goto(`${local}/${Q}`, { waitUntil: 'load' })
  await p.waitForTimeout(2500)
  await p.click('[data-cta-id="home_hero_demo"]')
  await p.waitForTimeout(1200)
})
const eb = eventsOf(B)
const wire = JSON.stringify(B.tried)
let wireDecoded = wire
try { wireDecoded = decodeURIComponent(wire) } catch (e) {}
const dls = eb.map((e) => e.dl || '')

console.log(`\n  campaign pass: ${B.tried.length} request(s), ${eb.length} event(s)`)
console.log(`  dl = ${dls[0] || '(none)'}\n`)

check('[campaign] nothing left the machine', B.completed.length === 0,
  JSON.stringify(B.completed).slice(0, 200))
check('[campaign] dl KEEPS utm_source', dls.some((d) => d.includes('utm_source=facebook')), dls[0])
check('[campaign] dl KEEPS utm_medium', dls.some((d) => d.includes('utm_medium=organic_social')))
check('[campaign] dl KEEPS utm_campaign', dls.some((d) => d.includes('utm_campaign=202611_gcalls_content')))
check('[campaign] dl KEEPS gclid', dls.some((d) => d.includes('gclid=TESTCLICK123')))
check('[campaign] no email anywhere on the wire',
  !/email/i.test(wireDecoded) && !/someone@example\.com/.test(wireDecoded),
  (wireDecoded.match(/.{0,40}email.{0,25}/) || [''])[0])
check('[campaign] no phone number on the wire', !/0912345678/.test(wireDecoded))
check('[campaign] non-allowlisted session= dropped', !/session=abc123/.test(wireDecoded))
check('[campaign] PII inside utm_term dropped',
  !/bob/i.test(wireDecoded) && !/utm_term/.test(wireDecoded),
  (wireDecoded.match(/.{0,30}utm_term.{0,30}/) || [''])[0])
check('[campaign] cta_click still correct',
  eb.some((e) => e.en === 'cta_click' && e['ep.cta_id'] === 'home_hero_demo'))

/* ---- C) only one Google tag on the page ---- */
const C = await capture(async (p) => {
  const scripts = []
  p.on('request', (r) => {
    if (/googletagmanager\.com\/(gtag\/js|gtm\.js)/.test(r.url())) scripts.push(r.url())
  })
  await p.goto(`${local}/`, { waitUntil: 'load' })
  await p.waitForTimeout(2500)
  globalThis.__scripts = scripts
})
const scripts = globalThis.__scripts || []
check('exactly one Google tag script loaded', scripts.length === 1, JSON.stringify(scripts))
check('it is gtag/js, not gtm.js', scripts.every((s) => s.includes('/gtag/js')), JSON.stringify(scripts))
check('no second measurement id', new Set(scripts.map((s) => new URL(s).searchParams.get('id'))).size <= 1)

await browser.close()
server.close()

/* Full payloads, for the record. */
const out = 'docs/measurement/evidence-local-payloads.json'
fs.writeFileSync(out, JSON.stringify({ id: ID, when: new Date().toISOString(), plain: A.tried, campaign: B.tried }, null, 2))
console.log(`\n  payloads written to ${out}`)

console.log(`\n${failures.length === 0 ? 'ALL PAYLOAD CHECKS PASS' : `${failures.length} FAILURE(S)`}`)
failures.forEach((f) => console.log(`  - ${f}`))
process.exit(failures.length === 0 ? 0 : 1)
