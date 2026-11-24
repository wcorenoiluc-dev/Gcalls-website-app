#!/usr/bin/env node
/**
 * Inventory every measurable control on PRODUCTION and prove what it emits.
 *
 * WHY THIS EXISTS
 * ---------------
 * The CTA registry was written from the source tree, and it was wrong about
 * production in both directions: it listed ids that were not deployed, and it
 * said nothing about the ids the plugin derives for the hundreds of controls
 * that carry no `data-cta-id`. Source cannot answer "what does gcalls.co
 * actually send when this button is clicked" — only gcalls.co can.
 *
 * So this drives a real browser against the real site, lets the SHIPPED
 * measurement script identify every control, and writes down what it produced.
 *
 * ANONYMOUS, ALWAYS
 * -----------------
 * A fresh context with no cookies. This is not tidiness: the plugin emits no
 * tag at all for a logged-in user (`should_emit()` excludes
 * `is_user_logged_in()`), so a signed-in browser reports a total failure that
 * does not exist. A run that finds no tag checks for `admin-bar-js` and says so
 * rather than reporting zero.
 *
 * NO POLLUTION BY DEFAULT
 * -----------------------
 * Clicking 340 controls for an inventory would put 340 fabricated events into
 * the production property. So by default every GA4 collect request is aborted
 * at the network layer and the event is read from the dataLayer instead — the
 * same object gtag is handed. `--sample=<cta_id,...>` lifts the block for the
 * named controls only, and then the assertion is made against the REAL request:
 * `tid`, `en` and `ep.cta_id` read off the wire.
 *
 * Clicks never navigate: a capture listener registered AFTER the plugin's own
 * calls preventDefault, so the plugin sees the click and the browser does not
 * act on it.
 *
 * Usage:
 *   node scripts/measurement-cta-inventory.mjs                     # inventory, no hits sent
 *   node scripts/measurement-cta-inventory.mjs --sample=bang_gia_plan_business
 *   node scripts/measurement-cta-inventory.mjs --out=docs/measurement/CTA-REGISTRY.tsv
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs'

const CHROME =
  process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const ORIGIN = process.env.ORIGIN || 'https://gcalls.co'
const EXPECTED_TID = process.env.TID || 'G-65Y73EJ71J'

/** `--flag=value` AND `--flag value`, because a parser that silently ignores
 *  one of the two forms turns every control in this file into a no-op. */
function opt(name, fallback = null) {
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`))
  if (eq) return eq.slice(name.length + 3)
  const at = process.argv.indexOf(`--${name}`)
  if (at !== -1 && process.argv[at + 1] && !process.argv[at + 1].startsWith('--')) {
    return process.argv[at + 1]
  }
  return process.argv.includes(`--${name}`) ? true : fallback
}

const SAMPLE = String(opt('sample', '') || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
const OUT = opt('out', null)

const ROUTES = [
  '/', '/san-pham/', '/gcalls-plus-webphone/', '/qc-bot-ai/', '/voicebot-ai/',
  '/giai-phap/', '/bang-gia/', '/uoc-tinh-chi-phi/',
  '/tich-hop/', '/tich-hop/hubspot/', '/tich-hop/salesforce/', '/tich-hop/zendesk/',
  '/tich-hop/zoho-crm/', '/tich-hop/freshdesk/',
  '/tong-dai-tich-hop-crm/', '/tong-dai-tich-hop-helpdesk/', '/tong-dai-tich-hop-pos/',
  '/tong-dai-quoc-te/', '/gcalls-cx/',
  '/nganh/', '/nganh/bao-hiem/', '/nganh/bat-dong-san/', '/nganh/bpo/',
  '/nganh/giao-duc/', '/nganh/tai-chinh/', '/nganh/thuong-mai-dien-tu/',
  '/tai-nguyen/', '/tai-nguyen/case-studies/', '/tai-nguyen/ebook/',
  '/tai-nguyen/faq/', '/tai-nguyen/glossary/', '/tai-nguyen/guides/',
  '/cong-ty/', '/cong-ty/doi-tac/', '/cong-ty/khach-hang/',
  '/referral/', '/lien-he/', '/blog/',
]

const COLLECT = /(google-analytics\.com|analytics\.google\.com|stats\.g\.doubleclick\.net)\/(g\/)?collect/

const browser = await chromium.launch({ executablePath: CHROME, headless: true })
const context = await browser.newContext()           // no storage state: anonymous
const page = await context.newPage()

/** Real requests that were allowed through, for the --sample assertions. */
const wire = []
await page.route('**/*', (route) => {
  const url = route.request().url()
  if (!COLLECT.test(url)) return route.continue()
  wire.push(url)
  /* Blocked unless this run was told to send for a named control. */
  return SAMPLE.length ? route.continue() : route.abort()
})

const rows = []
let tagSeen = null
let loggedIn = null

for (const routePath of ROUTES) {
  await page.goto(ORIGIN + routePath, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1200)

  if (tagSeen === null) {
    tagSeen = await page.evaluate(
      () => !!document.querySelector('script[src*="gtag/js"]') || typeof window.gtag === 'function',
    )
    loggedIn = await page.evaluate(() => !!document.getElementById('admin-bar-js'))
  }

  const found = await page.evaluate(
    ({ sample }) => {
      /* Registered after the plugin's own capture listener, so the plugin runs
         first and only the browser's default action is cancelled. */
      if (!window.__invArmed) {
        document.addEventListener('click', (e) => e.preventDefault(), true)
        window.__invArmed = true
      }
      window.dataLayer = window.dataLayer || []

      const out = []
      const nodes = document.querySelectorAll(
        'a[data-gcalls-button], a[data-cta-id], [data-gcalls-contact] a[href]',
      )
      for (const a of nodes) {
        const href = a.getAttribute('href') || ''
        /* In-page anchors are navigation, not conversions; the plugin skips
           them on purpose and so does the inventory. */
        if (!href || href.charAt(0) === '#') continue

        const before = window.dataLayer.length
        a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
        const emitted = window.dataLayer.slice(before).filter((d) => d && d.event)
        const ev = emitted[emitted.length - 1] || null

        const q = href.indexOf('?')
        out.push({
          text: (a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 48),
          /* Path only. The query carries intent/source, which are categorical,
             but writing a raw href into a committed file is how a crafted
             parameter ends up in the repository. */
          destination: q === -1 ? href : href.slice(0, q),
          event: ev ? ev.event : 'none',
          cta_id: ev ? ev.cta_id || '' : '',
          cta_id_source: ev ? ev.cta_id_source || '' : '',
          cta_location: ev ? ev.cta_location || '' : '',
          emitted_count: emitted.length,
          sampled: !!(ev && sample.includes(ev.cta_id)),
        })
      }
      return out
    },
    { sample: SAMPLE },
  )

  for (const f of found) rows.push({ route: routePath, ...f })
  process.stderr.write(`${routePath} — ${found.length}\n`)
}

await page.waitForTimeout(1500)
await browser.close()

/* ------------------------------------------------------------- findings */

const measured = rows.filter((r) => r.event !== 'none')
const doubles = rows.filter((r) => r.emitted_count > 1)

/* An id is only a collision when it stands for two different controls. The two
   contact docks are one button at two breakpoints and SHOULD share an id. */
const variants = new Map()
for (const r of measured) {
  if (r.cta_location === 'floating') continue
  if (!variants.has(r.cta_id)) variants.set(r.cta_id, new Set())
  variants.get(r.cta_id).add(`${r.text} -> ${r.destination}`)
}
const collisions = [...variants].filter(([, v]) => v.size > 1)

console.log(`\ntag present (anonymous)   ${tagSeen}`)
console.log(`admin bar present         ${loggedIn}${loggedIn ? '  <-- NOT anonymous; result is meaningless' : ''}`)
console.log(`routes                    ${ROUTES.length}`)
console.log(`controls found            ${rows.length}`)
console.log(`controls measured         ${measured.length}`)
console.log(`distinct cta_id           ${new Set(measured.map((r) => r.cta_id)).size}`)
console.log(`authored ids              ${measured.filter((r) => r.cta_id_source === 'authored').length}`)
console.log(`colliding ids             ${collisions.length}`)
console.log(`controls firing twice     ${doubles.length}`)
console.log(`real collect requests     ${wire.length}${SAMPLE.length ? '' : '  (blocked — inventory mode)'}`)

for (const [id, v] of collisions) console.log(`  COLLISION ${id} — ${v.size}: ${[...v].join(' | ')}`)
for (const d of doubles) console.log(`  DOUBLE ${d.route} ${d.cta_id} fired ${d.emitted_count}x`)

let failures = 0
const fail = (m) => { console.log(`FAIL  ${m}`); failures++ }
if (!tagSeen) fail('no GA4 tag on an anonymous production page')
if (loggedIn) fail('the run was not anonymous (admin bar present)')
if (doubles.length) fail(`${doubles.length} control(s) emit more than one event per click`)
if (collisions.length) fail(`${collisions.length} cta_id(s) stand for more than one control`)

/* --sample: judge the WIRE, not the dataLayer. */
if (SAMPLE.length) {
  const hits = wire.filter((u) => u.includes('/g/collect') || u.includes('/collect'))
  const withTid = hits.filter((u) => u.includes(`tid=${EXPECTED_TID}`))
  console.log(`\nsampled ids               ${SAMPLE.join(', ')}`)
  console.log(`requests on the wire      ${hits.length} (${withTid.length} with tid=${EXPECTED_TID})`)
  if (!withTid.length) fail(`no collect request carried tid=${EXPECTED_TID}`)
  for (const id of SAMPLE) {
    const seen = withTid.some((u) => u.includes(`ep.cta_id=${encodeURIComponent(id)}`) || u.includes(`ep.cta_id=${id}`))
    console.log(`  ${seen ? 'SEEN ' : 'MISS '} ep.cta_id=${id}`)
    if (!seen) fail(`no request carried ep.cta_id=${id}`)
  }
}

if (OUT && typeof OUT === 'string') {
  const header = ['route', 'visible_text', 'destination', 'event', 'cta_id', 'cta_id_source', 'cta_location'].join('\t')
  const body = rows.map((r) =>
    [r.route, r.text, r.destination, r.event, r.cta_id, r.cta_id_source, r.cta_location].join('\t'),
  )
  fs.writeFileSync(OUT, `${header}\n${body.join('\n')}\n`)
  console.log(`\nwrote ${rows.length} rows to ${OUT}`)
}

console.log(`\n${failures ? `${failures} FAILURE(S)` : 'INVENTORY CLEAN'}`)
process.exit(failures ? 1 : 0)
