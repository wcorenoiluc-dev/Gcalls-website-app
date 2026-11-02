#!/usr/bin/env node
/**
 * Header vs WordPress admin bar (React Shell 0.4.2).
 *
 * gcalls.co 2026-11-02: the owner, logged in, saw no menu. The admin bar is
 * fixed at top:0 with z-index 99999; the header was fixed at top:0 too, so
 * the bar covered the header's nav labels. Every anonymous audit passed
 * because anonymous visitors have no admin bar.
 *
 * This injects a bar that reproduces WordPress's three layouts (32px fixed,
 * 46px fixed at <=782px, 46px ABSOLUTE at <=600px), printed after the app
 * root like wp_footer does, and asserts with HIT TESTS, not style reads:
 *   - with a bar: header top >= bar bottom, every visible header control is
 *     the topmost element at its own centre;
 *   - mobile drawer: panel top >= bar bottom, its close button is hit-testable;
 *   - <=600px after scrolling: the absolute bar is gone, so the header is back
 *     at top 0 (no see-through gap);
 *   - without a bar: header top is exactly 0 (anonymous rendering unchanged).
 *
 * Usage:
 *   node scripts/header-admin-bar-audit.mjs --serve          # vite preview ./dist
 *   node scripts/header-admin-bar-audit.mjs --base=https://gcalls.co
 *   --break=no-offset   control: pins the header at top:0 again; must FAIL
 */
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'

const arg = (n) => { const h = process.argv.slice(2).find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : null }
const SERVE = process.argv.includes('--serve')
const PORT = 4175
const BASE = (arg('base') || `http://localhost:${PORT}`).replace(/\/$/, '')
const BREAK = arg('break')
const PATHS = ['/', '/gcalls-plus-webphone/', '/tich-hop/hubspot/', '/blog/']
const VIEWPORTS = [1440, 1024, 768, 390]

let server
if (SERVE) {
  server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' })
  const deadline = Date.now() + 30000
  while (Date.now() < deadline) {
    try { const r = await fetch(BASE + '/'); if (r.ok) break } catch {}
    await new Promise((r) => setTimeout(r, 300))
  }
}

const ADMIN_BAR = `
(() => {
  const add = () => {
    if (document.getElementById('wpadminbar')) return
    const css = document.createElement('style')
    css.textContent = 'html{margin-top:32px!important}#wpadminbar{position:fixed;top:0;left:0;width:100%;height:32px;z-index:99999;background:#1d2327}' +
      '@media screen and (max-width:782px){html{margin-top:46px!important}#wpadminbar{height:46px}}' +
      '@media screen and (max-width:600px){#wpadminbar{position:absolute}}'
    document.head.appendChild(css)
    const bar = document.createElement('div'); bar.id = 'wpadminbar'
    document.body.appendChild(bar)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(add, 50)); else setTimeout(add, 50)
})()`

const failures = []
const fail = (scope, msg) => { failures.push(`${scope}: ${msg}`) }
let checks = 0

const browser = await chromium.launch({ channel: 'chrome', headless: true })
for (const withBar of [true, false]) {
  for (const width of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 } })
    if (withBar) await ctx.addInitScript(ADMIN_BAR)
    for (const p of PATHS) {
      const scope = `${withBar ? 'bar' : 'nobar'} ${width} ${p}`
      const page = await ctx.newPage()
      await page.goto(BASE + p, { waitUntil: 'networkidle' })
      if (BREAK === 'no-offset') await page.addStyleTag({ content: 'header{top:0!important} .md\\:hidden.fixed.inset-0{top:0!important}' })
      await page.waitForTimeout(250)
      const m = await page.evaluate(() => {
        const header = document.querySelector('header')
        const bar = document.getElementById('wpadminbar')
        const barBottom = bar ? Math.round(bar.getBoundingClientRect().bottom) : 0
        const top = header ? Math.round(header.getBoundingClientRect().top) : -1
        const controls = header ? [...header.querySelectorAll('a,button')].filter((el) => { const b = el.getBoundingClientRect(); const s = getComputedStyle(el); return b.width > 0 && b.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' }) : []
        const covered = controls.filter((el) => { const b = el.getBoundingClientRect(); const t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !t || !el.contains(t) && !t.contains(el) }).map((el) => (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 20))
        return { barBottom, top, controls: controls.length, covered }
      })
      checks++
      if (withBar) {
        if (m.top < m.barBottom) fail(scope, `header top ${m.top} < admin bar bottom ${m.barBottom}`)
      } else if (m.top !== 0) fail(scope, `no admin bar but header top is ${m.top}`)
      if (m.controls < 2) fail(scope, `only ${m.controls} visible header controls`)
      if (m.covered.length) fail(scope, `covered controls: ${m.covered.join(', ')}`)

      if (width < 768 && p === '/') {
        let clicked = true
        try { await page.click('header button[aria-haspopup="dialog"]', { timeout: 3000 }) } catch { clicked = false }
        if (!clicked) { checks++; fail(scope, 'hamburger is covered (real click intercepted)'); await page.close(); continue }
        await page.waitForTimeout(200)
        const d = await page.evaluate(() => {
          const panel = document.querySelector('[role="dialog"][aria-label="Menu điều hướng"]')
          const bar = document.getElementById('wpadminbar')
          const barBottom = bar ? Math.round(bar.getBoundingClientRect().bottom) : 0
          if (!panel) return { open: false }
          const close = panel.querySelector('button[aria-label="Đóng menu"]')
          const b = close.getBoundingClientRect()
          const t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)
          return { open: true, panelTop: Math.round(panel.getBoundingClientRect().top), barBottom, closeHit: !!t && close.contains(t), locked: getComputedStyle(document.body).overflow === 'hidden' || document.documentElement.style.overflow === 'hidden' }
        })
        checks++
        if (!d.open) fail(scope, 'mobile drawer did not open')
        else {
          if (d.panelTop < d.barBottom) fail(scope, `drawer top ${d.panelTop} < admin bar bottom ${d.barBottom}`)
          if (!d.closeHit) fail(scope, 'drawer close button is covered')
          await page.keyboard.press('Escape')
          await page.waitForTimeout(150)
          const after = await page.evaluate(() => ({ open: !!document.querySelector('[role="dialog"][aria-label="Menu điều hướng"]'), overflow: getComputedStyle(document.body).overflow }))
          if (after.open) fail(scope, 'Escape did not close the drawer')
          if (after.overflow === 'hidden') fail(scope, 'body scroll lock kept after close')
        }
        if (withBar) {
          await page.evaluate(() => window.scrollTo(0, 400))
          await page.waitForTimeout(250)
          const s = await page.evaluate(() => ({ top: Math.round(document.querySelector('header').getBoundingClientRect().top), barBottom: Math.max(0, Math.round(document.getElementById('wpadminbar').getBoundingClientRect().bottom)) }))
          checks++
          if (s.top !== s.barBottom) fail(scope, `after scroll header top ${s.top} != admin bar bottom ${s.barBottom}`)
        }
      }
      await page.close()
    }
    await ctx.close()
  }
}
await browser.close()
server?.kill()

console.log(`header-admin-bar-audit: ${checks - failures.length}/${checks} checks, ${failures.length} failures (${BASE})`)
for (const f of failures.slice(0, 20)) console.log('  ✗', f)
if (BREAK) { const fired = failures.length > 0; console.log(fired ? `control "${BREAK}" fired` : 'CONTROL DID NOT FIRE'); process.exit(fired ? 0 : 1) }
process.exit(failures.length ? 1 : 0)
