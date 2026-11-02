#!/usr/bin/env node
/**
 * Vietnamese SEO invariants on a live base — run before and after any
 * multilingual change and diff the two JSON files.
 *
 *   node scripts/vi-seo-baseline.mjs --base https://gcalls.co --out before.json
 *   node scripts/vi-seo-baseline.mjs --base https://gcalls.co --out after.json --diff before.json
 *
 * Captures, per sitemap URL: status, canonical, hreflang, robots, og:locale,
 * <html lang>; the 43×301 / 20×410 rows of docs/releases/url-map-2026-10-30.tsv;
 * sitemap index + children; robots.txt; and the hidden-language prefixes.
 * Exit 1 on --diff when anything Vietnamese changed.
 */
import fs from 'node:fs'
const opt = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d }
const BASE = opt('--base', 'https://gcalls.co').replace(/\/$/, '')
const OUT = opt('--out', 'vi-seo-baseline.json')
const DIFF = opt('--diff', null)
const UA = { 'user-agent': 'gcalls-vi-seo-baseline/1.0' }
const pick = (h, re) => [...h.matchAll(re)].map((m) => m[1])
const rel = (u) => (u || '').replace(BASE, '')

async function get(path, redirect = 'manual') {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(BASE + path, { redirect, headers: UA })
      if (r.status === 429) { await new Promise((s) => setTimeout(s, 1500 * (i + 1))); continue }
      return { status: r.status, location: rel(r.headers.get('location')), xrobots: r.headers.get('x-robots-tag'), body: r.status === 200 ? await r.text() : '' }
    } catch { await new Promise((s) => setTimeout(s, 1000)) }
  }
  return { status: 0, location: '', body: '' }
}
const pool = async (items, n, fn) => { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]) } })); return out }

const state = { base: BASE, at: new Date().toISOString(), sitemaps: {}, urls: {}, redirects: {}, gone: {}, hidden: {}, robotsTxt: '' }
const idx = await get('/sitemap_index.xml')
const children = pick(idx.body, /<loc>([^<]+)<\/loc>/g).map(rel)
state.sitemaps['/sitemap_index.xml'] = children
const locs = new Set()
for (const c of children) { const r = await get(c); const l = pick(r.body, /<loc>([^<]+)<\/loc>/g).map(rel); state.sitemaps[c] = l; l.forEach((x) => locs.add(x)) }
const page = (h) => ({
  canonical: rel(pick(h, /<link rel="canonical" href="([^"]+)"/g)[0]),
  hreflang: pick(h, /hreflang="([^"]+)"/g),
  robots: pick(h, /<meta name="robots" content="([^"]+)"/g)[0] || null,
  ogLocale: pick(h, /property="og:locale" content="([^"]+)"/g)[0] || null,
  htmlLang: pick(h, /<html[^>]*\slang="([^"]+)"/g)[0] || null,
  ogAlternate: pick(h, /property="og:locale:alternate" content="([^"]+)"/g),
  inLanguage: [...new Set(pick(h, /"inLanguage":"([^"]+)"/g))],
})
await pool([...locs].sort(), 6, async (u) => { const r = await get(u); state.urls[u] = { status: r.status, location: r.location || null, ...page(r.body) } })

const map = fs.readFileSync(new URL('../docs/releases/url-map-2026-10-30.tsv', import.meta.url), 'utf8').split('\n').slice(1).filter(Boolean).map((l) => l.split('\t'))
await pool(map.filter((r) => r[2] === 'REDIRECT_301'), 6, async ([p, , , dest]) => { const r = await get(p); state.redirects[p] = { status: r.status, location: r.location, expected: dest } })
await pool(map.filter((r) => r[2] === 'KEEP_410'), 6, async ([p]) => { const r = await get(p); state.gone[p] = r.status })
for (const p of ['/en/', '/th/', '/ja/', '/ko/', '/zh-hans/', '/vi/', '/en/gcalls-plus-webphone/']) { const r = await get(p); state.hidden[p] = { status: r.status, location: r.location || null } }
state.robotsTxt = (await get('/robots.txt')).body

const n200 = Object.values(state.urls).filter((v) => v.status === 200).length
const r301 = Object.values(state.redirects).filter((v) => v.status === 301 && v.location === v.expected).length
const g410 = Object.values(state.gone).filter((v) => v === 410).length
const withHreflang = Object.values(state.urls).filter((v) => v.hreflang.length).length
const canonSelf = Object.entries(state.urls).filter(([u, v]) => v.canonical === u).length
const withOgAlternate = Object.values(state.urls).filter((v) => v.ogAlternate.length).length
const nonViLanguage = Object.values(state.urls).filter((v) => v.inLanguage.some((l) => l !== 'vi')).length
state.summary = { sitemapUrls: locs.size, ok200: n200, canonicalSelf: canonSelf, withHreflang, withOgAlternate, nonViLanguage, redirects301ok: `${r301}/${Object.keys(state.redirects).length}`, gone410: `${g410}/${Object.keys(state.gone).length}`, hidden: Object.fromEntries(Object.entries(state.hidden).map(([k, v]) => [k, v.status])) }
fs.writeFileSync(OUT, JSON.stringify(state, null, 1))
console.log(JSON.stringify(state.summary))

if (DIFF) {
  const a = JSON.parse(fs.readFileSync(DIFF, 'utf8'))
  const diffs = []
  for (const k of ['sitemaps', 'urls', 'redirects', 'gone']) {
    const keys = new Set([...Object.keys(a[k]), ...Object.keys(state[k])])
    // Compare only the fields the older snapshot recorded, so a baseline taken
    // before a field existed stays usable; new invariants are checked below.
    const view = (o, ref) => (o && ref && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.keys(ref).map((f) => [f, o[f]])) : o)
    for (const key of keys) if (JSON.stringify(a[k][key]) !== JSON.stringify(view(state[k][key], a[k][key]))) diffs.push(`${k} ${key}: ${JSON.stringify(a[k][key])} -> ${JSON.stringify(state[k][key])}`)
  }
  if (a.robotsTxt !== state.robotsTxt) diffs.push('robots.txt changed')
  if (withHreflang) diffs.push(`${withHreflang} URLs carry hreflang while no translation is public`)
  if (withOgAlternate) diffs.push(`${withOgAlternate} URLs advertise og:locale:alternate (hidden languages)`)
  if (nonViLanguage) diffs.push(`${nonViLanguage} URLs declare a non-vi schema inLanguage`)
  for (const [p, v] of Object.entries(state.hidden)) if (v.status !== 404 && v.status !== (a.hidden[p] || {}).status) diffs.push(`hidden ${p}: ${JSON.stringify(a.hidden[p])} -> ${JSON.stringify(v)}`)
  console.log(`DIFFS ${diffs.length}`); diffs.slice(0, 40).forEach((d) => console.log('  ' + d.slice(0, 300)))
  process.exit(diffs.length ? 1 : 0)
}
