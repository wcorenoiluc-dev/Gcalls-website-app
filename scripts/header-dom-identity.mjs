#!/usr/bin/env node
/**
 * Header / mobile-menu DOM identity between two bases (e.g. a local build vs
 * live), across the 38 canonical routes and three viewports. Used to prove a
 * release that should be invisible in the chrome (Shell 0.4.4 language
 * switcher, inert while only Vietnamese is public) changed nothing there.
 *
 *   node scripts/header-dom-identity.mjs --a http://localhost:4177 --b https://gcalls.co [--serve]
 */
import fs from 'node:fs'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const argv = process.argv.slice(2)
const val = (n, d) => { const h = argv.find((x) => x.startsWith(`--${n}=`)); if (h) return h.slice(n.length + 3); const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d }
const SERVE = argv.includes('--serve')
const A = (val('a', 'http://localhost:4177')).replace(/\/$/, '')
const B = (val('b', 'https://gcalls.co')).replace(/\/$/, '')
const routes = JSON.parse(fs.readFileSync('wordpress/wp-content/plugins/gcalls-react-shell/routes.json', 'utf8'))
const paths = (Array.isArray(routes) ? routes.map((r) => r.path || r) : Object.keys(routes)).filter((p) => typeof p === 'string')
const VPS = [{ name: 'desktop', width: 1440, height: 900 }, { name: 'tablet', width: 768, height: 1024 }, { name: 'mobile', width: 390, height: 844 }]

let server
if (SERVE) {
  server = spawn('npx', ['vite', 'preview', '--port', new URL(A).port, '--strictPort'], { stdio: 'ignore' })
  for (let i = 0; i < 60; i++) { try { await fetch(A); break } catch { await new Promise((r) => setTimeout(r, 500)) } }
}
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' })
// Normalise what legitimately differs between hosts: origin, the WP plugin's
// asset base (/wp-content/plugins/gcalls-react-shell/dist) and hashed asset names.
const norm = (h, base) => h.split(`${base}/wp-content/plugins/gcalls-react-shell/dist`).join('').split(base).join('').replace(/-[A-Za-z0-9_-]{8}\.(js|css|webp|png|svg)/g, '.$1')
async function grab(base, p, vp) {
  const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } })
  await page.goto(base + p, { waitUntil: 'networkidle', timeout: 60000 })
  await page.waitForTimeout(300)
  const header = await page.evaluate(() => document.querySelector('header')?.outerHTML || '')
  let menu = ''
  if (vp.width < 768) {
    const t = page.locator('button[aria-label="Mở menu"]').first()
    if (await t.count()) { await t.click(); await page.waitForTimeout(350); menu = await page.evaluate(() => document.querySelector('[role="dialog"]')?.outerHTML || '') }
  }
  const switcher = await page.evaluate(() => document.querySelectorAll('[data-lang-switcher]').length)
  await page.close()
  return { header: norm(header, base), menu: norm(menu, base), switcher }
}
const diffs = []
let n = 0
for (const p of paths) for (const vp of VPS) {
  const [a, b] = [await grab(A, p, vp), await grab(B, p, vp)]
  n++
  if (a.header !== b.header) diffs.push(`${vp.name} ${p}: header differs`)
  if (a.menu !== b.menu) diffs.push(`${vp.name} ${p}: mobile menu differs`)
  if (a.switcher || b.switcher) diffs.push(`${vp.name} ${p}: language switcher rendered (${a.switcher}/${b.switcher}) while only vi is public`)
}
await browser.close(); if (server) server.kill()
console.log(`header-dom-identity (${A} vs ${B}): ${n} route/viewport pairs, ${diffs.length} differences`)
for (const d of diffs.slice(0, 30)) console.log('  ✗ ' + d)
process.exit(diffs.length ? 1 : 0)
