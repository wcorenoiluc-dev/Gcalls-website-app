#!/usr/bin/env node
/**
 * Gcalls CRM storage-only acceptance (CRM 0.1.1 + Shell /lien-he/ form).
 *
 *   node wordpress/tests/crm/acceptance-storage-only/run.mjs --scratch <dir> --evidence <dir>
 *
 * 1. Packages gcalls-crm and gcalls-react-shell into deterministic ZIPs and inspects them.
 * 2. Boots a throwaway Playground (127.0.0.1 only, outbound refused at Node and PHP) with the
 *    plugins installed FROM THOSE ZIPS, every CRM flag stored ON (the lock must hold).
 * 3. Drives /lien-he/ in headless Chrome with fake data and checks DB, wp-admin, permissions,
 *    logs and analytics traffic. Nothing here touches a real host.
 */
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../../../..')
const arg = (k, d) => {
  const eq = process.argv.find((x) => x.startsWith(k + '='))
  if (eq) return eq.slice(k.length + 1)
  const i = process.argv.indexOf(k)
  return i >= 0 ? process.argv[i + 1] : d
}
// Negative controls (the run MUST fail): --break=log puts wpdb's SQL error logging back;
// --break=lock lifts the storage-only lock with a mu-plugin.
const BREAK = arg('--break', '')
const S = path.resolve(arg('--scratch'))
const EV = path.resolve(arg('--evidence'))
const CLI = path.join(ROOT, 'node_modules/@wp-playground/cli/cli.js')
if (!S || !EV || fs.existsSync(path.join(S, 'site'))) { console.error('need fresh --scratch and --evidence'); process.exit(2) }
fs.mkdirSync(EV, { recursive: true })

const results = []
const check = (id, ok, detail = '') => { results.push({ id, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id}${detail ? ' — ' + detail : ''}`) }
const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', ...opts })

// Fake visitor data. Every spelling the stack could log it in is a scan needle.
const P1 = { name: 'Nguyễn Thử Nghiệm Acc', email: 'acc.lead+1@example.invalid', phone: '0912 000 111', msg: 'Nhu cau thu nghiem ACCMSG123' }
const P3 = { name: 'Lê Lỗi Lưu Acc', email: 'acc.lead+3@example.invalid', phone: '0987 000 333', msg: 'Thu loi DB ACCMSG789' }
const NEEDLES = [
  'Thử Nghiệm', 'Lỗi Lưu', 'acc.lead', 'acc.lead%2B', '912000111', '0912 000 111', '0912000111', '0912%20000', '987000333', '0987 000 333', 'ACCMSG',
  encodeURIComponent('Thử'), 'Th\\u1eed',
]
const piiIn = (text) => NEEDLES.filter((n) => String(text).includes(n))

/* ------------------------------------------------------------ 1. packages */
const PKG = path.join(S, 'pkg'); fs.mkdirSync(PKG, { recursive: true })
function pack(slug) {
  const stage = path.join(S, 'stage', slug)
  fs.mkdirSync(path.dirname(stage), { recursive: true })
  fs.cpSync(path.join(ROOT, 'wordpress/wp-content/plugins', slug), stage, { recursive: true })
  sh('find', [stage, '-name', '.DS_Store', '-delete'])
  if (BREAK === 'log' && slug === 'gcalls-crm') {
    const f = path.join(stage, 'includes/class-leads.php')
    const src = fs.readFileSync(f, 'utf8')
    const broken = src.replace('$prev_suppress = $wpdb->suppress_errors( true );', '$prev_suppress = $wpdb->suppress_errors( false );')
    if (broken === src) throw new Error('break=log did not apply')
    fs.writeFileSync(f, broken)
  }
  sh('find', [stage, '-exec', 'touch', '-h', '-t', '202611300000', '{}', '+'])
  const zip = path.join(PKG, `${slug}.zip`)
  const files = sh('find', [slug, '-type', 'f'], { cwd: path.dirname(stage) }).trim().split('\n').sort()
  execFileSync('zip', ['-X', '-D', '-q', zip, '-@'], { cwd: path.dirname(stage), input: files.join('\n') })
  return { zip, files, sha: sh('shasum', ['-a', '256', zip]).split(' ')[0] }
}
// --crm-zip / --shell-zip: accept the exact release ZIPs instead of packing the working tree.
function given(slug, zip) {
  const files = sh('zipinfo', ['-1', zip]).trim().split('\n').filter((f) => !f.endsWith('/')).sort()
  const stageRoot = path.join(S, 'stage'); fs.mkdirSync(stageRoot, { recursive: true })
  sh('unzip', ['-q', '-o', zip, '-d', stageRoot])
  const copy = path.join(PKG, `${slug}.zip`); fs.copyFileSync(zip, copy)
  return { zip: copy, files, sha: sh('shasum', ['-a', '256', copy]).split(' ')[0] }
}
const CRM_ZIP = arg('--crm-zip', ''); const SHELL_ZIP = arg('--shell-zip', '')
if ((CRM_ZIP || SHELL_ZIP) && BREAK === 'log') throw new Error('--break=log needs the working tree')
const crm = CRM_ZIP ? given('gcalls-crm', path.resolve(CRM_ZIP)) : pack('gcalls-crm')
const shell = SHELL_ZIP ? given('gcalls-react-shell', path.resolve(SHELL_ZIP)) : pack('gcalls-react-shell')
fs.writeFileSync(path.join(EV, 'PACKAGES.txt'), [crm, shell].map((p) => `${p.sha}  ${path.basename(p.zip)}\n${p.files.map((f) => '  ' + f).join('\n')}`).join('\n\n') + '\n')
for (const p of [crm, shell]) {
  const name = path.basename(p.zip)
  const bad = p.files.filter((f) => /(^|\/)(tests?|__tests__|fixtures?)\/|harness|acceptance|seed\.php|\.mjs$|\.map$/i.test(f))
  check(`package.${name}.no_test_files`, bad.length === 0, bad.length ? bad.join(', ') : `${p.files.length} files`)
  const grep = (re) => { try { return sh('grep', ['-rlE', re, path.join(S, 'stage', name.replace('.zip', ''))]).trim() } catch { return '' } }
  const hits = grep("gcalls-crm-test|gcrmt_|gcalls-acc|['\"/]dump['\"/]")
  check(`package.${name}.no_harness_or_dump_route`, hits === '', hits || 'no gcalls-crm-test / gcrmt_ / gcalls-acc / dump')
}
const CRM_VERSION = (fs.readFileSync(path.join(S, 'stage/gcalls-crm/gcalls-crm.php'), 'utf8').match(/Version:\s+(\S+)/) || [])[1]
check('package.crm.version', /^0\.1\.[23]$/.test(CRM_VERSION ?? ''), CRM_VERSION)
// From 0.1.3 the thank-you page is a local, switchable page (not locked). This suite keeps
// testing the in-place success path, so it stores that one flag OFF; phase-a covers it ON.
const FLAGS_OFF = CRM_VERSION === '0.1.2' ? [] : ['thankyou']

/* ------------------------------------------------------------ 2. site */
const SITE = path.join(S, 'site'); const PL = path.join(SITE, 'plugins'); const MU = path.join(SITE, 'mu'); const SEED = path.join(SITE, 'seed')
for (const d of [PL, MU, SEED]) fs.mkdirSync(d, { recursive: true })
for (const p of [crm, shell]) sh('unzip', ['-q', p.zip, '-d', PL])
for (const slug of ['gcalls-core', 'gcalls-measurement']) fs.cpSync(path.join(ROOT, 'wordpress/wp-content/plugins', slug), path.join(PL, slug), { recursive: true })
fs.cpSync(path.join(ROOT, 'wordpress/wp-content/themes/gcalls-theme'), path.join(SITE, 'theme'), { recursive: true })
fs.copyFileSync(path.join(ROOT, 'wordpress/wp-content/mu-plugins/gcalls-i18n-guard.php'), path.join(MU, 'gcalls-i18n-guard.php'))
fs.copyFileSync(path.join(HERE, '000-acceptance-guard.php'), path.join(MU, '000-acceptance-guard.php'))
fs.copyFileSync(path.join(HERE, 'seed.php'), path.join(SEED, 'seed.php'))
fs.writeFileSync(path.join(SEED, 'flags-off.txt'), FLAGS_OFF.join('\n') + '\n')
if (BREAK === 'lock') fs.writeFileSync(path.join(MU, '001-break-lock.php'), "<?php define( 'GCALLS_CRM_STORAGE_ONLY', false );\n")
if (BREAK) console.log(`NEGATIVE CONTROL --break=${BREAK}: this run must FAIL`)
fs.writeFileSync(path.join(SEED, 'blueprint.json'), JSON.stringify({ preferredVersions: { php: '8.3', wp: '7.1.5' }, steps: [{ step: 'runPHP', code: "<?php require '/seed/seed.php';" }] }))

let PORT = 0
for (let p = 9870; p <= 9899; p++) { try { sh('lsof', ['-nP', `-iTCP:${p}`, '-sTCP:LISTEN']) } catch { PORT = p; break } }
if (!PORT) { console.error('no free port'); process.exit(3) }
const BASE = `http://127.0.0.1:${PORT}`
const m = (a, b) => ['--mount', `${a}:${b}`]
const pgArgs = [path.join(HERE, 'wrapper.mjs'), CLI, path.join(EV, 'NET-STATS.json'), 'server', '--port', String(PORT), '--php', '8.3', '--wp', '7.1.5',
  ...['gcalls-crm', 'gcalls-react-shell', 'gcalls-core', 'gcalls-measurement'].flatMap((x) => m(path.join(PL, x), `/wordpress/wp-content/plugins/${x}`)),
  ...m(path.join(SITE, 'theme'), '/wordpress/wp-content/themes/gcalls-theme'), ...m(MU, '/wordpress/wp-content/mu-plugins'), ...m(SEED, '/seed'),
  '--blueprint', path.join(SEED, 'blueprint.json')]
const pgOut = fs.openSync(path.join(EV, 'playground.out'), 'w')
const pg = spawn(process.execPath, pgArgs, { cwd: S, stdio: ['ignore', pgOut, pgOut] })
let stopped = false
const stop = async () => { if (stopped) return; stopped = true; pg.kill('SIGTERM'); for (let i = 0; i < 15 && pg.exitCode === null; i++) await new Promise((r) => setTimeout(r, 1000)); if (pg.exitCode === null) pg.kill('SIGKILL') }
const hardCap = setTimeout(() => { console.error('hard cap'); stop().then(() => process.exit(4)) }, 15 * 60 * 1000)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function http(method, p, { body, headers = {}, cookie } = {}) {
  const res = await fetch(BASE + p, { method, redirect: 'manual', headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
  const text = await res.text(); let json = null; try { json = JSON.parse(text) } catch { /* html */ }
  return { status: res.status, text, json, headers: res.headers }
}
const state = async () => (await http('GET', '/wp-json/gcalls-acc/v1/state')).json

let browser
try {
  const t0 = Date.now(); let ready = false
  while (Date.now() - t0 < 300000) {
    if (pg.exitCode !== null) break
    try { if ((await fetch(BASE + '/wp-json/')).status === 200 && fs.existsSync(path.join(SEED, 'seed.txt'))) { ready = true; break } } catch { /* booting */ }
    await sleep(3000)
  }
  check('boot.ready', ready, `${Math.round((Date.now() - t0) / 1000)}s port ${PORT}`)
  if (!ready) throw new Error('boot failed')
  const seedTxt = fs.readFileSync(path.join(SEED, 'seed.txt'), 'utf8')
  check('boot.plugins_active', !/inactive|ERR/.test(seedTxt), seedTxt.replace(/\n/g, ' '))

  /* -------------------------------------------------------- 3. lock state */
  let st = await state()
  fs.writeFileSync(path.join(EV, 'STATE-0.json'), JSON.stringify(st, null, 2))
  check('lock.storage_only_on', st.storage_only === true && st.crm_version === CRM_VERSION)
  check('lock.all_flags_stored_on', st.stored_flags_on.length === 8 - FLAGS_OFF.length, st.stored_flags_on.join(','))
  const eff = Object.entries(st.effective_flags).filter(([, v]) => v).map(([k]) => k)
  check('lock.only_public_form_effective', eff.length === 1 && eff[0] === 'public_form', eff.join(','))
  check('lock.no_cron_event', st.cron_scheduled === false)
  check('routes.no_test_or_dump', !st.harness_loaded && st.crm_routes.every((r) => !/dump|gcalls-crm-test/.test(r)), st.crm_routes.join(' '))
  const thanks = await http('GET', '/cam-on-dang-ky/')
  check('thankyou.page_off', thanks.status === 404, `HTTP ${thanks.status}`)

  /* -------------------------------------------------------- 4. browser */
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const external = []; const consoleLines = []; const urlsSeen = []; const crmResponses = []
  const watch = (ctx) => {
    ctx.route('**/*', (route) => {
      const u = new URL(route.request().url())
      if (u.hostname === '127.0.0.1') return route.continue()
      external.push({ url: route.request().url(), post: route.request().postData() ?? '' })
      return route.abort()
    })
    ctx.on('page', (pg2) => {
      pg2.on('console', (msg) => consoleLines.push(msg.text()))
      pg2.on('framenavigated', (f) => urlsSeen.push(f.url()))
      pg2.on('response', async (r) => { if (r.url().includes('/gcalls-crm/v1/leads')) crmResponses.push({ status: r.status(), body: await r.text().catch(() => '') }) })
    })
  }
  const anon = await browser.newContext(); watch(anon)
  const page = await anon.newPage()
  let lastPayload = null
  page.on('request', (r) => { if (r.url().includes('/gcalls-crm/v1/leads') && r.method() === 'POST') lastPayload = r.postData() })

  async function fill(p, person) {
    const f = p.locator('form[data-lead-form]')
    await f.locator('input[name=full_name]').fill(person.name)
    await f.locator('input[name=email]').fill(person.email)
    await f.locator('input[name=phone]').fill(person.phone)
    await f.locator('select[name=interest_product]').selectOption('gcalls_plus_webphone')
    await f.locator('textarea[name=message]').fill(person.msg)
    await f.locator('input[name=consent]').check()
    await sleep(3500) // a human pace: not "filled in under 3 s"
  }
  const successText = 'Gcalls đã nhận đăng ký và sẽ liên hệ tư vấn'

  // 4a. success, with UTM already on the URL (stored as is; no new tracking).
  await page.goto(`${BASE}/lien-he/?utm_source=facebook&utm_medium=cpc&utm_campaign=acc_campaign`, { waitUntil: 'networkidle' })
  check('ui.form_rendered', await page.locator('form[data-lead-form] input[name=full_name]').count() === 1)
  check('ui.privacy_link_and_consent', await page.locator('form[data-lead-form] a[href="/chinh-sach-bao-mat/"]').count() === 1 && await page.locator('form[data-lead-form] input[name=consent][required]').count() === 1)
  await fill(page, P1)
  await page.locator('form[data-lead-form] button[type=submit]').click()
  await page.getByText(successText).waitFor({ timeout: 30000 })
  const code1 = (await page.locator('[data-lead-code]').textContent())?.trim()
  st = await state()
  check('submit.success_after_db', st.leads === 1 && /^GC-\d{6}-[A-Z0-9]{5}$/.test(code1 ?? ''), `leads=${st.leads} code=${code1}`)
  check('submit.url_unchanged', page.url().endsWith('/lien-he/?utm_source=facebook&utm_medium=cpc&utm_campaign=acc_campaign'), page.url())
  const payload1 = JSON.parse(lastPayload)

  // 4b. admin list: exactly one row, right fields.
  const admin = await browser.newContext(); watch(admin)
  const ap = await admin.newPage()
  await admin.request.post(`${BASE}/wp-json/gcalls-acc/v1/login`, { data: { user: 'admin' } })
  await ap.goto(`${BASE}/wp-admin/admin.php?page=gcalls-crm-all`, { waitUntil: 'load' })
  const menuOk = await ap.locator('#adminmenu a', { hasText: 'Đăng ký website' }).count()
  const rows = ap.locator('table.widefat tbody tr', { hasText: code1 })
  check('admin.menu_dang_ky_website', menuOk === 1)
  check('admin.exactly_one_row', await rows.count() === 1 && await ap.locator('table.widefat tbody tr').count() === 1)
  const rowText = (await rows.first().innerText()).replace(/\s+/g, ' ')
  const want = [P1.name, P1.email, '0912 000 111', 'Gcalls Plus Webphone', 'ACCMSG123', 'Facebook', 'disabled']
  check('admin.row_fields', want.every((w) => rowText.includes(w)), want.filter((w) => !rowText.includes(w)).join(',') || 'name,email,phone,product,need,source,disabled')
  await rows.first().locator('a', { hasText: 'Xem' }).click(); await ap.waitForLoadState('load')
  const detail = (await ap.locator('table.widefat').first().innerText()).replace(/\s+/g, ' ')
  const dWant = ['form_page_url http://127.0.0.1:' + PORT + '/lien-he/', 'utm_source facebook', 'utm_medium cpc', 'utm_campaign acc_campaign', 'created_at 20', 'consent 1']
  check('admin.detail_page_time_utm', dWant.every((w) => detail.includes(w)), dWant.filter((w) => !detail.includes(w)).join(' | ') || 'page, time, utm, consent')

  // 5. The approved counting rule. Window = 10 minutes from the FIRST submission,
  //    keyed on email + phone + product. Four cases, each with the row count AND
  //    the counter asserted, because "one row" alone would also pass if the
  //    counter silently stayed at 1.
  const hdr = { origin: BASE }
  const resend = (over = {}) => ({ ...payload1, submission_uuid: crypto.randomUUID(), form_opened_at: Date.now() - 10000, ...over })

  // 5a. retry of the same submission_uuid: same answer, no row, no count.
  const replay = await http('POST', '/wp-json/gcalls-crm/v1/leads', { body: payload1, headers: hdr })
  st = await state()
  check('dedupe.same_uuid_replay', replay.status === 200 && replay.json?.replay === true && replay.json?.lead_code === code1 && st.leads === 1 && st.counts[0] === 1,
    `HTTP ${replay.status} leads=${st.leads} counts=${st.counts}`)

  // 5b. eight retries of ONE uuid arriving together: still one send.
  const sameUuid = resend()
  const racedSame = await Promise.all(Array.from({ length: 8 }, () => http('POST', '/wp-json/gcalls-crm/v1/leads', { body: sameUuid, headers: hdr })))
  st = await state()
  check('dedupe.8_concurrent_same_uuid_counts_once', st.leads === 1 && st.counts[0] === 2 && new Set(racedSame.map((r) => r.json?.lead_code)).size === 1,
    `leads=${st.leads} counts=${st.counts} codes=${new Set(racedSame.map((r) => r.json?.lead_code)).size}`)

  // 5c. eight DIFFERENT uuids at the same moment: one row, counter +8.
  const before = st.counts[0]
  const racedDiff = await Promise.all(Array.from({ length: 8 }, () => http('POST', '/wp-json/gcalls-crm/v1/leads', { body: resend(), headers: hdr })))
  st = await state()
  check('dedupe.8_concurrent_diff_uuid_one_row', st.leads === 1 && st.counts[0] === before + 8 && new Set(racedDiff.map((r) => r.json?.lead_code)).size === 1,
    `leads=${st.leads} counts=${st.counts} (was ${before}) codes=${new Set(racedDiff.map((r) => r.json?.lead_code)).size}`)
  check('dedupe.first_lead_not_overwritten', (await http('POST', '/wp-json/gcalls-acc/v1/age', { body: { lead_code: code1, seconds: 0 } })).json?.age_seconds < 600)

  // 5c-bis. The window must NOT slide forward when a repeat is counted.
  //   Age the lead to 590 s (still open) -> a send is counted into it. Age it by a
  //   further 20 s: anchored on the FIRST send it is now 610 s old and closed, but
  //   an implementation that re-stamps created_at on every repeat would read 20 s
  //   and keep absorbing. The two behaviours only diverge here, which is why this
  //   case exists: without it, moving the anchor to the last send passes the suite.
  const beforeSlide = (await state()).counts[0]
  // Set the age absolutely: by now this lead is already tens of seconds old from the
  // steps above, so SUBTRACTING 590 would push it past the window and test nothing.
  await http('POST', '/wp-json/gcalls-acc/v1/age', { body: { lead_code: code1, age_seconds: 590 } })
  await http('POST', '/wp-json/gcalls-crm/v1/leads', { body: resend(), headers: hdr })
  st = await state()
  check('dedupe.inside_window_at_590s_counts', st.leads === 1 && st.counts[0] === beforeSlide + 1, `leads=${st.leads} counts=${st.counts}`)
  await http('POST', '/wp-json/gcalls-acc/v1/age', { body: { lead_code: code1, seconds: 20 } })
  const afterSlide = await http('POST', '/wp-json/gcalls-crm/v1/leads', { body: resend(), headers: hdr })
  st = await state()
  check('dedupe.window_not_extended_by_repeat',
    st.leads === 2 && afterSlide.status === 201 && st.counts[0] === beforeSlide + 1 && st.counts[1] === 1,
    `leads=${st.leads} counts=${st.counts} HTTP ${afterSlide.status}`)
  const slideCode = afterSlide.json?.lead_code

  // 5d. a different product is a different request: new row, counter starts at 1.
  const otherProduct = resend({ interested_products: ['gcalls_cx'] })
  const rDiffProd = await http('POST', '/wp-json/gcalls-crm/v1/leads', { body: otherProduct, headers: hdr })
  st = await state()
  check('dedupe.different_product_is_new_lead', st.leads === 3 && rDiffProd.status === 201 && st.counts[2] === 1 && rDiffProd.json?.lead_code !== code1,
    `leads=${st.leads} counts=${st.counts} HTTP ${rDiffProd.status}`)

  // 5e. the boundary. Age the first lead to exactly 600 s: "less than 10 minutes"
  //     is over, so the next send is a new lead and must NOT be counted as a repeat.
  const aged = await http('POST', '/wp-json/gcalls-acc/v1/age', { body: { lead_code: slideCode, seconds: 600 } })
  // Prove the clock really moved before trusting what the boundary test concludes:
  // a helper that silently did nothing would make "new lead" pass for the wrong reason.
  // Judged on the timestamps, not on rows_affected: SQLite reports 0 rows for an
  // UPDATE that did change the row, so rows_affected would fail a working fixture.
  check('dedupe.boundary_fixture_actually_aged', aged.json?.shifted_by === 600 && aged.json?.age_seconds >= 600,
    JSON.stringify(aged.json))
  const atBoundary = await http('POST', '/wp-json/gcalls-crm/v1/leads', { body: resend(), headers: hdr })
  st = await state()
  const code1b = atBoundary.json?.lead_code
  check('dedupe.exactly_10_minutes_is_new_lead', st.leads === 4 && atBoundary.status === 201 && code1b !== code1 && st.counts[3] === 1,
    `age=${aged.json?.age_seconds}s leads=${st.leads} counts=${st.counts} HTTP ${atBoundary.status}`)
  check('dedupe.earlier_leads_untouched', st.counts[0] === beforeSlide + 1, `first lead counter still ${st.counts[0]}`)

  // 5f. inside the NEW window the counting starts again on the new row only.
  const afterBoundary = await http('POST', '/wp-json/gcalls-crm/v1/leads', { body: resend(), headers: hdr })
  st = await state()
  check('dedupe.new_window_counts_on_new_row', st.leads === 4 && st.counts[3] === 2 && afterBoundary.json?.lead_code === code1b,
    `leads=${st.leads} counts=${st.counts}`)
  check('dedupe.slots_increment_per_identity', st.slots[0] === 0 && st.slots[1] === 1 && st.slots[3] === 2, `slots=${st.slots}`)

  // 6. the counter is visible to the owner in wp-admin, on the row and the detail page.
  await ap.goto(`${BASE}/wp-admin/admin.php?page=gcalls-crm-all`, { waitUntil: 'load' })
  const headers = (await ap.locator('table.widefat thead').innerText()).replace(/\s+/g, ' ')
  const rowFirst = (await ap.locator('table.widefat tbody tr', { hasText: code1 }).innerText()).replace(/\s+/g, ' ')
  check('admin.counter_column_present', headers.includes('Số lượt gửi'), headers)
  check('admin.counter_value_on_row', new RegExp(`\\b${beforeSlide + 1}\\b`).test(rowFirst), rowFirst)
  check('admin.rows_match_db', await ap.locator('table.widefat tbody tr').count() === st.leads, `admin=${await ap.locator('table.widefat tbody tr').count()} db=${st.leads}`)
  const detailHref = await ap.locator('table.widefat tbody tr', { hasText: code1 }).locator('a').first().getAttribute('href')
  await ap.goto(new URL(detailHref, BASE).toString(), { waitUntil: 'load' })
  check('admin.counter_on_detail', (await ap.locator('h2').first().innerText()).includes(`Số lượt gửi: ${beforeSlide + 1}`), (await ap.locator('h2').first().innerText()).trim())

  // 7. DB write fails → error shown, form content kept, no success; retry after recovery saves once.
  await http('POST', '/wp-json/gcalls-acc/v1/fail', { body: { on: true } })
  const p3 = await anon.newPage()
  await p3.goto(`${BASE}/lien-he/`, { waitUntil: 'networkidle' })
  await fill(p3, P3)
  crmResponses.length = 0
  await p3.locator('form[data-lead-form] button[type=submit]').click()
  await p3.locator('form[data-lead-form][data-lead-state=server]').waitFor({ timeout: 30000 })
  const kept = await p3.evaluate(() => { const f = document.querySelector('form[data-lead-form]'); return { n: f.full_name.value, e: f.email.value, ph: f.phone.value, m: f.message.value, c: f.consent.checked, p: f.interest_product.value } })
  st = await state()
  const failResp = crmResponses[0] ?? {}
  check('dbfail.http_500_storage_failed', failResp.status === 500 && JSON.parse(failResp.body || '{}').code === 'storage_failed', `HTTP ${failResp.status}`)
  check('dbfail.public_error_has_no_pii', piiIn(failResp.body).length === 0, failResp.body)
  check('dbfail.no_success_no_row', st.leads === 4 && await p3.getByText(successText).count() === 0)
  check('dbfail.form_content_kept', kept.n === P3.name && kept.e === P3.email && kept.ph.replace(/\s/g, '') === P3.phone.replace(/\s/g, '') && kept.m === P3.msg && kept.c && kept.p === 'gcalls_plus_webphone', JSON.stringify({ ...kept, n: !!kept.n, e: !!kept.e, ph: !!kept.ph, m: !!kept.m }))
  check('dbfail.error_message_visible', await p3.locator('[role=alert]', { hasText: 'Chưa gửi được yêu cầu' }).count() === 1)
  await http('POST', '/wp-json/gcalls-acc/v1/fail', { body: { on: false } })
  await p3.locator('form[data-lead-form] button[type=submit]').click()
  await p3.getByText(successText).waitFor({ timeout: 30000 })
  st = await state()
  check('dbfail.retry_saves_once', st.leads === 5)

  // 8. privacy page unpublished → no form, endpoint refuses; republished → back.
  await http('POST', '/wp-json/gcalls-acc/v1/privacy', { body: { publish: false } })
  const p4 = await anon.newPage(); await p4.goto(`${BASE}/lien-he/`, { waitUntil: 'networkidle' })
  const closed = await http('POST', '/wp-json/gcalls-crm/v1/leads', { body: { ...payload1, submission_uuid: crypto.randomUUID() }, headers: hdr })
  check('privacy.gate_closes_form', await p4.locator('[data-lead-notice=disabled]').count() === 1 && await p4.locator('form[data-lead-form]').count() === 0 && closed.status === 503 && closed.json?.code === 'privacy_policy_missing', `HTTP ${closed.status}`)
  await http('POST', '/wp-json/gcalls-acc/v1/privacy', { body: { publish: true } })
  st = await state()
  check('privacy.refused_submit_not_stored', st.leads === 5)

  // 9. permissions: non-CRM roles and anonymous cannot see leads.
  for (const role of ['editor', 'author', 'contributor', 'subscriber']) {
    const ctx = await browser.newContext(); watch(ctx)
    await ctx.request.post(`${BASE}/wp-json/gcalls-acc/v1/login`, { data: { user: `acc_${role}` } })
    const pp = await ctx.newPage()
    const res = await pp.goto(`${BASE}/wp-admin/admin.php?page=gcalls-crm-all`, { waitUntil: 'load' })
    const body = await pp.content()
    const res2 = await pp.goto(`${BASE}/wp-admin/admin.php?page=gcalls-crm&lead=1`, { waitUntil: 'load' })
    const body2 = await pp.content()
    check(`perm.${role}_cannot_list`, ![code1, code1b].some((c) => body.includes(c) || body2.includes(c)) && piiIn(body + body2).length === 0 && res.status() >= 400 && res2.status() >= 400, `HTTP ${res.status()}/${res2.status()}`)
    await ctx.close()
  }
  const anonAdmin = await http('GET', '/wp-admin/admin.php?page=gcalls-crm-all')
  fs.writeFileSync(path.join(EV, 'ANON-ADMIN.txt'), `HTTP ${anonAdmin.status}\nlocation=${anonAdmin.headers.get('location') ?? ''}\ntitle=${(anonAdmin.text.match(/<title>([^<]*)/) ?? [])[1] ?? ''}\nbody_head=${anonAdmin.text.replace(/\s+/g, ' ').slice(0, 400)}\n`)
  check('perm.anonymous_cannot_list', [302, 401, 403].includes(anonAdmin.status) && ![code1, code1b].some((c) => anonAdmin.text.includes(c)) && piiIn(anonAdmin.text).length === 0, `HTTP ${anonAdmin.status} ${anonAdmin.headers.get('location') ?? ''}`)
  const noList = await http('GET', '/wp-json/gcalls-crm/v1/leads')
  const health = await http('GET', '/wp-json/gcalls-crm/v1/health')
  check('perm.no_public_read_route', noList.status === 404 && [401, 403].includes(health.status) && piiIn(noList.text + health.text).length === 0, `GET leads ${noList.status}, health ${health.status}`)

  // 10. every locked admin op refuses before doing anything; still no outbound / mail / jobs.
  const ops = (await http('POST', '/wp-json/gcalls-acc/v1/ops')).json
  fs.writeFileSync(path.join(EV, 'LOCKED-OPS.json'), JSON.stringify(ops, null, 2))
  const notRefused = Object.entries(ops).filter(([, v]) => v !== 'storage_only').map(([k, v]) => `${k}=${v}`)
  check('lock.admin_ops_refused', notRefused.length === 0, notRefused.join(', ') || Object.keys(ops).join(','))
  st = await state()
  fs.writeFileSync(path.join(EV, 'STATE-END.json'), JSON.stringify(st, null, 2))
  check('lock.no_outbound_http_from_crm', st.outbound_crm === 0, `crm=${st.outbound_crm}; non-CRM (blocked)=${st.outbound}: ${st.outbound_seen.join(' ; ')}`)
  check('lock.no_mail', st.mail === 0, String(st.mail))
  check('lock.no_jobs_no_sync', st.jobs === 0 && st.email_status.join() === 'disabled' && st.lark_status.join() === 'disabled' && st.hubspot_status.join() === 'not_synced' && st.pii_status.join() === 'present', JSON.stringify({ e: st.email_status, l: st.lark_status, h: st.hubspot_status, p: st.pii_status }))
  check('lock.no_cron_event_end', st.cron_scheduled === false)

  // 11. existing CTAs untouched: a /lien-he/ CTA on a product page still navigates, no dialog.
  const p5 = await anon.newPage()
  await p5.goto(`${BASE}/gcalls-plus-webphone/`, { waitUntil: 'networkidle' })
  const cta = p5.locator('main a[href$="/lien-he/"], main a[href*="/lien-he/?"]').first()
  const hasCta = await cta.count()
  if (hasCta) { await cta.click(); await p5.waitForLoadState('networkidle') }
  check('cta.product_cta_navigates_no_dialog', hasCta === 1 && new URL(p5.url()).pathname === '/lien-he/' && await p5.locator('[role=dialog]').count() === 0, p5.url())

  // 12. no PII in analytics traffic, dataLayer, console, URLs.
  const dl = await page.evaluate(() => JSON.stringify(window.dataLayer ?? []))
  const ga = external.filter((e) => /google|doubleclick|gtag|analytics/i.test(e.url))
  fs.writeFileSync(path.join(EV, 'EXTERNAL-REQUESTS.json'), JSON.stringify(external.map((e) => ({ host: new URL(e.url).hostname, path: new URL(e.url).pathname, pii: piiIn(e.url + e.post) })), null, 2))
  check('ga4.no_pii_in_requests', external.every((e) => piiIn(e.url + e.post).length === 0), `${external.length} external requests (all aborted), ${ga.length} analytics`)
  check('ga4.no_pii_in_datalayer', piiIn(dl).length === 0, `${dl.length} chars`)
  check('ga4.no_lead_events_added', !/generate_lead|lead_submit/.test(dl))
  check('browser.no_pii_in_console', consoleLines.every((l) => piiIn(l).length === 0), `${consoleLines.length} lines`)
  check('browser.no_pii_in_urls', urlsSeen.every((u) => piiIn(u).length === 0), `${urlsSeen.length} navigations`)
} catch (e) {
  check('runner.exception', false, String(e?.stack ?? e).split('\n').slice(0, 3).join(' | '))
} finally {
  await browser?.close().catch(() => {})
  // 13. server logs: PHP debug.log in the VFS (read via the CLI's own php) + Playground stdout.
  try {
    const log = await http('GET', '/wp-content/debug.log')
    const logText = log.status === 200 ? log.text : ''
    fs.writeFileSync(path.join(EV, 'DEBUG-LOG-SCAN.txt'), `http=${log.status} bytes=${logText.length}\npii=${JSON.stringify(piiIn(logText))}\nfatal=${(logText.match(/PHP Fatal/g) ?? []).length}\nwarnings=${(logText.match(/PHP (Warning|Notice|Deprecated)/g) ?? []).length}\ncrm_lines=${JSON.stringify(logText.split('\n').filter((l) => /gcalls-crm/.test(l)).map((l) => l.replace(/^\[[^\]]+\]\s*/, '')))}\n`)
    check('log.debug_log_no_pii', piiIn(logText).length === 0, `HTTP ${log.status}, ${logText.length} bytes`)
    check('log.db_failure_logged_without_pii', /gcalls-crm: lead insert failed \(db_error\)/.test(logText), 'fixed code line present')
    check('log.no_php_fatal', !/PHP Fatal/.test(logText))
  } catch (e) { check('log.read', false, String(e)) }
  await stop()
  const out = fs.readFileSync(path.join(EV, 'playground.out'), 'utf8')
  check('log.playground_stdout_no_pii', piiIn(out).length === 0, `${out.length} bytes`)
  const net = JSON.parse(fs.readFileSync(path.join(EV, 'NET-STATS.json'), 'utf8'))
  check('net.node_layer_no_outbound', net.fetchBlocked.length === 0 && net.socketBlocked.length === 0 && net.listen.every((l) => l.startsWith('127.0.0.1') || l === 'ipc'), JSON.stringify({ fb: net.fetchBlocked, sb: net.socketBlocked, l: net.listen }))
  clearTimeout(hardCap)
  const pass = results.filter((r) => r.ok).length
  fs.writeFileSync(path.join(EV, 'RESULTS.json'), JSON.stringify({ at: new Date().toISOString(), port: PORT, pass, fail: results.length - pass, results }, null, 2))
  console.log(`\n${pass}/${results.length} PASS`)
  process.exit(pass === results.length ? 0 : 1)
}
