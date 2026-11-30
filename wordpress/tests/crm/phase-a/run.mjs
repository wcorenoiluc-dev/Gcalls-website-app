#!/usr/bin/env node
/**
 * Gcalls CRM Phase A acceptance: lead source + thank-you page (CRM 0.1.3 + Shell 0.4.12).
 *
 *   node wordpress/tests/crm/phase-a/run.mjs --scratch <new dir> --evidence <dir> \
 *     --crm-zip <zip> --shell-zip <zip> --policy-html <approved policy html>
 *
 * Throwaway Playground on 127.0.0.1, plugins installed from the release ZIPs, every CRM flag
 * stored ON (the storage-only lock must still hold for email/Lark/HubSpot/deletion), fake data
 * only, all outbound traffic refused. Each source case is a real form submit in headless Chrome.
 * Regression for dedupe/UUID/permissions is the storage-only suite, run separately on the same ZIPs.
 */
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../../../..')
const ACC = path.join(ROOT, 'wordpress/tests/crm/acceptance-storage-only')
const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d }
const S = path.resolve(arg('--scratch')); const EV = path.resolve(arg('--evidence'))
if (fs.existsSync(path.join(S, 'site'))) { console.error('need a fresh --scratch'); process.exit(2) }
const SHOTS = path.join(EV, 'screenshots'); fs.mkdirSync(SHOTS, { recursive: true })
const CLI = path.join(ROOT, 'node_modules/@wp-playground/cli/cli.js')
const sh = (c, a, o = {}) => execFileSync(c, a, { encoding: 'utf8', ...o })
const results = []
const check = (id, ok, detail = '') => { results.push({ id, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id}${detail ? ' — ' + detail : ''}`) }

// Fake visitors. Every spelling is a scan needle (DB rows, URLs, GA4, dataLayer, console, logs).
const person = (n) => ({ name: `Khách Thử Nguồn ${n}`, email: `acc.src${n}@example.invalid`, phone: `0912 000 2${n}${n}`, msg: `Nhu cau nguon ACCSRC${n}` })
const NEEDLES = ['Thử Nguồn', 'acc.src', '9120002', '0912 000 2', 'ACCSRC', 'leak.person', 'leak.person%40', '0912345678', encodeURIComponent('Thử')]
const piiIn = (t) => NEEDLES.filter((n) => String(t).includes(n))

/* ------------------------------------------------------------ site */
const SITE = path.join(S, 'site'); const PL = path.join(SITE, 'plugins'); const MU = path.join(SITE, 'mu'); const SEED = path.join(SITE, 'seed')
for (const d of [PL, MU, SEED]) fs.mkdirSync(d, { recursive: true })
for (const z of [arg('--crm-zip'), arg('--shell-zip')]) sh('unzip', ['-qo', path.resolve(z), '-d', PL])
const crmVer = (fs.readFileSync(path.join(PL, 'gcalls-crm/gcalls-crm.php'), 'utf8').match(/Version:\s+(\S+)/) || [])[1]
const shellVer = (fs.readFileSync(path.join(PL, 'gcalls-react-shell/gcalls-react-shell.php'), 'utf8').match(/Version:\s+(\S+)/) || [])[1]
for (const slug of ['gcalls-core', 'gcalls-measurement']) fs.cpSync(path.join(ROOT, 'wordpress/wp-content/plugins', slug), path.join(PL, slug), { recursive: true })
fs.cpSync(path.join(ROOT, 'wordpress/wp-content/themes/gcalls-theme'), path.join(SITE, 'theme'), { recursive: true })
fs.copyFileSync(path.join(ROOT, 'wordpress/wp-content/mu-plugins/gcalls-i18n-guard.php'), path.join(MU, 'gcalls-i18n-guard.php'))
fs.copyFileSync(path.join(ACC, '000-acceptance-guard.php'), path.join(MU, '000-acceptance-guard.php'))
fs.copyFileSync(path.join(ACC, 'seed.php'), path.join(SEED, 'seed.php'))
fs.copyFileSync(path.join(ROOT, 'wordpress/tests/shell-0.4.11/seed-visual.php'), path.join(SEED, 'seed-visual.php'))
fs.writeFileSync(path.join(SEED, 'policy.html'), fs.readFileSync(path.resolve(arg('--policy-html')), 'utf8'))
fs.writeFileSync(path.join(SEED, 'policy-title.txt'), 'Chính sách bảo mật thông tin đăng ký tư vấn')
fs.writeFileSync(path.join(SEED, 'flags-off.txt'), '\n') // every flag stored ON
fs.writeFileSync(path.join(SEED, 'blueprint.json'), JSON.stringify({ preferredVersions: { php: '8.3', wp: '7.1.5' }, steps: [{ step: 'runPHP', code: "<?php require '/seed/seed-visual.php';" }] }))

let PORT = 0
for (let p = 9930; p <= 9959; p++) { try { sh('lsof', ['-nP', `-iTCP:${p}`, '-sTCP:LISTEN']) } catch { PORT = p; break } }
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
async function http(method, p, { body, cookie } = {}) {
  const res = await fetch(BASE + p, { method, redirect: 'manual', headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const text = await res.text(); let json = null; try { json = JSON.parse(text) } catch { /* html */ }
  return { status: res.status, text, json, headers: res.headers }
}
const state = async () => (await http('GET', '/wp-json/gcalls-acc/v1/state')).json
const attr = async () => (await http('GET', '/wp-json/gcalls-acc/v1/attr')).json

let browser
try {
  const t0 = Date.now(); let ready = false
  while (Date.now() - t0 < 300000) {
    if (pg.exitCode !== null) break
    try { if ((await fetch(BASE + '/wp-json/')).status === 200 && fs.existsSync(path.join(SEED, 'visual.txt'))) { ready = true; break } } catch { /* booting */ }
    await sleep(3000)
  }
  check('boot.ready', ready, `${Math.round((Date.now() - t0) / 1000)}s CRM ${crmVer} Shell ${shellVer}`)
  if (!ready) throw new Error('boot failed')

  let st = await state()
  const eff = Object.entries(st.effective_flags).filter(([, v]) => v).map(([k]) => k).sort()
  check('lock.effective_flags_public_form_and_thankyou_only', eff.join(',') === 'public_form,thankyou', `stored ON: ${st.stored_flags_on.length}; effective: ${eff.join(',')}`)
  check('lock.no_cron', st.cron_scheduled === false)

  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const external = []; const consoleLines = []; const navs = []
  const newCtx = async (opts = {}) => {
    const ctx = await browser.newContext(opts)
    await ctx.route('**/*', (r) => { const u = new URL(r.request().url()); if (u.hostname === '127.0.0.1') return r.continue(); external.push({ url: r.request().url(), post: r.request().postData() ?? '' }); return r.abort() })
    ctx.on('page', (p) => { p.on('console', (c) => consoleLines.push(c.text())); p.on('framenavigated', (f) => navs.push(f.url())) })
    return ctx
  }
  async function fill(p, who) {
    const f = p.locator('form[data-lead-form]')
    await f.locator('input[name=full_name]').fill(who.name)
    await f.locator('input[name=email]').fill(who.email)
    await f.locator('input[name=phone]').fill(who.phone)
    await f.locator('select[name=interest_product]').selectOption('gcalls_plus_webphone')
    await f.locator('textarea[name=message]').fill(who.msg)
    await f.locator('input[name=consent]').check()
    await sleep(3500)
  }

  /* -------------------------------------------------- source cases (thank-you ON) */
  const CASES = [
    { id: 'chatgpt_utm', n: 1, url: '/lien-he/?utm_source=chatgpt.com', label: 'AI Assistant', utm_source: 'chatgpt.com', origin: 'utm_source=chatgpt.com', ref: '/lien-he/?utm_source=chatgpt.com' },
    { id: 'facebook_utm', n: 2, url: '/lien-he/?utm_source=facebook&utm_medium=paid_social&utm_campaign=acc_fb', label: 'Facebook', utm_source: 'facebook', origin: 'utm_source=facebook · utm_medium=paid_social · utm_campaign=acc_fb' },
    { id: 'referrer_no_utm', n: 3, url: '/lien-he/', referer: 'https://blog.example.org/bai-viet/?email=leak.person%40example.invalid&x=1', label: 'Referral', utm_source: '', referrer_url: 'https://blog.example.org/bai-viet/', origin: 'referrer=blog.example.org' },
    { id: 'ai_referrer_no_utm', n: 4, url: '/lien-he/', referer: 'https://chatgpt.com/', label: 'AI Assistant', utm_source: '', origin: 'referrer=chatgpt.com' },
    { id: 'direct', n: 5, url: '/lien-he/', label: 'Direct', utm_source: '', origin: '' },
    { id: 'utm_with_pii', n: 6, url: '/lien-he/?utm_source=leak.person%40example.invalid&utm_medium=social&utm_campaign=0912345678&email=leak.person%40example.invalid', label: 'Other (UTM)', utm_source: '', origin: 'utm_medium=social', ref: '/lien-he/?utm_medium=social' },
    { id: 'unknown_utm', n: 7, url: '/lien-he/?utm_source=zingnews&utm_medium=banner', label: 'Other (UTM)', utm_source: 'zingnews', origin: 'utm_source=zingnews · utm_medium=banner' },
  ]
  const rows = {}
  for (const c of CASES) {
    const ctx = await newCtx(); const page = await ctx.newPage()
    let payload = null
    page.on('request', (r) => { if (r.url().includes('/gcalls-crm/v1/leads') && r.method() === 'POST') payload = r.postData() })
    await page.goto(BASE + c.url, { waitUntil: 'networkidle', ...(c.referer ? { referer: c.referer } : {}) })
    const before = (await state()).leads
    await fill(page, person(c.n))
    const thanksResp = page.waitForResponse((r) => new URL(r.url()).pathname === '/cam-on-dang-ky/' && r.request().resourceType() === 'document', { timeout: 30000 })
    await page.locator('form[data-lead-form] button[type=submit]').click()
    const tr = await thanksResp
    await page.waitForSelector('header[data-gcalls-menu-mode]', { timeout: 15000 }).catch(() => {})
    const after = await state()
    const all = await attr(); const row = all[all.length - 1]; rows[c.id] = row
    const tp = await page.evaluate(() => ({
      url: location.href, ref: document.referrer, title: document.title,
      h1: document.querySelector('[data-gcalls-wp-page] h1')?.textContent.trim() ?? null,
      text: document.querySelector('.gcalls-wp-content')?.textContent ?? '',
      shellHeader: !!document.querySelector('header[data-gcalls-menu-mode]'), footer: !!document.querySelector('footer'), themeHeader: !!document.getElementById('gcalls-header'),
      robots: document.querySelector('meta[name=robots]')?.content ?? '',
      gtagLocation: (document.documentElement.innerHTML.match(/page_location:\s*("[^"]*")/) || [])[1] ?? null,
      dl: JSON.stringify(window.dataLayer ?? []),
    }))
    const t = `source.${c.id}`
    check(`${t}.stored_once_then_redirect`, after.leads === before + 1 && tp.url === `${BASE}/cam-on-dang-ky/`, `leads ${before}->${after.leads} url=${tp.url}`)
    check(`${t}.label`, row.lead_source === c.label, `${row.lead_source} (first_source ${row.first_source})`)
    check(`${t}.utm_source_kept_separately`, (row.utm_source ?? '') === c.utm_source, `utm_source="${row.utm_source}"`)
    if (c.referrer_url) check(`${t}.referrer_stored_without_query`, row.referrer_url === c.referrer_url, row.referrer_url)
    check(`${t}.no_pii_in_attribution_columns`, piiIn(JSON.stringify(row)).length === 0, piiIn(JSON.stringify(row)).join(',') || 'clean')
    check(`${t}.no_pii_in_payload_attribution`, piiIn(JSON.stringify(JSON.parse(payload ?? '{}').attribution ?? {})).length === 0)
    check(`${t}.thankyou_url_has_no_query`, new URL(tp.url).search === '' && piiIn(tp.url).length === 0, tp.url)
    if (c.ref) check(`${t}.thankyou_referrer_filtered`, tp.ref === BASE + c.ref, tp.ref)
    check(`${t}.thankyou_referrer_no_pii`, piiIn(tp.ref).length === 0 && !/[?&]email=|[?&]x=/.test(tp.ref), tp.ref)
    check(`${t}.ga4_page_location_clean`, tp.gtagLocation !== null && JSON.parse(tp.gtagLocation) === `${BASE}/cam-on-dang-ky/`, tp.gtagLocation ?? 'no gtag config')
    check(`${t}.datalayer_no_pii`, piiIn(tp.dl).length === 0 && !/generate_lead|lead_submit/.test(tp.dl))
    if (c.n === 1) {
      check('thankyou.http_200_noindex_header', tr.status() === 200 && /noindex/.test(tr.headers()['x-robots-tag'] ?? ''), `HTTP ${tr.status()} X-Robots-Tag=${tr.headers()['x-robots-tag']}`)
      check('thankyou.meta_robots_noindex', /noindex/.test(tp.robots), tp.robots)
      check('thankyou.title', /Cảm ơn bạn đã đăng ký tư vấn/.test(tp.title), tp.title)
      check('thankyou.shell_header_footer', tp.shellHeader && tp.footer && !tp.themeHeader)
      check('thankyou.message', tp.h1 === 'Cảm ơn bạn đã đăng ký tư vấn Gcalls' && /sẽ liên hệ tư vấn/.test(tp.text), `${tp.h1} | ${tp.text.trim().slice(0, 90)}`)
      check('thankyou.no_pii_on_page', piiIn(await page.content()).length === 0)
      await page.screenshot({ path: path.join(SHOTS, 'thankyou.after-submit.1280.png') })
    }
    await ctx.close()
  }

  // Anonymous checks run BEFORE any admin login: Playground keeps auth cookies server-side.
  /* -------------------------------------------------- thank-you page itself */
  for (const w of [390, 1280]) {
    const ctx = await newCtx({ viewport: { width: w, height: w < 768 ? 844 : 900 } }); const p = await ctx.newPage()
    await p.goto(`${BASE}/cam-on-dang-ky/?email=leak.person%40example.invalid`, { waitUntil: 'networkidle' })
    const d = await p.evaluate(() => ({ adminBar: !!document.getElementById('wpadminbar'), mode: document.querySelector('header[data-gcalls-menu-mode]')?.dataset.gcallsMenuMode, html: document.documentElement.outerHTML, ov: document.documentElement.scrollWidth - document.documentElement.clientWidth }))
    await p.screenshot({ path: path.join(SHOTS, `thankyou.${w}.png`) })
    check(`thankyou.${w}.layout_anonymous`, !d.adminBar && d.mode === (w >= 1024 ? 'desktop' : 'button') && d.ov <= 0, `adminBar=${d.adminBar} mode=${d.mode} overflow=${d.ov}`)
    check(`thankyou.${w}.query_not_echoed`, piiIn(d.html).length === 0, [...d.html.matchAll(/.{0,140}leak\.person.{0,40}/g)].map((x) => x[0]).join(' ||| ').slice(0, 600))
    await ctx.close()
  }
  const sm = await http('GET', '/wp-sitemap.xml')
  let smText = sm.text
  for (const u of [...smText.matchAll(/<loc>([^<]+)<\/loc>/g)].map((x) => x[1])) smText += (await http('GET', new URL(u).pathname + new URL(u).search)).text
  check('thankyou.not_in_sitemap', !smText.includes('cam-on-dang-ky'), `sitemap HTTP ${sm.status}, ${smText.length} bytes scanned`)
  { const ctx = await newCtx({ javaScriptEnabled: false }); const p = await ctx.newPage(); await p.goto(`${BASE}/cam-on-dang-ky/`, { waitUntil: 'load' })
    const t = await p.evaluate(() => document.querySelector('.gcalls-boot-page')?.textContent ?? '')
    check('thankyou.no_js_readable', /Cảm ơn bạn đã đăng ký tư vấn Gcalls/.test(t) && /sẽ liên hệ tư vấn/.test(t)); await ctx.close() }

  /* -------------------------------------------------- admin shows origin next to the label */
  const admin = await newCtx({ viewport: { width: 1600, height: 1000 } })
  await admin.request.post(`${BASE}/wp-json/gcalls-acc/v1/login`, { data: { user: 'admin' } })
  const ap = await admin.newPage()
  await ap.goto(`${BASE}/wp-admin/admin.php?page=gcalls-crm-all`, { waitUntil: 'networkidle' })
  const heads = await ap.locator('table.widefat thead tr > *').allInnerTexts()
  const srcIdx = heads.findIndex((h) => h.trim() === 'Nguồn')
  const cells = {}
  for (const r of await ap.locator('table.widefat tbody tr').all()) {
    const tds = await r.locator('> *').allInnerTexts()
    cells[tds[1]?.trim()] = tds[srcIdx]?.trim()
  }
  for (const c of CASES) {
    const want = c.origin ? `${c.label} — ${c.origin}` : `${c.label} — không có UTM/referrer`
    check(`admin.source_cell.${c.id}`, cells[rows[c.id].lead_code] === want, cells[rows[c.id].lead_code])
  }
  await ap.screenshot({ path: path.join(SHOTS, 'admin.lead-list.sources.png'), fullPage: true })
  // A row saved by 0.1.2 (label Other/Unknown, utm_source=chatgpt.com, like the production test
  // lead) is not rewritten; the Admin now shows the stored origin next to its old label.
  const legacy = rows.unknown_utm
  await http('POST', '/wp-json/gcalls-acc/v1/legacy', { body: { id: Number(legacy.id), utm_source: 'chatgpt.com', utm_medium: '' } })
  await ap.reload({ waitUntil: 'networkidle' })
  let legacyCell = ''
  for (const r of await ap.locator('table.widefat tbody tr').all()) { const tds = await r.locator('> *').allInnerTexts(); if (tds[1]?.trim() === legacy.lead_code) legacyCell = tds[srcIdx]?.trim() }
  const legacyRow = (await attr()).find((r) => r.id === legacy.id)
  check('legacy.label_kept_origin_shown', legacyCell === 'Other/Unknown — utm_source=chatgpt.com' && legacyRow.lead_source === 'Other/Unknown', legacyCell)
  const dbv = fs.readFileSync(path.join(PL, 'gcalls-crm/includes/class-schema.php'), 'utf8').match(/DB_VERSION\s*=\s*'?(\d+)/)?.[1]
  check('legacy.no_migration', dbv === '4', `DB_VERSION=${dbv} (0.1.2 = 4): no upgrade step rewrites existing rows`)

  /* -------------------------------------------------- DB write fails: no redirect, content kept */
  await http('POST', '/wp-json/gcalls-acc/v1/fail', { body: { on: true } })
  const fctx = await newCtx(); const fp = await fctx.newPage()
  await fp.goto(`${BASE}/lien-he/?utm_source=chatgpt.com`, { waitUntil: 'networkidle' })
  const P8 = person(8); await fill(fp, P8)
  const beforeFail = (await state()).leads
  await fp.locator('form[data-lead-form] button[type=submit]').click()
  await fp.locator('form[data-lead-form][data-lead-state=server]').waitFor({ timeout: 30000 })
  const kept = await fp.evaluate(() => { const f = document.querySelector('form[data-lead-form]'); return { n: f.full_name.value, e: f.email.value, c: f.consent.checked, url: location.href } })
  check('dbfail.no_redirect', new URL(kept.url).pathname === '/lien-he/', kept.url)
  check('dbfail.no_row', (await state()).leads === beforeFail)
  check('dbfail.form_kept', kept.n === P8.name && kept.e === P8.email && kept.c)
  await fp.screenshot({ path: path.join(SHOTS, 'dbfail.lien-he.kept.png') })
  await http('POST', '/wp-json/gcalls-acc/v1/fail', { body: { on: false } })
  const thanks2 = fp.waitForURL(`${BASE}/cam-on-dang-ky/`, { timeout: 30000 })
  await fp.locator('form[data-lead-form] button[type=submit]').click()
  await thanks2
  st = await state()
  check('dbfail.retry_saves_once_then_redirects', st.leads === beforeFail + 1 && st.counts[st.counts.length - 1] === 1, `leads=${st.leads} count=${st.counts.at(-1)}`)
  await fctx.close()

  /* -------------------------------------------------- thank-you OFF: in-place success, 404 */
  await http('POST', '/wp-json/gcalls-acc/v1/flag', { body: { flag: 'thankyou', on: false } })
  check('thankyou_off.page_404', (await http('GET', '/cam-on-dang-ky/')).status === 404)
  { const ctx = await newCtx(); const p = await ctx.newPage(); await p.goto(`${BASE}/lien-he/`, { waitUntil: 'networkidle' })
    await fill(p, person(9)); await p.locator('form[data-lead-form] button[type=submit]').click()
    await p.getByText('Gcalls đã nhận đăng ký và sẽ liên hệ tư vấn').waitFor({ timeout: 30000 })
    check('thankyou_off.success_in_place', new URL(p.url()).pathname === '/lien-he/', p.url()); await ctx.close() }
  await http('POST', '/wp-json/gcalls-acc/v1/flag', { body: { flag: 'thankyou', on: true } })

  /* -------------------------------------------------- lock + whole-run PII scans */
  st = await state()
  check('lock.still_no_outbound', st.outbound_crm === 0 && st.mail === 0 && st.jobs === 0 && st.email_status.join() === 'disabled' && st.lark_status.join() === 'disabled' && st.hubspot_status.join() === 'not_synced',
    `crm_http=${st.outbound_crm} mail=${st.mail} jobs=${st.jobs} email=${st.email_status} lark=${st.lark_status} hubspot=${st.hubspot_status}`)
  check('scan.external_requests_no_pii', external.every((e) => piiIn(e.url + e.post).length === 0), `${external.length} external requests, all aborted`)
  check('scan.console_no_pii', consoleLines.every((l) => piiIn(l).length === 0), `${consoleLines.length} lines`)
  const dirty = (u) => u.startsWith(BASE + '/lien-he/?utm_source=leak') || u.startsWith(BASE + '/cam-on-dang-ky/?email=leak')
  const badNavs = navs.filter((u) => !dirty(u) && piiIn(u).length > 0)
  check('scan.navigated_urls_no_form_pii', badNavs.length === 0, badNavs.join(' ; ') || `${navs.length} navigations (the two deliberately dirty test URLs excluded)`)
  fs.writeFileSync(path.join(EV, 'ATTRIBUTION-ROWS.json'), JSON.stringify(await attr(), (k, v) => (k === 'lead_code' ? undefined : v), 2))
} catch (e) { check('runner.exception', false, String(e?.stack ?? e).split('\n').slice(0, 3).join(' | ')) } finally {
  await browser?.close(); await stop(); clearTimeout(cap)
  try { const out = fs.readFileSync(path.join(EV, 'playground.out'), 'utf8'); check('log.playground_stdout_no_pii', piiIn(out).length === 0, `${out.length} bytes`) } catch { /* none */ }
  fs.writeFileSync(path.join(EV, 'RESULTS.json'), JSON.stringify(results, null, 2))
  const pass = results.filter((r) => r.ok).length
  console.log(`\n${pass}/${results.length} PASS`)
  process.exit(pass === results.length ? 0 : 1)
}
