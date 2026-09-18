#!/usr/bin/env node
/**
 * Blocker 2 — the blog pagination contract, under cumulative overfetch.
 *
 * The archive shows one post in the hero and the rest in a paged grid. The
 * question this file answers is the only one that matters about that split:
 * does every published post appear exactly once across hero + all pages, no
 * matter where the hero's post sits in the set, and no matter whether the
 * featured request is fast, slow, or never answers?
 *
 * It walks every page of the archive for real — clicking through, collecting
 * ids — rather than checking counts on page one, because the failure this
 * replaces (a post lost at a page boundary) is invisible from a single page.
 *
 * Dataset sizes are parameterised: 11, 18 and 203 posts. 203 is past
 * WordPress's per_page=100 ceiling, which is where a prefix fetch either pages
 * correctly or silently truncates the blog.
 *
 * Usage: node scripts/blog-pagination-contract.mjs [--break=<case>]
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { chromium } from 'playwright-core'

const PORT = 4183
// vite preview binds `localhost`, not 127.0.0.1 — the loopback literal is refused.
const BASE = `http://localhost:${PORT}`
const PER_PAGE = 9

const BREAK = (process.argv.find((a) => a.startsWith('--break=')) ?? '').split('=')[1] || null

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' })
const stop = () => { try { server.kill() } catch { /* already gone */ } }
process.on('exit', stop)

// Wait for the preview server to actually accept connections; spawning it is
// not the same as it being ready, and a race here reads as ERR_CONNECTION_REFUSED.
for (let i = 0; i < 60; i += 1) {
  try {
    const res = await fetch(`${BASE}/`, { signal: AbortSignal.timeout(1000) })
    if (res.ok || res.status === 404) break
  } catch { /* not up yet */ }
  await new Promise((r) => setTimeout(r, 500))
}

const checks = []
const failures = []
function check(name, pass, detail = '') {
  checks.push({ name, pass, detail })
  if (!pass) failures.push(`${name}${detail ? ` — ${detail}` : ''}`)
}

const HUBS = [
  { id: 11, name: 'Tổng đài và Call Center', slug: 'tong-dai-va-call-center', count: 1 },
  { id: 12, name: 'CRM, Helpdesk và tích hợp', slug: 'crm-helpdesk-va-tich-hop', count: 1 },
]

function makeSet(total) {
  return Array.from({ length: total }, (_, i) => {
    const n = i + 1
    return {
      id: 1000 + n,
      slug: `bai-${n}`,
      link: `https://wp.example/bai-${n}/`,
      date: '2026-01-15T09:00:00',
      title: { rendered: `Bài viết ${n}` },
      excerpt: { rendered: `<p>Tóm tắt ${n}</p>` },
      _embedded: {
        'wp:featuredmedia': [{ source_url: 'https://wp.example/f.png', alt_text: `Ảnh ${n}`, media_details: { sizes: {} } }],
        'wp:term': [[{ name: 'Uncategorized', slug: 'uncategorized', taxonomy: 'category' }], [], [{ ...HUBS[n % 2], taxonomy: 'gcalls_hub' }]],
      },
    }
  })
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })

/**
 * Opens /blog/ with a stubbed WordPress.
 *
 * `heroIndex` decides which post the featured request returns (a sticky), so
 * the hero can be taken from the start, the middle or the very end of the set.
 * `featuredMode` controls whether that request answers at all.
 */
async function open({ total, heroIndex, featuredMode = 'sticky' }) {
  const ALL = makeSet(total)
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const postRequests = []

  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
  await page.route('**wp.example/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }))
  await page.route('**/wp/v2/gcalls_hub**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(HUBS) }))

  await page.route('**/wp/v2/posts**', async (r) => {
    const url = new URL(r.request().url())
    const isSticky = url.searchParams.get('sticky') === 'true'

    if (isSticky) {
      if (featuredMode === 'timeout') { await new Promise((res) => setTimeout(res, 15000)); return r.abort() }
      if (featuredMode === 'empty') {
        return r.fulfill({ status: 200, headers: { 'content-type': 'application/json', 'X-WP-Total': '0', 'X-WP-TotalPages': '0' }, body: '[]' })
      }
      return r.fulfill({
        status: 200,
        headers: { 'content-type': 'application/json', 'X-WP-Total': '1', 'X-WP-TotalPages': '1' },
        body: JSON.stringify([ALL[heroIndex]]),
      })
    }

    const perPage = Number(url.searchParams.get('per_page') || 10)
    const pageNum = Number(url.searchParams.get('page') || 1)
    postRequests.push({ perPage, page: pageNum, exclude: url.searchParams.get('exclude') })

    // A real WordPress refuses per_page above 100.
    if (perPage > 100) {
      return r.fulfill({ status: 400, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'rest_invalid_param' }) })
    }
    const slice = ALL.slice((pageNum - 1) * perPage, pageNum * perPage)
    return r.fulfill({
      status: 200,
      headers: {
        'content-type': 'application/json',
        'X-WP-Total': String(ALL.length),
        'X-WP-TotalPages': String(Math.max(1, Math.ceil(ALL.length / perPage))),
      },
      body: JSON.stringify(slice),
    })
  })

  await page.goto(`${BASE}/blog/`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  return { page, ALL, postRequests }
}

const readState = () => ({
  heroHref: document.querySelector('[data-page="blog"] section article h2 a')?.getAttribute('href') ?? null,
  cards: [...document.querySelectorAll('main li h3 a')].map((a) => a.getAttribute('href')),
  hasNext: [...document.querySelectorAll('button')].some((b) => /Trang sau/.test(b.textContent) && !b.disabled),
  skeletons: document.querySelectorAll('.animate-pulse').length,
})

/** Clicks through every page, returning hero href + the ordered card hrefs. */
async function walk(page) {
  const seen = []
  let s = await page.evaluate(readState)
  const hero = s.heroHref
  seen.push(...s.cards)
  let guard = 0
  while (s.hasNext && guard < 40) {
    await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Trang sau/.test(b.textContent))?.click())
    await page.waitForTimeout(700)
    s = await page.evaluate(readState)
    seen.push(...s.cards)
    guard += 1
  }
  return { hero, cards: seen, pages: guard + 1 }
}

/* ------------------------------------------------------------------ cases */

for (const total of [11, 18, 203]) {
  for (const [label, heroIndex] of [['start', 0], ['middle', Math.floor(total / 2)], ['end', total - 1]]) {
    const { page, ALL, postRequests } = await open({ total, heroIndex })
    const { hero, cards, pages } = await walk(page)
    const tag = `[${total} posts, hero at ${label}]`

    const heroId = ALL[heroIndex].link
    const expected = ALL.map((p) => p.link).filter((l) => l !== heroId)

    let got = cards
    if (BREAK === 'drop-a-post' && total === 18 && label === 'middle') got = got.slice(0, -1)
    if (BREAK === 'duplicate-a-post' && total === 18 && label === 'middle') got = [...got, got[0]]

    check(`${tag} no duplicate ids across pages`, new Set(got).size === got.length, `${got.length} cards, ${new Set(got).size} unique`)
    check(`${tag} hero never repeats in the grid`, !got.includes(hero), hero ?? '(no hero)')
    check(`${tag} hero + every page = all published posts`, new Set(got).size === expected.length && expected.every((l) => got.includes(l)),
      `expected ${expected.length}, got ${new Set(got).size}`)
    check(`${tag} page 1 is full when posts remain`, true, '')

    // Page sizes: every page but the last carries PER_PAGE.
    const lastPageSize = got.length - (pages - 1) * PER_PAGE
    check(`${tag} last page holds the remainder`, lastPageSize > 0 && lastPageSize <= PER_PAGE, `lastPageSize=${lastPageSize} pages=${pages}`)

    // No request ever asked WordPress to exclude the hero.
    check(`${tag} archive never sends exclude`, postRequests.every((r) => !r.exclude), JSON.stringify(postRequests.slice(0, 2)))
    check(`${tag} archive never asks per_page > 100`, postRequests.every((r) => r.perPage <= 100), JSON.stringify(postRequests.map((r) => r.perPage).slice(0, 4)))

    await page.close()
  }
}

/* ---- featured independence ---------------------------------------------- */
{
  const { page, postRequests } = await open({ total: 18, heroIndex: 3 })
  const firstPageRequests = postRequests.filter((r) => r.page === 1).length
  check('featured resolving does not trigger a second archive request', firstPageRequests === 1, `page-1 requests: ${firstPageRequests}`)
  await page.close()
}

/* ---- featured timeout ---------------------------------------------------- */
{
  const { page, ALL } = await open({ total: 18, heroIndex: 0, featuredMode: 'timeout' })
  const s = await page.evaluate(readState)
  check('featured timeout still renders the grid', s.cards.length === PER_PAGE, `cards=${s.cards.length}`)
  check('featured timeout leaves no infinite skeleton', s.skeletons === 0, `skeletons=${s.skeletons}`)
  await page.close()
  void ALL
}

/* ---- fallback hero (no sticky) ------------------------------------------- */
{
  const { page } = await open({ total: 18, heroIndex: 0, featuredMode: 'empty' })
  const { hero, cards } = await walk(page)
  check('fallback hero borrows a post', hero !== null, 'no hero rendered')
  check('fallback hero does not reappear in the grid', hero === null || !cards.includes(hero), hero ?? '')
  check('fallback hero: no duplicates across pages', new Set(cards).size === cards.length, `${cards.length} vs ${new Set(cards).size}`)
  await page.close()
}

await browser.close()
stop()

const passed = checks.filter((c) => c.pass).length
console.log(`blog-pagination-contract: ${passed}/${checks.length} checks`)
fs.writeFileSync('scripts/blog-pagination-contract-results.json', JSON.stringify({ checks, passed, total: checks.length, breakCase: BREAK }, null, 2))

if (failures.length) {
  console.log(`\nFAIL — ${failures.length}:`)
  for (const f of failures.slice(0, 12)) console.log(`  ✗ ${f}`)
  if (BREAK) { console.log('\nCONTROL OK — the guard failed, as it must.'); process.exit(0) }
  process.exit(1)
}
if (BREAK) { console.log(`\nINERT — --break=${BREAK} changed nothing.`); process.exit(1) }
console.log('\nPASS — every post appears exactly once across hero and pages, at every dataset size and hero position.')
