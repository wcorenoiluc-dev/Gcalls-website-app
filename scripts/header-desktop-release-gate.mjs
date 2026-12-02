#!/usr/bin/env node
/**
 * Mandatory pre-release gate for the React Shell ZIP: boots a throwaway local Playground from exactly that ZIP (plus the
 * repo's CRM, core, measurement, theme and mu-plugins), seeds one published blog post and the /lien-he/ page, then runs
 * scripts/header-desktop-menu-gate.mjs twice — anonymous and logged in with the WordPress admin bar. Any failure exits 1
 * and renames the ZIP to <zip>.BLOCKED-header-desktop so it cannot be shipped by mistake. Checks the six menu labels and
 * the header CTA "Đăng ký tư vấn" independently (see header-desktop-menu-gate.mjs).
 *
 *   node scripts/header-desktop-release-gate.mjs --shell-zip <zip> [--evidence <dir>]
 *
 * Local only (127.0.0.1); the Playground test admin is the CLI's default local account. Never touches production.
 */
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : '' }
const ZIP = path.resolve(arg('--shell-zip') || ''); if (!arg('--shell-zip') || !fs.existsSync(ZIP)) { console.error('--shell-zip <existing zip> is required'); process.exit(2) }
const S = fs.mkdtempSync(path.join(os.tmpdir(), 'gcalls-header-gate-'))
const EV = path.resolve(arg('--evidence') || path.join(S, 'evidence')); fs.mkdirSync(EV, { recursive: true })
const ACC = path.join(ROOT, 'wordpress/tests/crm/acceptance-storage-only')
const sh = (c, a, o = {}) => execFileSync(c, a, { encoding: 'utf8', ...o })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const POST = 'kiem-thu-menu-desktop'

const SITE = path.join(S, 'site'); const PL = path.join(SITE, 'plugins'); const MU = path.join(SITE, 'mu'); const SEED = path.join(SITE, 'seed')
for (const d of [PL, MU, SEED]) fs.mkdirSync(d, { recursive: true })
sh('unzip', ['-qo', ZIP, '-d', PL])
for (const slug of ['gcalls-crm', 'gcalls-core', 'gcalls-measurement']) fs.cpSync(path.join(ROOT, 'wordpress/wp-content/plugins', slug), path.join(PL, slug), { recursive: true })
fs.cpSync(path.join(ROOT, 'wordpress/wp-content/themes/gcalls-theme'), path.join(SITE, 'theme'), { recursive: true })
fs.copyFileSync(path.join(ROOT, 'wordpress/wp-content/mu-plugins/gcalls-i18n-guard.php'), path.join(MU, 'gcalls-i18n-guard.php'))
fs.copyFileSync(path.join(ACC, '000-acceptance-guard.php'), path.join(MU, '000-acceptance-guard.php'))
fs.copyFileSync(path.join(ACC, 'seed.php'), path.join(SEED, 'seed.php'))
fs.writeFileSync(path.join(SEED, 'flags-off.txt'), '\n')
fs.writeFileSync(path.join(SEED, 'pages.php'), `<?php
require_once '/wordpress/wp-load.php';
if ( ! get_page_by_path( 'lien-he' ) ) { wp_insert_post( array( 'post_type' => 'page', 'post_status' => 'publish', 'post_name' => 'lien-he', 'post_title' => 'Liên hệ' ) ); }
if ( ! get_page_by_path( '${POST}', OBJECT, 'post' ) ) { wp_insert_post( array( 'post_type' => 'post', 'post_status' => 'publish', 'post_name' => '${POST}', 'post_title' => 'Bài kiểm thử menu desktop', 'post_content' => str_repeat( '<p>Nội dung kiểm thử để trang đủ dài cho phép cuộn.</p>', 80 ) ) ); }
file_put_contents( '/seed/pages.txt', 'ok' );
`)
fs.writeFileSync(path.join(SEED, 'blueprint.json'), JSON.stringify({ preferredVersions: { php: '8.3', wp: '7.1.5' }, steps: [{ step: 'runPHP', code: "<?php require '/seed/seed.php';" }, { step: 'runPHP', code: "<?php require '/seed/pages.php';" }] }))
let PORT = 0
for (let p = 9940; p <= 9959; p++) { try { sh('lsof', ['-nP', `-iTCP:${p}`, '-sTCP:LISTEN']) } catch { PORT = p; break } }
const BASE = `http://127.0.0.1:${PORT}`
const m = (a, b) => ['--mount', `${a}:${b}`]
const out = fs.openSync(path.join(EV, 'playground.out'), 'w')
const pg = spawn(process.execPath, [path.join(ACC, 'wrapper.mjs'), path.join(ROOT, 'node_modules/@wp-playground/cli/cli.js'), path.join(EV, 'NET-STATS.json'), 'server', '--port', String(PORT), '--php', '8.3', '--wp', '7.1.5',
  ...['gcalls-crm', 'gcalls-react-shell', 'gcalls-core', 'gcalls-measurement'].flatMap((x) => m(path.join(PL, x), `/wordpress/wp-content/plugins/${x}`)),
  ...m(path.join(SITE, 'theme'), '/wordpress/wp-content/themes/gcalls-theme'), ...m(MU, '/wordpress/wp-content/mu-plugins'), ...m(SEED, '/seed'),
  '--blueprint', path.join(SEED, 'blueprint.json')], { cwd: S, stdio: ['ignore', out, out] })
const stop = async () => { pg.kill('SIGTERM'); for (let i = 0; i < 15 && pg.exitCode === null; i++) await sleep(1000); if (pg.exitCode === null) pg.kill('SIGKILL') }

let ok = false
try {
  const t0 = Date.now(); let ready = false
  while (Date.now() - t0 < 300000 && pg.exitCode === null) {
    try { if ((await fetch(BASE + '/wp-json/')).status === 200 && fs.existsSync(path.join(SEED, 'seed.txt')) && fs.existsSync(path.join(SEED, 'pages.txt'))) { ready = true; break } } catch { /* booting */ }
    await sleep(3000)
  }
  if (!ready) throw new Error('Playground did not boot')
  const pages = `/,/lien-he/,/${POST}/,/cam-on-dang-ky/`
  const run = (name, extra) => { try { execFileSync(process.execPath, [path.join(ROOT, 'scripts/header-desktop-menu-gate.mjs'), '--base', BASE, '--out', path.join(EV, name), '--pages', pages, ...extra], { stdio: 'inherit' }); return true } catch { return false } }
  // Anonymous FIRST: the Playground CLI keeps auth cookies server-side, so after a login every request is logged in.
  const anon = run('anonymous', [])
  // Logged-in session with the admin bar (Playground's default local test admin).
  const state = path.join(S, 'admin-state.json')
  const br = await chromium.launch({ channel: 'chrome', headless: true }); const c = await br.newContext(); const p = await c.newPage()
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await p.goto(BASE + '/wp-login.php', { timeout: 60000 }); await p.fill('#user_login', 'admin'); await p.fill('#user_pass', 'password')
      await p.click('#wp-submit'); await p.waitForURL(/\/wp-admin\//, { timeout: 90000 }); break
    } catch (e) { if (attempt === 2) throw new Error(`admin login failed: ${e.message.split('\n')[0]}`) }
  }
  await p.goto(BASE + '/', { timeout: 60000 }); const bar = await p.evaluate(() => !!document.getElementById('wpadminbar')); await c.storageState({ path: state }); await br.close()
  if (!bar) throw new Error('admin session has no admin bar')
  const admin = run('admin', ['--storage', state])
  ok = anon && admin
  console.log(`header-desktop-release-gate: anonymous=${anon ? 'PASS' : 'FAIL'} admin=${admin ? 'PASS' : 'FAIL'} evidence=${EV}`)
} catch (e) { console.error(`header-desktop-release-gate: ${e.message}`) } finally { await stop() }
if (!ok) {
  const blocked = `${ZIP}.BLOCKED-header-desktop`; fs.renameSync(ZIP, blocked)
  console.error(`header-desktop-release-gate: BLOCKED — desktop header (six-label menu and/or CTA) not usable. ZIP moved to ${blocked}`)
  process.exit(1)
}
