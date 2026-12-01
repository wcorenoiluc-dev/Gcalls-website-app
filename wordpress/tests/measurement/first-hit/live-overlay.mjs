#!/usr/bin/env node
/**
 * READ-ONLY preview of Measurement 0.4.1 on the REAL production pages, without deploying anything.
 *
 *   node wordpress/tests/measurement/first-hit/live-overlay.mjs --base https://gcalls.co --out <file.json>
 *
 * In the test browser only, each gcalls.co document is fetched as served and its
 * `<!-- Gcalls Measurement … -->` block is replaced by the 0.4.1 block (same template as
 * Gcalls_Measurement::print_head, values taken from the served 0.4.0 block: id, page_location, page_type;
 * page_referrer filtered from the Referer this browser sends, by the PHP rule), and
 * gcalls-measurement.js is answered with this tree's 0.4.1 file. gtag.js comes from Google, live.
 * Same allowlist as live-probe.mjs: every GA4 collect hit is recorded and ABORTED; fails if anything else
 * completes. GET page loads only, no form interaction.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../../../..')
const JS = fs.readFileSync(path.join(ROOT, 'wordpress/wp-content/plugins/gcalls-measurement/assets/js/gcalls-measurement.js'))
const PHP = fs.readFileSync(path.join(ROOT, 'wordpress/wp-content/plugins/gcalls-measurement/includes/class-gcalls-measurement.php'), 'utf8')
const PARAMS = [...PHP.slice(PHP.indexOf('CAMPAIGN_PARAMS = array('), PHP.indexOf(');', PHP.indexOf('CAMPAIGN_PARAMS = array('))).matchAll(/'([a-z_]+)'/g)].map((m) => m[1])
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : '' }
const BASE = arg('--base').replace(/\/+$/, ''); const OUT = arg('--out')
if (!BASE || !OUT) { console.error('--base and --out are required'); process.exit(2) }
const HOST = new URL(BASE).hostname
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const cb = Date.now().toString(36)

const safe = (v) => !!v && v.length <= 100 && !/[\x00-\x1f\x7f]/.test(v) && !/[^\s@]+@[^\s@]+\.[^\s@]+/.test(v) && !/\d{9,}/.test(v.replace(/[\s.()+-]/g, ''))
/** Gcalls_Measurement::clean_referrer(), for the overlay only. */
function cleanReferrer(raw) {
  if (!raw) return ''
  let u; try { u = new URL(raw) } catch { return '' }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return u.host ? `${u.protocol}//${u.host}/` : ''
  if (u.hostname !== HOST) return `${u.origin}/`
  const q = PARAMS.filter((k) => u.searchParams.has(k) && safe(u.searchParams.get(k))).map((k) => `${k}=${encodeURIComponent(u.searchParams.get(k))}`)
  return u.origin + u.pathname + (q.length ? '?' + q.join('&') : '')
}
function overlay(html, referer) {
  const a = html.indexOf('<!-- Gcalls Measurement'); const b = html.indexOf('<!-- /Gcalls Measurement -->')
  if (a < 0 || b < 0) throw new Error('no measurement block in served page')
  const old = html.slice(a, b)
  const id = (old.match(/gtag\/js\?id=(G-[A-Z0-9]+)/) || [])[1]
  const ctx = (old.match(/dataLayer\.push\((\{.*?\})\);/) || [])[1]
  const loc = JSON.parse((old.match(/page_location: (".*?"),/) || [])[1])
  const c = JSON.parse(ctx)
  const block = `<!-- Gcalls Measurement 0.4.1 (ga4) [test-browser overlay] -->
<script>
window.dataLayer = window.dataLayer || [];
window.dataLayer.push(${ctx});
</script>
<script>
window.gtag = window.gtag || function(){window.dataLayer.push(arguments);};
gtag('set', {
  page_location: ${JSON.stringify(loc)},
  page_referrer: ${JSON.stringify(cleanReferrer(referer))},
  send_page_view: false
});
gtag('js', new Date());
gtag('config', ${JSON.stringify(id)}, { send_page_view: false });
gtag('event', 'page_view', {
  page_path: ${JSON.stringify(c.page_path)},
  page_type: ${JSON.stringify(c.page_type)}
});
</script>
<script async src="https://www.googletagmanager.com/gtag/js?id=${id}"></script>
`
  return html.slice(0, a) + block + html.slice(b)
}
function eventsOf(hits) {
  const out = []
  for (const r of hits) {
    const u = new URL(r.url); if (u.hostname !== 'analytics.google.com' && u.hostname !== 'www.google-analytics.com') continue
    const base = Object.fromEntries(u.searchParams)
    if (base.en) out.push(base)
    for (const line of (r.post ?? '').split('\n').filter((l) => l.trim())) { const e = { ...base, ...Object.fromEntries(new URLSearchParams(line)) }; if (e.en) out.push(e) }
  }
  return out.map((e) => ({ en: e.en, dl: e.dl, dr: e.dr ?? '', page_type: e['ep.page_type'] ?? null, form_destination: e['ep.form_destination'] }))
}

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP *google-analytics.com 0.0.0.0, MAP *analytics.google.com 0.0.0.0, MAP *doubleclick.net 0.0.0.0, MAP *.google.com.vn 0.0.0.0, MAP www.google.com 0.0.0.0'] })
const result = { base: BASE, at: new Date().toISOString(), overlay: '0.4.1', scenarios: {}, leaked: [] }
async function scenario(name, fn) {
  const ctx = await browser.newContext({ userAgent: UA, viewport: { width: 1280, height: 900 } })
  const hits = []; const docs = []
  await ctx.route('**/*', async (r) => {
    const q = r.request(); const u = new URL(q.url())
    if (u.hostname === HOST && q.resourceType() === 'document') {
      const res = await r.fetch(); const body = overlay(await res.text(), q.headers().referer ?? '')
      return r.fulfill({ response: res, body })
    }
    if (u.hostname === HOST && /gcalls-measurement\.js$/.test(u.pathname)) return r.fulfill({ status: 200, contentType: 'application/javascript', body: JS })
    if (u.hostname === HOST) return r.continue()
    if (u.hostname === 'www.googletagmanager.com' && u.pathname === '/gtag/js') return r.continue()
    if (/collect|ga-audiences/.test(u.pathname) || /google-analytics|analytics\.google|doubleclick/.test(u.hostname)) hits.push({ url: q.url(), post: q.postData() ?? '' })
    return r.abort()
  })
  ctx.on('requestfinished', (q) => { try { const u = new URL(q.url()); if (u.hostname !== HOST && !(u.hostname === 'www.googletagmanager.com' && u.pathname === '/gtag/js')) result.leaked.push(q.url()) } catch { /* data: */ } })
  const page = await ctx.newPage()
  page.on('request', (q) => { if (q.resourceType() === 'document' && q.frame() === page.mainFrame()) docs.push(q.url()) })
  await fn(page)
  await page.waitForTimeout(5000)
  result.scenarios[name] = { docs, events: eventsOf(hits) }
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
let bad = 0
for (const [n, s] of Object.entries(result.scenarios)) {
  console.log(`\n## ${n}  docs=${s.docs.map((u) => new URL(u).pathname).join(' → ')}`)
  for (const e of s.events) {
    const dirty = [e.dl, e.dr, e.form_destination].filter(Boolean).some((v) => /[?&](foo|cb)=/.test(v) || /bing\.com\/search/.test(v))
    if (dirty) bad++
    console.log(`  ${dirty ? 'DIRTY' : 'clean'} ${e.en.padEnd(12)} page_type=${e.page_type}  dl=${e.dl}  dr=${e.dr}`)
  }
}
const pv = Object.values(result.scenarios).flatMap((s) => s.events.filter((e) => e.en === 'page_view'))
console.log(`\npage_views=${pv.length} (expected 5: one per document) without page_type=${pv.filter((e) => !e.page_type).length} dirty=${bad} leaked=${result.leaked.length}`)
process.exit(bad || result.leaked.length || pv.length !== 5 || pv.some((e) => !e.page_type) ? 1 : 0)
