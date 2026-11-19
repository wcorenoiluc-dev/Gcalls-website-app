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
/**
 * The allowlist PHP hands to the script. Kept in sync with
 * Gcalls_Measurement::CAMPAIGN_PARAMS by assertion below, not by hope.
 */
const CAMPAIGN_PARAMS = [
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
  'utm_id', 'utm_source_platform', 'utm_creative_format', 'utm_marketing_tactic',
  'gclid', 'gclsrc', 'dclid', 'gbraid', 'wbraid', 'gad_source', 'srsltid', '_gl',
]

const fixture = (mode) => `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>fixture</title>
<script>
window.dataLayer = window.dataLayer || [];
window.dataLayer.push({"page_type":"home","page_path":"/","language":"vi"});
</script>
<script>
window.__gtagCalls = [];
window.gtag = function(){ window.__gtagCalls.push(Array.prototype.slice.call(arguments)); };
window.gcallsMeasurement = {"mode":"${mode}","origin":"http://127.0.0.1/","campaignParams":${JSON.stringify(CAMPAIGN_PARAMS)}};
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

/* Drift guard: the list above must equal the PHP constant it mirrors. */
const phpSource = fs.readFileSync(
  path.join(ROOT, 'wordpress/wp-content/plugins/gcalls-measurement/includes/class-gcalls-measurement.php'),
  'utf8',
)
const phpConst = phpSource.slice(phpSource.indexOf('CAMPAIGN_PARAMS = array('))
const phpList = [...phpConst.slice(0, phpConst.indexOf(');')).matchAll(/'([a-z_]+)'/g)].map((m) => m[1])

/** Query keys in a URL that are NOT on the campaign allowlist. */
function keysOutsideAllowlist(url) {
  const at = String(url).indexOf('?')
  if (at === -1) return []
  const out = []
  for (const pair of String(url).slice(at + 1).split('&')) {
    if (!pair) continue
    const key = decodeURIComponent(pair.split('=')[0])
    if (!CAMPAIGN_PARAMS.includes(key)) out.push(key)
  }
  return out
}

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
    /* NOT "no query string": campaign parameters are supposed to survive here,
       and asserting their absence is how the attribution bug got shipped. The
       real contract is that no key OUTSIDE the allowlist ever appears. */
    check('page_location carries no non-campaign key',
      locs.every((l) => keysOutsideAllowlist(l).length === 0),
      JSON.stringify(locs.map(keysOutsideAllowlist).flat()))
    check('page_location is an absolute URL', locs.every((l) => /^https?:\/\//.test(l)),
      JSON.stringify(locs))
  } else {
    check('gtag is NOT called in gtm mode', gtagEvents.length === 0,
      `got ${JSON.stringify(gtagEvents.map((c) => c[1]))}`)
  }

  /* ------------------------------------------- campaign attribution + PII */
  let landingCalls = []
  if (mode === 'ga4') {
    const landing = await browser.newPage()
    await landing.addInitScript(() => {
      document.addEventListener('click', (e) => {
        const a = e.target.closest && e.target.closest('a')
        if (a) e.preventDefault()
      })
    })

    /* A real campaign landing URL, with a crafted PII parameter alongside it,
       plus PII smuggled inside a legitimate campaign key. */
    const q =
      '?utm_source=facebook&utm_medium=organic_social' +
      '&utm_campaign=202611_gcalls_content&gclid=TESTCLICKID123' +
      '&email=someone%40example.com&phone=0912345678' +
      '&utm_term=bob%40example.com&session=abc123'
    await landing.goto(`${base}/${q}`, { waitUntil: 'load' })
    await landing.click('[data-cta-id="home_hero_demo"]')
    await landing.evaluate(() => history.pushState({}, '', '/bang-gia/?utm_source=facebook'))
    await landing.waitForTimeout(80)

    const calls = await landing.evaluate(() => JSON.parse(JSON.stringify(window.__gtagCalls)))
    const views = calls.filter((c) => c[0] === 'event' && c[1] === 'page_view')
    const spaLoc = views.length ? views[views.length - 1][2].page_location : ''
    const spaRef = views.length ? views[views.length - 1][2].page_referrer : ''
    landingCalls = calls
    const everything = JSON.stringify(calls)

    check('SPA page_location KEEPS utm_source', spaLoc.includes('utm_source=facebook'), spaLoc)
    check('page_referrer describes the route we left',
      spaRef.includes('/') && !spaRef.includes('/bang-gia/'), spaRef)
    check('page_referrer keeps the landing campaign', spaRef.includes('utm_source=facebook'), spaRef)
    check('page_referrer keeps gclid', spaRef.includes('gclid=TESTCLICKID123'), spaRef)
    check('no ?email= forwarded anywhere', !/email=/.test(everything),
      (everything.match(/.{0,40}email=.{0,30}/) || [''])[0])
    check('no ?phone= forwarded anywhere', !/phone=/.test(everything))
    check('non-allowlisted ?session= dropped', !/session=abc123/.test(everything))
    check('PII inside a legitimate utm_term is dropped',
      !/bob/.test(everything) && !/utm_term/.test(everything),
      (everything.match(/.{0,30}utm_term.{0,30}/) || [''])[0])

    await landing.close()
  }

  check('JS allowlist matches the PHP constant',
    JSON.stringify(phpList) === JSON.stringify(CAMPAIGN_PARAMS),
    `php=${JSON.stringify(phpList)}`)

  /* ------------------------------------------------------------ PII scan */
  /* Decoded as well as raw: `someone%40example.com` is still an email address,
     and a scan that only sees the raw form reports clean on a real leak. */
  const raw = JSON.stringify({ dl, gtagCalls, landingCalls })
  let decoded = raw
  try {
    decoded = decodeURIComponent(raw)
  } catch (e) {
    /* malformed escapes: keep the raw form */
  }
  const serialised = raw + '\n' + decoded
  const PII = [
    [/[\w.+-]+@[\w-]+\.[\w.]+/, 'email address'],
    [/\b(?:0|\+84)\d{8,10}\b/, 'phone number'],
    [/"(name|email|phone|message|user_id|fullname)"\s*:/i, 'PII-named key'],
  ]
  for (const [re, label] of PII) {
    check(`no ${label} measured`, !re.test(serialised), (serialised.match(re) || [''])[0])
  }

  /* Every URL measured, checked against the allowlist rather than against the
     presence of a '?' — see the page_location note above. */
  const urls = [...serialised.matchAll(/https?:\/\/[^"\\]+/g)].map((m) => m[0])
  const strayKeys = urls.map(keysOutsideAllowlist).flat()
  check('no measured URL carries a non-campaign key', strayKeys.length === 0,
    JSON.stringify(strayKeys))

  await page.close()
}

await run('gtm')
await run('ga4')

await browser.close()
server.close()

console.log(`\n${failures.length === 0 ? 'ALL CHECKS PASS' : `${failures.length} FAILURE(S)`}`)
if (failures.length) failures.forEach((f) => console.log(`  - ${f}`))
process.exit(failures.length === 0 ? 0 : 1)
