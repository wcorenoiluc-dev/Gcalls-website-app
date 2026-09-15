#!/usr/bin/env node
/**
 * /blog/ archive acceptance guard (Checkpoint E4).
 *
 * The archive reads PUBLISHED WordPress posts at runtime. This asserts the
 * contract deterministically by stubbing the REST layer, so it does not depend
 * on what happens to be published today, and then — with --live — repeats the
 * shape checks against the real install.
 *
 * The load-bearing rule: AN ERROR IS NOT AN EMPTY ARCHIVE. A failed request
 * must say the list could not be loaded and offer a retry; "no articles" may
 * only ever appear when the API genuinely returned zero posts. Conflating the
 * two tells a reader the blog is empty when it is not.
 *
 * Also asserts: 9 posts per page, real pagination driven by X-WP-Total,
 * featured images with a branded fallback (never "No Image Found"), clean
 * excerpts, real permalinks taken from WordPress, hub filtering via
 * `gcalls_hub` (NOT `category`), a loading state, and that the production
 * bundle contains no hardcoded WordPress origin.
 *
 * Usage:
 *   node scripts/blog-archive-audit.mjs --serve
 *   node scripts/blog-archive-audit.mjs --serve --live https://ashernguyenxuanthuy.com
 */
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const flag = (n) => args.includes(n)
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d }

const PORT = 4193
const SERVE = flag('--serve')
const BASE = opt('--base', `http://localhost:${PORT}`).replace(/\/$/, '')
const LIVE = opt('--live', null)
const OUT = opt('--out', 'scripts/blog-archive-results.json')

let server
if (SERVE) {
  server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' })
  await new Promise((r) => setTimeout(r, 4000))
}

const checks = []
const failures = []
function check(name, pass, detail) {
  checks.push({ name, pass, detail })
  if (!pass) failures.push({ name, detail })
}

/* ---- deterministic fixture ------------------------------------------- */

const HUB_DEFS = [
  { id: 11, name: 'Tổng đài và Call Center', slug: 'tong-dai-va-call-center' },
  { id: 12, name: 'CRM, Helpdesk và tích hợp', slug: 'crm-helpdesk-va-tich-hop' },
]
const TOTAL = 12
function makePost(i) {
  const withImage = i % 3 !== 0 // every third post has NO featured image
  return {
    id: 100 + i,
    slug: `bai-viet-${i}`,
    link: `https://wp.example/bai-viet-${i}/`,
    date: `2026-0${(i % 9) + 1}-15T09:00:00`,
    title: { rendered: `Tiêu đề bài viết số ${i} &#8211; vận hành tổng đài` },
    excerpt: { rendered: `<p>Tóm tắt bài ${i} với <strong>thẻ HTML</strong> cần được làm sạch.</p>\n` },
    _embedded: {
      ...(withImage
        ? {
            'wp:featuredmedia': [{
              source_url: 'https://wp.example/full.png',
              alt_text: `Ảnh minh hoạ bài ${i}`,
              media_details: { sizes: { medium_large: { source_url: 'https://wp.example/ml.png', width: 768, height: 432 } } },
            }],
          }
        : {}),
      'wp:term': [
        [{ name: 'Uncategorized', slug: 'uncategorized', taxonomy: 'category' }],
        [],
        [{ name: HUB_DEFS[i % 2].name, slug: HUB_DEFS[i % 2].slug, taxonomy: 'gcalls_hub' }],
      ],
    },
  }
}
const ALL = Array.from({ length: TOTAL }, (_, i) => makePost(i + 1))
/** Counts derived from the generated posts — a fixture must not contradict itself. */
const HUBS = HUB_DEFS.map((h) => ({
  ...h,
  count: ALL.filter((p) => p._embedded['wp:term'][2][0].slug === h.slug).length,
}))
const CRM_COUNT = HUBS.find((h) => h.slug === 'crm-helpdesk-va-tich-hop').count
const HUB_BY_SLUG = Object.fromEntries(HUB_DEFS.map((h) => [h.slug, h.id]))

function postsResponse(url) {
  const u = new URL(url)
  const perPage = Number(u.searchParams.get('per_page') || 10)
  const page = Number(u.searchParams.get('page') || 1)
  const hub = u.searchParams.get('gcalls_hub')
  // WordPress rejects a slug here with a 400; the stub must do the same or the
  // guard would pass against an API contract that does not exist.
  if (hub !== null && !/^\d+$/.test(hub)) {
    return { status: 400, headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'rest_invalid_param', message: 'gcalls_hub must be a term ID' }) }
  }
  const pool = hub ? ALL.filter((p) => String(HUB_BY_SLUG[p._embedded['wp:term'][2][0].slug]) === hub) : ALL
  const slice = pool.slice((page - 1) * perPage, page * perPage)
  return {
    status: 200,
    headers: {
      'content-type': 'application/json',
      'X-WP-Total': String(pool.length),
      'X-WP-TotalPages': String(Math.max(1, Math.ceil(pool.length / perPage))),
    },
    body: JSON.stringify(slice),
  }
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })

async function openStubbed(mode = 'ok') {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  // A real image byte so <img> never reports naturalWidth 0.
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
  await page.route('**wp.example/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }))
  await page.route('**/wp/v2/gcalls_hub**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(HUBS) }))
  await page.route('**/wp/v2/posts**', (r) => {
    if (mode === 'error') return r.abort()
    if (mode === 'empty') {
      return r.fulfill({ status: 200, headers: { 'content-type': 'application/json', 'X-WP-Total': '0', 'X-WP-TotalPages': '0' }, body: '[]' })
    }
    return r.fulfill(postsResponse(r.request().url()))
  })
  return page
}

/* ---- ready state ------------------------------------------------------ */
{
  const page = await openStubbed('ok')
  await page.goto(`${BASE}/blog/`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  const s = await page.evaluate(() => {
    const main = document.querySelector('main') || document.body
    const cards = [...main.querySelectorAll('li h3 a')]
    const imgs = [...main.querySelectorAll('li img')]
    return {
      h1: main.querySelectorAll('h1').length,
      cards: cards.length,
      titlesDecoded: cards.every((a) => !/&#\d+;|&amp;/.test(a.textContent)),
      permalinks: cards.slice(0, 3).map((a) => a.getAttribute('href')),
      images: imgs.length,
      broken: imgs.filter((i) => i.complete && i.naturalWidth === 0).length,
      lazy: imgs.every((i) => i.getAttribute('loading') === 'lazy'),
      fallbacks: main.querySelectorAll('li [aria-hidden="true"] svg').length,
      excerptsClean: [...main.querySelectorAll('li p')].every((p) => !/</.test(p.textContent)),
      noImagePlaceholder: /No Image|no image found/i.test(main.innerText),
      dates: [...main.querySelectorAll('li time')].length,
      hubChips: [...main.querySelectorAll('li span')].filter((s) => /Tổng đài và Call Center|CRM, Helpdesk/.test(s.textContent)).length,
      filters: [...main.querySelectorAll('[aria-label="Lọc theo chủ đề"] button')].map((b) => b.textContent.trim()),
      pagination: /Trang 1\/2/.test(main.innerText),
      forbidden: /Chưa có bài viết|Đang thu thập|Trang này mô tả phạm vi/.test(main.innerText),
    }
  })
  check('exactly one H1', s.h1 === 1, `got ${s.h1}`)
  check('9 posts per page', s.cards === 9, `got ${s.cards}`)
  check('titles are decoded, not raw entities', s.titlesDecoded, JSON.stringify(s.permalinks))
  check('permalinks come from WordPress', s.permalinks.every((h) => /^https:\/\/wp\.example\//.test(h)), JSON.stringify(s.permalinks))
  check('featured images render, none broken', s.images === 6 && s.broken === 0, `images ${s.images}, broken ${s.broken}`)
  check('images are lazy-loaded', s.lazy, 'an image is missing loading=lazy')
  check('branded fallback for posts with no image', s.fallbacks === 3, `fallbacks ${s.fallbacks}`)
  check('no "No Image Found" placeholder', !s.noImagePlaceholder, 'placeholder text present')
  check('excerpts are plain text', s.excerptsClean, 'HTML leaked into an excerpt')
  check('every card shows a date', s.dates === 9, `dates ${s.dates}`)
  check('cards show their gcalls_hub', s.hubChips === 9, `hub chips ${s.hubChips}`)
  check('hub filter is built from gcalls_hub', s.filters.length === HUBS.length + 1, JSON.stringify(s.filters))
  check('pagination reflects X-WP-Total', s.pagination, 'expected "Trang 1/2"')
  check('no forbidden placeholder copy', !s.forbidden, 'placeholder copy present')

  /* page 2 */
  await page.evaluate(() => {
    ;[...document.querySelectorAll('button')].find((b) => /Trang sau/.test(b.textContent)).click()
  })
  await page.waitForTimeout(900)
  const p2 = await page.evaluate(() => ({
    cards: document.querySelectorAll('main li h3 a').length,
    onPage2: /Trang 2\/2/.test(document.body.innerText),
  }))
  check('page 2 returns the remainder', p2.cards === 3 && p2.onPage2, JSON.stringify(p2))

  /* hub filter */
  await page.evaluate(() => {
    ;[...document.querySelectorAll('[aria-label="Lọc theo chủ đề"] button')]
      .find((b) => /CRM, Helpdesk/.test(b.textContent)).click()
  })
  // Wait for the skeleton to clear, otherwise placeholder <li>s are counted.
  await page.waitForFunction(() => !document.querySelector('main li[class*="animate-pulse"]'), { timeout: 5000 })
  await page.waitForTimeout(400)
  const filtered = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('main li')].filter((li) => li.querySelector('h3 a'))
    return {
      cards: cards.length,
      allSameHub: cards.every((li) => /CRM, Helpdesk/i.test(li.innerText)),
    }
  })
  check('hub filter narrows the list to that hub only',
    filtered.cards === CRM_COUNT && filtered.allSameHub,
    `${JSON.stringify(filtered)} expected ${CRM_COUNT}`)
  await page.close()
}

/* ---- error state ------------------------------------------------------ */
{
  const page = await openStubbed('error')
  await page.goto(`${BASE}/blog/`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  const s = await page.evaluate(() => {
    const t = document.body.innerText
    return {
      showsError: /Không tải được danh sách bài viết/.test(t),
      saysNotEmpty: /không phải blog trống/.test(t),
      claimsEmpty: /Không có bài viết nào được trả về/.test(t),
      retry: Boolean([...document.querySelectorAll('button')].find((b) => /Thử lại/.test(b.textContent))),
    }
  })
  check('error state is shown on a failed request', s.showsError, JSON.stringify(s))
  check('error state explicitly says the blog is NOT empty', s.saysNotEmpty, JSON.stringify(s))
  check('error state never claims the archive is empty', !s.claimsEmpty, JSON.stringify(s))
  check('error state offers a retry', s.retry, JSON.stringify(s))
  await page.close()
}

/* ---- empty state ------------------------------------------------------ */
{
  const page = await openStubbed('empty')
  await page.goto(`${BASE}/blog/`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  const s = await page.evaluate(() => {
    const t = document.body.innerText
    return { showsEmpty: /Không có bài viết nào được trả về/.test(t), showsError: /Không tải được/.test(t) }
  })
  check('empty state only when the API really returns 0', s.showsEmpty && !s.showsError, JSON.stringify(s))
  await page.close()
}

/* ---- bundle hygiene --------------------------------------------------- */
{
  const dist = 'dist/assets'
  let hardcoded = 0
  if (fs.existsSync(dist)) {
    for (const f of fs.readdirSync(dist).filter((f) => f.endsWith('.js'))) {
      if (/ashernguyenxuanthuy\.com|https?:\/\/[^"']*\/wp-json/.test(fs.readFileSync(path.join(dist, f), 'utf8'))) hardcoded++
    }
  }
  check('production bundle has no hardcoded WordPress origin', hardcoded === 0, `${hardcoded} file(s)`)
}

/* ---- optional: real install ------------------------------------------ */
let liveReport = null
if (LIVE) {
  const res = await fetch(`${LIVE.replace(/\/$/, '')}/wp-json/wp/v2/posts?per_page=1&_fields=id`)
  const total = Number(res.headers.get('X-WP-Total') || 0)
  const hubs = await fetch(`${LIVE.replace(/\/$/, '')}/wp-json/wp/v2/gcalls_hub?per_page=100&_fields=name,slug,count`).then((r) => r.json())
  liveReport = { total, hubs: hubs.filter((h) => h.count > 0).length }
  check('live install exposes published posts', total > 0, `X-WP-Total ${total}`)
  check('live install exposes gcalls_hub terms', liveReport.hubs > 0, `${liveReport.hubs} terms`)
}

await browser.close()
if (server) server.kill()

const summary = { generatedAt: new Date().toISOString(), checks: checks.length, passed: checks.length - failures.length, failed: failures.length, live: liveReport, failures }
fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, JSON.stringify(summary, null, 2))

console.log(`blog-archive-audit: ${summary.passed}/${summary.checks} checks passed`)
if (liveReport) console.log(`  live: ${liveReport.total} published posts, ${liveReport.hubs} hub terms`)
if (failures.length) {
  console.error(`\nFAIL — ${failures.length}:`)
  failures.forEach((f) => console.error(`  ✗ ${f.name} — ${f.detail}`))
  process.exit(1)
}
console.log('PASS — archive reads WordPress, paginates for real, and never shows an error as an empty blog.')
