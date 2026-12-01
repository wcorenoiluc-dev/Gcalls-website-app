#!/usr/bin/env node
/**
 * READ-ONLY production probe: what does gtag.js actually put in dl / dr / ep.page_type on the FIRST hit?
 *
 *   node wordpress/tests/measurement/first-hit/live-probe.mjs --base https://gcalls.co --out <file.json>
 *
 * GET page loads only, anonymous context, no form interaction. ALLOWLIST: only the --base host and
 * www.googletagmanager.com/gtag/js are allowed through; every other request (every GA4 collect hit
 * included) is recorded and ABORTED, and --host-resolver-rules blackholes Google's collection hosts as a
 * second layer. The run fails if any non-allowlisted request completes. Nothing reaches the GA4 property.
 */
import fs from 'node:fs'
import { chromium } from 'playwright-core'

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d }
const BASE = (arg('--base', '') || '').replace(/\/+$/, ''); const OUT = arg('--out', '')
if (!BASE || !OUT) { console.error('--base and --out are required'); process.exit(2) }
const HOST = new URL(BASE).hostname
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const cb = Date.now().toString(36)

function eventsOf(hits) {
  const out = []
  for (const r of hits) {
    const base = {}
    for (const [k, v] of new URL(r.url).searchParams) base[k] = v
    if (base.en) out.push({ ...base })
    for (const line of (r.post ?? '').split('\n')) {
      if (!line.trim()) continue
      const e = { ...base }
      for (const [k, v] of new URLSearchParams(line)) e[k] = v
      if (e.en) out.push(e)
    }
  }
  const uniq = [...new Map(out.map((e) => [`${e.tid}|${e._p}|${e._s}|${e.en}|${e.dl}`, e])).values()]
  return uniq.map((e) => ({ en: e.en, tid: e.tid, dl: e.dl, dr: e.dr ?? '', page_type: e['ep.page_type'] ?? null, _s: e._s }))
}

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP *google-analytics.com 0.0.0.0, MAP *analytics.google.com 0.0.0.0, MAP *doubleclick.net 0.0.0.0, MAP *.google.com.vn 0.0.0.0, MAP www.google.com 0.0.0.0'] })
const result = { base: BASE, at: new Date().toISOString(), scenarios: {}, leaked: [] }
async function scenario(name, fn) {
  const ctx = await browser.newContext({ userAgent: UA, viewport: { width: 1280, height: 900 } })
  const hits = []; const docs = []
  await ctx.route('**/*', (r) => {
    const u = new URL(r.request().url())
    if (u.hostname === HOST) return r.continue()
    if (u.hostname === 'www.googletagmanager.com' && u.pathname === '/gtag/js') return r.continue()
    if (/collect|ga-audiences/.test(u.pathname) || /google-analytics|analytics\.google|doubleclick/.test(u.hostname)) hits.push({ url: r.request().url(), post: r.request().postData() ?? '' })
    return r.abort()
  })
  ctx.on('requestfinished', (q) => { try { const u = new URL(q.url()); if (u.hostname !== HOST && !(u.hostname === 'www.googletagmanager.com' && u.pathname === '/gtag/js')) result.leaked.push(q.url()) } catch { /* data: */ } })
  const page = await ctx.newPage()
  page.on('request', (q) => { if (q.resourceType() === 'document' && q.frame() === page.mainFrame()) docs.push(q.url()) })
  await fn(page)
  await page.waitForTimeout(4000)
  const head = await page.evaluate(() => { const s = [...document.scripts].map((x) => x.textContent).find((t) => t.includes("gtag('config'")); return s ? s.trim().slice(0, 600) : null })
  result.scenarios[name] = { docs, events: eventsOf(hits), configScript: head, documentReferrer: await page.evaluate(() => document.referrer) }
  await ctx.close()
}
const FORM = `${BASE}/lien-he/?utm_source=probe_src&utm_medium=probe_med&foo=bar&cb=${cb}`
await scenario('L1_direct_form_raw_query', (p) => p.goto(FORM, { waitUntil: 'networkidle' }))
await scenario('L2_external_referrer_with_query', (p) => p.goto(FORM, { waitUntil: 'networkidle', referer: 'https://www.bing.com/search?q=gcalls&foo=probe' }))
await scenario('L3_full_doc_nav_from_raw_form', async (p) => {
  await p.goto(FORM, { waitUntil: 'networkidle' }); await p.waitForTimeout(2500)
  await p.evaluate(() => { location.assign('/blog/') }); await p.waitForURL(/\/blog\/$/); await p.waitForLoadState('networkidle')
})
await scenario('L4_home', (p) => p.goto(`${BASE}/?cb=${cb}`, { waitUntil: 'networkidle' }))
await browser.close()
fs.writeFileSync(OUT, JSON.stringify(result, null, 2))
for (const [n, s] of Object.entries(result.scenarios)) {
  console.log(`\n## ${n}  docs=${s.docs.map((u) => new URL(u).pathname).join(' → ')}  document.referrer=${s.documentReferrer}`)
  for (const e of s.events) console.log(`  ${e.en.padEnd(16)} page_type=${e.page_type}  dl=${e.dl}  dr=${e.dr}`)
}
console.log(`\nleaked (non-allowlisted requests that completed): ${result.leaked.length}`)
process.exit(result.leaked.length ? 1 : 0)
