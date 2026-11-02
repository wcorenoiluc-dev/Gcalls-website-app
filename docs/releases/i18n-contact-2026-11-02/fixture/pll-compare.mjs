// Snapshot a fixture's URL/SEO/REST state: node pll-compare.mjs <base> <out.json>
import fs from 'node:fs'
const [base, out] = process.argv.slice(2)
const urls = ['/', '/blog/', '/gcalls-plus-webphone/', '/lien-he/', '/xay-dung-kich-ban-telesales/', '/english-lesson-for-sales/', '/tong-dai-ao-la-gi/',
  '/en/', '/th/', '/ja/', '/ko/', '/zh-hans/', '/en/gcalls-plus-webphone/', '/en/xay-dung-kich-ban-telesales/', '/vi/', '/vi/gcalls-plus-webphone/', '/?lang=en']
const pick = (h, re) => [...h.matchAll(re)].map((m) => m[1])
const state = { urls: {}, rest: {}, sitemap: {} }
for (const u of urls) {
  const r = await fetch(base + u, { redirect: 'manual', headers: { 'user-agent': 'pll-compare' } })
  const h = r.status === 200 ? await r.text() : ''
  state.urls[u] = { status: r.status, location: r.headers.get('location')?.replace(base, ''), canonical: pick(h, /<link rel="canonical" href="([^"]+)"/g)[0]?.replace(base, ''),
    hreflang: pick(h, /hreflang="([^"]+)"/g), htmlLang: pick(h, /<html[^>]*\slang="([^"]+)"/g)[0], ogLocale: pick(h, /og:locale" content="([^"]+)"/g)[0],
    robots: pick(h, /<meta name="robots" content="([^"]+)"/g)[0], shell: /id="root"/.test(h) }
}
for (const p of ['/wp-json/wp/v2/posts?per_page=100&_fields=slug,link', '/wp-json/wp/v2/pages?per_page=100&_fields=slug', '/wp-json/wp/v2/posts?lang=en&_fields=slug']) {
  const r = await fetch(base + p); const j = r.ok ? await r.json() : null
  state.rest[p] = { status: r.status, total: r.headers.get('x-wp-total'), items: Array.isArray(j) ? j.map((x) => (x.link ? x.link.replace(base, '') : x.slug)).sort() : j }
}
for (const p of ['/sitemap_index.xml', '/post-sitemap.xml', '/page-sitemap.xml', '/category-sitemap.xml', '/wp-sitemap.xml', '/robots.txt']) {
  const r = await fetch(base + p, { redirect: 'manual' }); const h = r.ok ? await r.text() : ''
  state.sitemap[p] = { status: r.status, locs: (p.endsWith(".txt") ? h.split("\n").filter(Boolean) : pick(h, /<loc>([^<]+)<\/loc>/g)).map((l) => l.replace(base, '')).sort() }
}
fs.writeFileSync(out, JSON.stringify(state, null, 1)); console.log('saved', out)
