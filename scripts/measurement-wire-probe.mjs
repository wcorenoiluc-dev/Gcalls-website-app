#!/usr/bin/env node
/**
 * Prove ONE control's event on the wire, against production.
 *
 * WHY THIS IS SEPARATE FROM THE INVENTORY
 * ---------------------------------------
 * The inventory aborts every GA4 request so that clicking 351 controls does not
 * put 351 fabricated events into the property. That abort is also why the
 * inventory cannot judge the wire: gtag's first request is the one that
 * initialises its transport, and killing it leaves the client unable to send
 * anything afterwards — a sampling pass bolted onto it produced two requests
 * for forty clicks and none carried the event.
 *
 * So this probe blocks nothing. It loads one route exactly as a visitor does,
 * clicks exactly one control, and reads what left the browser. The cost is
 * honest and small: one page_view and one event per invocation, which is what
 * verifying on production means.
 *
 * It reads the POST BODY as well as the URL. GA4 puts the first event in the
 * query string and batched ones in the body, so a probe that only parsed the
 * URL would report a miss on an event that was sent perfectly.
 *
 * Usage:
 *   node scripts/measurement-wire-probe.mjs --route=/bang-gia/ --cta=bang_gia_plan_business
 */
import { chromium } from 'playwright-core'

const CHROME =
  process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const ORIGIN = process.env.ORIGIN || 'https://gcalls.co'
const TID = process.env.TID || 'G-65Y73EJ71J'

function opt(name, fallback = null) {
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`))
  if (eq) return eq.slice(name.length + 3)
  const at = process.argv.indexOf(`--${name}`)
  if (at !== -1 && process.argv[at + 1] && !process.argv[at + 1].startsWith('--')) {
    return process.argv[at + 1]
  }
  return fallback
}

const ROUTE = opt('route', '/')
/* --debug marks the hits so they appear in GA4 DebugView with their parameters.
   It changes nothing else: debug_mode is a flag on the hit, not a different
   code path, so what DebugView shows is what a visitor's click would send. */
const DEBUG = process.argv.includes('--debug')
const CTA = opt('cta')
if (!CTA) {
  console.error('--cta=<cta_id> is required')
  process.exit(2)
}

const COLLECT = /(google-analytics\.com|analytics\.google\.com|stats\.g\.doubleclick\.net)\/(g\/)?collect/

const browser = await chromium.launch({ executablePath: CHROME, headless: true })
/*
 * Anonymous, and NOT identifiable as headless.
 *
 * GA4 answers 204 to everything, then silently drops hits from known bots and
 * spiders — a filter that cannot be turned off and that matches on the User
 * Agent. Headless Chrome announces itself as `HeadlessChrome`, so a probe left
 * on the default UA gets a perfect-looking 204 for every hit and never appears
 * in a single report. That is the one failure mode a wire check cannot see, so
 * the UA is overridden to a normal desktop Chrome.
 */
const context = await browser.newContext({
  userAgent:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36',
})
const page = await context.newPage()

/** Everything GA4 sent: URL plus body, because a batched event is in the body. */
const sent = []
const statuses = []
page.on('response', (res) => {
  if (COLLECT.test(res.url())) statuses.push(res.status())
})
page.on('request', (req) => {
  const url = req.url()
  if (!COLLECT.test(url)) return
  let body = ''
  try {
    body = req.postData() || ''
  } catch (e) {
    body = ''
  }
  sent.push({ url, body, text: `${url}\n${body}` })
})

await page.goto(ORIGIN + ROUTE, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2500)

const tagged = await page.evaluate(() => typeof window.gtag === 'function')
const adminBar = await page.evaluate(() => !!document.getElementById('admin-bar-js'))

/* Find the control by letting the shipped script identify it, with the click
   neutralised; then click that one control for real. */
if (DEBUG) {
  /* `gtag('set', …)` after the config call does not reach an already
     configured stream, so the stream is reconfigured with debug_mode on.
     send_page_view:false keeps this from adding a second page_view. */
  await page.evaluate((tid) => {
    window.gtag('config', tid, { debug_mode: true, send_page_view: false })
  }, TID)
  await page.waitForTimeout(300)
}

const hit = await page.evaluate((target) => {
  document.addEventListener('click', (e) => e.preventDefault(), true)
  window.dataLayer = window.dataLayer || []
  const nodes = [...document.querySelectorAll(
    'a[data-gcalls-button], a[data-cta-id], [data-gcalls-contact] a[href]',
  )].filter((a) => {
    const h = a.getAttribute('href') || ''
    return h && h.charAt(0) !== '#'
  })
  for (let i = 0; i < nodes.length; i++) {
    const before = window.dataLayer.length
    nodes[i].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    const ev = window.dataLayer.slice(before).filter((d) => d && d.event).pop()
    if (ev && ev.cta_id === target) {
      return { found: true, index: i, event: ev.event, text: (nodes[i].textContent || '').trim().slice(0, 40) }
    }
  }
  return { found: false }
}, CTA)

/* gtag does not send on the click; it queues and flushes. Three seconds was
   marginal and lost the event — the request arrived after the browser closed,
   which reads exactly like "nothing was sent". */
await page.waitForTimeout(9000)
await browser.close()

const all = sent.map((s) => s.text).join('\n---\n')
const withTid = sent.filter((s) => s.text.includes(`tid=${TID}`))
const encoded = encodeURIComponent(CTA)
const carried = withTid.filter(
  (s) => s.text.includes(`ep.cta_id=${CTA}`) || s.text.includes(`ep.cta_id=${encoded}`),
)
const pageViews = withTid.filter((s) => /[?&]en=page_view|\ben=page_view/.test(s.text))
const ctaClicks = withTid.filter((s) => /en=cta_click|en=phone_click|en=messenger_click/.test(s.text))

console.log(`route                 ${ROUTE}`)
console.log(`anonymous             ${!adminBar}`)
console.log(`gtag initialised      ${tagged}`)
console.log(`control found         ${hit.found}${hit.found ? `  (#${hit.index} "${hit.text}" -> ${hit.event})` : ''}`)
console.log(`collect requests      ${sent.length} (${withTid.length} with tid=${TID})`)
console.log(`  response codes      ${statuses.join(', ') || '(none seen)'}`)
if (DEBUG) {
  const dbg = sent.filter((x) => /_dbg=1|ep\.debug_mode|_dbg%3D1/.test(x.text)).length
  console.log(`  debug-flagged hits  ${dbg}`)
}
console.log(`  en=page_view        ${pageViews.length}`)
console.log(`  en=*_click          ${ctaClicks.length}`)
console.log(`  ep.cta_id=${CTA}  ${carried.length}`)
for (const s2 of withTid) {
  const en = (decodeURIComponent(s2.text).match(/[?&]en=([a-z_]+)/g) || []).join(' ')
  const id = (decodeURIComponent(s2.text).match(/ep\.cta_id=([a-z0-9_]+)/) || [])[1] || '-'
  console.log(`    wire: ${en || '(no en)'}  cta_id=${id}`)
}

let failures = 0
const fail = (m) => { console.log(`FAIL  ${m}`); failures++ }
if (adminBar) fail('not an anonymous session')
if (!tagged) fail('gtag never initialised on an anonymous page')
if (!hit.found) fail(`no control on ${ROUTE} produced cta_id=${CTA}`)
if (!withTid.length) fail(`no collect request carried tid=${TID}`)
if (!pageViews.length) fail('no page_view on the wire')
if (!carried.length) fail(`no request carried ep.cta_id=${CTA}`)
/* A 2xx is GA4 accepting the hit. Anything else means the event left the
   browser and was thrown away, which looks identical in a network panel. */
if (statuses.length && !statuses.every((c) => c >= 200 && c < 300)) {
  fail(`GA4 rejected a hit: ${statuses.join(', ')}`)
}

/* The PII rule, judged on what actually left the browser. */
for (const [re, label] of [
  [/[\w.+-]+@[\w-]+\.[\w.]+/, 'email address'],
  [/\b(?:0|%2B84|\+84)\d{8,10}\b/, 'phone number'],
]) {
  const m = decodeURIComponent(all).match(re)
  /* gcalls.co itself is not an email address; only flag a real local@domain. */
  if (m && !/^https?/.test(m[0])) fail(`${label} on the wire: ${m[0]}`)
}

console.log(`\n${failures ? `${failures} FAILURE(S)` : 'WIRE VERIFIED'}`)
process.exit(failures ? 1 : 0)
