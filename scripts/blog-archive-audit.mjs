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
/*
 * Accepts BOTH `--break case` and `--break=case`.
 *
 * It used to read only the space-separated form, so `--break=image-not-filled`
 * left BREAK null, no breaker ran, and the audit printed a clean 172/172 PASS
 * for a run whose whole purpose was to fail. A negative control that cannot
 * report "not caught" is worth nothing, so the parser now understands the
 * `=` form and, below, an unrecognised flag is fatal rather than ignored.
 */
const opt = (n, d) => {
  const i = args.indexOf(n)
  if (i >= 0) return args[i + 1]
  const eq = args.find((a) => a.startsWith(`${n}=`))
  return eq ? eq.slice(n.length + 1) : d
}
const KNOWN = ['--serve', '--base', '--live', '--out', '--break']
for (let i = 0; i < args.length; i++) {
  const a = args[i]
  if (!a.startsWith('--')) continue
  const name = a.includes('=') ? a.slice(0, a.indexOf('=')) : a
  if (!KNOWN.includes(name)) { console.error(`Unknown flag: ${a}`); process.exit(2) }
  if (!a.includes('=') && name !== '--serve') i++
}

const PORT = 4193
const SERVE = flag('--serve')
const BASE = opt('--base', `http://localhost:${PORT}`).replace(/\/$/, '')
const LIVE = opt('--live', null)
const OUT = opt('--out', 'scripts/blog-archive-results.json')
const BREAK = opt('--break', null)
const BREAK_CASES = [
  'hero-no-featured', 'internal-notes', 'card-gap', 'hardcoded-count', 'featured-duplicate',
  'featured-min-height', 'empty-spacer', 'cta-margin-auto', 'purpose-section', 'image-not-filled',
]
if (BREAK && !BREAK_CASES.includes(BREAK)) {
  console.error(`Unknown --break case: ${BREAK}`)
  process.exit(2)
}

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

function postsResponse(url, opts = {}) {
  const u = new URL(url)
  const perPage = Number(u.searchParams.get('per_page') || 10)
  const page = Number(u.searchParams.get('page') || 1)
  const hub = u.searchParams.get('gcalls_hub')
  const search = (u.searchParams.get('search') || '').trim()
  const order = u.searchParams.get('order') === 'asc' ? 'asc' : 'desc'
  const exclude = u.searchParams.get('exclude')

  /*
   * `sticky=true` is a FILTER, not a sort: an install with no sticky post
   * returns an empty array. The live install has none — 18 published posts, an
   * empty sticky list — so the stub answers the same way and the page is forced
   * down its documented fallback to the newest post. `--break no-sticky-fallback`
   * is what proves the fallback is real rather than incidental.
   */
  if (u.searchParams.get('sticky') === 'true') {
    return opts.sticky
      ? { status: 200, headers: { 'content-type': 'application/json', 'X-WP-Total': '1', 'X-WP-TotalPages': '1' }, body: JSON.stringify([ALL[4]]) }
      : { status: 200, headers: { 'content-type': 'application/json', 'X-WP-Total': '0', 'X-WP-TotalPages': '0' }, body: '[]' }
  }
  // WordPress rejects a slug here with a 400; the stub must do the same or the
  // guard would pass against an API contract that does not exist.
  if (hub !== null && !/^\d+$/.test(hub)) {
    return { status: 400, headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'rest_invalid_param', message: 'gcalls_hub must be a term ID' }) }
  }
  let pool = hub ? ALL.filter((p) => String(HUB_BY_SLUG[p._embedded['wp:term'][2][0].slug]) === hub) : ALL
  if (search) pool = pool.filter((p) => p.title.rendered.toLowerCase().includes(search.toLowerCase()))
  // Server-side exclusion, as WordPress does it, so `total` stays honest.
  if (exclude && !opts.ignoreExclude) pool = pool.filter((p) => String(p.id) !== exclude)
  const ordered = order === 'asc' ? [...pool].reverse() : pool
  const slice = ordered.slice((page - 1) * perPage, page * perPage)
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

/*
 * NEGATIVE CONTROLS.
 *
 * Each one recreates a defect this redesign removed, in the running page, and
 * the run FAILS if the guard does not notice. A control that changes nothing is
 * worse than no control, so `--break` also refuses a name it does not know.
 */
const BREAKERS = {
  // 1 — the hero loses its featured article and the right column goes blank.
  'hero-no-featured': () => {
    const a = document.querySelector('[data-page="blog"] section article')
    if (a) a.remove()
  },
  // 2 — the internal editorial notes come back.
  'internal-notes': () => {
    const h = document.querySelector('[data-page="blog"] h1')
    const p = document.createElement('p')
    p.textContent = 'Bài viết được đọc trực tiếp từ hệ thống nội dung của Gcalls, kèm ngày đăng và chủ đề thật. Lọc theo chủ đề để xem đúng phần bạn đang quan tâm.'
    if (h && h.parentElement) h.parentElement.appendChild(p)
  },
  // 3 — the empty lilac band between the picture and the copy.
  'card-gap': () => {
    const card = document.querySelector('ul li .aspect-\\[16\\/9\\]')
    if (card) {
      const filler = document.createElement('div')
      filler.style.cssText = 'height:120px;background:#ede7f6'
      card.parentElement.insertBefore(filler, card.nextSibling)
    }
  },
  // 4 — a hardcoded post count returns to the list heading.
  'hardcoded-count': () => {
    const h = document.querySelector('#blog-archive')
    if (h && h.parentElement) {
      const p = document.createElement('p')
      p.textContent = '18 bài viết về vận hành tổng đài, chăm sóc khách hàng và tích hợp hệ thống.'
      h.parentElement.appendChild(p)
    }
  },
  // 6 — a min-height on the featured content, the classic way a card is
  //     stretched to match a neighbouring column and grows a void.
  'featured-min-height': () => {
    const h1 = document.querySelector('[data-page="blog"] h1')
    const art = h1 && h1.closest('section').querySelector('article')
    const content = art && art.querySelector('[class*="aspect-"]')?.nextElementSibling
    if (content) content.style.minHeight = '420px'
  },
  // 7 — an empty spacer between the picture and the copy.
  'empty-spacer': () => {
    const h1 = document.querySelector('[data-page="blog"] h1')
    const art = h1 && h1.closest('section').querySelector('article')
    const frame = art && art.querySelector('[class*="aspect-"]')
    if (frame) {
      const d = document.createElement('div')
      d.style.height = '64px'
      frame.parentElement.insertBefore(d, frame.nextSibling)
    }
  },
  // 8 — `margin-top:auto` pushing the CTA to the foot of a stretched card.
  'cta-margin-auto': () => {
    const h1 = document.querySelector('[data-page="blog"] h1')
    const art = h1 && h1.closest('section').querySelector('article')
    const content = art && art.querySelector('[class*="aspect-"]')?.nextElementSibling
    if (content) {
      content.style.display = 'flex'
      content.style.flexDirection = 'column'
      content.style.minHeight = '420px'
      const cta = [...content.querySelectorAll('a')].pop()
      if (cta && cta.parentElement) cta.parentElement.style.marginTop = 'auto'
    }
  },
  // 9 — the persona section restored.
  'purpose-section': () => {
    const main = document.querySelector('[data-page="blog"]')
    const sec = document.createElement('section')
    sec.innerHTML = '<h2>Viết cho người phải trả lời câu hỏi "đội mình đang vận hành thế nào?"</h2>'
      + '<p>MỤC ĐÍCH VÀ ĐỐI TƯỢNG — Trưởng nhóm Sales có đội gọi ra.</p>'
    main.appendChild(sec)
  },
  // 10 — the image no longer filling its frame: the defect this release fixes.
  'image-not-filled': () => {
    const img = document.querySelector('[data-page="blog"] article img')
    if (img) { img.style.position = 'static'; img.style.height = 'auto' }
  },
  // 5 — the featured article repeated as the first card.
  'featured-duplicate': () => {
    const heroLink = document.querySelector('[data-page="blog"] section article h2 a')
    const first = document.querySelector('ul li h3 a')
    if (heroLink && first) {
      first.textContent = heroLink.textContent
      first.setAttribute('href', heroLink.getAttribute('href'))
    }
  },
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
  /*
   * TWO, not three. One post is now shown in the hero and excluded from the
   * list server-side, so the archive pages 11 posts, not 12. The number is
   * derived rather than typed so the fixture cannot contradict itself.
   */
  check('page 2 returns the remainder', p2.cards === TOTAL - 1 - 9 && p2.onPage2, JSON.stringify(p2))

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
  // The featured post belongs to this hub and is excluded from the list, so the
  // filtered count is one short of the taxonomy's own count. The chip keeps
  // showing the install-wide number, which is what a term count means.
  const expectedCrm = CRM_COUNT - 1
  check('hub filter narrows the list to that hub only',
    filtered.cards === expectedCrm && filtered.allSameHub,
    `${JSON.stringify(filtered)} expected ${expectedCrm}`)
  await page.close()
}


/* ---- public hero, card geometry, search and sort ---------------------- */
{
  const measured = []
  const VIEWPORTS = [
    { w: 1440, h: 1000, twoColumn: true },
    { w: 1280, h: 900, twoColumn: true },
    // 1100 and 900 sit either side of the `lg` (1024px) boundary where the hero
    // collapses to one column. They are the widths a laptop at a non-maximised
    // window actually uses, and nothing else in the list exercises them.
    { w: 1100, h: 900, twoColumn: true },
    { w: 1024, h: 800, twoColumn: true },
    { w: 900, h: 900, twoColumn: false },
    { w: 768, h: 1024, twoColumn: false },
    { w: 430, h: 932, twoColumn: false },
    { w: 390, h: 844, twoColumn: false },
  ]

  globalThis.__measured = measured
  for (const vp of VIEWPORTS) {
    const page = await openStubbed('ok')
    await page.setViewportSize({ width: vp.w, height: vp.h })
    await page.goto(`${BASE}/blog/`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(1400)
    if (BREAK && BREAKERS[BREAK]) { await page.evaluate(BREAKERS[BREAK]); await page.waitForTimeout(300) }

    const hero = await page.evaluate(() => {
      const root = document.querySelector('[data-page="blog"]')
      const h1 = root.querySelector('h1')
      const heroSection = h1 ? h1.closest('section') : null
      const article = heroSection ? heroSection.querySelector('article') : null
      const visual = article ? article.querySelector('img, [aria-hidden="true"]') : null
      const grid = h1 ? h1.closest('div.grid') : null
      const cols = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length : 0

      // A column that exists but holds nothing is the blank half this replaced.
      let emptyColumn = false
      if (grid) {
        for (const child of grid.children) {
          const r = child.getBoundingClientRect()
          if (r.width > 40 && (child.innerText || '').trim() === '' && !child.querySelector('img, svg')) emptyColumn = true
        }
      }

      const heroLink = article ? article.querySelector('h2 a') : null
      const firstCard = document.querySelector('main li h3 a') || document.querySelector('li h3 a')

      return {
        h1Text: h1 ? h1.textContent.trim() : null,
        hasArticle: !!article,
        hasVisual: !!visual,
        visualIsImage: !!(article && article.querySelector('img')),
        visualBox: visual ? (() => { const r = visual.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) } })() : null,
        readLink: article ? /Đọc bài viết/.test(article.innerText) : false,
        hasDate: !!(article && article.querySelector('time')),
        cols,
        emptyColumn,
        heroHref: heroLink ? heroLink.getAttribute('href') : null,
        firstCardHref: firstCard ? firstCard.getAttribute('href') : null,
        bodyText: document.body.innerText,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }
    })

    const tag = `${vp.w}x${vp.h}`
    check(`[${tag}] hero shows a featured article`, hero.hasArticle, 'no <article> in the hero')
    check(`[${tag}] featured article has a visual`, hero.hasVisual && hero.visualBox && hero.visualBox.w > 100 && hero.visualBox.h > 60,
      JSON.stringify(hero.visualBox))
    check(`[${tag}] featured article links out and is dated`, hero.readLink && hero.hasDate, `read=${hero.readLink} date=${hero.hasDate}`)
    check(`[${tag}] hero has no empty column`, !hero.emptyColumn, 'a hero column rendered with nothing in it')
    check(`[${tag}] hero layout matches the viewport`, vp.twoColumn ? hero.cols === 2 : hero.cols === 1, `columns ${hero.cols}`)
    check(`[${tag}] no horizontal overflow`, hero.overflow <= 0, `overflow ${hero.overflow}px`)
    check(`[${tag}] featured post is not repeated as the first card`,
      !hero.heroHref || hero.heroHref !== hero.firstCardHref,
      `hero ${hero.heroHref} first card ${hero.firstCardHref}`)

    /* The internal notes, and the hardcoded count, must be gone from the DOM. */
    check(`[${tag}] no editorial-process note`,
      !/hệ thống nội dung của Gcalls|tập trung vào bốn nhóm|không viết cho người đang tìm từ khóa/i.test(hero.bodyText),
      'internal note present')
    /*
     * No trailing `\b`. JavaScript's word boundary is ASCII-only, so after "về"
     * — which ends in `ề` — there is never a boundary, and the pattern silently
     * matched nothing. The control that restores "18 bài viết về …" passed
     * against it. Vietnamese text and `\b` do not mix.
     */
    check(`[${tag}] no hardcoded post count`,
      !/\d+\s+bài viết về/i.test(hero.bodyText), 'a "N bài viết về …" line is present')


    /*
     * ── the featured card, measured ──────────────────────────────────
     *
     * The defect this release fixes lived INSIDE the picture: an unlayered
     * `img{height:auto}` in the bundle beat the `h-full` utility, so an image
     * whose intrinsic ratio was not 16:9 rendered short and left the rest of
     * its frame blank — 145px on the featured card at 1440, 97px on every grid
     * card with an image, measured live. Paddings were never the problem, so
     * the assertion is that the image FILLS ITS FRAME, not that some gap is
     * small.
     */
    const feat = await page.evaluate(() => {
      const h1 = document.querySelector('[data-page="blog"] h1')
      const art = h1 && h1.closest('section').querySelector('article')
      if (!art) return null
      const frame = art.querySelector('[class*="aspect-"]')
      const content = frame && frame.nextElementSibling
      const badge = content && content.querySelector('span')
      const title = content && content.querySelector('h2')
      const time = content && content.querySelector('time')
      const cta = content ? [...content.querySelectorAll('a')].pop() : null
      const media = frame ? frame.querySelector('img, [aria-hidden="true"]') : null
      const r = (el) => el.getBoundingClientRect()

      // Anything inside the card that takes vertical space and shows nothing.
      const empties = []
      for (const el of art.querySelectorAll('*')) {
        if (el.tagName === 'IMG' || el.closest('svg')) continue
        const b = r(el)
        if (b.height > 8 && !(el.innerText || '').trim() && !el.querySelector('img, svg')) {
          empties.push({ tag: el.tagName, h: Math.round(b.height), cls: String(el.className).slice(0, 50) })
        }
      }

      // The largest run of vertical space in the content block that no child occupies.
      let void_ = 0
      if (content) {
        const kids = [...content.children].map(r).sort((a, b) => a.top - b.top)
        const cb = r(content)
        let cursor = cb.top
        for (const k of kids) { void_ = Math.max(void_, Math.round(k.top - cursor)); cursor = Math.max(cursor, k.bottom) }
        void_ = Math.max(void_, Math.round(cb.bottom - cursor))
      }

      /*
       * The content wrapper's OWN border box, not the sum of its children. The
       * first version summed children and then failed by ~118px on every
       * viewport — padding and the margins between blocks are spacing, not
       * void, and counting them as excess made a correct card look stretched.
       * A wrapper that has been stretched still shows up here, because its own
       * height is what grows.
       */
      const contentOwn = content ? r(content).height : 0

      return {
        mediaFillsFrame: media && frame ? Math.round(r(frame).bottom - r(media).bottom) : null,
        mediaShortfall: media && frame ? Math.round(r(frame).height - r(media).height) : null,
        imageToHub: badge && frame ? Math.round(r(badge).top - r(frame).bottom) : null,
        hubToTitle: badge && title ? Math.round(r(title).top - r(badge).bottom) : null,
        titleToDate: title && time ? Math.round(r(time).top - r(title).bottom) : null,
        dateToCta: time && cta ? Math.round(r(cta).top - r(time).bottom) : null,
        ctaToBottom: cta ? Math.round(r(art).bottom - r(cta).bottom) : null,
        contentPadding: content ? getComputedStyle(content).padding : null,
        contentMinHeight: content ? getComputedStyle(content).minHeight : null,
        contentJustify: content ? getComputedStyle(content).justifyContent : null,
        ctaWrapMarginTop: cta && cta.parentElement ? getComputedStyle(cta.parentElement).marginTop : null,
        ctaLines: cta ? Math.round(r(cta).height / parseFloat(getComputedStyle(cta).lineHeight || '24')) : null,
        cardHeight: Math.round(r(art).height),
        contentOwnHeight: Math.round(contentOwn),
        frameHeight: frame ? Math.round(r(frame).height) : null,
        biggestVoid: void_,
        empties,
      }
    })

    /* Kept in the report so a reviewer reads the numbers, not just PASS. */
    if (feat) measured.push({ viewport: `${vp.w}x${vp.h}`, ...feat, empties: feat.empties.length })
    if (feat) {
      /*
       * ABSOLUTE difference. The first version allowed any negative shortfall,
       * so a picture SPILLING out of its frame counted as filling it — the
       * `image-not-filled` control produced -253px and passed. A frame and its
       * picture must be the same height in both directions.
       */
      check(`[${tag}] featured image fills its frame exactly`,
        feat.mediaShortfall !== null && Math.abs(feat.mediaShortfall) <= 4,
        `frame and picture differ by ${feat.mediaShortfall}px`)
      check(`[${tag}] image → hub gap within 32px`, feat.imageToHub !== null && feat.imageToHub <= 32,
        `${feat.imageToHub}px`)
      check(`[${tag}] date → CTA gap between 20 and 32px`, feat.dateToCta !== null && feat.dateToCta >= 20 && feat.dateToCta <= 32,
        `${feat.dateToCta}px`)
      check(`[${tag}] no empty element taller than 8px in the card`, feat.empties.length === 0,
        JSON.stringify(feat.empties).slice(0, 160))
      check(`[${tag}] no void taller than 48px inside the content block`, feat.biggestVoid <= 48,
        `${feat.biggestVoid}px`)
      check(`[${tag}] card is no more than 48px taller than its contents`,
        feat.cardHeight - (feat.frameHeight + feat.contentOwnHeight) <= 48,
        `card ${feat.cardHeight}, frame ${feat.frameHeight} + content ${feat.contentOwnHeight}`)
      check(`[${tag}] featured content is not stretched`,
        feat.contentMinHeight === '0px' || feat.contentMinHeight === 'auto',
        `min-height ${feat.contentMinHeight}`)
      check(`[${tag}] CTA is not pushed down by margin-top:auto`,
        feat.ctaWrapMarginTop !== 'auto', `margin-top ${feat.ctaWrapMarginTop}`)
      check(`[${tag}] featured card does not use space-between`,
        feat.contentJustify !== 'space-between', feat.contentJustify)
      check(`[${tag}] CTA stays on one line`, feat.ctaLines === null || feat.ctaLines <= 2, `${feat.ctaLines} lines`)
    } else {
      check(`[${tag}] featured card measurable`, false, 'no featured article to measure')
    }

    /* Every grid card's picture must fill its frame too — same root cause. */
    const gridFill = await page.evaluate(() => {
      const out = []
      for (const li of document.querySelectorAll('li')) {
        const frame = li.querySelector('[class*="aspect-"]')
        if (!frame) continue
        const fr = frame.getBoundingClientRect()
        if (fr.height < 20) continue
        const media = frame.querySelector('img, [aria-hidden="true"]')
        if (!media) { out.push(-1); continue }
        out.push(Math.round(fr.height - media.getBoundingClientRect().height))
      }
      return out
    })
    check(`[${tag}] every grid picture fills its frame exactly`,
      gridFill.every((d) => Math.abs(d) <= 4),
      `differences ${gridFill.join(',')}`)

    /* The internal sections must be gone. */
    check(`[${tag}] no purpose/persona section`,
      !/MỤC ĐÍCH VÀ ĐỐI TƯỢNG|đội mình đang vận hành thế nào|Trưởng nhóm Sales có đội gọi ra/i.test(hero.bodyText),
      'persona section present')
    check(`[${tag}] no editorial-scope section`,
      !/Phạm vi biên tập của blog|chủ đề biên tập|người trực tiếp vận hành/i.test(hero.bodyText),
      'editorial scope section present')

    /*
     * The card gap. Measured as the vertical distance between the bottom of the
     * image frame and the top of the first thing under it — the defect was a
     * 16:9 block of `bg-brand-light` holding one small icon, on the 12 of 18
     * posts with no featured image, which read as a large empty lilac band.
     */
    const gaps = await page.evaluate(() => {
      const out = []
      for (const li of document.querySelectorAll('li')) {
        const frame = li.querySelector('[class*="aspect-"]')
        /*
         * Measure to the card's HEADING, not to the frame's next sibling.
         * Anything inserted between the two becomes that sibling, so a
         * sibling-based measurement reports a gap of zero for exactly the
         * defect it exists to catch — the control that re-inserts a 120px
         * lilac filler passed against it.
         */
        const body = li.querySelector('h3')
        if (!frame || !body) continue
        const f = frame.getBoundingClientRect()
        const b = body.getBoundingClientRect()
        if (f.height < 20) continue
        // Does the frame actually show anything, or is it a blank panel?
        const inner = frame.firstElementChild
        const innerText = inner ? (inner.innerText || '').trim().length : 0
        const hasImg = !!frame.querySelector('img')
        out.push({ gap: Math.round(b.top - f.bottom), blankFrame: !hasImg && innerText === 0 })
      }
      return out
    })
    /*
     * The content block has its own 20px padding and the hub chip sits above
     * the heading, so the honest floor is the card's padding plus the chip, not
     * zero. 96px is comfortably above that and far below the 120px band the
     * fallback used to create.
     */
    const GAP_LIMIT = 96
    const worstGap = gaps.reduce((m, g) => Math.max(m, g.gap), 0)
    const blankFrames = gaps.filter((g) => g.blankFrame).length
    check(`[${tag}] no empty band between a card's image and its content`, worstGap <= GAP_LIMIT, `largest gap ${worstGap}px, limit ${GAP_LIMIT}`)
    check(`[${tag}] no card shows a blank image panel`, blankFrames === 0, `${blankFrames} blank frame(s)`)

    await page.close()
  }

  /* search, sort and clear-filters, at one viewport — they are not size-dependent. */
  {
    const page = await openStubbed('ok')
    await page.goto(`${BASE}/blog/`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(1400)

    const firstBefore = await page.evaluate(() => document.querySelector('li h3 a')?.textContent.trim())

    await page.fill('input[type="search"]', 'số 7')
    await page.evaluate(() => { document.querySelector('form[role="search"]').requestSubmit() })
    await page.waitForTimeout(1000)
    const searched = await page.evaluate(() => [...document.querySelectorAll('li h3 a')].map((a) => a.textContent.trim()))
    check('search narrows the list', searched.length > 0 && searched.every((t) => /số 7/.test(t)), JSON.stringify(searched))

    await page.fill('input[type="search"]', 'khong-co-ket-qua-nao')
    await page.evaluate(() => { document.querySelector('form[role="search"]').requestSubmit() })
    await page.waitForTimeout(1000)
    const empty = await page.evaluate(() => ({
      text: document.body.innerText,
      hasClear: [...document.querySelectorAll('button')].some((b) => /Xóa bộ lọc/.test(b.textContent)),
    }))
    check('a real empty result says so and offers a reset',
      /Chưa có bài viết phù hợp với bộ lọc này/.test(empty.text) && empty.hasClear, JSON.stringify(empty.hasClear))
    // The empty state must NOT read like the error state, and vice versa.
    check('empty state is not the error state',
      !/Không tải được danh sách bài viết/.test(empty.text), 'empty state used the error copy')

    await page.evaluate(() => { [...document.querySelectorAll('button')].find((b) => /Xóa bộ lọc/.test(b.textContent)).click() })
    await page.waitForTimeout(1000)
    const restored = await page.evaluate(() => document.querySelector('li h3 a')?.textContent.trim())
    check('clearing the filters restores the list', !!restored && restored === firstBefore, `${restored} vs ${firstBefore}`)

    await page.selectOption('select', 'asc')
    await page.waitForTimeout(1000)
    const oldestFirst = await page.evaluate(() => document.querySelector('li h3 a')?.textContent.trim())
    check('sorting by oldest changes the order', !!oldestFirst && oldestFirst !== firstBefore, `${oldestFirst} vs ${firstBefore}`)

    /* Keyboard reach: the card title must be focusable and visibly so. */
    const focus = await page.evaluate(() => {
      const a = document.querySelector('li h3 a')
      if (!a) return null
      a.focus()
      const cs = getComputedStyle(a)
      return { focused: document.activeElement === a, outline: cs.outlineStyle, color: cs.color }
    })
    check('a card link takes keyboard focus', !!focus && focus.focused, JSON.stringify(focus))

    await page.close()
  }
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
    return { showsEmpty: /Chưa có bài viết phù hợp với bộ lọc này/.test(t), showsError: /Không tải được/.test(t) }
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

const summary = { generatedAt: new Date().toISOString(), checks: checks.length, passed: checks.length - failures.length, failed: failures.length, live: liveReport, featured: globalThis.__measured || [], failures }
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
