#!/usr/bin/env node
/**
 * Release gate: the desktop header menu is really usable (not just present).
 *
 *   node scripts/header-desktop-menu-gate.mjs --base <url> --out <dir> [--storage <playwright storageState.json>] [--pages /,/lien-he/,...]
 *
 * Normal load, for every page × viewport × scroll position × session:
 *   >= 1024 CSS px — all six labels (Sản phẩm, Giải pháp, Tích hợp, Theo ngành, Tài nguyên, Bảng giá), in order, each:
 *     inside the header bar box, visible (checkVisibility, opacity, size), not clipped by an ancestor or the viewport,
 *     not covered (elementFromPoint at its centre is the item), all on ONE line (same top), and reachable by Tab
 *     (keyboard focus lands on each in order). The hamburger must be hidden and there is no "more"/ellipsis item.
 *     A present-in-DOM menu or a working hamburger does NOT pass.
 *     The header CTA "Đăng ký tư vấn" (React header and theme header both carry it by design) is checked on its own:
 *     visible, inside the header bar, not clipped, not covered, and reached by Tab after the six labels. Its check ids
 *     start with "cta_" so a missing CTA and a missing menu are reported independently.
 *   Positions: top, scrolled, and on "/" the "Theo ngành" block (its "Xem tất cả ngành" button scrolled to the centre).
 *   <  1024 CSS px — the three-bar hamburger is visible, opens a panel listing the six groups.
 * Fallback (reported separately, never used to excuse the normal load):
 *   JS blocked and JS slow (Shell bundle held) at 1023/1280: the server-rendered header still offers the six groups
 *   (inline nav >= 1024, details menu below).
 * --negative-control-css <css>: TEST-ONLY, injects a stylesheet into every normal load to prove the gate fails when the
 *   menu is really gone (e.g. hide [data-gcalls-desktop-nav] → the header's fail-safe shows the hamburger), or the CTA is
 *   gone (hide [data-gcalls-button][data-variant=primary] and .gcalls-nav__cta). Never use for release.
 * Read-only: non-GET requests are aborted; GA4 collection is aborted. Exit 1 on any failure.
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

const KNOWN = new Set(['--base', '--out', '--storage', '--pages', '--viewports', '--session-name', '--negative-control-css'])
const opts = {}
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i]; const eq = a.indexOf('='); const k = eq > 0 ? a.slice(0, eq) : a
  if (!KNOWN.has(k)) { console.error(`unknown argument: ${a}`); process.exit(2) }
  const v = eq > 0 ? a.slice(eq + 1) : process.argv[++i]
  if (v === undefined || v === '') { console.error(`missing value for ${k}`); process.exit(2) }
  opts[k.slice(2)] = v
}
if (!opts.base || !opts.out) { console.error('--base and --out are required'); process.exit(2) }
const BASE = opts.base.replace(/\/+$/, ''); const HOST = new URL(BASE).hostname
const OUT = path.resolve(opts.out); const SHOTS = path.join(OUT, 'screenshots'); fs.mkdirSync(SHOTS, { recursive: true })
const PAGES = (opts.pages ?? '/,/lien-he/,/tong-dai-tren-trinh-duyet-hoat-dong-the-nao/,/cam-on-dang-ky/').split(',')
// width x height @ deviceScaleFactor. 1266@1.5 = the window inferred from the bug screenshot (DPR ~1.5).
const VIEWPORTS = (opts.viewports ?? '1023x800@1,1024x800@1,1280x800@1,1440x900@1,1266x700@1.5').split(',').map((s) => { const [wh, d] = s.split('@'); const [w, h] = wh.split('x').map(Number); return { w, h, dpr: Number(d ?? 1) } })
const SESSION = opts['session-name'] ?? (opts.storage ? 'admin' : 'anonymous')
const LABELS = ['Sản phẩm', 'Giải pháp', 'Tích hợp', 'Theo ngành', 'Tài nguyên', 'Bảng giá']
const CTA = 'Đăng ký tư vấn'
const results = []
const check = (id, ok, detail = '') => { results.push({ id, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id}${detail ? ' — ' + detail : ''}`) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const slug = (p) => (p.replace(/\//g, '_').replace(/^_|_$/g, '') || 'home')

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP *google-analytics.com 0.0.0.0, MAP *analytics.google.com 0.0.0.0, MAP *doubleclick.net 0.0.0.0'] })
async function ctxFor(vp, extra = {}, normal = true) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.dpr, ...(opts.storage ? { storageState: path.resolve(opts.storage) } : {}), ...extra })
  if (opts['negative-control-css'] && normal) await ctx.addInitScript((css) => { document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = css; document.head.append(s) }) }, opts['negative-control-css'])
  await ctx.route('**/*', (r) => { const q = r.request(); const u = new URL(q.url()); if (/collect|google-analytics|analytics\.google|doubleclick/.test(q.url())) return r.abort(); if (u.hostname === HOST && q.method() !== 'GET' && q.method() !== 'HEAD') return r.abort(); return r.continue() })
  return ctx
}

/** Everything about the visible header menu, measured in the page. */
const MEASURE = ({ labels, cta }) => {
  const header = document.querySelector('header[data-gcalls-menu-mode]') ?? document.querySelector('#gcalls-header') ?? document.querySelector('header')
  const kind = header?.matches('[data-gcalls-menu-mode]') ? 'react' : header?.id === 'gcalls-header' ? (header.querySelector('.gcalls-boot__nav') ? 'boot' : 'theme') : header ? 'other' : 'none'
  const hb = header?.getBoundingClientRect()
  const vis = (el) => { if (!el || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false; const r = el.getBoundingClientRect(); return r.width >= 1 && r.height >= 1 }
  const clipped = (el) => { const r = el.getBoundingClientRect(); if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) return 'viewport'; for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) { const s = getComputedStyle(a); if (/(hidden|clip|scroll|auto)/.test(s.overflowX + s.overflowY)) { const p = a.getBoundingClientRect(); if (r.left < p.left - 0.5 || r.right > p.right + 0.5 || r.top < p.top - 0.5 || r.bottom > p.bottom + 0.5) return `ancestor ${a.tagName}.${String(a.className).slice(0, 30)}` } } return null }
  // Candidate controls: buttons/links whose own text is exactly a label, inside the header, excluding the mobile panel.
  const cands = header ? [...header.querySelectorAll('a, button, summary')].filter((e) => !e.closest('[data-gcalls-mobile-menu], .gcalls-boot__menu, [role=dialog]')) : []
  const probe = (l) => {
    const el = cands.find((e) => e.textContent.replace(/\s+/g, ' ').trim() === l && vis(e)) ?? cands.find((e) => e.textContent.replace(/\s+/g, ' ').trim() === l)
    if (!el) return { label: l, found: false }
    const r = el.getBoundingClientRect(); const cx = r.left + Math.min(r.width / 2, 20); const cy = r.top + r.height / 2
    const hit = document.elementFromPoint(cx, cy)
    return { label: l, found: true, visible: vis(el), inHeader: !!hb && r.top >= hb.top - 1 && r.bottom <= hb.bottom + 1 && r.left >= hb.left - 1 && r.right <= hb.right + 1,
      clipped: clipped(el), covered: !(hit && (hit === el || el.contains(hit))) ? (hit ? `${hit.tagName}.${String(hit.className).slice(0, 40)}` : 'nothing') : null,
      top: Math.round(r.top), left: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height), tag: el.tagName }
  }
  const items = labels.map(probe)
  const ctaItem = probe(cta)
  const toggles = header ? [...header.querySelectorAll('button[aria-haspopup=dialog], .gcalls-header__toggle, .gcalls-boot__menu > summary')].filter(vis) : []
  const more = header ? [...header.querySelectorAll('a, button')].filter((e) => vis(e) && /^(…|\.\.\.|thêm|more)$/i.test(e.textContent.trim()) || (vis(e) && /ellipsis/.test(e.innerHTML))) : []
  const nav = header?.querySelector('[data-gcalls-desktop-nav]')
  return { kind, mode: header?.getAttribute('data-gcalls-menu-mode') ?? null, iw: innerWidth, dpr: devicePixelRatio, scrollY: Math.round(scrollY), header: hb && [Math.round(hb.top), Math.round(hb.height)],
    adminBar: !!document.getElementById('wpadminbar') && getComputedStyle(document.getElementById('wpadminbar')).display !== 'none', loggedIn: document.body.classList.contains('logged-in'),
    nav: nav ? { display: getComputedStyle(nav).display, w: Math.round(nav.getBoundingClientRect().width) } : null,
    items, cta: ctaItem, toggles: toggles.map((t) => t.getAttribute('aria-label') ?? t.className), more: more.length,
    bundle: [...document.scripts].map((s) => s.src).find((s) => /\/main-[\w-]+\.js/.test(s))?.split('/').pop() ?? null }
}

function desktopChecks(tag, m) {
  const bad = (f) => m.items.filter(f).map((i) => i.label)
  check(`${tag}.all_six_found`, m.items.every((i) => i.found), bad((i) => !i.found).join(','))
  check(`${tag}.all_six_visible`, m.items.every((i) => i.visible), `hidden: ${bad((i) => !i.visible).join(',') || '-'} | kind=${m.kind} mode=${m.mode} nav=${JSON.stringify(m.nav)}`)
  check(`${tag}.inside_header_bar`, m.items.every((i) => i.inHeader), bad((i) => !i.inHeader).join(','))
  check(`${tag}.not_clipped`, m.items.every((i) => !i.clipped), m.items.filter((i) => i.clipped).map((i) => `${i.label}:${i.clipped}`).join(','))
  check(`${tag}.not_covered`, m.items.every((i) => !i.covered), m.items.filter((i) => i.covered).map((i) => `${i.label}←${i.covered}`).join(','))
  const tops = [...new Set(m.items.filter((i) => i.visible).map((i) => i.top))]
  const ordered = m.items.every((i, k) => k === 0 || (i.left ?? -1) > (m.items[k - 1].left ?? Infinity))
  check(`${tag}.one_line_in_order`, m.items.every((i) => i.visible) && tops.length === 1 && ordered, `tops=${tops.join('/')} lefts=${m.items.map((i) => i.left).join('/')}`)
  check(`${tag}.no_hamburger_no_more`, m.toggles.length === 0 && m.more === 0, `toggles=${m.toggles.join('|')} more=${m.more}`)
  // CTA, independently of the menu.
  const c = m.cta
  check(`${tag}.cta_visible`, c.found && c.visible, `found=${c.found} visible=${c.visible} kind=${m.kind}`)
  check(`${tag}.cta_inside_header_bar`, c.found && c.visible && c.inHeader, `top=${c.top} left=${c.left} w=${c.w}`)
  check(`${tag}.cta_not_clipped`, c.found && c.visible && !c.clipped, c.clipped ?? '')
  check(`${tag}.cta_not_covered`, c.found && c.visible && !c.covered, c.covered ?? '')
}

async function keyboardReach(page) {
  // Tab from the top of the document; record which labels receive focus, in order (max 40 stops).
  await page.evaluate(() => { document.activeElement?.blur?.(); scrollTo(0, 0) })
  const seen = []
  for (let i = 0; i < 50 && seen.length < 7; i++) {
    await page.keyboard.press('Tab')
    const f = await page.evaluate(() => { const a = document.activeElement; const h = a?.closest('header'); return h ? { t: a.textContent.replace(/\s+/g, ' ').trim(), fv: a.matches(':focus-visible'), vis: a.checkVisibility() && a.getBoundingClientRect().width > 0 } : null })
    if (f && [...LABELS, CTA].includes(f.t) && f.vis && !seen.includes(f.t)) seen.push(f.t)
  }
  return seen
}

try {
  for (const p of PAGES) for (const vp of VIEWPORTS) {
    const tagBase = `${SESSION}.${slug(p)}.${vp.w}@${vp.dpr}`
    const ctx = await ctxFor(vp); const page = await ctx.newPage(); const errors = []
    page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 120)))
    const resp = await page.goto(BASE + p, { waitUntil: 'networkidle' }); await sleep(1500)
    for (const pos of p === '/' ? ['top', 'scrolled', 'industries'] : ['top', 'scrolled']) {
      if (pos === 'scrolled') { await page.evaluate(() => scrollTo(0, Math.min(1400, document.documentElement.scrollHeight - innerHeight))); await sleep(700) }
      if (pos === 'industries') {
        // The bug screenshot: home page at the "Theo ngành" block, whose "Xem tất cả ngành" button sits under the header.
        const found = await page.evaluate(() => { const b = [...document.querySelectorAll('main a, main button')].find((e) => e.textContent.replace(/\s+/g, ' ').trim() === 'Xem tất cả ngành'); if (!b) return false; b.scrollIntoView({ block: 'center' }); return true })
        check(`${tagBase}.industries.block_found`, found, 'main "Xem tất cả ngành"'); await sleep(700)
      }
      const m = await page.evaluate(MEASURE, { labels: LABELS, cta: CTA }); const tag = `${tagBase}.${pos}`
      fs.writeFileSync(path.join(OUT, `${tag}.json`), JSON.stringify(m, null, 1))
      await page.screenshot({ path: path.join(SHOTS, `${tag}.png`), clip: { x: 0, y: 0, width: vp.w, height: Math.min(vp.h, 140 + (m.header?.[0] ?? 0)) } })
      // The session must be what it claims: anonymous runs have no admin bar, admin runs must have one.
      check(`${tag}.status_header_session`, resp?.status() === 200 && m.kind !== 'none' && m.adminBar === (SESSION === 'admin'), `status=${resp?.status()} kind=${m.kind} iw=${m.iw} adminBar=${m.adminBar} session=${SESSION} bundle=${m.bundle}`)
      if (vp.w >= 1024) desktopChecks(tag, m)
      else {
        check(`${tag}.below_1024_hamburger`, m.toggles.length === 1 && m.items.every((i) => !i.visible), `toggles=${m.toggles.join('|')} visibleItems=${m.items.filter((i) => i.visible).length}`)
      }
    }
    if (vp.w >= 1024) {
      const seen = await keyboardReach(page)
      const six = seen.filter((t) => t !== CTA)
      check(`${tagBase}.keyboard_reaches_six_in_order`, JSON.stringify(six) === JSON.stringify(LABELS), six.join(' > '))
      check(`${tagBase}.cta_keyboard_reachable`, seen.includes(CTA), seen.join(' > '))
    } else {
      await page.evaluate(() => scrollTo(0, 0)); await sleep(300)
      const t = page.locator('header button[aria-haspopup=dialog], header .gcalls-header__toggle').first()
      if (await t.isVisible()) { await t.click(); await sleep(500) }
      const txt = await page.evaluate(() => (document.querySelector('[data-gcalls-mobile-menu]') ?? document.querySelector('#gcalls-primary-menu, .gcalls-header__panel, nav[aria-label]'))?.innerText ?? '')
      check(`${tagBase}.hamburger_opens_six`, LABELS.every((l) => txt.includes(l)), txt.slice(0, 80).replace(/\n/g, '/'))
    }
    check(`${tagBase}.no_js_errors`, errors.length === 0, errors.join(' ; '))
    await ctx.close()
  }

  /* Fallback, separately: JS blocked and JS slow. */
  for (const vp of [{ w: 1023, h: 800, dpr: 1 }, { w: 1280, h: 800, dpr: 1 }]) for (const p of ['/', '/lien-he/']) {
    for (const mode of ['nojs', 'slow']) {
      const tag = `${SESSION}.fallback.${mode}.${slug(p)}.${vp.w}`
      const ctx = await ctxFor(vp, mode === 'nojs' ? { javaScriptEnabled: false } : {}, false); const page = await ctx.newPage()
      let release; const gate = new Promise((r) => { release = r })
      if (mode === 'slow') await page.route(/\/plugins\/gcalls-react-shell\/dist\/.+\.js(\?|$)/, async (r) => { await gate; return r.fallback() })
      // A held module script delays DOMContentLoaded, so the slow case waits for the server header instead.
      await page.goto(BASE + p, { waitUntil: mode === 'slow' ? 'commit' : 'load' })
      if (mode === 'slow') await page.waitForSelector('.gcalls-boot__nav', { state: 'attached', timeout: 30000 })
      await sleep(1500)
      const f = await page.evaluate((labels) => {
        const nav = document.querySelector('.gcalls-boot__nav'); const menu = document.querySelector('.gcalls-boot .gcalls-boot__menu, .gcalls-boot__menu')
        const vis = (el) => !!el && el.checkVisibility() && el.getBoundingClientRect().width > 0
        const navText = vis(nav) ? nav.innerText : ''; const menuText = menu ? menu.textContent : ''
        return { mounted: !!document.querySelector('header[data-gcalls-menu-mode]'), navVisible: vis(nav), menuVisible: vis(menu), navHas: labels.filter((l) => navText.includes(l)).length, menuHas: labels.filter((l) => menuText.includes(l)).length }
      }, LABELS)
      await page.screenshot({ path: path.join(SHOTS, `${tag}.png`), clip: { x: 0, y: 0, width: vp.w, height: 140 } })
      if (vp.w >= 1024) check(`${tag}.inline_nav_six`, !f.mounted && f.navVisible && f.navHas === 6, JSON.stringify(f))
      else check(`${tag}.menu_button_six`, !f.mounted && f.menuVisible && f.menuHas === 6 && !f.navVisible, JSON.stringify(f))
      release?.(); await ctx.close()
    }
  }
} catch (e) { check('runner.exception', false, String(e?.stack ?? e).split('\n').slice(0, 3).join(' | ')) } finally {
  await browser.close()
  fs.writeFileSync(path.join(OUT, 'RESULTS.json'), JSON.stringify({ base: BASE, session: SESSION, at: new Date().toISOString(), results }, null, 2))
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} PASS`)
  process.exit(failed.length ? 1 : 0)
}
