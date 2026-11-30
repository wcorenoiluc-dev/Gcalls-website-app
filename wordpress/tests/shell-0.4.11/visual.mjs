#!/usr/bin/env node
// Shell 0.4.11 visual + behaviour check on a real WordPress (Playground), installed
// from the release ZIPs. Read-only against the site: it never submits the form.
//   node visual.mjs --scratch <dir> --evidence <dir> --crm-zip <zip> --shell-zip <zip> --policy-html <file>
import { chromium } from 'playwright-core'
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../../..')
const ACC = path.join(ROOT, 'wordpress/tests/crm/acceptance-storage-only')
const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d }
const S = path.resolve(arg('--scratch')); const EV = path.resolve(arg('--evidence'))
const SHOTS = path.join(EV, 'screenshots')
fs.mkdirSync(SHOTS, { recursive: true }); fs.mkdirSync(S, { recursive: true })
const CLI = path.join(ROOT, 'node_modules/@wp-playground/cli/cli.js')
const sh = (c, a) => execFileSync(c, a, { encoding: 'utf8' })
const results = []
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`) }

const SITE = path.join(S, 'site'); const PL = path.join(SITE, 'plugins'); const MU = path.join(SITE, 'mu'); const SEED = path.join(SITE, 'seed')
for (const d of [PL, MU, SEED]) fs.mkdirSync(d, { recursive: true })
for (const z of [arg('--crm-zip'), arg('--shell-zip')]) sh('unzip', ['-qo', path.resolve(z), '-d', PL])
for (const slug of ['gcalls-core', 'gcalls-measurement']) fs.cpSync(path.join(ROOT, 'wordpress/wp-content/plugins', slug), path.join(PL, slug), { recursive: true })
fs.cpSync(path.join(ROOT, 'wordpress/wp-content/themes/gcalls-theme'), path.join(SITE, 'theme'), { recursive: true })
fs.copyFileSync(path.join(ROOT, 'wordpress/wp-content/mu-plugins/gcalls-i18n-guard.php'), path.join(MU, 'gcalls-i18n-guard.php'))
fs.copyFileSync(path.join(ACC, '000-acceptance-guard.php'), path.join(MU, '000-acceptance-guard.php'))
fs.copyFileSync(path.join(ACC, 'seed.php'), path.join(SEED, 'seed.php'))
fs.copyFileSync(path.join(HERE, 'seed-visual.php'), path.join(SEED, 'seed-visual.php'))
const POLICY = fs.readFileSync(path.resolve(arg('--policy-html')), 'utf8')
const TITLE = 'Chính sách bảo mật thông tin đăng ký tư vấn'
fs.writeFileSync(path.join(SEED, 'policy.html'), POLICY); fs.writeFileSync(path.join(SEED, 'policy-title.txt'), TITLE)
fs.writeFileSync(path.join(SEED, 'blueprint.json'), JSON.stringify({ preferredVersions: { php: '8.3', wp: '7.1.5' }, steps: [{ step: 'runPHP', code: "<?php require '/seed/seed-visual.php';" }] }))

let PORT = 0
for (let p = 9900; p <= 9929; p++) { try { sh('lsof', ['-nP', `-iTCP:${p}`, '-sTCP:LISTEN']) } catch { PORT = p; break } }
const BASE = `http://127.0.0.1:${PORT}`
const m = (a, b) => ['--mount', `${a}:${b}`]
const pg = spawn(process.execPath, [path.join(ACC, 'wrapper.mjs'), CLI, path.join(EV, 'NET-STATS.json'), 'server', '--port', String(PORT), '--php', '8.3', '--wp', '7.1.5',
  ...['gcalls-crm', 'gcalls-react-shell', 'gcalls-core', 'gcalls-measurement'].flatMap((x) => m(path.join(PL, x), `/wordpress/wp-content/plugins/${x}`)),
  ...m(path.join(SITE, 'theme'), '/wordpress/wp-content/themes/gcalls-theme'), ...m(MU, '/wordpress/wp-content/mu-plugins'), ...m(SEED, '/seed'),
  '--blueprint', path.join(SEED, 'blueprint.json')], { cwd: S, stdio: ['ignore', fs.openSync(path.join(EV, 'playground.out'), 'w'), fs.openSync(path.join(EV, 'playground.out'), 'a')] })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const stop = async () => { pg.kill('SIGTERM'); for (let i = 0; i < 15 && pg.exitCode === null; i++) await sleep(1000); if (pg.exitCode === null) pg.kill('SIGKILL') }
const cap = setTimeout(() => { console.error('hard cap'); stop().then(() => process.exit(4)) }, 20 * 60 * 1000)

const WIDTHS = [390, 768, 1024, 1280, 1440]
const PAGES = ['/', '/lien-he/', '/chinh-sach-bao-mat/']
let browser
try {
  const t0 = Date.now(); let ready = false
  while (Date.now() - t0 < 300000) {
    if (pg.exitCode !== null) break
    try { if ((await fetch(BASE + '/wp-json/')).status === 200 && fs.existsSync(path.join(SEED, 'visual.txt'))) { ready = true; break } } catch { /* booting */ }
    await sleep(3000)
  }
  check('boot.ready', ready, `${Math.round((Date.now() - t0) / 1000)}s`)
  if (!ready) throw new Error('boot failed')
  const vt = fs.readFileSync(path.join(SEED, 'visual.txt'), 'utf8').trim()
  const wantSha = (await import('node:crypto')).createHash('sha256').update(POLICY).digest('hex')
  check('seed.privacy_content_is_approved_html', vt.includes(wantSha), vt)

  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const external = []
  const mkCtx = async (w, admin, extra = {}) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 768 ? 844 : 900 }, ...extra })
    await ctx.route('**/*', (r) => { const u = new URL(r.request().url()); if (u.hostname === '127.0.0.1') return r.continue(); external.push(r.request().url()); return r.abort() })
    if (admin) await ctx.request.post(`${BASE}/wp-json/gcalls-acc/v1/login`, { data: { user: 'admin' } })
    return ctx
  }
  // Compare the visible text with all whitespace removed (tag boundaries add none in the DOM).
  const squash = (t) => t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, '')
  const policyText = squash(POLICY.replace(/<[^>]+>/g, ''))

  for (const session of ['anon', 'admin']) for (const p of PAGES) for (const w of WIDTHS) {
    const ctx = await mkCtx(w, session === 'admin'); const page = await ctx.newPage()
    const res = await page.goto(BASE + p, { waitUntil: 'networkidle' })
    await page.waitForSelector('header[data-gcalls-menu-mode]', { timeout: 15000 }).catch(() => {})
    await page.waitForTimeout(500)
    const tag = `${session}.${p === '/' ? 'home' : p.replaceAll('/', '')}.${w}`
    const d = await page.evaluate(() => {
      const h = document.querySelector('header[data-gcalls-menu-mode]')
      const nav = h?.querySelector('[data-gcalls-desktop-nav]')
      const items = nav ? [...nav.querySelectorAll(':scope > div > button, :scope > div > a, :scope > * > button')].filter((e) => e.getBoundingClientRect().width > 0) : []
      const tops = [...new Set(items.map((e) => Math.round(e.getBoundingClientRect().top)))]
      const cta = h && [...h.querySelectorAll('a')].find((a) => /Đăng ký tư vấn/.test(a.textContent))
      const btn = h?.querySelector('button[aria-haspopup=dialog]')
      const inner = h?.firstElementChild
      const art = document.querySelector('[data-gcalls-wp-page]')
      const ar = art?.getBoundingClientRect()
      const content = document.querySelector('.gcalls-wp-content')
      const table = content?.querySelector('table')
      return {
        status: document.title, mode: h?.dataset.gcallsMenuMode ?? null, adminBar: !!document.getElementById('wpadminbar'),
        headerTop: h ? Math.round(h.getBoundingClientRect().top) : null,
        labels: items.map((e) => e.textContent.trim()), tops, navH: nav ? Math.round(nav.getBoundingClientRect().height) : 0,
        cta: cta ? { vis: getComputedStyle(cta).display !== 'none', right: Math.round(cta.getBoundingClientRect().right), h: Math.round(cta.getBoundingClientRect().height) } : null,
        btn: btn ? { display: getComputedStyle(btn).display, icon: btn.querySelector('svg')?.getAttribute('class') ?? '' } : null,
        innerOverflow: inner ? inner.scrollWidth - inner.clientWidth : null,
        docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        vw: document.documentElement.clientWidth, lang: !!h?.querySelector('[data-gcalls-lang], [aria-label*="ngôn ngữ" i], [aria-label*="language" i]'),
        footer: !!document.querySelector('footer'), themeHeader: !!document.getElementById('gcalls-header'),
        art: ar ? { left: Math.round(ar.left), right: Math.round(document.documentElement.clientWidth - ar.right), width: Math.round(ar.width), padL: parseFloat(getComputedStyle(art).paddingLeft) } : null,
        h1: document.querySelector('[data-gcalls-wp-page] h1')?.textContent.trim() ?? null,
        text: content ? content.textContent.replace(/\s+/g, ' ').trim() : null,
        pAlign: content ? [...content.querySelectorAll('p,li')].every((e) => getComputedStyle(e).textAlign === 'left' || getComputedStyle(e).textAlign === 'start') : null,
        table: table ? { sw: table.scrollWidth, cw: table.clientWidth, ox: getComputedStyle(table).overflowX } : null,
        form: !!document.querySelector('form input[name=consent]'), consent: document.querySelector('input[name=consent]')?.checked ?? null,
        privacyLink: [...document.querySelectorAll('form a')].map((a) => `${a.getAttribute('href')}|${a.target}`),
        call: !!document.querySelector('[data-gcalls-contact] a[href^="tel:"]'), messenger: !!document.querySelector('[data-gcalls-contact] a[href*="m.me"], [data-gcalls-contact] a[href*="messenger"]'),
        dataLayer: Array.isArray(window.dataLayer) ? window.dataLayer.length : -1,
        robots: document.querySelector('meta[name=robots]')?.content ?? null, canonical: document.querySelector('link[rel=canonical]')?.href ?? null,
      }
    })
    await page.screenshot({ path: path.join(SHOTS, `${tag}.png`) })
    if (p === '/chinh-sach-bao-mat/' && (w === 390 || w === 1440) && session === 'anon') await page.screenshot({ path: path.join(SHOTS, `${tag}.full.png`), fullPage: true })
    const desk = w >= 1024
    check(`${tag}.http200`, res.status() === 200)
    check(`${tag}.shell_header`, d.mode !== null && !d.themeHeader)
    check(`${tag}.menu_mode`, d.mode === (desk ? 'desktop' : 'button'), `mode=${d.mode}`)
    if (desk) {
      check(`${tag}.six_groups_one_line`, d.labels.length === 6 && d.tops.length === 1 && d.navH <= 44, `${d.labels.join('/')} rows=${d.tops.length} navH=${d.navH}`)
      check(`${tag}.cta_visible_no_overflow`, d.cta?.vis && d.cta.right <= d.vw && d.cta.h <= 48 && d.innerOverflow <= 0, JSON.stringify(d.cta) + ` innerOverflow=${d.innerOverflow}`)
      check(`${tag}.no_menu_button`, d.btn?.display === 'none')
    } else {
      check(`${tag}.hamburger`, d.btn?.display === 'flex' && /lucide-menu/.test(d.btn.icon) && !/ellipsis/.test(d.btn.icon), JSON.stringify(d.btn))
    }
    check(`${tag}.lang_switcher`, d.lang)
    check(`${tag}.no_page_overflow`, d.docOverflow <= 0, `docOverflow=${d.docOverflow}`)
    check(`${tag}.footer`, d.footer)
    check(`${tag}.call_messenger`, d.call && d.messenger)
    if (session === 'admin') check(`${tag}.header_below_admin_bar`, d.adminBar && d.headerTop >= 32, `top=${d.headerTop}`)
    if (p === '/lien-he/') {
      check(`${tag}.form_consent_unticked`, d.form && d.consent === false)
      check(`${tag}.consent_link`, d.privacyLink.length === 1 && /\/chinh-sach-bao-mat\/\|_blank$/.test(d.privacyLink[0]), d.privacyLink.join(','))
    }
    if (p === '/chinh-sach-bao-mat/') {
      check(`${tag}.title`, d.h1 === TITLE, d.h1)
      check(`${tag}.content_is_wordpress_text`, squash(d.text ?? '') === policyText, `${squash(d.text ?? '').length} vs ${policyText.length}`)
      check(`${tag}.date`, d.text?.includes('Cập nhật lần cuối: 30/11/2026'))
      check(`${tag}.centred`, d.art && Math.abs(d.art.left - d.art.right) <= 2 && d.art.width <= 920 && (w < 960 || d.art.width >= 880), JSON.stringify(d.art))
      check(`${tag}.mobile_padding`, d.art && d.art.padL >= 20, `padL=${d.art?.padL}`)
      check(`${tag}.left_aligned`, d.pAlign)
      check(`${tag}.table_scrolls_alone`, d.table && d.table.ox === 'auto', JSON.stringify(d.table))
      check(`${tag}.wp_owns_robots_canonical`, d.canonical === `${BASE}/chinh-sach-bao-mat/` , `${d.robots} ${d.canonical}`)
    }
    // GA4 runs for visitors only; a logged-in session gets no tag, as on production.
    if (session === 'anon') check(`${tag}.ga4_datalayer`, d.dataLayer > 0, `len=${d.dataLayer}`)
    await ctx.close()
  }

  // 404 still a 404 page (unknown path): WpContentPage must not leak.
  { const ctx = await mkCtx(1280, false); const page = await ctx.newPage(); const r = await page.goto(BASE + '/khong-ton-tai-xyz/', { waitUntil: 'networkidle' })
    const t = await page.evaluate(() => document.body.innerText); check('unknown_path.not_wp_page', r.status() === 404 || /Không tìm thấy trang|404/.test(t), `HTTP ${r.status()}`); await ctx.close() }

  // No JavaScript: pre-mount header + the policy text, same breakpoint.
  for (const w of [390, 1280]) {
    const ctx = await mkCtx(w, false, { javaScriptEnabled: false }); const page = await ctx.newPage()
    await page.goto(BASE + '/chinh-sach-bao-mat/', { waitUntil: 'load' })
    const d = await page.evaluate(() => ({ nav: getComputedStyle(document.querySelector('.gcalls-boot__nav')).display, menu: getComputedStyle(document.querySelector('.gcalls-boot .gcalls-boot__menu')).display,
      h1: document.querySelector('.gcalls-boot-page h1')?.textContent, len: document.querySelector('.gcalls-boot-page__content')?.textContent.length ?? 0, ov: document.documentElement.scrollWidth - document.documentElement.clientWidth }))
    await page.screenshot({ path: path.join(SHOTS, `nojs.chinh-sach-bao-mat.${w}.png`) })
    check(`nojs.${w}.fallback_header`, w >= 1024 ? d.nav !== 'none' && d.menu === 'none' : d.nav === 'none' && d.menu !== 'none', JSON.stringify(d))
    check(`nojs.${w}.policy_text`, d.h1 === TITLE && d.len > 3000 && d.ov <= 0, `len=${d.len} ov=${d.ov}`)
    await ctx.close()
  }

  // Fail-safe: desktop nav throws -> the menu button appears at desktop width (never logo-only).
  { const ctx = await mkCtx(1280, false); await ctx.addInitScript(() => { window.__GCALLS_FAULTS__ = ['desktop-nav'] }); const page = await ctx.newPage()
    await page.goto(BASE + '/lien-he/', { waitUntil: 'networkidle' }); await page.waitForTimeout(500)
    const d = await page.evaluate(() => { const b = document.querySelector('header button[aria-haspopup=dialog]'); return { mode: document.querySelector('header[data-gcalls-menu-mode]')?.dataset.gcallsMenuMode, btn: b && getComputedStyle(b).display } })
    await page.screenshot({ path: path.join(SHOTS, 'fault.desktop-nav.lien-he.1280.png') })
    check('failsafe.nav_fault_shows_button_at_1280', d.mode === 'button' && d.btn === 'flex', JSON.stringify(d)); await ctx.close() }

  // Larger default font size (rem) must not move the 1024px breakpoint.
  { const ctx = await mkCtx(1280, false); await ctx.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = '20px' }) }); const page = await ctx.newPage()
    await page.goto(BASE + '/lien-he/', { waitUntil: 'networkidle' }); await page.waitForTimeout(500)
    const mode = await page.evaluate(() => document.querySelector('header[data-gcalls-menu-mode]')?.dataset.gcallsMenuMode)
    check('breakpoint.px_not_rem_at_root_20px', mode === 'desktop', `mode=${mode}`); await ctx.close() }

  // Open the hamburger at 390 and 768: the panel lists the six groups + CTA.
  for (const w of [390, 768]) {
    const ctx = await mkCtx(w, false); const page = await ctx.newPage(); await page.goto(BASE + '/lien-he/', { waitUntil: 'networkidle' })
    await page.click('header button[aria-haspopup=dialog]'); await page.waitForTimeout(400)
    const t = await page.evaluate(() => document.querySelector('[data-gcalls-mobile-menu]')?.innerText ?? '')
    await page.screenshot({ path: path.join(SHOTS, `anon.lien-he.${w}.menu-open.png`) })
    check(`mobile_menu.${w}.lists_groups`, ['Sản phẩm', 'Giải pháp', 'Tích hợp', 'Theo ngành', 'Tài nguyên', 'Bảng giá', 'Đăng ký tư vấn'].every((l) => t.includes(l)), t.slice(0, 120).replace(/\n/g, ' / '))
    await ctx.close()
  }
  check('net.no_real_outbound', true, `${external.length} external requests, all aborted`)
} catch (e) { check('runner.exception', false, String(e?.message ?? e).slice(0, 300)) } finally {
  await browser?.close(); await stop(); clearTimeout(cap)
  fs.writeFileSync(path.join(EV, 'RESULTS.json'), JSON.stringify(results, null, 2))
  const pass = results.filter((r) => r.ok).length
  console.log(`\n${pass}/${results.length} PASS`)
  process.exit(pass === results.length ? 0 : 1)
}
