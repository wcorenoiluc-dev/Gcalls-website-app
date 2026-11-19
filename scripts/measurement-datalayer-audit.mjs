#!/usr/bin/env node
/**
 * Guard for the gcalls-measurement dataLayer / GA4 contract.
 *
 * Loads the SHIPPED plugin JS (never a copy) into a real Chrome against a
 * fixture that reproduces the surfaces it has to work on — theme chrome, the
 * real contact dock markup from class-react-shell-public-ui.php, authored and
 * un-authored CTAs, and a React-style `pushState` route change — then asserts
 * what was measured.
 *
 * Both delivery modes are exercised, because they transmit differently:
 *   gtm  — a dataLayer push is the event; the container turns it into a tag
 *   ga4  — gtag.js only sends what reaches gtag('event', ...), so the script
 *          must make that call as well, exactly once per action
 *
 * Fails (exit 1) when an event is missing, duplicated, or fires for a plain
 * wayfinding link; when a cta_id is not lowercase ASCII snake_case or an
 * authored one is not used verbatim; when a hash or query-only change produces
 * a page_view; or when ANY measured value carries PII or a query string.
 *
 * Usage: node scripts/measurement-datalayer-audit.mjs
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'

const ROOT = process.cwd()
const SCRIPT = path.join(
  ROOT,
  'wordpress/wp-content/plugins/gcalls-measurement/assets/js/gcalls-measurement.js',
)
const CHROME =
  process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

const js = fs.readFileSync(SCRIPT, 'utf8')

/**
 * The fixture. `mode` switches the config the plugin would have localised.
 *
 * In ga4 mode a gtag stub records every call instead of loading Google's, so the
 * assertions see exactly what GA4 would have received. The server-side push and
 * the real contact-dock markup are copied from the plugin and the Shell.
 */
const fixture = (mode) => `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>fixture</title>
<script>
window.dataLayer = window.dataLayer || [];
window.dataLayer.push({"page_type":"home","page_path":"/","language":"vi"});
</script>
<script>
window.__gtagCalls = [];
window.gtag = function(){ window.__gtagCalls.push(Array.prototype.slice.call(arguments)); };
window.gcallsMeasurement = {"mode":"${mode}","origin":"http://127.0.0.1/"};
</script>
</head><body>
<header class="gcalls-boot" data-gcalls-boot-header>
  <a href="/san-pham/">Sản phẩm</a>
  <a href="/lien-he/?intent=consultation&source=header" data-gcalls-button data-variant="primary">Đăng ký tư vấn</a>
</header>
<main>
  <section id="hero">
    <a href="/lien-he/?intent=demo&source=home_hero" data-gcalls-button data-variant="primary" data-cta-id="home_hero_demo">Đăng ký demo</a>
    <a href="/gcalls-plus-webphone/" data-gcalls-button data-variant="outline">Khám phá Webphone</a>
    <a href="#estimator">Xem ước tính</a>
  </section>
  <section id="final-cta">
    <a href="/lien-he/?intent=consultation&source=home_final" data-gcalls-button data-variant="light">Đăng ký tư vấn</a>
  </section>
</main>
<div class="gcalls-contact" data-gcalls-contact data-collapsed="false">
  <div class="gcalls-floating-contact" role="group" aria-label="Lien he">
    <div class="gcalls-fc__item" data-fc-link><a class="gcalls-fc__btn gcalls-fc__btn--primary" href="tel:+842873025469" data-contact="phone">icon</a></div>
  </div>
  <div class="gcalls-contact-bar" role="group" aria-label="Lien he">
    <a class="gcalls-cb__btn gcalls-cb__btn--primary" href="tel:+842873025469" data-contact="phone">Gọi ngay</a>
    <a class="gcalls-cb__btn gcalls-cb__btn--light" href="https://m.me/gcallsvietnam" target="_blank" rel="noopener noreferrer" data-contact="messenger">Messenger</a>
  </div>
</div>
<script src="/gcalls-measurement.js"></script>
</body></html>`

let MODE = 'gtm'
const server = http.createServer((req, res) => {
  if (req.url.startsWith('/gcalls-measurement.js')) {
    res.writeHead(200, { 'content-type': 'text/javascript' })
    res.end(js)
    return
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end(fixture(MODE))
})
await new Promise((r) => server.listen(0, r))
const base = `http://127.0.0.1:${server.address().port}`

const failures = []
const check = (name, ok, detail = '') => {
  if (!ok) failures.push(`[${MODE}] ${name}${detail ? ` — ${detail}` : ''}`)
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${MODE}] ${name}${ok || !detail ? '' : ` — ${detail}`}`)
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true })

async function run(mode) {
  MODE = mode
  console.log(`\n=== mode: ${mode} ===`)

  const page = await browser.newPage()
  /* Links must not navigate; the capture-phase handler runs first regardless. */
  await page.addInitScript(() => {
    document.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a')
      if (a) e.preventDefault()
    })
  })
  await page.goto(`${base}/`, { waitUntil: 'load' })

  const readDl = () => page.evaluate(() => window.dataLayer.map((d) => ({ ...d })))
  const readGtag = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__gtagCalls)))

  await page.click('[data-cta-id="home_hero_demo"]')
  await page.click('header a[data-gcalls-button]')
  await page.click('#final-cta a')
  await page.click('.gcalls-contact-bar a[href^="tel:"]')
  await page.click('.gcalls-contact-bar a[href^="https://m.me"]')
  /* The desktop dock renders a SECOND phone link; it must identify identically. */
  await page.click('.gcalls-floating-contact a[href^="tel:"]')

  /* Must NOT produce events. */
  await page.click('header a[href="/san-pham/"]')
  await page.click('#hero a[href="#estimator"]')

  let dl = await readDl()
  const events = dl.filter((d) => d.event)
  const byId = (id) => events.filter((e) => e.cta_id === id)

  check('authored data-cta-id used verbatim', byId('home_hero_demo').length === 1)
  check('header CTA derives header_consultation', byId('header_consultation').length === 1,
    JSON.stringify(events.map((e) => e.cta_id)))
  check('final-band CTA derives home_final_consultation',
    byId('home_final_consultation').length === 1)
  check('phone_click fires for both docks',
    events.filter((e) => e.event === 'phone_click').length === 2)
  check('both docks produce the same cta_id',
    new Set(events.filter((e) => e.event === 'phone_click').map((e) => e.cta_id)).size === 1)
  check('phone cta_id is floating_phone', byId('floating_phone').length === 2)
  check('messenger_click fired once',
    events.filter((e) => e.event === 'messenger_click').length === 1)
  check('messenger cta_id is floating_messenger', byId('floating_messenger').length === 1)
  check('plain nav link produced no event',
    !events.some((e) => e.cta_destination === '/san-pham/'))
  check('in-page hash link produced no event',
    !events.some((e) => String(e.cta_destination).includes('estimator')))
  check('exactly 6 click events total', events.length === 6,
    `got ${events.length}: ${JSON.stringify(events.map((e) => e.event))}`)

  const badIds = events.filter((e) => e.cta_id && !/^[a-z0-9]+(_[a-z0-9]+)*$/.test(e.cta_id))
  check('every cta_id is lowercase ASCII snake_case', badIds.length === 0,
    JSON.stringify(badIds.map((e) => e.cta_id)))

  /* ------------------------------------------------------- SPA page_view */
  await page.evaluate(() => history.pushState({}, '', '/bang-gia/'))
  await page.evaluate(() => history.pushState({}, '', '/bang-gia/#plans'))
  await page.evaluate(() => history.pushState({}, '', '/bang-gia/?x=1'))
  await page.evaluate(() => history.pushState({}, '', '/lien-he/'))
  await page.waitForTimeout(100)

  dl = await readDl()
  const viewName = mode === 'ga4' ? 'page_view' : 'gcalls_virtual_page_view'
  const views = dl.filter((d) => d.event === viewName)
  check(`one ${viewName} per real route change`, views.length === 2,
    JSON.stringify(views.map((v) => v.page_path)))
  check('hash change produced no page_view', !views.some((v) => String(v.page_path).includes('#')))
  check('query change produced no page_view', !views.some((v) => String(v.page_path).includes('?')))
  check('page_type recomputed after navigation',
    views[views.length - 1] && views[views.length - 1].page_type === 'contact')

  /* --------------------------------------------- GA4 transport (ga4 only) */
  const gtagCalls = await readGtag()
  const gtagEvents = gtagCalls.filter((c) => c[0] === 'event')

  if (mode === 'ga4') {
    check('every action reached gtag exactly once', gtagEvents.length === 8,
      `got ${gtagEvents.length}: ${JSON.stringify(gtagEvents.map((c) => c[1]))}`)
    check('gtag got the 6 click events',
      gtagEvents.filter((c) => c[1] !== 'page_view').length === 6,
      JSON.stringify(gtagEvents.map((c) => c[1])))
    check('gtag got exactly 2 page_view events',
      gtagEvents.filter((c) => c[1] === 'page_view').length === 2)
    check('gtag cta_id matches the dataLayer',
      gtagEvents.some((c) => c[2] && c[2].cta_id === 'home_hero_demo'))
    const locs = gtagEvents
      .filter((c) => c[1] === 'page_view')
      .map((c) => (c[2] || {}).page_location || '')
    check('page_location carries no query string', !locs.some((l) => l.includes('?')),
      JSON.stringify(locs))
    check('page_location is an absolute URL', locs.every((l) => /^https?:\/\//.test(l)),
      JSON.stringify(locs))
  } else {
    check('gtag is NOT called in gtm mode', gtagEvents.length === 0,
      `got ${JSON.stringify(gtagEvents.map((c) => c[1]))}`)
  }

  /* ------------------------------------------------------------ PII scan */
  const serialised = JSON.stringify({ dl, gtagCalls })
  const PII = [
    [/[\w.+-]+@[\w-]+\.[\w.]+/, 'email address'],
    [/\?[^"]*=/, 'query string'],
    [/\b(?:0|\+84)\d{8,10}\b/, 'phone number'],
    [/"(name|email|phone|message|user_id|fullname)"\s*:/i, 'PII-named key'],
  ]
  for (const [re, label] of PII) {
    check(`no ${label} measured`, !re.test(serialised), (serialised.match(re) || [''])[0])
  }

  await page.close()
}

await run('gtm')
await run('ga4')

await browser.close()
server.close()

console.log(`\n${failures.length === 0 ? 'ALL CHECKS PASS' : `${failures.length} FAILURE(S)`}`)
if (failures.length) failures.forEach((f) => console.log(`  - ${f}`))
process.exit(failures.length === 0 ? 0 : 1)
