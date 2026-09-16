#!/usr/bin/env node
/**
 * Sticky reading sidebar guard (Checkpoint A3/A4).
 *
 * ---------------------------------------------------------------------------
 * WHAT BROKE, AND WHY THIS EXISTS
 * ---------------------------------------------------------------------------
 * The sidebar never stuck, for two independent reasons, both measured:
 *
 *  1. `align-items: start` on the article grid collapsed the aside to its own
 *     content height, so a `position: sticky` child had a containing block
 *     exactly its own size and ZERO distance to travel (aside 1038px, inner
 *     1038px, travel 0).
 *  2. `html, body { overflow-x: hidden }` made BODY a scroll container, so the
 *     sticky element resolved against body's scrollport while the document did
 *     the scrolling — it never engaged. At 1440x1080 scrolled to 40%: `hidden`
 *     left the column at top -2234px; `clip` holds it at +86px.
 *
 * Both are invisible to a test that only checks `position: sticky` is set in
 * CSS, which is why this measures ACTUAL POSITION while scrolling.
 *
 * Usage:
 *   node scripts/blog-sticky-sidebar-audit.mjs --base http://127.0.0.1:9445
 *   flags: --limit <n>  --only <slug>  --out <file>  --break <case>
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d }

const BASE = opt('--base', 'http://127.0.0.1:9445').replace(/\/$/, '')
const LIMIT = Number(opt('--limit', '0')) || 0
const ONLY = opt('--only', null)
const BREAK = opt('--break', null)
const OUT = opt('--out', 'scripts/blog-sticky-sidebar-results.json')

/* Width AND height both matter: sticking is only correct when the column fits. */
/*
 * `twoColumn` is a property of the layout; whether the column STICKS is derived
 * per page, because the contract is "sticks when it fits". A column taller than
 * the space available must not stick — pinning it would put its last module
 * permanently out of reach. Article titles differ in length, so the same
 * viewport can legitimately stick on one post and not on another.
 *
 * `reference` marks the tall desktop where sticking is GUARANTEED — without it
 * a regression could silently disable sticky everywhere and still pass.
 */
const VIEWPORTS = [
  { width: 1440, height: 1080, twoColumn: true, reference: true },
  { width: 1440, height: 900, twoColumn: true },
  { width: 1280, height: 1024, twoColumn: true },
  { width: 1100, height: 900, twoColumn: true },
  { width: 1024, height: 900, twoColumn: false },
  { width: 900, height: 900, twoColumn: false },
  { width: 768, height: 1024, twoColumn: false },
  { width: 430, height: 900, twoColumn: false },
  { width: 390, height: 844, twoColumn: false },
]
const SCROLL_POINTS = [0.25, 0.5, 0.75]

const BREAKERS = {
  // 1 — the contents list back in the sidebar
  'toc-in-sidebar': () => {
    const toc = document.querySelector('article.gcalls-article > nav.gcalls-toc')
    const inner = document.querySelector('.gcalls-post-aside__inner')
    if (toc && inner) inner.insertBefore(toc, inner.firstChild)
  },
  // 2 — two contents lists
  'toc-duplicated': () => {
    const toc = document.querySelector('nav.gcalls-toc')
    if (toc) toc.parentNode.appendChild(toc.cloneNode(true))
  },
  // 3 — fixed instead of sticky
  'sidebar-fixed': () => {
    const i = document.querySelector('.gcalls-post-aside__inner')
    if (i) { i.style.position = 'fixed'; i.style.top = '90px'; i.style.width = '320px' }
  },
  // 4 — sticky present but unable to move (the align-items: start bug)
  'no-travel': () => {
    const a = document.querySelector('.gcalls-post-aside')
    if (a) a.style.alignSelf = 'start'
  },
  // 5 — column overlapping the footer
  'overlap-footer': () => {
    const i = document.querySelector('.gcalls-post-aside__inner')
    const f = document.getElementById('gcalls-footer')
    if (i && f) { i.style.position = 'fixed'; i.style.top = (f.getBoundingClientRect().top + 8) + 'px'; i.style.zIndex = '99' }
  },
  // 6 — the overflow ancestor bug
  'ancestor-overflow': () => {
    const st = document.createElement('style')
    st.textContent = 'html,body{overflow-x:hidden!important}'
    document.head.appendChild(st)
  },
  // 7 — sticky left on at phone width
  'mobile-sticky': () => {
    const st = document.createElement('style')
    st.textContent = '.gcalls-post-aside__inner{position:sticky!important;top:80px!important}'
    document.head.appendChild(st)
  },
}

async function fetchPosts() {
  const res = await fetch(`${BASE}/wp-json/wp/v2/posts?per_page=100&status=publish&_fields=link`)
  if (!res.ok) throw new Error(`Cannot list posts: HTTP ${res.status}`)
  let posts = (await res.json()).map((p) => p.link).filter(Boolean)
  if (ONLY) posts = posts.filter((u) => u.includes(ONLY))
  return LIMIT ? posts.slice(0, LIMIT) : posts
}

const failures = []
const rows = []
function check(post, vp, name, pass, detail) {
  rows.push({ post, vp, name, pass })
  if (!pass) failures.push({ post, vp, name, detail })
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const posts = await fetchPosts()
if (!posts.length) throw new Error('No published posts returned.')

for (const url of posts) {
  const label = url.split('/').filter(Boolean).pop()

  for (const vp of VIEWPORTS) {
    const tag = `${vp.width}x${vp.height}`
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } })
    await page.goto(url, { waitUntil: 'networkidle' })
    await page.waitForTimeout(400)
    if (BREAK && BREAKERS[BREAK]) { await page.evaluate(BREAKERS[BREAK]); await page.waitForTimeout(200) }

    const base = await page.evaluate(() => {
      const aside = document.querySelector('.gcalls-post-aside')
      const inner = document.querySelector('.gcalls-post-aside__inner')
      const art = document.querySelector('article.gcalls-article')
      if (!aside || !inner) return null
      const is = getComputedStyle(inner)
      // Ancestors that silently disable sticky.
      const killers = []
      let n = inner.parentElement
      while (n && n !== document.documentElement) {
        const cs = getComputedStyle(n)
        if (n !== document.body && /hidden|auto|scroll/.test(cs.overflowY)) killers.push(n.tagName + ':overflow-y=' + cs.overflowY)
        if (cs.transform !== 'none') killers.push(n.tagName + ':transform')
        if (cs.filter !== 'none') killers.push(n.tagName + ':filter')
        n = n.parentElement
      }
      const bodyOverflowX = getComputedStyle(document.body).overflowX
      return {
        position: is.position,
        innerHeight: Math.round(inner.getBoundingClientRect().height),
        asideHeight: Math.round(aside.getBoundingClientRect().height),
        travel: Math.round(aside.getBoundingClientRect().height - inner.getBoundingClientRect().height),
        articleHeight: Math.round(art.getBoundingClientRect().height),
        tocInSidebar: !!aside.querySelector('nav.gcalls-toc'),
        tocCount: document.querySelectorAll('nav.gcalls-toc').length,
        nestedScroll: inner.scrollHeight > inner.clientHeight + 1 && /auto|scroll/.test(is.overflowY),
        killers,
        bodyOverflowX,
        // Sticky needs a scroll container that is NOT an intermediate ancestor.
        bodyIsScrollContainer: /hidden|auto|scroll/.test(getComputedStyle(document.body).overflowY)
          && document.body.scrollHeight > document.body.clientHeight,
        // The space the column has to occupy, matching the theme's own guard.
        availableHeight: Math.round(window.innerHeight
          - (parseInt(getComputedStyle(document.documentElement).getPropertyValue('--gcalls-header-offset'), 10) || 0)
          - 24),
      }
    })

    if (!base) { check(label, tag, 'sidebar exists', false, 'no .gcalls-post-aside'); await page.close(); continue }

    /* Structure — the same at every size. */
    check(label, tag, 'exactly one contents list', base.tocCount <= 1, `${base.tocCount}`)
    check(label, tag, 'contents list is not in the sidebar', !base.tocInSidebar, 'TOC found inside the aside')
    check(label, tag, 'sidebar never uses position: fixed', base.position !== 'fixed', base.position)
    check(label, tag, 'no nested sidebar scrollbar', !base.nestedScroll, 'inner scrolls independently')
    check(label, tag, 'no sticky-breaking ancestor', base.killers.length === 0, base.killers.join(', '))

    // Fits => must stick. Does not fit => must not stick. Below the two-column
    // breakpoint it is always static.
    const fits = base.innerHeight <= base.availableHeight
    const expectSticky = vp.twoColumn && fits

    if (vp.twoColumn) {
      check(label, tag, 'sticky has room to travel', base.travel > 100, `travel ${base.travel}px`)
      check(label, tag, 'body is not a scroll container (kills sticky)',
        !base.bodyIsScrollContainer, `body overflow-x=${base.bodyOverflowX}`)
      check(label, tag, expectSticky ? 'sticks because the column fits' : 'stays static because the column does not fit',
        base.position === (expectSticky ? 'sticky' : 'static'),
        `position=${base.position} inner=${base.innerHeight} available=${base.availableHeight}`)
      if (vp.reference) {
        check(label, tag, 'sticks on a full-height desktop (the guaranteed case)',
          base.position === 'sticky', `inner=${base.innerHeight} available=${base.availableHeight}`)
      }
    } else {
      check(label, tag, 'sidebar is static below the two-column breakpoint',
        base.position === 'static', base.position)
    }

    /* Behaviour — measured while scrolling, which is the only proof that counts. */
    const observed = []
    for (const q of SCROLL_POINTS) {
      await page.evaluate((v) => window.scrollTo(0, document.body.scrollHeight * v), q)
      await page.waitForTimeout(280)
      observed.push(await page.evaluate(() => {
        const i = document.querySelector('.gcalls-post-aside__inner').getBoundingClientRect()
        const f = document.getElementById('gcalls-footer').getBoundingClientRect()
        const a = document.querySelector('article.gcalls-article').getBoundingClientRect()
        const body = document.querySelector('.gcalls-article__body').getBoundingClientRect()
        return {
          top: Math.round(i.top), bottom: Math.round(i.bottom),
          inViewport: i.top >= -1 && i.top < window.innerHeight,
          overlapsFooter: i.bottom > f.top + 1,
          escapesArticle: i.bottom > a.bottom + 2,
          articleEnded: a.bottom < window.innerHeight,
          coversBody: i.left < body.right - 1 && i.right > body.left + 1,
          horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        }
      }))
    }

    check(label, tag, 'never overlaps the site footer', observed.every((o) => !o.overlapsFooter),
      observed.map((o) => o.bottom).join(','))
    if (vp.twoColumn) {
      /*
       * Only meaningful in the two-column layout. Below the breakpoint the
       * sidebar sits BELOW the article by design, so it is outside the article
       * box and shares the body's horizontal range — both would read as
       * failures while describing correct behaviour.
       */
      check(label, tag, 'never escapes the article container', observed.every((o) => !o.escapesArticle), '')
      check(label, tag, 'never covers the article body', observed.every((o) => !o.coversBody), '')
    }
    check(label, tag, 'no horizontal overflow', observed.every((o) => o.horizontalOverflow <= 0),
      observed.map((o) => o.horizontalOverflow).join(','))

    /*
     * If the computed position is `sticky`, it must BEHAVE like it, however the
     * expectation was derived. This is what catches an ancestor that silently
     * disables sticking while leaving the declaration in place — when
     * `overflow-x: hidden` on body killed sticky, body.scrollHeight still
     * equalled clientHeight, so every structural heuristic reported "fine".
     */
    if (vp.twoColumn && base.position === 'sticky') {
      const held = observed.some((o) => o.inViewport && o.top >= 0 && o.top < 220)
      check(label, tag, 'declared sticky and actually holds position', held,
        `tops ${observed.map((o) => o.top).join(',')} — declared sticky but scrolled away`)
    }

    if (expectSticky) {
      /*
       * It must FOLLOW the reader through the article. The last sample is taken
       * at 75%, by which point a short article's sidebar has legitimately come
       * to rest at the end of its container — so the requirement is that it
       * stays with the reader while the article is still going, not forever.
       */
      /*
       * Proof that sticky ENGAGED: at the first sample the column sits near its
       * configured offset instead of having scrolled away with the page —
       * without sticky it measured around -1342px here.
       *
       * A short article legitimately ends before the later samples, so the
       * requirement is relaxed exactly when the article container has finished:
       * coming to rest then is the intended behaviour, not a failure.
       */
      const engaged = observed.filter((o) => o.inViewport && o.top >= 0 && o.top < 220).length
      const endedEarly = observed.filter((o) => o.articleEnded).length
      check(label, tag, 'follows the reader while the article continues',
        engaged + endedEarly >= 2,
        `tops ${observed.map((o) => o.top).join(',')} ended ${observed.map((o) => (o.articleEnded ? 'Y' : 'n')).join('')}`)
      check(label, tag, 'sticky actually engaged at least once',
        engaged >= 1, `tops ${observed.map((o) => o.top).join(',')}`)
    } else {
      check(label, tag, 'does not stick below the two-column breakpoint',
        observed.some((o) => !o.inViewport) || base.position === 'static',
        `position ${base.position}`)
    }

    await page.close()
  }
}

await browser.close()

const summary = {
  generatedAt: new Date().toISOString(), base: BASE, breakCase: BREAK,
  posts: posts.length, viewports: VIEWPORTS.map((v) => `${v.width}x${v.height}`),
  checks: rows.length, passed: rows.filter((r) => r.pass).length, failed: failures.length,
  failures: failures.slice(0, 40),
}
fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, JSON.stringify(summary, null, 2))

console.log(`blog-sticky-sidebar-audit: ${summary.passed}/${summary.checks} checks across ${posts.length} post(s) × ${VIEWPORTS.length} viewports`)
if (failures.length) {
  console.error(`\nFAIL — ${failures.length}:`)
  const seen = new Set()
  for (const f of failures) {
    const k = f.name + '|' + f.vp
    if (seen.has(k)) continue
    seen.add(k)
    console.error(`  ✗ [${f.post} @${f.vp}] ${f.name} — ${f.detail}`)
  }
  process.exit(1)
}
console.log('PASS — contents list out of the sidebar, sidebar sticks where it fits and stops before the footer.')
