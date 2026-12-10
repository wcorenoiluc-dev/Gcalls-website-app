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
    <a href="/lien-he/?intent=consultation&source=home_hero" data-gcalls-button data-variant="outline">Nhận tư vấn</a>
    <a href="#estimator">Xem ước tính</a>
  </section>
  <!-- The closing band, marked exactly as FinalCtaBand.tsx marks it. It carries
       the SAME lead source value as the hero on purpose: that is the real-world
       case that collapsed nineteen pages' hero and closing CTAs into one id. -->
  <!-- The "bối cảnh triển khai" band as the content-driven pages ship it: a
       landmark labelled by aria-labelledby with NO id, whose CTA carries the
       same lead source as the hero. Section and source disagree here, which is
       what makes this the case that decides their precedence. -->
  <section aria-labelledby="boi-canh-trien-khai">
    <h2 id="boi-canh-trien-khai">Bối cảnh triển khai</h2>
    <a href="/lien-he/?intent=consultation&source=home_hero" data-gcalls-button data-variant="outline">Trao đổi về hệ thống đang dùng</a>
  </section>
  <form id="lead-form" data-gcalls-form="contact">
    <input name="email" value="someone@example.com">
    <input name="phone" value="0912345678">
    <button type="button" data-gcalls-lead-submit>Gửi yêu cầu</button>
  </form>
  <div data-cta-section="final">
    <a href="/lien-he/?intent=consultation&source=home_hero" data-gcalls-button data-variant="light">Đăng ký tư vấn</a>
  </div>
</main>
<div class="gcalls-contact" data-gcalls-contact data-collapsed="false">
  <div class="gcalls-floating-contact" role="group" aria-label="Lien he">
    <div class="gcalls-fc__item" data-fc-link><a class="gcalls-fc__btn gcalls-fc__btn--primary" href="tel:+842873025469" data-contact="phone">icon</a></div>
  </div>
  <div class="gcalls-contact-bar" role="group" aria-label="Lien he">
    <a class="gcalls-cb__btn gcalls-cb__btn--primary" href="tel:+842873025469" data-contact="phone">Gọi ngay</a>
    <a class="gcalls-cb__btn gcalls-cb__btn--light" href="https://m.me/gcallsvietnam" target="_blank" rel="noopener noreferrer" data-contact="messenger">Messenger</a>
    <a class="gcalls-cb__btn gcalls-cb__btn--zalo" href="https://zalo.me/2550381247068031429" target="_blank" rel="noopener noreferrer" data-contact="zalo">Zalo</a>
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
  await page.click('#hero a[href="/gcalls-plus-webphone/"]')
  await page.click('#hero a[href*="intent=consultation"]')
  await page.click('section[aria-labelledby] a[data-gcalls-button]')
  await page.click('[data-cta-section="final"] a')
  await page.click('.gcalls-contact-bar a[href^="tel:"]')
  await page.click('.gcalls-contact-bar a[href^="https://m.me"]')
  await page.click('.gcalls-contact-bar a[href^="https://zalo.me"]')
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
    byId('home_final_consultation').length === 1,
    JSON.stringify(events.map((e) => e.cta_id)))
  /* The precedence that stops a page's hero and its closing band sharing an id.
     Both links below carry source=home_hero; only the band is marked. */
  check('data-cta-section beats the lead source',
    byId('home_final_consultation').length === 1 && byId('home_home_hero_consultation').length === 0)
  check('hero and closing CTA with the SAME source get different ids',
    byId('home_hero_consultation').length === 1 &&
      byId('home_hero_consultation')[0].cta_id !== byId('home_final_consultation')[0].cta_id,
    JSON.stringify(events.map((e) => e.cta_id)))
  /* Destination is part of a derived id, so two different wayfinding CTAs on
     one page no longer collapse into `<page>_body_click`. */
  check('un-authored CTA derives from its destination, not "click"',
    byId('home_hero_gcalls_plus_webphone').length === 1,
    JSON.stringify(events.map((e) => e.cta_id)))
  /* The ordering mutation that this is here to catch: with `source` consulted
     before the section, this CTA and the hero CTA both become
     home_hero_consultation and nineteen production pages lose the distinction. */
  check('an aria-labelledby section names the CTA, not its lead source',
    byId('home_boi_canh_trien_khai_consultation').length === 1,
    JSON.stringify(events.map((e) => e.cta_id)))
  check('section CTA and hero CTA sharing a source stay distinct',
    new Set(events.filter((e) => e.event === 'cta_click').map((e) => e.cta_id)).size ===
      events.filter((e) => e.event === 'cta_click').length,
    JSON.stringify(events.filter((e) => e.event === 'cta_click').map((e) => e.cta_id)))
  check('no derived cta_id exceeds the GA4 100-char parameter limit',
    events.every((e) => !e.cta_id || e.cta_id.length <= 100))
  check('phone_click fires for both docks',
    events.filter((e) => e.event === 'phone_click').length === 2)
  check('both docks produce the same cta_id',
    new Set(events.filter((e) => e.event === 'phone_click').map((e) => e.cta_id)).size === 1)
  check('phone cta_id is floating_phone', byId('floating_phone').length === 2)
  check('messenger_click fired once',
    events.filter((e) => e.event === 'messenger_click').length === 1)
  check('messenger cta_id is floating_messenger', byId('floating_messenger').length === 1)
  check('zalo_click fired once', events.filter((e) => e.event === 'zalo_click').length === 1)
  check('zalo cta_id is floating_zalo', byId('floating_zalo').length === 1)
  check('zalo destination is the bare OA url',
    events.some((e) => e.event === 'zalo_click' && e.cta_destination === 'https://zalo.me/2550381247068031429'))
  check('plain nav link produced no event',
    !events.some((e) => e.cta_destination === '/san-pham/'))
  check('in-page hash link produced no event',
    !events.some((e) => String(e.cta_destination).includes('estimator')))
  check('exactly 10 click events total — one per click, never two',
    events.length === 10,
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

  /* ------------------------------------------------------- the lead flow */
  /*
   * A press of the submit button must NOT be a conversion, and a conversion
   * must be countable exactly once however many times the server answer
   * arrives. Both halves are asserted, plus the PII rule: the form above holds
   * a real-looking email and phone, and a detail is dispatched that smuggles a
   * third one, so a handler that spread `detail` would be caught here.
   */
  const beforeLead = (await readDl()).length
  await page.click('[data-gcalls-lead-submit]')

  const midLead = (await readDl()).slice(beforeLead).filter((d) => d.event)
  check('pressing submit is an attempt, never a conversion',
    midLead.some((e) => e.event === 'lead_submit_click') &&
      !midLead.some((e) => e.event === 'generate_lead'),
    JSON.stringify(midLead.map((e) => e.event)))

  await page.evaluate(() => {
    const fire = () =>
      document.dispatchEvent(
        new CustomEvent('gcalls:lead-submitted', {
          detail: {
            leadId: 'lead-4471',
            formId: 'contact',
            intent: 'demo',
            source: 'consultation',
            /* Everything below MUST be ignored. */
            name: 'Nguyễn Văn A',
            email: 'leaked@example.com',
            phone: '0912345678',
            message: 'Tôi muốn dùng thử',
          },
        }),
      )
    fire()
    /* The retry / double-submit / remount case. */
    fire()
  })
  await page.waitForTimeout(60)

  const leadEvents = (await readDl()).slice(beforeLead).filter((d) => d.event === 'generate_lead')
  check('generate_lead fires once the server confirms', leadEvents.length >= 1)
  check('a repeated confirmation does NOT add a second conversion',
    leadEvents.length === 1, `got ${leadEvents.length}`)
  check('generate_lead carries only categorical fields',
    leadEvents.length === 1 &&
      Object.keys(leadEvents[0]).sort().join(',') ===
        'event,form_id,language,lead_intent,lead_source,page_path,page_type',
    JSON.stringify(leadEvents[0] || {}))

  /* ------------------------------------------ one control, several routes */
  /*
   * The same markup is reachable on many routes — the closing band ships on
   * nineteen pages, the header on all of them. A report has to be able to say
   * WHICH page a click happened on, and a derived id is the only handle a
   * report has before every call site is annotated.
   *
   * Asserted by replaying one identical control after a route change: the
   * in-page CTA must take the new route's scope, while the header CTA must NOT
   * — global chrome keeps one id across the site and is separated by page_path,
   * otherwise the "header CTA" figure fragments into thirty-seven rows.
   */
  const beforeReplay = (await readDl()).length
  await page.click('#hero a[href="/gcalls-plus-webphone/"]')
  await page.click('header a[data-gcalls-button]')
  const replay = (await readDl()).slice(beforeReplay).filter((d) => d.event)

  check('in-page CTA is scoped to the route it was clicked on',
    replay.some((e) => e.cta_id === 'lien_he_hero_gcalls_plus_webphone'),
    JSON.stringify(replay.map((e) => e.cta_id)))
  check('the same control on two routes yields two different ids',
    !replay.some((e) => e.cta_id === 'home_hero_gcalls_plus_webphone'),
    JSON.stringify(replay.map((e) => e.cta_id)))
  check('header CTA keeps ONE id across routes',
    replay.some((e) => e.cta_id === 'header_consultation'),
    JSON.stringify(replay.map((e) => e.cta_id)))
  check('every replayed event still carries the route in page_path',
    replay.every((e) => e.page_path === '/lien-he/'),
    JSON.stringify(replay.map((e) => e.page_path)))

  /* --------------------------------------------- GA4 transport (ga4 only) */
  const gtagCalls = await readGtag()
  const gtagEvents = gtagCalls.filter((c) => c[0] === 'event')

  if (mode === 'ga4') {
    check('every action reached gtag exactly once', gtagEvents.length === 16,
      `got ${gtagEvents.length}: ${JSON.stringify(gtagEvents.map((c) => c[1]))}`)
    check('gtag got the 14 non-page_view events',
      gtagEvents.filter((c) => c[1] !== 'page_view').length === 14,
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
