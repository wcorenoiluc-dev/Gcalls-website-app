#!/usr/bin/env node
/**
 * Public UI invariants (React Shell 0.4.7) — header, language switcher,
 * contact widget — on React Shell routes AND theme-rendered pages.
 *
 * Invariants checked at every page × width (× logged-in, with --login):
 *   1. Logo visible.
 *   2. A menu affordance: the desktop nav OR a menu button is visible.
 *      "Logo-only" (neither) is the failure this suite exists for. In the
 *      normal state they must not BOTH show either.
 *   3. Language switcher: visible trigger >= 44x44 in the header, reachable
 *      by Tab; opened, it lists VI as current and the 5 pending languages as
 *      aria-disabled, href-less items labelled "Đang cập nhật"; Escape closes
 *      it and returns focus to the trigger.
 *   4. Contact: exactly one visible tel:+842873025469 and one visible
 *      https://m.me/gcallsvietnam (target _blank, rel noopener noreferrer),
 *      each >= 44x44 and topmost at its centre (hit test).
 *   5. Header clear of the WP admin bar; no horizontal overflow; no console
 *      errors.
 *
 * Fault injection (--faults, Shell homepage + one theme page at 1440 and 390):
 *   unlayered-hidden  a stylesheet outside any @layer with `.hidden{display:none}`
 *                     — beats Tailwind's layered md:flex; on 0.4.4 this is
 *                     exactly the reported logo-only header (negative control)
 *   nav-hidden        third-party CSS hides the header <nav>
 *   config-broken     window.__GCALLS_SHELL_CONFIG__ is garbage
 *   no-languages      config without any language/Polylang data
 *   child-throw       DesktopNav and LanguageSwitcher throw while rendering
 *   slow-hydration    the main bundle arrives 6 s late (checked at 1.5 s)
 *   bundle-404        the main bundle never loads
 * In a fault state 2 may show both affordances; it must never show neither.
 *
 * Usage:
 *   node scripts/public-ui-audit.mjs --base=http://127.0.0.1:9847 [--login] [--faults]
 *     [--shell=/,/blog/] [--theme=/a/,/category/b/] [--widths=390,1440] [--json=out.json]
 *   Live: --base=https://gcalls.co --theme=<real post>,<real category>,...
 * Exit code 0 only when every check passes.
 */
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'

const argv = process.argv.slice(2)
const arg = (n) => {
  const h = argv.find((x) => x.startsWith(`--${n}=`))
  if (h) return h.slice(n.length + 3)
  const i = argv.indexOf(`--${n}`)
  if (i < 0) return null
  if (!argv[i + 1] || argv[i + 1].startsWith('--')) { console.error(`--${n} needs a value`); process.exit(2) }
  return argv[i + 1]
}
const flag = (n) => argv.includes(`--${n}`)
const BASE = (arg('base') || '').replace(/\/$/, '')
if (!BASE) { console.error('--base is required'); process.exit(2) }
const LOGIN = flag('login')
const FAULTS = flag('faults')
const list = (v, d) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : d)
const SHELL = list(arg('shell'), ['/', '/blog/', '/lien-he/'])
const THEME = list(arg('theme'), ['/fixture-bai-viet/', '/category/fixture-tin-tuc/', '/fixture-trang-theme/'])
const WIDTHS = list(arg('widths'), ['390', '500', '600', '767', '768', '782', '783', '800', '880', '960', '1000', '1023', '1024', '1280', '1440', '1680']).map(Number)
const JSON_OUT = arg('json')
const TEL = 'tel:+842873025469'
const MSG = 'https://m.me/gcallsvietnam'
const PENDING = ['en', 'th', 'ja', 'ko', 'zh']

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
if (LOGIN) {
  const p = await ctx.newPage()
  await p.goto(`${BASE}/wp-login.php`, { timeout: 90000 })
  // WordPress Playground auto-logs in on wp-login.php (302 + cookie); only a
  // real login form needs filling.
  if (await p.locator('#user_login').count()) {
    await p.fill('#user_login', process.env.WP_USER || 'admin')
    await p.fill('#user_pass', process.env.WP_PASS || 'password')
    await p.click('#wp-submit')
    // Wait for the auth cookie itself, not a navigation event (a slow or very
    // fast redirect makes waitForNavigation flaky).
    for (let i = 0; i < 90 && !(await ctx.cookies()).some((c) => c.name.startsWith('wordpress_logged_in')); i++) await p.waitForTimeout(1000)
  }
  if (!(await ctx.cookies()).some((c) => c.name.startsWith('wordpress_logged_in'))) { console.error('login failed'); process.exit(2) }
  await p.close()
}

const FAULT_INIT = {
  'unlayered-hidden': () => {
    const add = () => { const s = document.createElement('style'); s.textContent = '.hidden{display:none}'; document.head.appendChild(s) }
    document.head ? add() : document.addEventListener('DOMContentLoaded', add)
  },
  'nav-hidden': () => {
    const add = () => { const s = document.createElement('style'); s.textContent = 'header nav:not([data-gcalls-lang]):not([data-gcalls-lang] *){display:none !important}'; document.head.appendChild(s) }
    document.head ? add() : document.addEventListener('DOMContentLoaded', add)
  },
  'config-broken': () => { Object.defineProperty(window, '__GCALLS_SHELL_CONFIG__', { configurable: true, get: () => ({ restUrl: 42, siteUrl: null, languages: 'x', gcallsContent: 7 }), set: () => {} }) },
  'no-languages': () => {
    let real
    Object.defineProperty(window, '__GCALLS_SHELL_CONFIG__', { configurable: true, get: () => real, set: (v) => { real = { ...v }; for (const k of Object.keys(real)) if (/lang|locale|polylang|i18n/i.test(k)) delete real[k] } })
  },
  'child-throw': () => { window.__GCALLS_FAULTS__ = ['desktop-nav', 'lang-switcher'] },
}

async function inspect(page) {
  return page.evaluate(({ TEL, MSG }) => {
    const shown = (el) => {
      if (!el) return false
      const r = el.getBoundingClientRect()
      if (r.width < 1 || r.height < 1) return false
      for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
        const c = getComputedStyle(e)
        if (c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) === 0) return false
      }
      return true
    }
    const rect = (el) => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), x: r.left + r.width / 2, y: r.top + r.height / 2, top: r.top } }
    const topmost = (el) => { const r = rect(el); const hit = document.elementFromPoint(r.x, r.y); return !!hit && (hit === el || el.contains(hit)) }
    const header = document.querySelector('#gcalls-header') || [...document.querySelectorAll('header')].find(shown) || document.querySelector('header')
    const logo = header && [...header.querySelectorAll('a[href]')].find((a) => shown(a) && (a.querySelector('img,svg') || /gcalls/i.test(a.getAttribute('aria-label') || '')))
    const navs = header ? [...header.querySelectorAll('nav')].filter((n) => !n.closest('[data-gcalls-lang]')) : []
    const navShown = navs.some((n) => shown(n) && n.querySelectorAll('a,button').length >= 3 && [...n.querySelectorAll('a,button')].some(shown))
    const toggles = header ? [...header.querySelectorAll('button[aria-haspopup="dialog"], [data-gcalls-nav-toggle], [data-gcalls-menu-fallback]')] : []
    const toggleShown = toggles.some(shown)
    const toggleSize = toggles.filter(shown).map(rect)[0] || null
    const lang = document.querySelector('[data-gcalls-lang]')
    const langTrigger = lang && lang.querySelector('[data-gcalls-lang-trigger]')
    const langInHeader = !!(header && lang && header.contains(lang))
    const links = (href) => [...document.querySelectorAll(`a[href="${href}"]`)].filter((a) => a.closest('[data-gcalls-contact], .gcalls-floating-contact, .gcalls-contact-bar') && shown(a))
    const phone = links(TEL), msg = links(MSG)
    const bar = document.getElementById('wpadminbar')
    const barBottom = bar && shown(bar) ? Math.round(bar.getBoundingClientRect().bottom) : 0
    const headerTop = header ? Math.round(header.getBoundingClientRect().top) : null
    return {
      logo: !!logo,
      navShown, toggleShown, toggleSize,
      lang: !!lang, langInHeader, langShown: shown(langTrigger), langSize: langTrigger && shown(langTrigger) ? rect(langTrigger) : null,
      phone: phone.length, msg: msg.length,
      phoneOk: phone.length === 1 && rect(phone[0]).w >= 44 && rect(phone[0]).h >= 44 && topmost(phone[0]),
      msgOk: msg.length === 1 && rect(msg[0]).w >= 44 && rect(msg[0]).h >= 44 && topmost(msg[0]) && msg[0].target === '_blank' && /noopener/.test(msg[0].rel) && /noreferrer/.test(msg[0].rel),
      contactCount: document.querySelectorAll('[data-gcalls-contact]').length + (document.querySelector('[data-gcalls-contact]') ? document.querySelectorAll('.gcalls-floating-contact:not([data-gcalls-contact] *)').length : 0),
      adminBar: barBottom, headerTop,
      headerClear: !barBottom || headerTop === null || headerTop >= barBottom - 1,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      // Header content must fit its own bar (fixed headers do not widen the page).
      headerOverflow: (() => {
        const inner = header && (header.querySelector('.gcalls-header__inner, .gcalls-boot__inner') || header.firstElementChild)
        if (!inner) return false
        const box = inner.getBoundingClientRect()
        return inner.scrollWidth > inner.clientWidth + 1 ||
          [...inner.querySelectorAll('a,button,summary')].filter(shown).some((el) => { const r = el.getBoundingClientRect(); return !el.closest('[data-gcalls-lang-list],.gcalls-nav__panel,[hidden]') && (r.right > box.right + 1 || r.left < box.left - 1) && getComputedStyle(el.closest('.gcalls-nav') || el).position !== 'absolute' })
      })(),
    }
  }, { TEL, MSG })
}

async function switcherBehaviour(page) {
  const trigger = page.locator('[data-gcalls-lang] [data-gcalls-lang-trigger]').first()
  if (!(await trigger.count()) || !(await trigger.isVisible())) return { ok: false, why: 'no visible trigger' }
  // Keyboard reachability: Tab from the top of the document must land on it.
  // Start sequential focus at the top of the document (a route may have moved
  // focus into <main>, which is correct a11y behaviour, not a header defect).
  await page.evaluate(() => { window.scrollTo(0, 0); const h = document.documentElement; h.setAttribute('tabindex', '-1'); h.focus(); h.removeAttribute('tabindex') })
  await page.keyboard.press('Tab') // skip link
  let reached = false
  for (let i = 0; i < 40 && !reached; i++) {
    reached = await trigger.evaluate((el) => el === document.activeElement)
    if (!reached) await page.keyboard.press('Tab')
  }
  if (!reached) return { ok: false, why: 'trigger not reachable by Tab' }
  const ring = await trigger.evaluate((el) => { const c = getComputedStyle(el); return c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) >= 2 })
  await page.keyboard.press('Enter')
  await page.waitForTimeout(150)
  const state = await page.evaluate((PENDING) => {
    const root = document.querySelector('[data-gcalls-lang]')
    const list = root && root.querySelector('[data-gcalls-lang-list]')
    if (!list || list.hidden || list.getBoundingClientRect().height < 1) return { open: false }
    const r = list.getBoundingClientRect()
    const vi = list.querySelector('[data-lang="vi"]')
    const pending = PENDING.map((code) => {
      const el = list.querySelector(`[data-lang="${code}"]`)
      if (!el) return { code, ok: false, why: 'missing' }
      const b = el.getBoundingClientRect()
      return {
        code,
        ok: el.getAttribute('aria-disabled') === 'true' && !el.hasAttribute('href') && el.tagName !== 'A' &&
          /Đang cập nhật/.test(el.textContent || '') && b.height >= 44 && el.tabIndex >= 0,
      }
    })
    return {
      open: true,
      inViewport: r.left >= -1 && r.right <= window.innerWidth + 1,
      vi: !!vi && vi.getAttribute('aria-current') === 'true' && vi.getAttribute('aria-disabled') !== 'true',
      pending,
      fakeLinks: [...list.querySelectorAll('a[href]')].filter((a) => a.dataset.lang !== 'vi').length,
    }
  }, PENDING)
  // Activating a pending item must not navigate.
  const before = page.url()
  const en = page.locator('[data-gcalls-lang-list] [data-lang="en"]')
  if (await en.count()) { await en.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(200) }
  const stayed = page.url() === before
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)
  const closed = await page.evaluate(() => { const l = document.querySelector('[data-gcalls-lang-list]'); return !l || l.hidden || l.getBoundingClientRect().height < 1 })
  const focusBack = await trigger.evaluate((el) => el === document.activeElement)
  const ok = state.open && state.inViewport && state.vi && state.pending.every((p) => p.ok) && state.fakeLinks === 0 && stayed && closed && focusBack && ring
  return { ok, ring, ...state, stayed, closed, focusBack }
}

async function menuEscape(page) {
  // The menu button (when it is the visible affordance) opens a panel; Escape closes and returns focus.
  const btn = page.locator('header button[aria-haspopup="dialog"]:visible, #gcalls-header [data-gcalls-nav-toggle]:visible').first()
  if (!(await btn.count())) return { ok: true, skipped: true }
  await btn.focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(250)
  const opened = await btn.getAttribute('aria-expanded')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(250)
  const closed = await btn.getAttribute('aria-expanded')
  const focusBack = await btn.evaluate((el) => el === document.activeElement)
  // The theme drawer has no Escape handler of its own (theme 0.8.8); record, do not fail it here.
  const theme = await btn.evaluate((el) => el.hasAttribute('data-gcalls-nav-toggle'))
  return { ok: opened === 'true' && (theme || (closed === 'false' && focusBack)), opened, closed, focusBack, theme }
}

const results = []
const fail = (r) => results.push(r)
const pages = [...SHELL.map((p) => ({ path: p, kind: 'shell' })), ...THEME.map((p) => ({ path: p, kind: 'theme' }))]

async function check(path, kind, width, fault = null) {
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e.message || e)))
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|_osh|ERR_ABORTED/i.test(m.text())) errors.push(m.text()) })
  await page.setViewportSize({ width, height: 900 })
  if (fault && FAULT_INIT[fault]) await page.addInitScript(FAULT_INIT[fault])
  let earlyAt = 0
  if (fault === 'slow-hydration' || fault === 'bundle-404') {
    await page.route(/gcalls-react-shell\/dist\/assets\/main-[^/]+\.js/, async (route) => {
      if (fault === 'bundle-404') return route.fulfill({ status: 404, body: '' })
      await new Promise((r) => setTimeout(r, 6000))
      return route.continue()
    })
    earlyAt = 1500
  }
  const url = BASE + path + (path.includes('?') ? '&' : '?') + 'gcalls-ui-audit=047'
  // DOMContentLoaded waits for module scripts, so a delayed bundle would also
  // delay a 'domcontentloaded' goto — measure from the first byte instead.
  try {
    await page.goto(url, { waitUntil: earlyAt ? 'commit' : 'load', timeout: 90000 })
  } catch {
    // One retry for a slow host (the Playground fixture under load); a second failure is a real failure.
    await page.goto(url, { waitUntil: earlyAt ? 'commit' : 'load', timeout: 90000 })
  }
  if (earlyAt) {
    // HTML fully parsed (readyState 'interactive' precedes module-script
    // execution), i.e. what a visitor has while the bundle is still missing.
    await page.waitForFunction(() => document.readyState !== 'loading', null, { timeout: 90000 })
    await page.waitForTimeout(300)
    const mounted = await page.evaluate(() => !document.querySelector('[data-gcalls-boot-header]') && !!document.querySelector('#root header'))
    if (mounted && fault === 'slow-hydration') console.log(`note: React already mounted during slow-hydration check on ${path}@${width}`)
  } else {
    await page.waitForTimeout(1200)
  }
  const s = await inspect(page)
  const faultState = !!fault
  const problems = []
  if (!s.logo) problems.push('logo')
  if (!s.navShown && !s.toggleShown) problems.push('LOGO_ONLY:no-menu-and-no-toggle')
  if (!faultState && s.navShown && s.toggleShown) problems.push('both-menus-visible')
  if (s.toggleShown && s.toggleSize && (s.toggleSize.w < 44 || s.toggleSize.h < 44)) problems.push('toggle<44')
  if (!s.lang || !s.langShown || !s.langInHeader) problems.push('lang-switcher')
  else if (s.langSize && (s.langSize.w < 44 || s.langSize.h < 44)) problems.push('lang<44')
  if (!s.phoneOk) problems.push(`phone(${s.phone})`)
  if (!s.msgOk) problems.push(`messenger(${s.msg})`)
  if (s.contactCount > 1) problems.push(`contact-rendered-${s.contactCount}x`)
  if (!s.headerClear) problems.push(`under-admin-bar(${s.headerTop}<${s.adminBar})`)
  if (s.overflowX) problems.push('overflow-x')
  if (s.headerOverflow) problems.push('header-overflow')
  let sw = null, esc = null
  if (!fault && (width === 390 || width === 1440)) {
    if (!problems.includes('lang-switcher')) { sw = await switcherBehaviour(page); if (!sw.ok) problems.push('lang-behaviour:' + JSON.stringify(sw)) }
    esc = await menuEscape(page); if (!esc.ok) problems.push('menu-escape:' + JSON.stringify(esc))
  }
  if (errors.length && !fault) problems.push('console:' + errors.slice(0, 2).join(' | ').slice(0, 200))
  await page.close()
  const row = { path, kind, width, fault, login: LOGIN, pass: problems.length === 0, problems, state: s }
  results.push(row)
  if (!row.pass) console.log(`FAIL ${kind} ${path} @${width}${fault ? ' fault=' + fault : ''}${LOGIN ? ' [auth]' : ''}: ${problems.join(', ')}`)
  return row
}

for (const { path, kind } of pages) for (const w of WIDTHS) await check(path, kind, w)
if (FAULTS) {
  const targets = [{ path: SHELL[0], kind: 'shell' }, { path: THEME[0], kind: 'theme' }].filter((t) => t.path)
  for (const f of ['unlayered-hidden', 'nav-hidden', 'config-broken', 'no-languages', 'child-throw', 'slow-hydration', 'bundle-404'])
    for (const t of targets) for (const w of [1440, 390]) await check(t.path, t.kind, w, f)
}

await browser.close()
const failed = results.filter((r) => !r.pass)
const byKind = (k) => `${results.filter((r) => r.kind === k && r.pass).length}/${results.filter((r) => r.kind === k).length}`
console.log(`\npublic-ui-audit ${BASE}${LOGIN ? ' [logged-in]' : ' [anonymous]'}: shell ${byKind('shell')}, theme ${byKind('theme')}, total ${results.length - failed.length}/${results.length}`)
const logoOnly = results.filter((r) => r.problems.some((p) => p.startsWith('LOGO_ONLY')))
console.log(`logo-only states detected: ${logoOnly.length}${logoOnly.length ? ' → ' + logoOnly.map((r) => `${r.path}@${r.width}${r.fault ? '/' + r.fault : ''}`).join(', ') : ''}`)
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify({ base: BASE, login: LOGIN, results }, null, 2))
process.exit(failed.length ? 1 : 0)
