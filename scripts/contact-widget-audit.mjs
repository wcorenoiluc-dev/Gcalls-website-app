#!/usr/bin/env node
/**
 * Floating contact (React Shell 0.4.3) — behavioural audit, all 38 routes.
 *
 * Per route × viewport (1440 / 820 / 390), anonymous and with a simulated WP
 * admin bar:
 *   - phone link = tel:+842873025469, Messenger = https://m.me/gcallsvietnam
 *     (target _blank, rel noopener), each with an accessible name;
 *   - every visible control >= 44×44 and the topmost element at its centre
 *     (hit test, so "covered" fails even if the element exists);
 *   - no horizontal overflow, no console errors;
 *   - mobile: at the bottom of the page the footer's last line ends above the
 *     bar (the in-flow spacer works); the open mobile menu covers the bar;
 *     focusing a text field hides the bar;
 *   - desktop: hover/focus reveals the label; collapse toggle hides the links,
 *     survives a reload (sessionStorage), and expands again;
 *   - prefers-reduced-motion: no transition on the buttons.
 *
 * Usage:
 *   node scripts/contact-widget-audit.mjs --serve            # vite preview ./dist
 *   node scripts/contact-widget-audit.mjs --base=https://gcalls.co
 *   --break=no-spacer   control: removes the spacer; the mobile footer check must FAIL
 *   --quick             4 representative routes instead of 38
 */
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'

// Accept both --name=value and --name value; a value-less --name is an error,
// never a silent fall-back to the default (that once pointed a "live" run at localhost).
const arg = (n) => {
  const a = process.argv.slice(2)
  const h = a.find((x) => x.startsWith(`--${n}=`))
  if (h) return h.slice(n.length + 3)
  const i = a.indexOf(`--${n}`)
  if (i < 0) return null
  if (!a[i + 1] || a[i + 1].startsWith('--')) { console.error(`--${n} needs a value`); process.exit(2) }
  return a[i + 1]
}
const SERVE = process.argv.includes('--serve')
const QUICK = process.argv.includes('--quick')
const PORT = 4176
const BASE = (arg('base') || `http://localhost:${PORT}`).replace(/\/$/, '')
const BREAK = arg('break')
const ROUTES = QUICK
  ? ['/', '/gcalls-plus-webphone/', '/lien-he/', '/blog/']
  : JSON.parse(readFileSync(new URL('../wordpress/wp-content/plugins/gcalls-react-shell/routes.json', import.meta.url))).map((r) => r.path)
const VIEWPORTS = [[1440, 900], [820, 1180], [390, 844]]
const TEL = 'tel:+842873025469'
const MSG = 'https://m.me/gcallsvietnam'
const ZALO = 'https://zalo.me/2550381247068031429'

let server
if (SERVE) {
  server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' })
  const deadline = Date.now() + 30000
  while (Date.now() < deadline) {
    try { const r = await fetch(BASE + '/'); if (r.ok) break } catch {}
    await new Promise((r) => setTimeout(r, 300))
  }
}

const ADMIN_BAR = `(() => { const add = () => { if (document.getElementById('wpadminbar')) return; const css = document.createElement('style');
  css.textContent = 'html{margin-top:32px!important}#wpadminbar{position:fixed;top:0;left:0;width:100%;height:32px;z-index:99999;background:#1d2327}@media screen and (max-width:782px){html{margin-top:46px!important}#wpadminbar{height:46px}}@media screen and (max-width:600px){#wpadminbar{position:absolute}}';
  document.head.appendChild(css); const bar = document.createElement('div'); bar.id = 'wpadminbar'; document.body.appendChild(bar) };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(add, 50)); else setTimeout(add, 50) })()`

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' })
const failures = []
let checks = 0
const fail = (ctx, msg) => failures.push(`${ctx}: ${msg}`)

async function controlsState(page, mobile) {
  return page.evaluate((mobile) => {
    const root = document.querySelector(mobile ? '.gcalls-contact-bar' : '.gcalls-floating-contact')
    if (!root) return { missing: true }
    const els = [...root.querySelectorAll('a,button')]
    return {
      missing: false,
      visible: getComputedStyle(root).display !== 'none',
      items: els.map((el) => {
        const r = el.getBoundingClientRect()
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2
        const top = document.elementFromPoint(cx, cy)
        return { kind: el.dataset.contact, href: el.getAttribute('href'), target: el.getAttribute('target'), rel: el.getAttribute('rel') || '',
          name: el.getAttribute('aria-label') || el.textContent.trim(), w: r.width, h: r.height, onTop: !!top && (top === el || el.contains(top)),
          transition: getComputedStyle(el).transitionDuration }
      }),
    }
  }, mobile)
}

for (const adminBar of [false, true]) {
  for (const [vw, vh] of VIEWPORTS) {
    const mobile = vw < 768
    const ctxOpts = { viewport: { width: vw, height: vh }, reducedMotion: 'reduce' }
    const context = await browser.newContext(ctxOpts)
    if (adminBar) await context.addInitScript(ADMIN_BAR)
    if (BREAK === 'no-spacer') await context.addInitScript(`new MutationObserver(() => { const b = document.querySelector('.gcalls-contact-bar'); const s = b && b.nextElementSibling; if (s && s.getAttribute('aria-hidden') === 'true') s.remove() }).observe(document, { childList: true, subtree: true })`)
    const page = await context.newPage()
    const errors = []
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon\.ico|Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 120)) })
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 120)))
    page.on('response', (r) => { if (r.status() >= 400 && !/favicon\.ico/.test(r.url()) && !(SERVE && /\/wp-json\//.test(r.url()))) errors.push(`${r.status()} ${r.url().replace(BASE, '').slice(0, 100)}`) })
    for (const route of ROUTES) {
      const ctx = `${adminBar ? 'admin' : 'anon'} ${vw} ${route}`
      errors.length = 0
      const res = await page.goto(BASE + route, { waitUntil: 'networkidle' }).catch((e) => ({ status: () => 0, e }))
      if (!res || res.status() >= 400) { fail(ctx, `status ${res && res.status()}`); continue }
      await page.waitForSelector(mobile ? '.gcalls-contact-bar' : '.gcalls-floating-contact', { state: 'attached', timeout: 8000 }).catch(() => {})
      await page.waitForTimeout(250)
      const st = await controlsState(page, mobile)
      checks++
      if (st.missing || !st.visible) { fail(ctx, 'widget missing/hidden'); continue }
      const phone = st.items.find((i) => i.kind === 'phone'), msg = st.items.find((i) => i.kind === 'messenger')
      if (!phone || phone.href !== TEL) fail(ctx, `phone href ${phone && phone.href}`)
      if (!msg || msg.href !== MSG || msg.target !== '_blank' || !/noopener/.test(msg.rel)) fail(ctx, `messenger ${msg && [msg.href, msg.target, msg.rel]}`)
      const zalo = st.items.find((i) => i.kind === 'zalo')
      if (!zalo || zalo.href !== ZALO || zalo.target !== '_blank' || !/noopener/.test(zalo.rel)) fail(ctx, `zalo ${zalo && [zalo.href, zalo.target, zalo.rel]}`)
      const order = st.items.map((i) => i.kind).filter((k) => k !== 'toggle')
      if (order.join() !== 'phone,messenger,zalo') fail(ctx, `contact order ${order}`)
      for (const i of st.items) {
        if (!i.name) fail(ctx, `${i.kind} no accessible name`)
        if (i.w < 44 || i.h < 44) fail(ctx, `${i.kind} ${Math.round(i.w)}x${Math.round(i.h)} < 44`)
        if (!i.onTop) fail(ctx, `${i.kind} covered at its centre`)
        if (i.transition.split(',').some((d) => parseFloat(d) > 0.02)) fail(ctx, `${i.kind} transition ${i.transition} under reduced motion`)
      }
      const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      if (ov > 1) fail(ctx, `horizontal overflow ${ov}px`)
      if (mobile) {
        const covered = await page.evaluate(async () => {
          window.scrollTo(0, document.documentElement.scrollHeight); await new Promise((r) => setTimeout(r, 300))
          const f = document.querySelector('footer'); const bar = document.querySelector('.gcalls-contact-bar')
          if (!f || !bar) return 'no footer/bar'
          return f.getBoundingClientRect().bottom > bar.getBoundingClientRect().top + 1 ? `footer bottom ${Math.round(f.getBoundingClientRect().bottom)} > bar top ${Math.round(bar.getBoundingClientRect().top)}` : ''
        })
        if (covered) fail(ctx, `end of page covered: ${covered}`)
      }
      if (errors.length) fail(ctx, `console: ${errors[0]}`)
    }

    // Interaction checks once per viewport/admin state on the homepage.
    const ctx = `${adminBar ? 'admin' : 'anon'} ${vw} interactions`
    await page.goto(BASE + '/', { waitUntil: 'networkidle' })
    await page.waitForTimeout(300)
    if (mobile) {
      await page.click('button[aria-haspopup="dialog"]')
      await page.waitForTimeout(300)
      const menuCovers = await page.evaluate(() => { const b = document.querySelector('.gcalls-contact-bar a'); const r = b.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !(t === b || b.contains(t)) })
      if (!menuCovers) fail(ctx, 'open mobile menu does not cover the bar')
      await page.keyboard.press('Escape'); await page.waitForTimeout(200)
      const hidden = await page.evaluate(async () => { const i = document.createElement('input'); i.type = 'text'; i.style.cssText = 'position:fixed;top:120px;left:10px'; document.body.appendChild(i); i.focus(); await new Promise((r) => setTimeout(r, 100)); const d = getComputedStyle(document.querySelector('.gcalls-contact-bar')).display; i.blur(); await new Promise((r) => setTimeout(r, 100)); const d2 = getComputedStyle(document.querySelector('.gcalls-contact-bar')).display; i.remove(); return [d, d2] })
      if (hidden[0] !== 'none' || hidden[1] === 'none') fail(ctx, `field focus hide/show ${hidden}`)
    } else {
      await page.hover('.gcalls-floating-contact a[data-contact="phone"]'); await page.waitForTimeout(250)
      const op = await page.evaluate(() => getComputedStyle(document.querySelector('.gcalls-floating-contact a[data-contact="phone"] + span')).opacity)
      if (op !== '1') fail(ctx, `hover label opacity ${op}`)
      await page.mouse.move(5, 300)
      await page.focus('.gcalls-floating-contact a[data-contact="messenger"]')
      await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab'); await page.waitForTimeout(250)
      const fo = await page.evaluate(() => { const a = document.activeElement; return [a && a.dataset.contact, getComputedStyle(a.nextElementSibling).opacity, getComputedStyle(a).outlineStyle] })
      if (fo[0] !== 'messenger' || fo[1] !== '1' || fo[2] === 'none') fail(ctx, `keyboard focus label/outline ${fo}`)
      await page.click('.gcalls-floating-contact button[data-contact="toggle"]'); await page.waitForTimeout(150)
      let s = await page.evaluate(() => [document.querySelectorAll('.gcalls-floating-contact a').length, document.querySelector('.gcalls-floating-contact button').getAttribute('aria-expanded')])
      if (s[0] !== 0 || s[1] !== 'false') fail(ctx, `collapse ${s}`)
      await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(300)
      s = await page.evaluate(() => document.querySelectorAll('.gcalls-floating-contact a').length)
      if (s !== 0) fail(ctx, 'collapsed state not remembered across reload')
      await page.click('.gcalls-floating-contact button[data-contact="toggle"]'); await page.waitForTimeout(150)
      s = await page.evaluate(() => document.querySelectorAll('.gcalls-floating-contact a').length)
      if (s !== 2) fail(ctx, 'expand did not restore the two links')
    }
    checks++
    await context.close()
  }
}
await browser.close()
if (server) server.kill()
console.log(`contact-widget audit (${BASE}): ${checks} checks, ${failures.length} failures${BREAK ? ` (break=${BREAK})` : ''}`)
for (const f of failures.slice(0, 25)) console.log('  ✗ ' + f)
process.exit(failures.length ? 1 : 0)
