#!/usr/bin/env node
/**
 * Every manifest route at the three editor viewports (1440 / 768 / 390, the
 * `viewports` Content Studio itself declares), on a fixture, read-only.
 *
 * Per route × viewport: HTTP 200, the React root mounted, no broken image
 * (complete with naturalWidth 0, or a failed image request), no horizontal
 * page overflow, no console error, no failed same-origin request.
 *
 * Third-party noise is filtered the same way the live audit filters it
 * (fonts.googleapis/gstatic, analytics); anything same-origin counts.
 *
 * Usage: node scripts/fixture-responsive-sweep.mjs --base=http://127.0.0.1:98xx [--break=overflow]
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { auditProvenance } from './lib/audit-provenance.mjs'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const arg = (n) => { const h = process.argv.slice(2).find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : null }
const BASE = arg('base')?.replace(/\/$/, '')
const BREAK = arg('break')
const OUT = arg('out')
// Maintenance-gated hosts: GCALLS_COOKIE='name=value' is added to every context.
const COOKIE = process.env.GCALLS_COOKIE || ''
if (!BASE) { console.error('INCONCLUSIVE — no --base given'); process.exit(2) }
if (/:9600(\/|$)/.test(BASE)) { console.error('refusing :9600'); process.exit(2) }

const VIEWPORTS = [{ name: 'desktop', width: 1440, height: 900 }, { name: 'tablet', width: 768, height: 1024 }, { name: 'mobile', width: 390, height: 844 }]
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json'), 'utf8'))
const routes = manifest.pages.map((p) => ({ key: p.key, path: p.path }))
const THIRD_PARTY = /fonts\.(googleapis|gstatic)\.com|google-analytics|googletagmanager|facebook|doubleclick|\/_osh/

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const rows = []
for (const vp of VIEWPORTS) {
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } })
  if (COOKIE) { const [n, ...v] = COOKIE.split('='); await context.addCookies([{ name: n, value: v.join('='), url: BASE }]) }
  for (const r of routes) {
    const page = await context.newPage()
    const consoleErrors = []
    const failed = []
    page.on('console', (m) => { if (m.type() === 'error' && !THIRD_PARTY.test(m.location()?.url ?? '') && !THIRD_PARTY.test(m.text())) consoleErrors.push(m.text().slice(0, 140)) })
    page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message.slice(0, 140)}`))
    page.on('response', (res) => { const u = res.url(); if (u.startsWith(BASE) && res.status() >= 400) failed.push(`${res.status()} ${u.slice(BASE.length, BASE.length + 90)}`) })
    page.on('request', (req) => { const u = req.url(); if (u.startsWith('http://')) failed.push(`mixed ${u.slice(0, 90)}`); if (/ashernguyenxuanthuy|onehost-|000nethost/.test(u)) failed.push(`foreign-host ${u.slice(0, 90)}`) })
    page.on('requestfailed', (req) => { const u = req.url(); if (u.startsWith(BASE)) failed.push(`failed ${u.slice(BASE.length, BASE.length + 90)}`) })
    let status = 0
    try {
      const res = await page.goto(`${BASE}${r.path}`, { waitUntil: 'networkidle', timeout: 60000 })
      status = res?.status() ?? 0
      if (BREAK === 'overflow') await page.addStyleTag({ content: 'body::after{content:"";display:block;width:4000px;height:1px}' })
      // Lazy images only load once scrolled past; walk the page so each one is asked for.
      await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((f) => setTimeout(f, 60)) } window.scrollTo(0, 0) })
      await page.waitForLoadState('networkidle').catch(() => {})
    } catch (e) { consoleErrors.push(`navigation: ${e.message.slice(0, 100)}`) }
    const m = await page.evaluate(() => {
      const de = document.documentElement
      const broken = [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && (i.currentSrc || i.src)).map((i) => (i.currentSrc || i.src).split('/').pop())
      return { root: !!document.querySelector('#root > *, #gcalls-root > *, [data-reactroot]'), overflow: Math.max(de.scrollWidth, document.body.scrollWidth) - de.clientWidth, broken }
    }).catch(() => ({ root: false, overflow: -1, broken: [] }))
    const brokenReq = failed.filter((f) => /\.(png|jpe?g|webp|avif|gif|svg)(\?|$)/i.test(f))
    rows.push({ route: r.key, path: r.path, viewport: vp.name, status, root: m.root, overflowPx: m.overflow, broken: [...m.broken, ...brokenReq], consoleErrors, failedRequests: failed })
    await page.close()
  }
  await context.close()
}
await browser.close()

const bad = (x) => x.status !== 200 || !x.root || x.overflowPx > 1 || x.broken.length || x.consoleErrors.length || x.failedRequests.length
const fails = rows.filter(bad)
const out = {
  provenance: auditProvenance(BASE, { root: ROOT }),
  routes: routes.length, viewports: VIEWPORTS.map((v) => `${v.name} ${v.width}`), cells: rows.length,
  pass: rows.length - fails.length,
  status200: rows.filter((x) => x.status === 200).length,
  reactRoot: rows.filter((x) => x.root).length,
  brokenImages: rows.reduce((n, x) => n + x.broken.length, 0),
  horizontalOverflow: rows.filter((x) => x.overflowPx > 1).length,
  consoleErrors: rows.reduce((n, x) => n + x.consoleErrors.length, 0),
  failedRequests: rows.reduce((n, x) => n + x.failedRequests.length, 0),
  control: BREAK,
  failures: fails,
}
if (!BREAK) fs.writeFileSync(OUT ? path.resolve(OUT) : path.join(ROOT, 'scripts/fixture-responsive-sweep-results.json'), JSON.stringify(out, null, 2) + '\n')
console.log(`fixture-responsive-sweep: ${out.pass}/${out.cells} cells (${routes.length} routes × ${VIEWPORTS.length} viewports)`)
for (const k of ['status200', 'reactRoot', 'brokenImages', 'horizontalOverflow', 'consoleErrors', 'failedRequests']) console.log(`  ${k.padEnd(20)} ${out[k]}`)
for (const f of fails.slice(0, 12)) console.log(`  ✗ ${f.viewport} ${f.path} status=${f.status} root=${f.root} overflow=${f.overflowPx} broken=${f.broken.join(',')} console=${f.consoleErrors[0] ?? ''} failed=${f.failedRequests[0] ?? ''}`)
if (BREAK) { const fired = fails.length > 0; console.log(fired ? `control "${BREAK}" fired` : `CONTROL DID NOT FIRE`); process.exit(fired ? 0 : 1) }
process.exit(fails.length === 0 ? 0 : 1)
