#!/usr/bin/env node
/**
 * Gcalls CRM Phase A: the "200 replay:true" path of the lead form, with GA4 hits checked at both moments
 * (normal 201 → thank-you, and network-error-then-retry 200 replay → thank-you / in-place success).
 *
 *   node wordpress/tests/crm/phase-a/replay.mjs --scratch <new dir> --evidence <dir> \
 *     --crm-zip <zip> --shell-zip <zip> --gtag-js <local copy of gtag.js> [--break <mode>]
 *
 * Throwaway Playground on 127.0.0.1, plugins from the release ZIPs, fake visitors only. Every request that
 * is not 127.0.0.1 is intercepted: gtag/js is FULFILLED from the local --gtag-js file (so Google's real
 * library builds the hits — a stubbed gtag hides what lands in dl/dr), every other external request,
 * including every GA4 collect hit, is recorded and ABORTED. Nothing leaves the machine. Without
 * --gtag-js the GA4 checks fail instead of passing on zero hits.
 *
 * --break <mode> / --break=<mode> are negative controls; the run must then exit non-zero:
 *   replay-new-row  test-only mu-plugin: a retried submission_uuid is swapped for a fresh one, i.e. a
 *                   server that ignores replay (expect: case 2/3 replay checks FAIL)
 *   no-clean-url    history.replaceState is neutered in the page, so the form URL is not reduced before
 *                   going to the thank-you page (expect: GA4 dr checks FAIL)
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

/* Flags: both `--k v` and `--k=v` work; anything unknown is a usage error (exit 2), never ignored. */
const KNOWN = new Set(['--scratch', '--evidence', '--crm-zip', '--shell-zip', '--gtag-js', '--break'])
const opts = {}
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i]
  const eq = a.indexOf('=')
  const k = eq > 0 ? a.slice(0, eq) : a
  if (!KNOWN.has(k)) { console.error(`unknown argument: ${a}`); process.exit(2) }
  const v = eq > 0 ? a.slice(eq + 1) : process.argv[++i]
  if (v === undefined || v === '') { console.error(`missing value for ${k}`); process.exit(2) }
  opts[k.slice(2)] = v
}
const BREAKS = new Set(['replay-new-row', 'no-clean-url'])
const BREAK = opts.break ?? ''
if (BREAK && !BREAKS.has(BREAK)) { console.error(`unknown --break mode: ${BREAK}`); process.exit(2) }
for (const k of ['scratch', 'evidence', 'crm-zip', 'shell-zip']) if (!opts[k]) { console.error(`--${k} is required`); process.exit(2) }
const S = path.resolve(opts.scratch); const EV = path.resolve(opts.evidence)
if (fs.existsSync(path.join(S, 'site'))) { console.error('need a fresh --scratch'); process.exit(2) }
const SHOTS = path.join(EV, 'screenshots'); fs.mkdirSync(SHOTS, { recursive: true })
const CLI = path.join(ROOT, 'node_modules/@wp-playground/cli/cli.js')
const sh = (c, a, o = {}) => execFileSync(c, a, { encoding: 'utf8', ...o })
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const results = []
const check = (id, ok, detail = '') => { results.push({ id, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id}${detail ? ' — ' + detail : ''}`) }
if (BREAK) console.log(`NEGATIVE CONTROL --break ${BREAK}: this run is expected to FAIL`)

const person = (n) => ({ name: `Khách Thử Lặp ${n}`, email: `acc.replay${n}@example.invalid`, phone: `0912 000 3${n}${n}`, msg: `Nhu cau lap ACCRPL${n}` })
const NEEDLES = ['Thử Lặp', 'acc.replay', '9120003', '0912 000 3', 'ACCRPL', encodeURIComponent('Thử'), encodeURIComponent('acc.replay')]
const piiIn = (t) => NEEDLES.filter((n) => String(t).includes(n))
const FORM_URL = '/lien-he/?utm_source=chatgpt.com&foo=bar'
const FORM_URL_CLEAN = '/lien-he/?utm_source=chatgpt.com'
const THANKS = '/cam-on-dang-ky/'

/* ------------------------------------------------------------ site (scratch copies only) */
const SITE = path.join(S, 'site'); const PL = path.join(SITE, 'plugins'); const MU = path.join(SITE, 'mu'); const SEED = path.join(SITE, 'seed')
for (const d of [PL, MU, SEED]) fs.mkdirSync(d, { recursive: true })
const zips = { crm: path.resolve(opts['crm-zip']), shell: path.resolve(opts['shell-zip']) }
for (const z of Object.values(zips)) sh('unzip', ['-qo', z, '-d', PL])
const crmVer = (fs.readFileSync(path.join(PL, 'gcalls-crm/gcalls-crm.php'), 'utf8').match(/Version:\s+(\S+)/) || [])[1]
const shellVer = (fs.readFileSync(path.join(PL, 'gcalls-react-shell/gcalls-react-shell.php'), 'utf8').match(/Version:\s+(\S+)/) || [])[1]
for (const slug of ['gcalls-core', 'gcalls-measurement']) fs.cpSync(path.join(ROOT, 'wordpress/wp-content/plugins', slug), path.join(PL, slug), { recursive: true })
fs.cpSync(path.join(ROOT, 'wordpress/wp-content/themes/gcalls-theme'), path.join(SITE, 'theme'), { recursive: true })
fs.copyFileSync(path.join(ROOT, 'wordpress/wp-content/mu-plugins/gcalls-i18n-guard.php'), path.join(MU, 'gcalls-i18n-guard.php'))
fs.copyFileSync(path.join(ACC, '000-acceptance-guard.php'), path.join(MU, '000-acceptance-guard.php')) // DISABLE_WP_CRON, outbound refused, /state /attr /flag
fs.copyFileSync(path.join(ACC, 'seed.php'), path.join(SEED, 'seed.php'))
fs.writeFileSync(path.join(SEED, 'flags-off.txt'), '\n') // every flag stored ON; the storage-only lock keeps public_form + thankyou effective
if (BREAK === 'replay-new-row') {
  fs.writeFileSync(path.join(MU, '001-replay-break.php'), `<?php
// NEGATIVE CONTROL ONLY (--break replay-new-row): a server that ignores replay. Written at run time into a scratch mount.
add_filter( 'rest_request_before_callbacks', static function ( $resp, $handler, $req ) {
	if ( 'POST' === $req->get_method() && '/gcalls-crm/v1/leads' === $req->get_route() ) {
		$p = (array) $req->get_json_params();
		$u = (string) ( $p['submission_uuid'] ?? '' );
		if ( '' !== $u && \\GcallsCrm\\Leads::by_submission( $u ) ) {
			$req->set_param( 'submission_uuid', wp_generate_uuid4() );
			update_option( 'gcacc_break_hits', (int) get_option( 'gcacc_break_hits', 0 ) + 1, false );
		}
	}
	return $resp;
}, 10, 3 );
`)
}
fs.writeFileSync(path.join(SEED, 'blueprint.json'), JSON.stringify({ preferredVersions: { php: '8.3', wp: '7.1.5' }, steps: [{ step: 'runPHP', code: "<?php require '/seed/seed.php';" }] }))
const GTAG = opts['gtag-js'] ? fs.readFileSync(path.resolve(opts['gtag-js'])) : null

let PORT = 0
for (let p = 9960; p <= 9989; p++) { try { sh('lsof', ['-nP', `-iTCP:${p}`, '-sTCP:LISTEN']) } catch { PORT = p; break } }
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
const cap = setTimeout(() => { console.error('hard cap'); stop().then(() => process.exit(4)) }, 15 * 60 * 1000)
async function http(method, p, { body } = {}) {
  const res = await fetch(BASE + p, { method, redirect: 'manual', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
  const text = await res.text(); let json = null; try { json = JSON.parse(text) } catch { /* html */ }
  return { status: res.status, text, json }
}
const state = async () => (await http('GET', '/wp-json/gcalls-acc/v1/state')).json
const attr = async () => (await http('GET', '/wp-json/gcalls-acc/v1/attr')).json

/* ------------------------------------------------------------ GA4 hit parsing (same as measurement-live-payload-probe) */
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
  return out
}
const safeDecode = (t) => { try { return decodeURIComponent(t.replace(/\+/g, ' ')) } catch { return t } }
const IS_COLLECT = (u) => /\/(g\/collect|collect|ga-audiences)/.test(u) || /(google-analytics\.com|analytics\.google\.com|doubleclick\.net)/.test(u)

let browser
const external = []; const gtagServed = { n: 0 }
const evidence = {}
try {
  const t0 = Date.now(); let ready = false
  while (Date.now() - t0 < 300000) {
    if (pg.exitCode !== null) break
    try { if ((await fetch(BASE + '/wp-json/')).status === 200 && fs.existsSync(path.join(SEED, 'seed.txt'))) { ready = true; break } } catch { /* booting */ }
    await sleep(3000)
  }
  check('boot.ready', ready, `${Math.round((Date.now() - t0) / 1000)}s port ${PORT} CRM ${crmVer} (zip ${sha(zips.crm).slice(0, 12)}) Shell ${shellVer} (zip ${sha(zips.shell).slice(0, 12)})`)
  if (!ready) throw new Error('boot failed')
  check('ga4.gtag_js_supplied', !!GTAG, GTAG ? `local gtag.js sha256 ${crypto.createHash('sha256').update(GTAG).digest('hex').slice(0, 12)}, ${GTAG.length} bytes` : 'no --gtag-js: GA4 hits cannot be built, GA4 checks will fail')

  let st = await state()
  const eff = Object.entries(st.effective_flags).filter(([, v]) => v).map(([k]) => k).sort()
  check('lock.effective_flags_public_form_and_thankyou_only', eff.join(',') === 'public_form,thankyou', eff.join(','))
  check('lock.no_cron', st.cron_scheduled === false)

  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP *google-analytics.com 0.0.0.0, MAP *analytics.google.com 0.0.0.0, MAP *doubleclick.net 0.0.0.0, MAP *.google.com.vn 0.0.0.0, MAP *.google.com 0.0.0.0'] })

  /** A fresh anonymous context: gtag.js served locally, every other non-loopback request recorded + aborted. */
  async function newCtx() {
    const ctx = await browser.newContext()
    const hits = []; const navs = []; const docs = []; const leaked = []
    await ctx.route('**/*', async (r) => {
      const u = new URL(r.request().url())
      if (u.hostname === '127.0.0.1') return r.continue()
      if (u.hostname === 'www.googletagmanager.com' && u.pathname === '/gtag/js' && GTAG) { gtagServed.n++; return r.fulfill({ status: 200, contentType: 'application/javascript', body: GTAG }) }
      const rec = { url: r.request().url(), post: r.request().postData() ?? '', t: Date.now(), type: r.request().resourceType() }
      external.push(rec)
      if (IS_COLLECT(rec.url)) hits.push(rec)
      return r.abort()
    })
    ctx.on('requestfinished', (q) => { try { const h = new URL(q.url()).hostname; if (h !== '127.0.0.1' && !(h === 'www.googletagmanager.com' && GTAG)) leaked.push(q.url()) } catch { /* data: */ } })
    if (BREAK === 'no-clean-url') await ctx.addInitScript(() => { history.replaceState = function () {} })
    const page = await ctx.newPage()
    page.on('framenavigated', (f) => { if (f === page.mainFrame()) navs.push(f.url()) })
    page.on('request', (q) => { if (q.resourceType() === 'document' && q.frame() === page.mainFrame()) docs.push(q.url()) })
    return { ctx, page, hits, navs, docs, leaked }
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
  /** Pass the next lead POST through to the server and keep its status + JSON (a waitForResponse body is lost once the page navigates). */
  function captureLeadPost(page) {
    return new Promise((resolve) => {
      page.route('**/wp-json/gcalls-crm/v1/leads*', async (route) => {
        if (route.request().method() !== 'POST') return route.continue()
        const real = await route.fetch()
        const text = await real.text(); let json = null; try { json = JSON.parse(text) } catch { /* not json */ }
        resolve({ status: real.status(), body: json })
        await route.fulfill({ response: real, body: text })
      }, { times: 1 })
    })
  }

  /** GA4 checks for one moment: the thank-you page_view must carry a query-free dl and the filtered form URL as dr. */
  function ga4Checks(tag, w, { thankYou }) {
    // gtag sends each hit to both www.google-analytics.com and www.google.com (/g/collect): one logical hit = (tid, _p, _s, en).
    const raw = eventsOf(w.hits)
    const ev = [...new Map(raw.map((e) => [`${e.tid}|${e._p}|${e._s}|${e.en}`, e])).values()]
    const pv = ev.filter((e) => e.en === 'page_view')
    const pvThanks = pv.filter((e) => { try { return new URL(e.dl).pathname === THANKS } catch { return false } })
    const pvForm = pv.filter((e) => { try { return new URL(e.dl).pathname === '/lien-he/' } catch { return false } })
    evidence[tag] = { hits: w.hits.map((h) => ({ host: new URL(h.url).host, path: new URL(h.url).pathname, type: h.type, t: h.t })), rawEvents: raw.length, events: ev.map((e) => ({ en: e.en, dl: e.dl, dr: e.dr ?? '', tid: e.tid, _s: e._s, _p: e._p, _et: e._et, ep: Object.fromEntries(Object.entries(e).filter(([k]) => /^(ep|epn)\./.test(k))) })), navs: w.navs, docs: w.docs }
    check(`${tag}.ga4.hits_captured`, w.hits.length > 0 && gtagServed.n > 0, `${w.hits.length} collect request(s), ${raw.length} raw → ${ev.length} logical event(s): ${ev.map((e) => e.en).join(',')}`)
    check(`${tag}.ga4.one_form_page_view`, pvForm.length === 1, pvForm.map((e) => `dl=${e.dl} dr=${e.dr ?? ''}`).join(' ; ') || 'none')
    check(`${tag}.ga4.form_page_view_dl_filtered`, pvForm.length > 0 && pvForm.every((e) => e.dl === BASE + FORM_URL_CLEAN), pvForm.map((e) => `dl=${e.dl}`).join(' ; ') || 'none')
    if (thankYou) {
      check(`${tag}.ga4.one_thankyou_page_view`, pvThanks.length === 1, `${pvThanks.length}`)
      const e = pvThanks[0] ?? {}
      check(`${tag}.ga4.thankyou_dl_no_query`, !!e.dl && new URL(e.dl).search === '' && e.dl === BASE + THANKS, `dl=${e.dl}`)
      check(`${tag}.ga4.thankyou_dr_filtered_form_url`, e.dr === BASE + FORM_URL_CLEAN, `dr=${e.dr}`)
      check(`${tag}.ga4.thankyou_dr_no_foo`, !!e.dr && !/[?&]foo=/.test(e.dr), `dr=${e.dr}`)
    } else {
      check(`${tag}.ga4.no_thankyou_page_view`, pvThanks.length === 0, `${pvThanks.length}`)
    }
    const all = w.hits.map((h) => h.url + '\n' + h.post).join('\n')
    check(`${tag}.ga4.no_pii_in_any_hit`, piiIn(all).length === 0 && piiIn(safeDecode(all)).length === 0, piiIn(all).join(',') || 'clean')
    const leadEv = ev.filter((e) => /lead|generate_lead|form_submit|sign_up/i.test(e.en))
    check(`${tag}.ga4.no_lead_event`, leadEv.length === 0, leadEv.map((e) => e.en).join(',') || 'none')
    check(`${tag}.ga4.nothing_left_machine`, w.leaked.length === 0, w.leaked.join(' ; ').slice(0, 300) || 'all external requests aborted')
  }

  /* -------------------------------------------------- case 1: thank-you ON, normal 201 */
  {
    const w = await newCtx(); const P = person(1)
    await w.page.goto(BASE + FORM_URL, { waitUntil: 'networkidle' })
    const before = (await state()).leads
    await fill(w.page, P)
    const resp = captureLeadPost(w.page)
    const thanks = w.page.waitForURL(BASE + THANKS, { timeout: 30000 })
    await submit(w.page)
    const r = await resp; const body = r.body
    await thanks
    await w.page.waitForSelector('header[data-gcalls-menu-mode]', { timeout: 15000 }).catch(() => {})
    await sleep(5000) // let gtag flush the thank-you page_view
    st = await state(); const row = (await attr()).at(-1)
    const ref = await w.page.evaluate(() => document.referrer)
    check('case1.http_201_not_replay', r.status === 201 && body?.ok === true && body?.replay === false, `HTTP ${r.status} replay=${body?.replay}`)
    check('case1.landed_on_thankyou', w.page.url() === BASE + THANKS, w.page.url())
    check('case1.thankyou_loaded_exactly_once', w.docs.filter((u) => new URL(u).pathname === THANKS).length === 1 && w.docs.length === 2, `documents=${JSON.stringify(w.docs.map((u) => new URL(u).pathname))}`)
    check('case1.one_lead_count_1', st.leads === before + 1 && Number(row.submission_count) === 1 && row.lead_code === body?.lead_code, `leads ${before}->${st.leads} count=${row.submission_count} code_matches=${row.lead_code === body?.lead_code}`)
    check('case1.document_referrer_filtered', ref === BASE + FORM_URL_CLEAN, ref)
    ga4Checks('case1', w, { thankYou: true })
    await w.page.screenshot({ path: path.join(SHOTS, 'case1.thankyou.png') })
    await w.ctx.close()
  }

  /* -------------------------------------------------- case 2/3: first POST lands, browser sees a network error, retry replays */
  async function replayCase(tag, n, thankYou) {
    const w = await newCtx(); const P = person(n)
    await w.page.goto(BASE + FORM_URL, { waitUntil: 'networkidle' })
    const before = (await state()).leads
    await fill(w.page, P)
    let first = null
    await w.page.route('**/wp-json/gcalls-crm/v1/leads*', async (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      const real = await route.fetch() // the server really receives and commits it…
      first = { status: real.status(), body: await real.json().catch(() => null) }
      await route.abort('failed') // …but the browser sees a network failure
    }, { times: 1 })
    await submit(w.page)
    await w.page.locator('form[data-lead-form][data-lead-state=network]').waitFor({ timeout: 30000 }).catch(() => {})
    const errState = await w.page.evaluate(() => ({ state: document.querySelector('form[data-lead-form]')?.dataset.leadState ?? null, url: location.href, alert: document.querySelector('[role=alert]')?.textContent?.trim().slice(0, 120) ?? '' }))
    st = await state()
    const afterFirst = st.leads; const rowFirst = (await attr()).at(-1)
    check(`${tag}.first_post_committed_201`, first?.status === 201 && first?.body?.ok === true && first?.body?.replay === false, `server HTTP ${first?.status} replay=${first?.body?.replay}`)
    check(`${tag}.error_state_shown`, errState.state === 'network', `data-lead-state=${errState.state} alert="${errState.alert}"`)
    check(`${tag}.stays_on_form_url`, errState.url === BASE + FORM_URL, errState.url)
    check(`${tag}.one_lead_after_failure`, afterFirst === before + 1, `leads ${before}->${afterFirst}`)
    await w.page.screenshot({ path: path.join(SHOTS, `${tag}.error-state.png`) })

    const navsBefore = w.navs.length
    const resp = captureLeadPost(w.page)
    const thanks = thankYou ? w.page.waitForURL(BASE + THANKS, { timeout: 30000 }) : null
    await submit(w.page)
    const r = await resp; const body = r.body
    if (thanks) await thanks.catch(() => {})
    else await w.page.locator('[data-lead-state=success] [data-lead-code]').waitFor({ timeout: 30000 }).catch(() => {})
    await sleep(5000)
    st = await state(); const rows = await attr(); const row = rows.at(-1)
    check(`${tag}.retry_http_200_replay_true`, r.status === 200 && body?.ok === true && body?.replay === true, `HTTP ${r.status} replay=${body?.replay}`)
    check(`${tag}.still_one_lead`, st.leads === before + 1, `leads ${before}->${st.leads}`)
    check(`${tag}.count_1`, Number(row.submission_count) === 1, `submission_count=${row.submission_count}`)
    check(`${tag}.same_lead_code`, !!body?.lead_code && body.lead_code === first?.body?.lead_code && body.lead_code === rowFirst.lead_code && row.lead_code === rowFirst.lead_code, `first=${first?.body?.lead_code === rowFirst.lead_code ? 'db' : 'MISMATCH'} replay=${body?.lead_code === rowFirst.lead_code ? 'same' : 'DIFFERENT'}`)
    const later = w.navs.slice(navsBefore)
    if (thankYou) {
      check(`${tag}.redirect_body_points_to_thankyou`, body?.redirect === BASE + THANKS, `${body?.redirect}`)
      check(`${tag}.landed_on_thankyou`, w.page.url() === BASE + THANKS, w.page.url())
      const toThanks = w.docs.filter((u) => new URL(u).pathname === THANKS).length
      check(`${tag}.thankyou_loaded_exactly_once`, toThanks === 1 && w.docs.length === 2, `thank-you document loads=${toThanks}, documents=${w.docs.length} (framenavigated after retry, incl. same-document: ${later.length})`)
      const ref = await w.page.evaluate(() => document.referrer)
      check(`${tag}.document_referrer_filtered`, ref === BASE + FORM_URL_CLEAN, ref)
    } else {
      check(`${tag}.redirect_body_null`, body?.redirect === null, `${body?.redirect}`)
      const shown = await w.page.evaluate(() => ({ code: document.querySelector('[data-lead-state=success] [data-lead-code]')?.textContent?.trim() ?? null, url: location.href }))
      check(`${tag}.in_place_success_same_code`, !!shown.code && /^GC-/.test(shown.code) && shown.code === rowFirst.lead_code, `shown ${shown.code ? (shown.code === rowFirst.lead_code ? 'GC-… = stored lead' : 'GC-… ≠ stored lead') : 'none'}`)
      check(`${tag}.no_navigation`, later.length === 0 && shown.url === BASE + FORM_URL && w.docs.length === 1, `url=${shown.url} navs after retry=${later.length} documents=${w.docs.length}`)
      check(`${tag}.thankyou_404`, (await http('GET', THANKS)).status === 404)
    }
    ga4Checks(tag, w, { thankYou })
    await w.page.screenshot({ path: path.join(SHOTS, `${tag}.after-retry.png`) })
    await w.ctx.close()
  }
  await replayCase('case2', 2, true)

  const flag = await http('POST', '/wp-json/gcalls-acc/v1/flag', { body: { flag: 'thankyou', on: false } })
  check('case3.thankyou_flag_off', flag.json?.thankyou === false)
  await replayCase('case3', 3, false)

  st = await state()
  check('lock.still_no_outbound', st.outbound_crm === 0 && st.mail === 0 && st.jobs === 0, `crm_http=${st.outbound_crm} mail=${st.mail} jobs=${st.jobs}`)
  check('scan.external_requests_no_pii', external.every((e) => piiIn(e.url + e.post).length === 0), `${external.length} external requests, all aborted`)
} catch (e) { check('runner.exception', false, String(e?.stack ?? e).split('\n').slice(0, 3).join(' | ')) } finally {
  await browser?.close(); await stop(); clearTimeout(cap)
  try { const out = fs.readFileSync(path.join(EV, 'playground.out'), 'utf8'); check('log.playground_stdout_no_pii', piiIn(out).length === 0, `${out.length} bytes`) } catch { /* none */ }
  fs.writeFileSync(path.join(EV, 'GA4-HITS.json'), JSON.stringify(evidence, null, 2))
  fs.writeFileSync(path.join(EV, 'RESULTS.json'), JSON.stringify({ break: BREAK || null, port: PORT, results }, null, 2))
  const pass = results.filter((r) => r.ok).length
  console.log(`\n${pass}/${results.length} PASS${BREAK ? ` (negative control --break ${BREAK})` : ''}`)
  process.exit(pass === results.length ? 0 : 1)
}
