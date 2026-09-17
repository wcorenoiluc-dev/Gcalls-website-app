#!/usr/bin/env node
/**
 * Frozen-page hash check.
 *
 * A release that is supposed to touch ONE route should be able to prove it.
 * This renders every canonical route against a built bundle, hashes what the
 * page actually shows, and writes the table to a JSON file. Run it twice —
 * once against a reference build, once against the candidate — and `--compare`
 * reports which routes moved.
 *
 * It hashes the rendered TEXT of `main`, not the HTML: class-name churn from a
 * refactor is not a content change, and hashing markup would flag all 38 routes
 * on any utility rename and teach everyone to ignore the result. A route whose
 * words changed is a route whose reader sees something different.
 *
 * Routes come from the shipped routes.json, never a hard-coded list or count.
 *
 * Usage:
 *   node scripts/frozen-page-hash.mjs --serve --out before.json
 *   node scripts/frozen-page-hash.mjs --serve --out after.json
 *   node scripts/frozen-page-hash.mjs --compare before.json after.json --expect /blog/
 */
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const flag = (n) => args.includes(n)
const opt = (n, d) => {
  const i = args.indexOf(n)
  if (i >= 0) return args[i + 1]
  const eq = args.find((a) => a.startsWith(`${n}=`))
  return eq ? eq.slice(n.length + 1) : d
}

if (flag('--compare')) {
  const i = args.indexOf('--compare')
  const before = JSON.parse(fs.readFileSync(args[i + 1], 'utf8'))
  const after = JSON.parse(fs.readFileSync(args[i + 2], 'utf8'))
  const expected = args.filter((a, n) => args[n - 1] === '--expect')
  const moved = []
  for (const route of new Set([...Object.keys(before.pages), ...Object.keys(after.pages)])) {
    if (before.pages[route] !== after.pages[route]) moved.push(route)
  }
  const unexpected = moved.filter((r) => !expected.includes(r))
  const missing = expected.filter((r) => !moved.includes(r))
  console.log(`frozen-page-hash: ${Object.keys(after.pages).length} routes compared`)
  console.log(`  changed: ${moved.length ? moved.join(', ') : '(none)'}`)
  console.log(`  expected to change: ${expected.join(', ') || '(none)'}`)
  if (unexpected.length) console.error(`\nFAIL — routes changed that should not have: ${unexpected.join(', ')}`)
  if (missing.length) console.error(`\nFAIL — routes expected to change did not: ${missing.join(', ')}`)
  if (unexpected.length || missing.length) process.exit(1)
  console.log('PASS — only the intended route changed.')
  process.exit(0)
}

const PORT = Number(opt('--port', '4194'))
const BASE = opt('--base', `http://localhost:${PORT}`).replace(/\/$/, '')
const OUT = opt('--out', 'scripts/frozen-page-hash.json')
const ROUTES = JSON.parse(
  fs.readFileSync(opt('--routes', 'wordpress/wp-content/plugins/gcalls-react-shell/routes.json'), 'utf8'),
)
const routes = (Array.isArray(ROUTES) ? ROUTES : ROUTES.routes).map((r) => (typeof r === 'string' ? r : r.path))

let server
if (flag('--serve')) {
  server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' })
  await new Promise((r) => setTimeout(r, 4000))
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
const pages = {}
for (const route of routes) {
  try {
    await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle', timeout: 30000 })
    await page.waitForTimeout(400)
    const text = await page.evaluate(() => {
      const main = document.querySelector('main') || document.body
      return (main.innerText || '').replace(/\s+/g, ' ').trim()
    })
    pages[route] = createHash('sha256').update(text).digest('hex').slice(0, 16)
  } catch (e) {
    pages[route] = `ERROR:${String(e.message).slice(0, 60)}`
  }
}
await browser.close()
if (server) server.kill()

fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), base: BASE, pages }, null, 2))
const errors = Object.entries(pages).filter(([, v]) => String(v).startsWith('ERROR'))
console.log(`frozen-page-hash: ${Object.keys(pages).length} routes hashed → ${OUT}`)
if (errors.length) {
  console.error(`FAIL — ${errors.length} route(s) failed to render:`)
  errors.forEach(([r, v]) => console.error(`  ✗ ${r} — ${v}`))
  process.exit(1)
}
