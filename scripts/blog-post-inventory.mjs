#!/usr/bin/env node
/**
 * Read-only inventory of published posts on a WordPress install.
 *
 * Writes the ground truth the layout guard and the TOC work are built on:
 * how many posts actually exist, which hubs they sit in, and the real heading
 * sequence of each body — including level jumps, which is what decides whether
 * a nested table of contents can be built without inventing nodes.
 *
 * Strictly read-only: GET requests only. Nothing here writes to wp_posts,
 * touches Gutenberg content, changes a status or edits SEO.
 *
 * Pagination is explicit: `per_page` is capped at 100 by WordPress and the
 * default is 10, so a single request would silently under-report. This walks
 * X-WP-TotalPages.
 *
 * Usage: node scripts/blog-post-inventory.mjs [--base <url>] [--out <file>]
 */
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d }

const BASE = opt('--base', 'https://ashernguyenxuanthuy.com').replace(/\/$/, '')
const OUT = opt('--out', 'scripts/blog-post-inventory.json')
const API = `${BASE}/wp-json/wp/v2`

async function getJson(url) {
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`GET ${url} -> HTTP ${res.status}`)
  return { body: await res.json(), headers: res.headers }
}

/** Every published post, walking real pagination rather than trusting one page. */
async function fetchAllPosts() {
  const perPage = 100
  const first = await getJson(`${API}/posts?status=publish&per_page=${perPage}&page=1&_embed=wp:term&_fields=id,slug,link,title,content,featured_media,date,_embedded`)
  const total = Number(first.headers.get('X-WP-Total') || 0)
  const totalPages = Number(first.headers.get('X-WP-TotalPages') || 1)
  const all = [...first.body]
  for (let page = 2; page <= totalPages; page++) {
    const next = await getJson(`${API}/posts?status=publish&per_page=${perPage}&page=${page}&_embed=wp:term&_fields=id,slug,link,title,content,featured_media,date,_embedded`)
    all.push(...next.body)
  }
  return { posts: all, total, totalPages }
}

async function fetchHubs() {
  const { body } = await getJson(`${API}/gcalls_hub?per_page=100&_fields=id,name,slug,count`)
  return Array.isArray(body) ? body : []
}

/**
 * Heading sequence of a rendered body.
 *
 * Read from the RAW rendered HTML rather than a DOM, so the inventory does not
 * need a browser and reflects exactly what WordPress stores. `id` is captured
 * as authored — the theme adds ids at render time, so a post may legitimately
 * have none here.
 */
function headingsOf(html) {
  const out = []
  const re = /<h([2-4])\b([^>]*)>([\s\S]*?)<\/h\1>/gi
  let m
  while ((m = re.exec(html)) !== null) {
    const level = Number(m[1])
    const attrs = m[2] || ''
    const id = (attrs.match(/\bid=["']([^"']+)["']/i) || [])[1] || null
    const text = m[3].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
    if (text) out.push({ level, id, text })
  }
  return out
}

const hubs = await fetchHubs()
const { posts, total, totalPages } = await fetchAllPosts()

const rows = posts.map((p) => {
  const html = p.content?.rendered || ''
  const headings = headingsOf(html)
  const counts = { h2: 0, h3: 0, h4: 0 }
  for (const h of headings) counts['h' + h.level]++
  const terms = (p._embedded?.['wp:term'] || []).flat()
    .filter((t) => t && t.taxonomy === 'gcalls_hub')
    .map((t) => ({ id: t.id, name: t.name, slug: t.slug }))

  // A level jump is any step deeper than one (H2 -> H4), which a tree builder
  // must absorb without inventing an intermediate node.
  const jumps = []
  for (let i = 1; i < headings.length; i++) {
    if (headings[i].level - headings[i - 1].level > 1) {
      jumps.push(`${headings[i - 1].level}->${headings[i].level} @"${headings[i].text.slice(0, 40)}"`)
    }
  }
  const startsDeep = headings.length > 0 && headings[0].level > 2

  return {
    id: p.id, slug: p.slug, link: p.link,
    title: (p.title?.rendered || '').replace(/<[^>]+>/g, '').trim(),
    date: p.date,
    hubs: terms,
    h2: counts.h2, h3: counts.h3, h4: counts.h4,
    headingTotal: headings.length,
    sequence: headings.map((h) => `H${h.level}`).join(' '),
    authoredIds: headings.filter((h) => h.id).length,
    duplicateAuthoredIds: (() => {
      const seen = new Map()
      for (const h of headings) if (h.id) seen.set(h.id, (seen.get(h.id) || 0) + 1)
      return [...seen.entries()].filter(([, n]) => n > 1).map(([k]) => k)
    })(),
    hasFeaturedImage: Number(p.featured_media) > 0,
    // The theme builds a contents list only from three headings up.
    qualifiesForToc: headings.length >= 3,
    levelJumps: jumps,
    startsBelowH2: startsDeep,
  }
})

const summary = {
  generatedAt: new Date().toISOString(),
  base: BASE,
  POSTS_LIVE_TOTAL: total,
  postsFetched: rows.length,
  paginationPages: totalPages,
  HUBS_LIVE_TOTAL: hubs.filter((h) => h.count > 0).length,
  hubs: hubs.filter((h) => h.count > 0).map((h) => ({ id: h.id, slug: h.slug, count: h.count })),
  H2_TOTAL: rows.reduce((a, r) => a + r.h2, 0),
  H3_TOTAL: rows.reduce((a, r) => a + r.h3, 0),
  H4_TOTAL: rows.reduce((a, r) => a + r.h4, 0),
  POSTS_WITH_TOC: rows.filter((r) => r.qualifiesForToc).length,
  POSTS_WITHOUT_TOC: rows.filter((r) => !r.qualifiesForToc).length,
  postsWithFeaturedImage: rows.filter((r) => r.hasFeaturedImage).length,
  postsWithLevelJumps: rows.filter((r) => r.levelJumps.length).length,
  postsStartingBelowH2: rows.filter((r) => r.startsBelowH2).length,
  postsWithDuplicateAuthoredIds: rows.filter((r) => r.duplicateAuthoredIds.length).length,
  posts: rows,
}

fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, JSON.stringify(summary, null, 2))

console.log(`blog-post-inventory @ ${BASE}`)
console.log(`  POSTS_LIVE_TOTAL   ${summary.POSTS_LIVE_TOTAL} (fetched ${summary.postsFetched} over ${totalPages} page(s))`)
console.log(`  HUBS_LIVE_TOTAL    ${summary.HUBS_LIVE_TOTAL}`)
console.log(`  H2/H3/H4           ${summary.H2_TOTAL} / ${summary.H3_TOTAL} / ${summary.H4_TOTAL}`)
console.log(`  POSTS_WITH_TOC     ${summary.POSTS_WITH_TOC}`)
console.log(`  POSTS_WITHOUT_TOC  ${summary.POSTS_WITHOUT_TOC}`)
console.log(`  featured image     ${summary.postsWithFeaturedImage}/${summary.postsFetched}`)
console.log(`  level jumps        ${summary.postsWithLevelJumps} post(s)`)
console.log(`  start below H2     ${summary.postsStartingBelowH2} post(s)`)
console.log(`  duplicate ids      ${summary.postsWithDuplicateAuthoredIds} post(s)`)
if (summary.POSTS_LIVE_TOTAL !== summary.postsFetched) {
  console.error(`  MISMATCH: header says ${summary.POSTS_LIVE_TOTAL}, fetched ${summary.postsFetched}`)
  process.exit(1)
}
console.log(`  written            ${OUT}`)
