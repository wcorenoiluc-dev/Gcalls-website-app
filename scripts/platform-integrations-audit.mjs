#!/usr/bin/env node
/**
 * Restored platform integration pages (Shell 0.4.15) — static contract.
 *
 *  1. The PHP legacy 301 map equals legacyPath → route in the TS data.
 *  2. Every platform route is in ROUTES, routes.json and the router.
 *  3. Claim register: no "popup", no percentage, no "đối tác chính thức",
 *     no customer-count marketing in the platform copy.
 *
 * Judge by the exit code.
 */
import { readFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')
const data = read('src/data/platformIntegrations.ts')
const sitemap = read('src/config/sitemap.ts')
const router = read('src/app/router.tsx')
const routesJson = JSON.parse(read('wordpress/wp-content/plugins/gcalls-react-shell/routes.json'))
const php = read('wordpress/wp-content/plugins/gcalls-react-shell/includes/class-react-shell-legacy-redirects.php')

const fails = []
const routes = Object.fromEntries([...sitemap.matchAll(/^\s*([a-zA-Z][a-zA-Z0-9]*):\s*'(\/[^']*)'/gm)].map((m) => [m[1], m[2]]))
const entries = [...data.matchAll(/key: '([a-zA-Z0-9]+)', slug: '[^']+', name: '([^']+)'[\s\S]*?legacyPath: '([^']+)'/g)].map((m) => ({ key: m[1], name: m[2], legacy: m[3] }))
if (entries.length !== 15) fails.push(`expected 15 platforms in data, found ${entries.length}`)
const phpMap = Object.fromEntries([...php.matchAll(/'(\/gcalls-tich-hop-[^']+)'\s*=>\s*'([^']+)'/g)].map((m) => [m[1], m[2]]))
if (Object.keys(phpMap).length !== entries.length) fails.push(`PHP map has ${Object.keys(phpMap).length} rules, data has ${entries.length}`)
for (const e of entries) {
  const route = routes[e.key]
  if (!route) { fails.push(`${e.key}: not in ROUTES`); continue }
  if (phpMap[e.legacy] !== route) fails.push(`${e.legacy}: PHP 301 → ${phpMap[e.legacy]} but route is ${route}`)
  if (!routesJson.some((r) => r.path === route)) fails.push(`${route}: missing from routes.json`)
  if (!router.includes(`path: ROUTES.${e.key},`)) fails.push(`${e.key}: missing from router`)
}
const banned = [/popup/i, /\d+\s?%/, /đối tác chính thức/i, /(?<!hay )chứng nhận/i, /150\.000|1\.200/, /nổi tiếng nhất|dẫn đầu/i, /tiết kiệm \d+/i]
const copy = data.replace(/\/\*\*[\s\S]*?\*\//g, '')
for (const re of banned) if (re.test(copy)) fails.push(`claim guard: ${re} found in platform copy`)
for (const f of fails) console.log('FAIL', f)
console.log(fails.length ? `${fails.length} failure(s)` : `PASS — ${entries.length} platforms: 301 map, routes, router and claim guard agree`)
process.exit(fails.length ? 1 : 0)
