#!/usr/bin/env node
/**
 * GA4 first hit + thank-you page_view, measured on the FINAL network payload (Measurement 0.4.1).
 *
 *   node wordpress/tests/measurement/first-hit/run.mjs --scratch <new dir> --evidence <dir> \
 *     --crm-zip <zip> --shell-zip <zip> --measurement <plugin dir or zip> \
 *     --gtag-js <saved gtag.js> --ga4-id <G-…> [--break no-clean-url]
 *
 * Throwaway Playground on 127.0.0.1 (WordPress 7.1.5 / PHP 8.3), CRM + Shell from their release ZIPs,
 * Measurement from --measurement (the 0.4.0 live ZIP for the BEFORE run, the 0.4.1 tree/ZIP for AFTER),
 * fake visitors only. gtag/js is FULFILLED from --gtag-js: pass the property's own library
 * (www.googletagmanager.com/gtag/js?id=G-65Y73EJ71J, saved) so its server-side tag configuration builds
 * the hits exactly as on gcalls.co. Every other non-loopback request — every GA4 collect hit included —
 * is recorded and ABORTED; --host-resolver-rules blackholes Google's collection hosts as a second layer;
 * the run fails if any non-allowlisted request completes. Nothing reaches the GA4 property.
 *
 * --break no-clean-url  neuters history.replaceState in the page (the Shell's submit-time URL cleanup), to
 *                       prove the thank-you page_referrer is filtered without it. Expected to PASS on 0.4.1.
 */
import { spawn, execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../../../..')
const ACC = path.join(ROOT, 'wordpress/tests/crm/acceptance-storage-only')

const KNOWN = new Set(['--scratch', '--evidence', '--crm-zip', '--shell-zip', '--measurement', '--gtag-js', '--ga4-id', '--break'])
const opts = {}
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i]; const eq = a.indexOf('=')
  const k = eq > 0 ? a.slice(0, eq) : a
  if (!KNOWN.has(k)) { console.error(`unknown argument: ${a}`); process.exit(2) }
  const v = eq > 0 ? a.slice(eq + 1) : process.argv[++i]
  if (v === undefined || v === '') { console.error(`missing value for ${k}`); process.exit(2) }
  opts[k.slice(2)] = v
}
for (const k of ['scratch', 'evidence', 'crm-zip', 'shell-zip', 'measurement', 'gtag-js', 'ga4-id']) if (!opts[k]) { console.error(`--${k} is required`); process.exit(2) }
const BREAK = opts.break ?? ''
if (BREAK && BREAK !== 'no-clean-url') { console.error(`unknown --break mode: ${BREAK}`); process.exit(2) }
if (!/^G-[A-Z0-9]+$/.test(opts['ga4-id'])) { console.error('--ga4-id must look like G-XXXX'); process.exit(2) }
const S = path.resolve(opts.scratch); const EV = path.resolve(opts.evidence)
if (fs.existsSync(path.join(S, 'site'))) { console.error('need a fresh --scratch'); process.exit(2) }
const SHOTS = path.join(EV, 'screenshots'); fs.mkdirSync(SHOTS, { recursive: true })
const CLI = path.join(ROOT, 'node_modules/@wp-playground/cli/cli.js')
const sh = (c, a, o = {}) => execFileSync(c, a, { encoding: 'utf8', ...o })
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const results = []
const check = (id, ok, detail = '') => { results.push({ id, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id}${detail ? ' — ' + detail : ''}`) }

/* Fake data only. NEEDLES = everything personal the run types or puts in a URL. */
const person = (n) => ({ name: `Khách Đo Lường ${n}`, email: `acc.ga4hit${n}@example.invalid`, phone: `0912 000 4${n}${n}`, msg: `Nhu cau do luong ACCGA4${n}` })
const URL_EMAIL = 'acc.urlpii@example.invalid'; const URL_PHONE = '0912345678'
const NEEDLES = ['Đo Lường', 'acc.ga4hit', '9120004', '0912 000 4', 'ACCGA4', 'acc.urlpii', URL_PHONE, 'foo=bar', 'secret_token', encodeURIComponent('Đo'), encodeURIComponent('acc.ga4hit'), encodeURIComponent(URL_EMAIL)]
const piiIn = (t) => NEEDLES.filter((n) => String(t).includes(n))
const LANDING = `/lien-he/?utm_source=chatgpt.com&utm_medium=ai&utm_content=${encodeURIComponent(URL_EMAIL)}&utm_term=${URL_PHONE}&foo=bar&email=${encodeURIComponent(URL_EMAIL)}&token=secret_token`
const LANDING_CLEAN = '/lien-he/?utm_source=chatgpt.com&utm_medium=ai'
const EXT_REFERRER = 'https://www.bing.com/search?q=gcalls&foo=bar'
const EXT_REFERRER_CLEAN = 'https://www.bing.com/'
const THANKS = '/cam-on-dang-ky/'

/* ------------------------------------------------------------ site (scratch copies only) */
const SITE = path.join(S, 'site'); const PL = path.join(SITE, 'plugins'); const MU = path.join(SITE, 'mu'); const SEED = path.join(SITE, 'seed')
for (const d of [PL, MU, SEED]) fs.mkdirSync(d, { recursive: true })
const zips = { crm: path.resolve(opts['crm-zip']), shell: path.resolve(opts['shell-zip']) }
for (const z of Object.values(zips)) sh('unzip', ['-qo', z, '-d', PL])
const MSRC = path.resolve(opts.measurement)
if (MSRC.endsWith('.zip')) sh('unzip', ['-qo', MSRC, '-d', PL])
else fs.cpSync(MSRC, path.join(PL, 'gcalls-measurement'), { recursive: true })
const ver = (f) => (fs.readFileSync(f, 'utf8').match(/Version:\s+(\S+)/) || [])[1]
const crmVer = ver(path.join(PL, 'gcalls-crm/gcalls-crm.php')); const shellVer = ver(path.join(PL, 'gcalls-react-shell/gcalls-react-shell.php')); const mVer = ver(path.join(PL, 'gcalls-measurement/gcalls-measurement.php'))
fs.cpSync(path.join(ROOT, 'wordpress/wp-content/plugins/gcalls-core'), path.join(PL, 'gcalls-core'), { recursive: true })
fs.cpSync(path.join(ROOT, 'wordpress/wp-content/themes/gcalls-theme'), path.join(SITE, 'theme'), { recursive: true })
fs.copyFileSync(path.join(ROOT, 'wordpress/wp-content/mu-plugins/gcalls-i18n-guard.php'), path.join(MU, 'gcalls-i18n-guard.php'))
fs.copyFileSync(path.join(ACC, '000-acceptance-guard.php'), path.join(MU, '000-acceptance-guard.php')) // DISABLE_WP_CRON, outbound refused, /state /attr /flag /fail
fs.copyFileSync(path.join(ACC, 'seed.php'), path.join(SEED, 'seed.php'))
fs.writeFileSync(path.join(SEED, 'flags-off.txt'), '\n') // storage-only lock keeps public_form + thankyou effective
// After the shared seed: the GA4 id under test, and /lien-he/ as a real page (as on gcalls.co, where page_type=contact).
fs.writeFileSync(path.join(SEED, 'seed-ga4.php'), `<?php
require '/wordpress/wp-load.php';
update_option( 'gcalls_measurement_ga4_id', ${JSON.stringify(opts['ga4-id'])} );
if ( ! get_page_by_path( 'lien-he' ) ) {
	wp_insert_post( array( 'post_type' => 'page', 'post_status' => 'publish', 'post_name' => 'lien-he', 'post_title' => 'Liên hệ (fixture)' ) );
}
flush_rewrite_rules( true );
file_put_contents( '/seed/seed-ga4.txt', 'ok ' . get_option( 'gcalls_measurement_ga4_id' ) . "\\n" );
`)
// Test-only route: Gcalls_Measurement::clean_referrer() on fixed inputs (never shipped).
fs.writeFileSync(path.join(MU, '002-ga4-referrer-probe.php'), `<?php
add_action( 'rest_api_init', static function () {
	register_rest_route( 'gcalls-acc/v1', '/clean-referrer', array( 'methods' => 'POST', 'permission_callback' => '__return_true', 'callback' => static function ( WP_REST_Request $r ) {
		if ( ! method_exists( 'Gcalls_Measurement', 'clean_referrer' ) ) { return array( 'missing' => true ); }
		$out = array();
		foreach ( (array) $r->get_param( 'in' ) as $u ) { $out[] = Gcalls_Measurement::clean_referrer( (string) $u ); }
		return array( 'out' => $out );
	} ) );
} );
`)
fs.writeFileSync(path.join(SEED, 'blueprint.json'), JSON.stringify({ preferredVersions: { php: '8.3', wp: '7.1.5' }, steps: [{ step: 'runPHP', code: "<?php require '/seed/seed.php';" }, { step: 'runPHP', code: "<?php require '/seed/seed-ga4.php';" }] }))
const GTAG = fs.readFileSync(path.resolve(opts['gtag-js']))

let PORT = 0
for (let p = 9940; p <= 9959; p++) { try { sh('lsof', ['-nP', `-iTCP:${p}`, '-sTCP:LISTEN']) } catch { PORT = p; break } }
const BASE = `http://127.0.0.1:${PORT}`
const m = (a, b) => ['--mount', `${a}:${b}`]
const pgOut = fs.openSync(path.join(EV, 'playground.out'), 'w')
const pg = spawn(process.execPath, [path.join(ACC, 'wrapper.mjs'), CLI, path.join(EV, 'NET-STATS.json'), 'server', '--port', String(PORT), '--php', '8.3', '--wp', '7.1.5',
  ...['gcalls-crm', 'gcalls-react-shell', 'gcalls-core', 'gcalls-measurement'].flatMap((x) => m(path.join(PL, x), `/wordpress/wp-content/plugins/${x}`)),
  ...m(path.join(SITE, 'theme'), '/wordpress/wp-content/themes/gcalls-theme'), ...m(MU, '/wordpress/wp-content/mu-plugins'), ...m(SEED, '/seed'),
  '--blueprint', path.join(SEED, 'blueprint.json')], { cwd: S, stdio: ['ignore', pgOut, pgOut] })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let stopped = false
const stop = async () => { if (stopped) return; stopped = true; pg.kill('SIGTERM'); for (let i = 0; i < 15 && pg.exitCode === null; i++) await sleep(1000); if (pg.exitCode === null) pg.kill('SIGKILL') }
const cap = setTimeout(() => { console.error('hard cap'); stop().then(() => process.exit(4)) }, 20 * 60 * 1000)
async function http(method, p, { body } = {}) {
  const res = await fetch(BASE + p, { method, redirect: 'manual', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
  const text = await res.text(); let json = null; try { json = JSON.parse(text) } catch { /* html */ }
  return { status: res.status, text, json }
}
const state = async () => (await http('GET', '/wp-json/gcalls-acc/v1/state')).json
const attr = async () => (await http('GET', '/wp-json/gcalls-acc/v1/attr')).json

/* ------------------------------------------------------------ GA4 payload parsing */
/** Every logical event in the captured collect requests, ONE transport host only (gtag sends each hit to two). */
function eventsOf(hits) {
  const byHost = new Map()
  for (const r of hits) {
    const u = new URL(r.url)
    if (!/\/g\/collect$/.test(u.pathname) || /doubleclick/.test(u.hostname)) continue
    const list = byHost.get(u.hostname) ?? []; byHost.set(u.hostname, list)
    const base = Object.fromEntries(u.searchParams)
    const lines = (r.post ?? '').split('\n').filter((l) => l.trim())
    if (base.en) list.push({ ...base, _req: r.seq, _host: u.hostname })
    for (const line of lines) { const e = { ...base, ...Object.fromEntries(new URLSearchParams(line)), _req: r.seq, _host: u.hostname }; if (e.en) list.push(e) }
  }
  const hosts = [...byHost.entries()].sort((a, b) => b[1].length - a[1].length)
  return { events: hosts[0]?.[1] ?? [], hostCounts: Object.fromEntries(hosts.map(([h, l]) => [h, l.length])) }
}
const pathOf = (u) => { try { return new URL(u).pathname } catch { return null } }
const brief = (e) => ({ en: e.en, dl: e.dl, dr: e.dr ?? '', page_type: e['ep.page_type'] ?? null, form_destination: e['ep.form_destination'], ul: e.ul, req: e._req })
const safeDecode = (t) => { try { return decodeURIComponent(t.replace(/\+/g, ' ')) } catch { return t } }
const LEAD_EVENT = /lead|conversion|purchase|sign_up|thank/i

let browser; let seq = 0
const external = []
const evidence = { runs: {} }
try {
  const t0 = Date.now(); let ready = false
  while (Date.now() - t0 < 300000) {
    if (pg.exitCode !== null) break
    try { if ((await fetch(BASE + '/wp-json/')).status === 200 && fs.existsSync(path.join(SEED, 'seed-ga4.txt'))) { ready = true; break } } catch { /* booting */ }
    await sleep(3000)
  }
  check('boot.ready', ready, `${Math.round((Date.now() - t0) / 1000)}s port ${PORT} CRM ${crmVer} (zip ${sha(zips.crm).slice(0, 12)}) Shell ${shellVer} (zip ${sha(zips.shell).slice(0, 12)}) Measurement ${mVer}`)
  if (!ready) throw new Error('boot failed')
  check('ga4.gtag_js_supplied', GTAG.length > 100000, `gtag.js sha256 ${crypto.createHash('sha256').update(GTAG).digest('hex').slice(0, 12)}, ${GTAG.length} bytes, id ${opts['ga4-id']}${GTAG.includes(opts['ga4-id']) ? ' (library built for this id)' : ' (generic library)'}`)

  let st = await state()
  const eff = Object.entries(st.effective_flags).filter(([, v]) => v).map(([k]) => k).sort()
  check('lock.effective_flags_public_form_and_thankyou_only', eff.join(',') === 'public_form,thankyou', eff.join(','))

  {
    const cases = [
      ['', ''],
      ['https://www.bing.com/search?q=gcalls&foo=bar', 'https://www.bing.com/'],
      ['HTTPS://WWW.Google.COM/url?q=acc.urlpii@example.invalid', 'https://www.google.com/'],
      [`${BASE}/lien-he/?utm_source=fb&email=acc.urlpii%40example.invalid&utm_term=0912345678&foo=bar`, `${BASE}/lien-he/?utm_source=fb`],
      [`${BASE}/blog/`, `${BASE}/blog/`],
      ['http://127.0.0.1:1/lien-he/?utm_source=fb', 'http://127.0.0.1:1/'],
      ['android-app://com.google.android.gm/', 'android-app://com.google.android.gm/'],
      ['javascript:alert(1)', ''],
      ['https://user:pw@evil.example/p?x=1', 'https://evil.example/'],
      ['not a url', ''],
    ]
    const r = (await http('POST', '/wp-json/gcalls-acc/v1/clean-referrer', { body: { in: cases.map((c) => c[0]) } })).json ?? {}
    cases.forEach(([inp, want], i) => check(`unit.clean_referrer.${i}`, !r.missing && r.out?.[i] === want, r.missing ? 'clean_referrer() not in this build' : `${JSON.stringify(inp).slice(0, 70)} -> ${JSON.stringify(r.out?.[i])}`))
  }

  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP *google-analytics.com 0.0.0.0, MAP *analytics.google.com 0.0.0.0, MAP *doubleclick.net 0.0.0.0, MAP *.google.com.vn 0.0.0.0, MAP *.google.com 0.0.0.0'] })
  const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

  async function newCtx() {
    const ctx = await browser.newContext({ userAgent: UA, viewport: { width: 1280, height: 900 } })
    const hits = []; const docs = []; const leaked = []
    await ctx.route('**/*', async (r) => {
      const u = new URL(r.request().url())
      if (u.hostname === '127.0.0.1') return r.continue()
      if (u.hostname === 'www.googletagmanager.com' && u.pathname === '/gtag/js') return r.fulfill({ status: 200, contentType: 'application/javascript', body: GTAG })
      const rec = { url: r.request().url(), post: r.request().postData() ?? '', t: Date.now(), seq: ++seq }
      external.push(rec)
      if (/collect|ga-audiences/.test(u.pathname)) hits.push(rec)
      return r.abort()
    })
    ctx.on('requestfinished', (q) => { try { const h = new URL(q.url()).hostname; if (h !== '127.0.0.1' && h !== 'www.googletagmanager.com') leaked.push(q.url()) } catch { /* data: */ } })
    if (BREAK === 'no-clean-url') await ctx.addInitScript(() => { history.replaceState = function () {} })
    const page = await ctx.newPage()
    page.on('request', (q) => { if (q.resourceType() === 'document' && q.frame() === page.mainFrame()) docs.push(q.url()) })
    return { ctx, page, hits, docs, leaked }
  }
  async function fill(p, who) {
    const f = p.locator('form[data-lead-form]')
    await f.locator('input[name=full_name]').fill(who.name)
    await f.locator('input[name=email]').fill(who.email)
    await f.locator('input[name=phone]').fill(who.phone)
    await f.locator('select[name=interest_product]').selectOption('gcalls_plus_webphone')
    await f.locator('textarea[name=message]').fill(who.msg)
    await f.locator('input[name=consent]').check()
    await sleep(3500) // past the form_opened_at minimum
  }
  const submit = (p) => p.locator('form[data-lead-form] button[type=submit]').click()
  function captureLeadPost(page) {
    return new Promise((resolve) => {
      page.route('**/wp-json/gcalls-crm/v1/leads*', async (route) => {
        if (route.request().method() !== 'POST') return route.continue()
        const real = await route.fetch(); const text = await real.text(); let json = null; try { json = JSON.parse(text) } catch { /* */ }
        resolve({ status: real.status(), body: json }); await route.fulfill({ response: real, body: text })
      }, { times: 1 })
    })
  }
  /** Checks shared by every run: no PII anywhere in the captured payloads, no lead/conversion event, nothing left the machine. */
  function hygiene(tag, w, ev) {
    const all = w.hits.map((h) => h.url + '\n' + h.post).join('\n')
    const bad = w.hits.filter((h) => piiIn(h.url + h.post).length || piiIn(safeDecode(h.url + h.post)).length)
    if (bad.length) (evidence.offending ??= {})[tag] = bad.map((h) => ({ url: h.url, post: h.post })) // fake data only
    check(`${tag}.ga4.no_pii_or_raw_param_in_any_hit`, piiIn(all).length === 0 && piiIn(safeDecode(all)).length === 0, piiIn(all).concat(piiIn(safeDecode(all))).join(',') || `clean (${w.hits.length} requests)`)
    const ALLOWED_Q = new Set(['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id', 'utm_source_platform', 'utm_creative_format', 'utm_marketing_tactic', 'gclid', 'gclsrc', 'dclid', 'gbraid', 'wbraid', 'gad_source', 'srsltid', '_gl'])
    const urlParams = ev.flatMap((e) => ['dl', 'dr', 'ep.form_destination', 'ep.link_url'].filter((k) => e[k]).map((k) => ({ en: e.en, k, v: e[k] })))
    const offAllow = urlParams.filter(({ v }) => { try { return [...new URL(v).searchParams.keys()].some((q) => !ALLOWED_Q.has(q)) } catch { return true } })
    check(`${tag}.ga4.every_url_param_allowlisted`, offAllow.length === 0, offAllow.map((x) => `${x.en}.${x.k}=${x.v}`).join(' ; ').slice(0, 400) || `${urlParams.length} URL value(s) (dl/dr/form_destination/link_url) carry allowlisted keys only`)
    const fd = ev.filter((e) => e['ep.form_destination'])
    if (fd.length) check(`${tag}.ga4.form_destination_filtered`, fd.every((e) => pathOf(e['ep.form_destination']) === pathOf(e.dl) && new URL(e['ep.form_destination']).search === new URL(e.dl).search), fd.map((e) => `${e.en}: ${e['ep.form_destination']}`).join(' ; '))
    const lead = ev.filter((e) => LEAD_EVENT.test(e.en))
    check(`${tag}.ga4.no_lead_or_conversion_event`, lead.length === 0, lead.map((e) => e.en).join(',') || 'none')
    check(`${tag}.ga4.nothing_left_machine`, w.leaked.length === 0, w.leaked.join(' ; ').slice(0, 300) || 'all external requests aborted')
  }
  /** The landing page_view: first collect request, clean dl/dr, page_type, exactly one. */
  function landingChecks(tag, ev, { referrer }) {
    const first = ev[0] ?? {}
    check(`${tag}.first_hit_is_page_view`, first.en === 'page_view', `first event: ${first.en}`)
    check(`${tag}.first_hit_dl_filtered`, first.dl === BASE + LANDING_CLEAN, `dl=${first.dl}`)
    check(`${tag}.first_hit_dr_filtered`, (first.dr ?? '') === referrer, `dr=${first.dr ?? ''} (want ${referrer || "''"})`)
    check(`${tag}.first_hit_page_type_contact`, first['ep.page_type'] === 'contact', `page_type=${first['ep.page_type'] ?? '(none)'}`)
    const pvForm = ev.filter((e) => e.en === 'page_view' && pathOf(e.dl) === '/lien-he/')
    check(`${tag}.exactly_one_form_page_view`, pvForm.length === 1, `${pvForm.length}`)
    const dirty = ev.filter((e) => pathOf(e.dl) === '/lien-he/' && e.dl !== BASE + LANDING_CLEAN)
    check(`${tag}.every_form_hit_dl_filtered`, dirty.length === 0, dirty.map((e) => `${e.en}:${e.dl}`).join(' ; ') || `${ev.filter((e) => pathOf(e.dl) === '/lien-he/').length} hit(s) all clean`)
  }
  function thankYouChecks(tag, ev, { dr }) {
    const pv = ev.filter((e) => e.en === 'page_view' && pathOf(e.dl) === THANKS)
    check(`${tag}.thankyou.exactly_one_page_view`, pv.length === 1, `${pv.length}`)
    const e = pv[0] ?? {}
    check(`${tag}.thankyou.page_type_thank_you`, e['ep.page_type'] === 'thank_you', `page_type=${e['ep.page_type'] ?? '(none)'}`)
    check(`${tag}.thankyou.not_home`, pv.every((x) => x['ep.page_type'] !== 'home') && ev.every((x) => !(x.en === 'page_view' && x['ep.page_type'] === 'home')), pv.map((x) => x['ep.page_type']).join(',') || 'none')
    check(`${tag}.thankyou.dl_no_query`, e.dl === BASE + THANKS, `dl=${e.dl}`)
    check(`${tag}.thankyou.dr_filtered`, (e.dr ?? '') === dr, `dr=${e.dr ?? ''} (want ${dr || "''"})`)
  }

  /* ---------------------------------------------- A: landing with valid UTM + raw params + external referrer → 201 → thank-you */
  {
    const w = await newCtx(); const P = person(1)
    await w.page.goto(BASE + LANDING, { waitUntil: 'networkidle', referer: EXT_REFERRER })
    await sleep(2500)
    const before = (await state()).leads
    const landingSeq = seq
    await fill(w.page, P)
    const resp = captureLeadPost(w.page)
    const thanks = w.page.waitForURL(BASE + THANKS, { timeout: 30000 })
    await submit(w.page)
    const r = await resp
    await thanks
    await sleep(5000)
    const { events: ev, hostCounts } = eventsOf(w.hits)
    evidence.runs.A = { hostCounts, events: ev.map(brief), docs: w.docs }
    st = await state(); const row = (await attr()).at(-1)
    check('A.http_201_not_replay', r.status === 201 && r.body?.ok === true && r.body?.replay === false, `HTTP ${r.status} replay=${r.body?.replay}`)
    check('A.one_lead_count_1', st.leads === before + 1 && Number(row.submission_count) === 1, `leads ${before}->${st.leads} count=${row.submission_count}`)
    check('A.thankyou_document_loaded_once', w.docs.filter((u) => pathOf(u) === THANKS).length === 1 && w.docs.length === 2, JSON.stringify(w.docs.map(pathOf)))
    landingChecks('A', ev, { referrer: EXT_REFERRER_CLEAN })
    const pvAfterSubmit = ev.filter((e) => e.en === 'page_view' && pathOf(e.dl) === '/lien-he/' && e._req > landingSeq)
    check('A.no_form_page_view_at_submit', pvAfterSubmit.length === 0, `${pvAfterSubmit.length} (a page_view of the form page sent after the visitor started filling)`)
    thankYouChecks('A', ev, { dr: BASE + LANDING_CLEAN })
    // CRM receives and stores the filtered source exactly as before (Shell/CRM untouched; recorded for the before/after diff).
    const stored = { lead_source: row.lead_source, utm_source: row.utm_source, utm_medium: row.utm_medium, utm_content: row.utm_content, utm_term: row.utm_term, first_utm: row.first_utm, first_landing_page: row.first_landing_page, first_referrer: row.first_referrer, referrer_url: row.referrer_url, form_page_url: row.form_page_url }
    evidence.runs.A.storedSource = stored
    check('A.crm.source_ai_assistant_utm_kept', row.lead_source === 'AI Assistant' && row.utm_source === 'chatgpt.com' && row.utm_medium === 'ai', `${row.lead_source} utm_source=${row.utm_source} utm_medium=${row.utm_medium}`)
    check('A.crm.no_pii_or_raw_param_stored_in_source', piiIn(JSON.stringify(stored)).length === 0, piiIn(JSON.stringify(stored)).join(',') || 'clean')
    hygiene('A', w, ev)
    await w.page.screenshot({ path: path.join(SHOTS, 'A.thankyou.png') })
    await w.ctx.close()
  }

  /* ---------------------------------------------- B: first POST committed, browser sees a network error, retry with the same UUID → 200 replay:true */
  {
    const w = await newCtx(); const P = person(2)
    await w.page.goto(BASE + LANDING, { waitUntil: 'networkidle' })
    await sleep(1500)
    const before = (await state()).leads
    await fill(w.page, P)
    let first = null
    await w.page.route('**/wp-json/gcalls-crm/v1/leads*', async (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      const real = await route.fetch(); first = { status: real.status(), body: await real.json().catch(() => null), uuid: (route.request().postDataJSON() ?? {}).submission_uuid }
      await route.abort('failed')
    }, { times: 1 })
    await submit(w.page)
    await w.page.locator('form[data-lead-form][data-lead-state=network]').waitFor({ timeout: 30000 }).catch(() => {})
    const afterFirst = (await state()).leads; const rowFirst = (await attr()).at(-1)
    let retryUuid = null
    const resp = new Promise((resolve) => {
      w.page.route('**/wp-json/gcalls-crm/v1/leads*', async (route) => {
        if (route.request().method() !== 'POST') return route.continue()
        retryUuid = (route.request().postDataJSON() ?? {}).submission_uuid
        const real = await route.fetch(); const text = await real.text(); let json = null; try { json = JSON.parse(text) } catch { /* */ }
        resolve({ status: real.status(), body: json }); await route.fulfill({ response: real, body: text })
      }, { times: 1 })
    })
    const thanks = w.page.waitForURL(BASE + THANKS, { timeout: 30000 })
    await submit(w.page)
    const r = await resp; await thanks.catch(() => {})
    await sleep(5000)
    st = await state(); const row = (await attr()).at(-1)
    const { events: ev, hostCounts } = eventsOf(w.hits)
    evidence.runs.B = { hostCounts, events: ev.map(brief), docs: w.docs }
    check('B.first_post_committed_201', first?.status === 201 && first?.body?.replay === false && afterFirst === before + 1, `server HTTP ${first?.status}, leads ${before}->${afterFirst}`)
    check('B.retry_same_uuid', !!retryUuid && retryUuid === first?.uuid, retryUuid === first?.uuid ? 'same submission_uuid' : 'DIFFERENT uuid')
    check('B.retry_http_200_replay_true', r.status === 200 && r.body?.ok === true && r.body?.replay === true, `HTTP ${r.status} replay=${r.body?.replay}`)
    check('B.still_one_lead', st.leads === before + 1, `leads ${before}->${st.leads}`)
    check('B.submission_count_1', Number(row.submission_count) === 1 && row.lead_code === rowFirst.lead_code && r.body?.lead_code === rowFirst.lead_code, `Số lượt gửi=${row.submission_count}, code ${r.body?.lead_code === rowFirst.lead_code ? 'same' : 'DIFFERENT'}`)
    check('B.thankyou_document_loaded_once', w.docs.filter((u) => pathOf(u) === THANKS).length === 1, JSON.stringify(w.docs.map(pathOf)))
    landingChecks('B', ev, { referrer: '' })
    thankYouChecks('B', ev, { dr: BASE + LANDING_CLEAN })
    hygiene('B', w, ev)
    await w.ctx.close()
  }

  /* ---------------------------------------------- C: DB write fails → no redirect, no thank-you page_view; then retry saves once */
  {
    const w = await newCtx(); const P = person(3)
    await w.page.goto(BASE + LANDING, { waitUntil: 'networkidle' })
    await sleep(1500)
    const before = (await state()).leads
    await fill(w.page, P)
    await http('POST', '/wp-json/gcalls-acc/v1/fail', { body: { on: true } })
    const resp1 = captureLeadPost(w.page)
    await submit(w.page)
    const r1 = await resp1
    await sleep(4000)
    const midUrl = w.page.url(); const midLeads = (await state()).leads
    const midEv = eventsOf(w.hits).events
    check('C.db_error_not_2xx', r1.status >= 500 || r1.body?.ok === false, `HTTP ${r1.status} ${r1.body?.code ?? ''}`)
    check('C.db_error_no_redirect', pathOf(midUrl) === '/lien-he/', midUrl.replace(BASE, ''))
    check('C.db_error_no_row', midLeads === before, `leads ${before}->${midLeads}`)
    check('C.db_error_no_thankyou_page_view', midEv.filter((e) => e.en === 'page_view' && pathOf(e.dl) === THANKS).length === 0, `${midEv.filter((e) => pathOf(e.dl) === THANKS).length}`)
    await w.page.screenshot({ path: path.join(SHOTS, 'C.db-error.png') })
    await http('POST', '/wp-json/gcalls-acc/v1/fail', { body: { on: false } })
    const resp2 = captureLeadPost(w.page)
    const thanks = w.page.waitForURL(BASE + THANKS, { timeout: 30000 })
    await submit(w.page)
    const r2 = await resp2; await thanks.catch(() => {})
    await sleep(5000)
    st = await state(); const row = (await attr()).at(-1)
    const { events: ev, hostCounts } = eventsOf(w.hits)
    evidence.runs.C = { hostCounts, events: ev.map(brief), docs: w.docs }
    check('C.retry_201_saves_once', r2.status === 201 && st.leads === before + 1 && Number(row.submission_count) === 1, `HTTP ${r2.status} leads ${before}->${st.leads} count=${row.submission_count}`)
    landingChecks('C', ev, { referrer: '' })
    thankYouChecks('C', ev, { dr: BASE + LANDING_CLEAN })
    hygiene('C', w, ev)
    await w.ctx.close()
  }

  /* ---------------------------------------------- D: thank-you opened directly, then refreshed — never a lead */
  {
    const w = await newCtx()
    const before = await state()
    const res = await w.page.goto(BASE + THANKS + '?utm_source=chatgpt.com&foo=bar', { waitUntil: 'networkidle' })
    await sleep(3000)
    const afterOpen = eventsOf(w.hits).events.length
    await w.page.reload({ waitUntil: 'networkidle' })
    await sleep(4000)
    const after = await state()
    const { events: ev, hostCounts } = eventsOf(w.hits)
    evidence.runs.D = { hostCounts, events: ev.map(brief), docs: w.docs }
    const pv = ev.filter((e) => e.en === 'page_view')
    check('D.direct_200', res?.status() === 200, `HTTP ${res?.status()}`)
    check('D.no_lead_created', after.leads === before.leads && JSON.stringify(after.counts) === JSON.stringify(before.counts), `leads ${before.leads}->${after.leads}, counts unchanged=${JSON.stringify(after.counts) === JSON.stringify(before.counts)}`)
    check('D.one_page_view_per_load', pv.length === 2 && w.docs.length === 2 && afterOpen > 0, `${pv.length} page_view for ${w.docs.length} document loads`)
    check('D.page_type_thank_you_both', pv.length > 0 && pv.every((e) => e['ep.page_type'] === 'thank_you'), pv.map((e) => e['ep.page_type'] ?? '(none)').join(','))
    check('D.dl_no_query', pv.length > 0 && pv.every((e) => e.dl === BASE + THANKS + '?utm_source=chatgpt.com'), pv.map((e) => e.dl).join(' ; '))
    check('D.dr_empty_direct', pv.length > 0 && pv.every((e) => (e.dr ?? '') === ''), pv.map((e) => `dr=${e.dr ?? ''}`).join(' ; '))
    hygiene('D', w, ev)
    await w.ctx.close()
  }

  /* ---------------------------------------------- E: in-app (SPA) navigation from the form page — one page_view, later events follow the route */
  {
    const w = await newCtx()
    await w.page.goto(BASE + LANDING, { waitUntil: 'networkidle' })
    await sleep(2500)
    const clicked = await w.page.evaluate(() => {
      const a = [...document.querySelectorAll('a[href]')].find((x) => /^\/bang-gia\/?$/.test(new URL(x.href, location.href).pathname) && x.offsetParent !== null)
      if (!a) return null; a.click(); return a.getAttribute('href')
    })
    await w.page.waitForURL(/\/bang-gia\/$/, { timeout: 15000 }).catch(() => {})
    await sleep(2000)
    // A probe event sent AFTER the route change must carry the new route (the head block's `set` moved on).
    await w.page.evaluate(() => window.gtag('event', 'acc_probe_after_nav', {})); await sleep(9000)
    const { events: ev, hostCounts } = eventsOf(w.hits)
    evidence.runs.E = { hostCounts, events: ev.map(brief), docs: w.docs, clicked }
    const pv = ev.filter((e) => e.en === 'page_view' && pathOf(e.dl) === '/bang-gia/')
    check('E.spa_navigation_happened', !!clicked && w.docs.length === 1 && pathOf(w.page.url()) === '/bang-gia/', `clicked=${clicked} documents=${w.docs.length}`)
    check('E.exactly_one_page_view_for_route', pv.length === 1, `${pv.length}`)
    const p = pv[0] ?? {}
    check('E.route_page_view_clean', p.dl === BASE + '/bang-gia/?utm_source=chatgpt.com&utm_medium=ai' || p.dl === BASE + '/bang-gia/', `dl=${p.dl} dr=${p.dr ?? ''} page_type=${p['ep.page_type'] ?? '(none)'}`)
    check('E.route_page_view_dr_filtered_form', (p.dr ?? '') === BASE + LANDING_CLEAN, `dr=${p.dr ?? ''}`)
    const probe = ev.filter((e) => e.en === 'acc_probe_after_nav')
    check('E.later_event_follows_route', probe.length === 1 && probe[0].dl === p.dl && (probe[0].dr ?? '') === (p.dr ?? ''), probe.map((e) => `dl=${e.dl} dr=${e.dr ?? ''}`).join(' ; ') || 'probe not captured')
    hygiene('E', w, ev)
    await w.ctx.close()
  }

  st = await state()
  check('lock.still_no_outbound', st.outbound_crm === 0 && st.mail === 0 && st.jobs === 0, `crm_http=${st.outbound_crm} mail=${st.mail} jobs=${st.jobs}`)
  check('scan.external_requests_aborted_no_pii', external.every((e) => piiIn(e.url + e.post).length === 0 && piiIn(safeDecode(e.url + e.post)).length === 0), `${external.length} external requests, all aborted`)
} catch (e) { check('runner.exception', false, String(e?.stack ?? e).split('\n').slice(0, 3).join(' | ')) } finally {
  await browser?.close(); await stop(); clearTimeout(cap)
  try { const out = fs.readFileSync(path.join(EV, 'playground.out'), 'utf8'); check('log.playground_stdout_no_pii', piiIn(out).length === 0, `${out.length} bytes`) } catch { /* none */ }
  fs.writeFileSync(path.join(EV, 'GA4-EVENTS.json'), JSON.stringify(evidence, null, 2))
  fs.writeFileSync(path.join(EV, 'RESULTS.json'), JSON.stringify({ measurement: mVer, gtag: opts['gtag-js'], ga4: opts['ga4-id'], break: BREAK || null, port: PORT, results }, null, 2))
  const pass = results.filter((r) => r.ok).length
  console.log(`\n${pass}/${results.length} PASS — Measurement ${mVer}${BREAK ? ` (--break ${BREAK})` : ''}`)
  process.exit(pass === results.length ? 0 : 1)
}
