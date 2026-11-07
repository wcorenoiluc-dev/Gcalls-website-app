#!/usr/bin/env node
/**
 * Server-side sweep of every public URL a release can affect (React Shell 0.4.7).
 *
 * URLs: all sitemap URLs + every KEEP_200 row of docs/releases/url-map-2026-10-30.tsv
 * (the legacy blog posts among them). Per URL, from the raw HTML (no JS):
 *   - HTTP 200 (redirects not followed: a KEEP_200 URL must answer itself)
 *   - exactly one [data-gcalls-contact] widget, tel:+842873025469 and
 *     https://m.me/gcallsvietnam present
 *   - a language switcher (theme host on theme pages; boot header on Shell routes)
 *   - no hreflang, no PHP fatal / critical-error text
 *   - none of: cdn.cdn.gcalls.co, cdn.gcalls.co, bit.ly, old hotline 0898 587 099
 *
 *   node scripts/live-public-ui-sweep.mjs --base=https://gcalls.co [--json=out.json]
 */
import { readFileSync, writeFileSync } from 'node:fs'

const argv = process.argv.slice(2)
const arg = (n) => { const h = argv.find((x) => x.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : null }
const BASE = (arg('base') || 'https://gcalls.co').replace(/\/$/, '')
const JSON_OUT = arg('json')
const UA = 'gcalls-release-check/0.4.7'

const get = async (url, redirect = 'manual') => {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { redirect, headers: { 'user-agent': UA } })
      return { status: r.status, body: r.status === 200 ? await r.text() : '' }
    } catch (e) {
      if (i === 2) return { status: 0, body: '', error: String(e) }
      await new Promise((r) => setTimeout(r, 1000))
    }
  }
}

const locs = async (url) => [...(await get(url, 'follow')).body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
const sitemapUrls = []
for (const child of await locs(`${BASE}/sitemap_index.xml`)) sitemapUrls.push(...(await locs(child)))
const tsv = readFileSync(new URL('../docs/releases/url-map-2026-10-30.tsv', import.meta.url), 'utf8').trim().split('\n').slice(1).map((l) => l.split('\t'))
const keep = tsv.filter((r) => r[2] === 'KEEP_200').map((r) => BASE + r[0])
const all = [...new Set([...sitemapUrls, ...keep])]

const FORBIDDEN = [/cdn\.cdn\.gcalls\.co/i, /\/\/cdn\.gcalls\.co/i, /bit\.ly\//i, /0898[\s.]?587[\s.]?099/]
const rows = []
let i = 0
async function worker() {
  while (i < all.length) {
    const url = all[i++]
    const { status, body, error } = await get(url)
    const theme = !/class="gcalls-react-shell"/.test(body)
    const problems = []
    if (status !== 200) problems.push(`status ${status}${error ? ' ' + error : ''}`)
    else {
      const widgets = (body.match(/data-gcalls-contact(?=[\s>])/g) || []).length
      if (widgets !== 1) problems.push(`contact widgets ${widgets}`)
      if (!body.includes('href="tel:+842873025469"')) problems.push('no tel link')
      if (!body.includes('href="https://m.me/gcallsvietnam"')) problems.push('no messenger link')
      if (!/data-gcalls-lang-host="(theme|boot)"/.test(body)) problems.push('no switcher markup')
      if (/hreflang=/i.test(body)) problems.push('hreflang present')
      if (/Fatal error|There has been a critical error|Đã có lỗi nghiêm trọng/i.test(body)) problems.push('php fatal text')
      for (const re of FORBIDDEN) if (re.test(body)) problems.push(`forbidden ${re}`)
    }
    rows.push({ url, status, kind: theme ? 'theme' : 'shell', keep200: keep.includes(url), sitemap: sitemapUrls.includes(url), pass: !problems.length, problems })
  }
}
await Promise.all(Array.from({ length: 6 }, worker))

const fails = rows.filter((r) => !r.pass)
const count = (f) => `${rows.filter((r) => f(r) && r.pass).length}/${rows.filter(f).length}`
console.log(`live-public-ui-sweep ${BASE}: total ${count(() => true)} | sitemap ${count((r) => r.sitemap)} | KEEP_200 ${count((r) => r.keep200)} | theme-rendered ${count((r) => r.kind === 'theme')} | shell ${count((r) => r.kind === 'shell')}`)
for (const f of fails.slice(0, 30)) console.log(`FAIL ${f.url}: ${f.problems.join(', ')}`)
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(rows, null, 2))
process.exit(fails.length ? 1 : 0)
