#!/usr/bin/env node
/**
 * READ-ONLY acceptance of Measurement 0.4.1 on production (asserting companion to live-probe.mjs).
 *
 *   node wordpress/tests/measurement/first-hit/post-deploy-041.mjs --base https://gcalls.co --out <file.json>
 *
 * Anonymous GET page loads + one in-app (SPA) link click. Never fills, focuses or submits the lead form.
 * Same allowlist as live-probe.mjs: only the --base host and www.googletagmanager.com/gtag/js pass; every
 * GA4 collect hit is recorded and ABORTED, Google's collection hosts are blackholed as a second layer, and
 * the run fails if any non-allowlisted request completes. Query values are synthetic (probe_*, example.invalid).
 * gtag sends each hit to two hosts; events are counted from one host (analytics.google.com, else the other).
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const PHP = fs.readFileSync(path.join(HERE, '../../../wp-content/plugins/gcalls-measurement/includes/class-gcalls-measurement.php'), 'utf8')
const ALLOWED = new Set([...PHP.slice(PHP.indexOf('CAMPAIGN_PARAMS = array('), PHP.indexOf(');', PHP.indexOf('CAMPAIGN_PARAMS = array('))).matchAll(/'([a-z_]+)'/g)].map((m) => m[1]))
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : '' }
const BASE = arg('--base').replace(/\/+$/, ''); const OUT = arg('--out')
if (!BASE || !OUT || ALLOWED.size < 5) { console.error('--base and --out are required'); process.exit(2) }
const HOST = new URL(BASE).hostname
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const cb = Date.now().toString(36)
const results = []
const check = (id, ok, detail = '') => { results.push({ id, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id}${detail ? ' — ' + detail : ''}`) }

function eventsOf(hits) {
  const hosts = new Set(hits.map((h) => new URL(h.url).hostname))
  const pick = hosts.has('analytics.google.com') ? 'analytics.google.com' : [...hosts][0]
  const out = []
  for (const r of hits) {
    const u = new URL(r.url); if (u.hostname !== pick) continue
    const base = Object.fromEntries(u.searchParams)
    if (base.en) out.push(base)
    for (const line of (r.post ?? '').split('\n').filter((l) => l.trim())) { const e = { ...base, ...Object.fromEntries(new URLSearchParams(line)) }; if (e.en) out.push(e) }
  }
  return out
}
const paramsOk = (url) => { if (!url) return true; const u = new URL(url); return [...u.searchParams.keys()].every((k) => ALLOWED.has(k)) }
const noPii = (s) => !/example\.invalid|%40|@|0912345678|foo=|cb=|probe_secret/.test(s ?? '')
const pathOf = (u) => { try { return new URL(u).pathname } catch { return '' } }

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP *google-analytics.com 0.0.0.0, MAP *analytics.google.com 0.0.0.0, MAP *doubleclick.net 0.0.0.0, MAP *.google.com.vn 0.0.0.0, MAP www.google.com 0.0.0.0'] })
const out = { base: BASE, at: new Date().toISOString(), scenarios: {}, leaked: [] }
async function scenario(name, fn) {
  const ctx = await browser.newContext({ userAgent: UA, viewport: { width: 1280, height: 900 } })
  const hits = []; const docs = []
  await ctx.route('**/*', (r) => {
    const q = r.request(); const u = new URL(q.url())
    if (u.hostname === HOST) return r.continue()
    if (u.hostname === 'www.googletagmanager.com' && u.pathname === '/gtag/js') return r.continue()
    if (/collect|ga-audiences/.test(u.pathname) || /google-analytics|analytics\.google|doubleclick/.test(u.hostname)) hits.push({ url: q.url(), post: q.postData() ?? '' })
    return r.abort()
  })
  ctx.on('requestfinished', (q) => { try { const u = new URL(q.url()); if (u.hostname !== HOST && !(u.hostname === 'www.googletagmanager.com' && u.pathname === '/gtag/js')) out.leaked.push(q.url()) } catch { /* data: */ } })
  const page = await ctx.newPage()
  page.on('request', (q) => { if (q.resourceType() === 'document' && q.frame() === page.mainFrame()) docs.push(q.url()) })
  const extra = (await fn(page)) ?? {}
  await page.waitForTimeout(5000)
  const ev = eventsOf(hits)
  out.scenarios[name] = { docs, ...extra, events: ev.map((e) => ({ en: e.en, dl: e.dl, dr: e.dr ?? '', page_type: e['ep.page_type'] ?? null, form_destination: e['ep.form_destination'] })) }
  await ctx.close()
  return { ev, docs, extra }
}
const RAW = `utm_source=probe_src&utm_medium=probe_med&utm_campaign=probe_cmp&utm_content=probe%40example.invalid&utm_term=0912345678&foo=bar&email=probe%40example.invalid&token=probe_secret&cb=${cb}`
const FORM = `${BASE}/lien-he/?${RAW}`
const EXPECT_DL = `${BASE}/lien-he/?utm_source=probe_src&utm_medium=probe_med&utm_campaign=probe_cmp`

// A — first hit on the form page, external referrer with a query
{
  const { ev, extra } = await scenario('A_form_first_hit_external_referrer', async (p) => {
    await p.goto(FORM, { waitUntil: 'networkidle', referer: 'https://www.bing.com/search?q=gcalls&foo=probe' })
    await p.waitForSelector('[data-lead-form]', { timeout: 15000 }).catch(() => {})
    return await p.evaluate(() => {
      const f = document.querySelector('[data-lead-form]')
      return {
        form: { present: !!f, state: f?.getAttribute('data-lead-state') ?? null, submit: !!f?.querySelector('button[type=submit]'),
          policyLinks: [...(f?.querySelectorAll('a[href]') ?? [])].map((a) => new URL(a.href).pathname).filter((h) => /chinh-sach-bao-mat/.test(h)) },
        headOrder: (() => { const s = [...document.scripts]; const i = s.findIndex((x) => /gtag\('set'/.test(x.textContent) && /gtag\('js'/.test(x.textContent)); const j = s.findIndex((x) => /gtag\/js\?id=/.test(x.src)); return { inline: i, loader: j } })(),
      }
    })
  })
  const pv = ev.filter((e) => e.en === 'page_view')
  check('A.one_page_view', pv.length === 1, `page_views=${pv.length}`)
  const p = pv[0] ?? {}
  check('A.dl_allowlisted_and_filtered', p.dl === EXPECT_DL, `dl=${p.dl}`)
  check('A.dr_external_origin_only', p.dr === 'https://www.bing.com/', `dr=${p.dr}`)
  check('A.page_type_contact', p['ep.page_type'] === 'contact', `page_type=${p['ep.page_type']}`)
  check('A.all_hits_params_allowlisted', ev.every((e) => paramsOk(e.dl) && paramsOk(e.dr || '') && paramsOk(e['ep.form_destination'])), ev.map((e) => e.en).join(','))
  check('A.no_pii_or_raw_values_in_any_hit', ev.every((e) => noPii(JSON.stringify(e))))
  check('A.set_before_loader', extra.headOrder.inline >= 0 && extra.headOrder.inline < extra.headOrder.loader, JSON.stringify(extra.headOrder))
  check('A.form_present_enabled', extra.form.present && extra.form.state !== 'disabled' && extra.form.submit, JSON.stringify({ state: extra.form.state, submit: extra.form.submit }))
  check('A.policy_link', extra.form.policyLinks.includes('/chinh-sach-bao-mat/'), extra.form.policyLinks.join(','))
  check('A.no_lead_or_conversion_event', !ev.some((e) => /generate_lead|lead|conversion|purchase/.test(e.en)), ev.map((e) => e.en).join(','))
}

// B — full document navigation from the raw form URL: same-site referrer filtered
{
  const { ev, docs } = await scenario('B_same_site_referrer', async (p) => {
    await p.goto(FORM, { waitUntil: 'networkidle' }); await p.waitForTimeout(2000)
    await p.evaluate(() => { location.assign('/blog/') }); await p.waitForURL(/\/blog\/$/); await p.waitForLoadState('networkidle')
  })
  const pv = ev.filter((e) => e.en === 'page_view')
  check('B.two_documents_two_page_views', docs.length === 2 && pv.length === 2, `docs=${docs.length} page_views=${pv.length}`)
  const b = pv.find((e) => pathOf(e.dl) === '/blog/') ?? {}
  check('B.blog_page_type', b['ep.page_type'] === 'blog', `page_type=${b['ep.page_type']}`)
  check('B.dr_same_site_filtered', b.dr === EXPECT_DL, `dr=${b.dr}`)
  check('B.no_pii_or_raw_values_in_any_hit', ev.every((e) => noPii(JSON.stringify(e))))
}

// C — SPA (in-app) navigation: one page_view per route, later events follow the route
{
  const { ev, docs, extra } = await scenario('C_spa_navigation', async (p) => {
    await p.goto(`${BASE}/?${RAW}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(2500)
    const clicked = await p.evaluate(() => {
      const a = [...document.querySelectorAll('a[href]')].find((x) => /^\/bang-gia\/?$/.test(new URL(x.href, location.href).pathname) && x.offsetParent !== null)
      if (a) a.click(); return !!a
    })
    await p.waitForURL(/\/bang-gia\/$/, { timeout: 15000 }).catch(() => {})
    await p.waitForTimeout(3000)
    return { clicked, finalPath: new URL(p.url()).pathname }
  })
  const pv = ev.filter((e) => e.en === 'page_view')
  const home = pv.filter((e) => pathOf(e.dl) === '/'); const price = pv.filter((e) => pathOf(e.dl) === '/bang-gia/')
  check('C.spa_navigation_happened', extra.clicked && docs.length === 1 && extra.finalPath === '/bang-gia/', `clicked=${extra.clicked} documents=${docs.length} path=${extra.finalPath}`)
  check('C.one_page_view_per_route', home.length === 1 && price.length === 1 && pv.length === 2, pv.map((e) => `${pathOf(e.dl)}:${e['ep.page_type']}`).join(' '))
  check('C.home_first_hit', home[0]?.['ep.page_type'] === 'home' && home[0]?.dl === `${BASE}/?utm_source=probe_src&utm_medium=probe_med&utm_campaign=probe_cmp`, `dl=${home[0]?.dl}`)
  check('C.route_page_type_pricing', !!price[0]?.['ep.page_type'] && price[0]['ep.page_type'] !== 'home', `page_type=${price[0]?.['ep.page_type']}`)
  const after = ev.filter((e) => e.en !== 'page_view' && pathOf(e.dl) !== '/' && ev.indexOf(e) > ev.indexOf(price[0]))
  check('C.later_events_follow_route', after.every((e) => pathOf(e.dl) === '/bang-gia/'), after.map((e) => `${e.en}@${pathOf(e.dl)}`).join(',') || 'no later events')
  check('C.no_pii_or_raw_values_in_any_hit', ev.every((e) => noPii(JSON.stringify(e))))
}

// D — thank-you route is OFF: 404, no thank_you page_view
{
  const r = await fetch(`${BASE}/cam-on-dang-ky/?cb=${cb}`, { redirect: 'manual', headers: { 'user-agent': UA } })
  check('D.thank_you_404', r.status === 404, `status=${r.status}`)
  const { ev } = await scenario('D_thank_you_off', async (p) => { await p.goto(`${BASE}/cam-on-dang-ky/`, { waitUntil: 'networkidle' }) })
  const pv = ev.filter((e) => e.en === 'page_view')
  check('D.no_thank_you_page_type_while_off', !pv.some((e) => e['ep.page_type'] === 'thank_you'), pv.map((e) => e['ep.page_type']).join(','))
}

await browser.close()
check('Z.nothing_leaked', out.leaked.length === 0, out.leaked.join(' '))
out.results = results
fs.writeFileSync(OUT, JSON.stringify(out, null, 2))
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} PASS`)
process.exit(failed.length ? 1 : 0)
