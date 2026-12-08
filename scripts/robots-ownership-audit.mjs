#!/usr/bin/env node
/**
 * Robots ownership gate — the RENDERED robots meta must equal the server's.
 *
 * Incident 2026-12-08: gcalls.co served `index, follow` (Rank Math) in its
 * HTML, but Seo.tsx rewrote it to `noindex, nofollow` after hydration because
 * the Shell was built without VITE_ALLOW_INDEXING. Googlebot renders JS, so
 * GSC reported every page "Excluded by 'noindex'". curl never saw it.
 *
 * Method: load the real production HTML of each route in headless Chrome,
 * serve the Shell bundle that HTML references from a LOCAL dist (or from
 * --bundle), let React settle, then compare every `meta[name=robots]` with
 * what the server sent. Analytics endpoints are aborted so no hits are sent.
 *
 *   node scripts/robots-ownership-audit.mjs                  # local dist (must PASS)
 *   node scripts/robots-ownership-audit.mjs --bundle=<file>  # e.g. live 0.4.13 (must FAIL)
 *
 * Judge by the exit code.
 */
import { chromium } from 'playwright-core'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

const ORIGIN = 'https://gcalls.co'
const ROUTES = (process.env.ROBOTS_ROUTES || '/,/lien-he/,/tich-hop/,/tich-hop/hubspot/,/tong-dai-tich-hop-crm/,/gcalls-plus-webphone/,/bang-gia/')
  .split(',')
const argBundle = process.argv.find((a) => a.startsWith('--bundle='))?.slice(9)
const distAssets = path.resolve('wordpress/wp-content/plugins/gcalls-react-shell/dist/assets')
const bundlePath = argBundle
  ? path.resolve(argBundle)
  : path.join(distAssets, readdirSync(distAssets).find((f) => /^main-.*\.js$/.test(f)))
const bundle = readFileSync(bundlePath)
const BLOCK = /googletagmanager|google-analytics|analytics\.google|doubleclick|facebook\.net|hotjar|clarity\.ms|\/_osh/

const browser = await chromium.launch({ channel: 'chrome', headless: true })
let failures = 0
for (const route of ROUTES) {
  const page = await browser.newPage()
  let serverRobots = null
  await page.route('**/*', async (r) => {
    const url = r.request().url()
    if (BLOCK.test(url)) return r.abort()
    if (/gcalls-react-shell\/dist\/assets\/main-[^/]+\.js/.test(url)) {
      return r.fulfill({ status: 200, contentType: 'application/javascript', body: bundle })
    }
    if (url === ORIGIN + route) {
      const res = await r.fetch()
      const html = await res.text()
      serverRobots = html.match(/<meta name="robots" content="([^"]*)"/)?.[1] ?? null
      return r.fulfill({ response: res, body: html })
    }
    return r.continue()
  })
  await page.goto(ORIGIN + route, { waitUntil: 'networkidle', timeout: 60000 })
  await page.waitForTimeout(1500)
  const rendered = await page.$$eval('meta[name="robots"]', (els) => els.map((e) => e.content))
  const mounted = await page.evaluate(() => !!window.__GCALLS_SHELL_CONFIG__)
  const ok = serverRobots !== null && rendered.length === 1 && rendered[0] === serverRobots && !/noindex/.test(rendered[0])
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${route} shell=${mounted} server="${serverRobots}" rendered=${JSON.stringify(rendered)}`)
  await page.close()
}
await browser.close()
console.log(`${ROUTES.length - failures}/${ROUTES.length} routes keep the server robots (bundle ${path.basename(bundlePath)})`)
process.exit(failures ? 1 : 0)
