#!/usr/bin/env node
/**
 * Smart sticky reading sidebar guard — theme 0.8.8.
 *
 * ---------------------------------------------------------------------------
 * WHAT CHANGED, AND WHY THIS IS A SEPARATE GUARD
 * ---------------------------------------------------------------------------
 * 0.8.7's contract was "sticks when it fits, static when it does not". The
 * static half is the case most readers actually get — a 320px column with three
 * cards is taller than the space left on an 800px-high laptop — so for them the
 * sidebar scrolled away at the top of the article and its consultation CTA
 * never came back.
 *
 * 0.8.8's contract is "sticks in BOTH modes, by a different anchor":
 *
 *   MODE 1  column fits   → pinned by its TOP at headerOffset + 20px.
 *   MODE 2  column is tall → `.is-tall`, pinned by its BOTTOM via a NEGATIVE
 *                            `top` of viewportHeight - 24 - columnHeight. It
 *                            scrolls with the article until its last module
 *                            reaches ~24px above the viewport floor, then holds.
 *
 * `test:blog-sticky-sidebar` still encodes the 0.8.7 contract and is kept for
 * history; this file is the one that gates 0.8.8. Everything here is measured
 * from a real scrolled layout, never from a CSS declaration — a declaration of
 * `position: sticky` says nothing about whether sticking engaged.
 *
 * Usage:
 *   node scripts/blog-smart-sticky-audit.mjs --base http://127.0.0.1:9445
 *   flags: --limit <n>  --only <slug>  --out <file>  --break <case>  --fast
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d }
const has = (n) => args.includes(n)

const BASE = opt('--base', 'http://127.0.0.1:9445').replace(/\/$/, '')
const LIMIT = Number(opt('--limit', '0')) || 0
const ONLY = opt('--only', null)
const BREAK = opt('--break', null)
const FAST = has('--fast')
/*
 * The WordPress admin bar is 32px of FIXED chrome above the header, and it is
 * what an editor previewing their own post actually sees. It changes the
 * sticky anchor, so it is a run MODE rather than a breaker: the theme is
 * expected to handle it, and `--adminbar` proves it does.
 */
const ADMINBAR = has('--adminbar')
const OUT = opt('--out', 'scripts/blog-smart-sticky-results.json')

/* The gaps the theme itself uses. Duplicated deliberately: if the theme changes
 * them, this guard must be updated too — that is the point of a contract. */
const TOP_GAP = 20
const BOTTOM_GAP = 24
const TOLERANCE = 6

/*
 * `twoColumn` is a property of the LAYOUT (grid breakpoint is 1100px), not of
 * the sidebar. Which of the two sticky modes applies is derived per page from
 * measured heights, because article titles differ in length and the same
 * viewport legitimately produces mode 1 on one post and mode 2 on another.
 *
 * `tallReference` marks a viewport so short that the column CANNOT fit on any
 * post — without it a regression could quietly take mode 2 out of use and every
 * remaining assertion would still pass.
 */
const VIEWPORTS = [
  { width: 1440, height: 1080, twoColumn: true, shortReference: true },
  { width: 1440, height: 900, twoColumn: true },
  { width: 1440, height: 800, twoColumn: true, tallReference: true },
  { width: 1280, height: 1024, twoColumn: true },
  { width: 1280, height: 900, twoColumn: true },
  { width: 1280, height: 800, twoColumn: true, tallReference: true },
  { width: 1100, height: 900, twoColumn: true },
  { width: 1024, height: 768, twoColumn: false },
  { width: 900, height: 900, twoColumn: false },
  { width: 768, height: 1024, twoColumn: false },
  { width: 430, height: 932, twoColumn: false },
  { width: 390, height: 844, twoColumn: false },
]
const SCROLL_POINTS = FAST ? [0.25, 0.5, 0.9] : [0.1, 0.25, 0.5, 0.75, 0.9]

const BREAKERS = {
  // 1 — the 0.8.7 behaviour: a tall column falls back to static.
  'tall-static': () => {
    const s = document.createElement('style')
    s.textContent = '.gcalls-post-aside.is-tall .gcalls-post-aside__inner{position:static!important}'
    document.head.appendChild(s)
  },
  // 2 — position: fixed instead of sticky.
  'sidebar-fixed': () => {
    const i = document.querySelector('.gcalls-post-aside__inner')
    if (i) { i.style.position = 'fixed'; i.style.top = '90px'; i.style.width = '320px' }
  },
  // 3 — a nested scrollbar inside the column.
  'nested-scrollbar': () => {
    const i = document.querySelector('.gcalls-post-aside__inner')
    if (i) { i.style.maxHeight = '400px'; i.style.overflowY = 'auto' }
  },
  // 4 — the column allowed into the site footer.
  'overlap-footer': () => {
    const i = document.querySelector('.gcalls-post-aside__inner')
    const f = document.getElementById('gcalls-footer')
    if (i && f) { i.style.position = 'fixed'; i.style.top = (f.getBoundingClientRect().top + 8) + 'px'; i.style.zIndex = '99' }
  },
  // 5 — a tall column pinned by its TOP, which is what puts the last module
  //     permanently out of reach. The exact bug mode 2 exists to prevent.
  'tall-top-pinned': () => {
    const s = document.createElement('style')
    s.textContent = '.gcalls-post-aside.is-tall .gcalls-post-aside__inner{top:90px!important}'
    document.head.appendChild(s)
  },
  /*
   * 6 — an admin bar the header offset does not account for.
   *
   * Injecting the bar is not enough: the theme remeasures on resize and would
   * heal itself, so the breaker also SUPPRESSES writes to the offset variable.
   * What is left is exactly the bug — 32px of fixed chrome that the sticky
   * anchor does not know about, so a top-pinned column hides underneath it.
   */
  'adminbar-ignored': () => {
    const style = document.documentElement.style
    const set = style.setProperty.bind(style)
    style.setProperty = function (k, v) {
      if ('--gcalls-header-offset' === k) return
      return set(k, v)
    }
    const bar = document.createElement('div')
    bar.id = 'wpadminbar'
    bar.style.cssText = 'position:fixed;top:0;left:0;right:0;height:32px;background:#1d2327;z-index:99999'
    document.body.insertBefore(bar, document.body.firstChild)
    /*
     * `admin-bar` on <body> is what WordPress adds, and it is the hook the
     * theme uses to push its sticky header down (`.admin-bar .gcalls-header
     * { top: 32px }`). Simulating the bar without the class left the header at
     * top 0 under the overlay, so the chrome never actually grew and there was
     * nothing to catch — the first two versions of this breaker were vacuous.
     */
    document.body.classList.add('admin-bar')
    // WordPress PUSHES the document down by the bar's height. Without this the
    // overlay simply covers the header and the sidebar still clears both — the
    // first version of this breaker reproduced nothing and was not caught,
    // correctly. The bug only exists once the chrome grows while the published
    // offset stays where it was.
    document.documentElement.style.marginTop = '32px'
    window.dispatchEvent(new Event('resize'))
  },
  // 7 — sticky left switched on at phone width.
  'mobile-sticky': () => {
    const s = document.createElement('style')
    s.textContent = '.gcalls-post-aside__inner{position:sticky!important;top:80px!important}'
    document.head.appendChild(s)
  },
  // 8 — the contents list back in the sidebar (0.8.7 regression).
  'toc-in-sidebar': () => {
    const toc = document.querySelector('article.gcalls-article > nav.gcalls-toc')
    const inner = document.querySelector('.gcalls-post-aside__inner')
    if (toc && inner) inner.insertBefore(toc, inner.firstChild)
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
const modes = { short: 0, tall: 0, oneColumn: 0 }
function check(post, vp, name, pass, detail) {
  rows.push({ post, vp, name, pass })
  if (!pass) failures.push({ post, vp, name, detail: String(detail ?? '') })
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const posts = await fetchPosts()
if (!posts.length) throw new Error('No published posts returned.')

for (const url of posts) {
  const label = url.split('/').filter(Boolean).pop()

  for (const vp of VIEWPORTS) {
    const tag = `${vp.width}x${vp.height}`
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } })
    if (ADMINBAR) {
      // Before any of the theme's own script runs, so `publishHeaderOffset()`
      // measures it on the first pass exactly as it would on a real wp-admin
      // session. `html { margin-top }` is what WordPress itself adds.
      await page.addInitScript(() => {
        document.addEventListener('DOMContentLoaded', () => {
          const bar = document.createElement('div')
          bar.id = 'wpadminbar'
          bar.style.cssText = 'position:fixed;top:0;left:0;right:0;height:32px;background:#1d2327;z-index:99999'
          document.body.classList.add('admin-bar')
          document.body.insertBefore(bar, document.body.firstChild)
          document.documentElement.style.marginTop = '32px'
        }, { once: true })
      })
    }
    await page.goto(url, { waitUntil: 'networkidle' })
    await page.waitForTimeout(350)
    if (BREAK && BREAKERS[BREAK]) { await page.evaluate(BREAKERS[BREAK]); await page.waitForTimeout(250) }

    const base = await page.evaluate(({ TOP_GAP, BOTTOM_GAP }) => {
      const aside = document.querySelector('.gcalls-post-aside')
      const inner = document.querySelector('.gcalls-post-aside__inner')
      const layout = document.querySelector('.gcalls-article-layout')
      if (!aside || !inner || !layout) return null
      const is = getComputedStyle(inner)

      // Ancestors that silently disable sticky without touching the declaration.
      const killers = []
      let n = inner.parentElement
      while (n && n !== document.documentElement) {
        const cs = getComputedStyle(n)
        if (n !== document.body && /hidden|auto|scroll/.test(cs.overflowY)) killers.push(n.tagName + ':overflow-y=' + cs.overflowY)
        if (cs.transform !== 'none') killers.push(n.tagName + ':transform')
        if (cs.filter !== 'none') killers.push(n.tagName + ':filter')
        n = n.parentElement
      }

      const headerOffset = parseInt(
        getComputedStyle(document.documentElement).getPropertyValue('--gcalls-header-offset'), 10) || 0
      const columnHeight = Math.round(inner.getBoundingClientRect().height)
      const available = window.innerHeight - headerOffset - TOP_GAP - BOTTOM_GAP

      return {
        position: is.position,
        // `top` as USED, which is what sticky actually resolves against.
        topUsed: parseFloat(is.top),
        isTall: aside.classList.contains('is-tall'),
        columnHeight,
        available,
        headerOffset,
        viewportHeight: window.innerHeight,
        expectedTallTop: Math.round(window.innerHeight - BOTTOM_GAP - columnHeight),
        travel: Math.round(aside.getBoundingClientRect().height - columnHeight),
        tocInSidebar: !!aside.querySelector('nav.gcalls-toc'),
        tocCount: document.querySelectorAll('nav.gcalls-toc').length,
        // A nested scrollbar is content overflowing a scrollable box — check the
        // box, not just the declaration, so `max-height` + `auto` is caught.
        nestedScroll: /auto|scroll/.test(is.overflowY) && inner.scrollHeight > inner.clientHeight + 1,
        killers,
        bodyIsScrollContainer: /hidden|auto|scroll/.test(getComputedStyle(document.body).overflowY)
          && document.body.scrollHeight > document.body.clientHeight,
        // The sidebar's LAST module — the consultation CTA. Mode 2 exists so
        // that this is reachable; it is asserted below, not assumed.
        lastModuleHeight: inner.lastElementChild
          ? Math.round(inner.lastElementChild.getBoundingClientRect().height) : 0,
      }
    }, { TOP_GAP, BOTTOM_GAP })

    if (!base) { check(label, tag, 'sidebar exists', false, 'no .gcalls-post-aside / .gcalls-article-layout'); await page.close(); continue }

    /* ── structure, identical at every size ───────────────────────────── */
    check(label, tag, 'exactly one contents list', base.tocCount <= 1, base.tocCount)
    check(label, tag, 'contents list is not in the sidebar', !base.tocInSidebar, 'TOC found inside the aside')
    check(label, tag, 'sidebar never uses position: fixed', base.position !== 'fixed', base.position)
    check(label, tag, 'no nested sidebar scrollbar', !base.nestedScroll, `overflow-y with ${base.columnHeight}px in a shorter box`)
    check(label, tag, 'no sticky-breaking ancestor', base.killers.length === 0, base.killers.join(', '))

    const fits = base.columnHeight <= base.available
    const mode = !vp.twoColumn ? 'oneColumn' : fits ? 'short' : 'tall'
    modes[mode] += 1

    if (vp.twoColumn) {
      check(label, tag, 'sticky has room to travel', base.travel > 100, `travel ${base.travel}px`)
      check(label, tag, 'body is not a scroll container (kills sticky)', !base.bodyIsScrollContainer, '')

      /*
       * THE 0.8.8 CONTRACT. Both modes stick; nothing falls back to static.
       */
      check(label, tag, 'sticks in both modes — never static in two columns',
        base.position === 'sticky',
        `position=${base.position} column=${base.columnHeight} available=${base.available}`)

      check(label, tag, `mode flag matches measured height (${mode})`,
        base.isTall === !fits,
        `is-tall=${base.isTall} column=${base.columnHeight} available=${base.available}`)

      if (fits) {
        // MODE 1 — top anchor, below the header, positive.
        check(label, tag, 'mode 1: pinned by its top below the header',
          Math.abs(base.topUsed - (base.headerOffset + TOP_GAP)) <= TOLERANCE,
          `top=${base.topUsed} expected=${base.headerOffset + TOP_GAP}`)
      } else {
        // MODE 2 — bottom anchor, negative, derived from the measured column.
        /*
         * NOT "must be negative". A column that is taller than the space under
         * the header but still shorter than the raw viewport produces a small
         * POSITIVE anchor (measured: 50px at 1440x900 for an 826px column).
         * That is correct — it is still a bottom anchor. What defines mode 2 is
         * that the anchor sits BELOW mode 1's, so the column's foot, not its
         * head, is what comes to rest.
         */
        check(label, tag, 'mode 2: anchor sits below the top anchor',
          base.topUsed < base.headerOffset + TOP_GAP,
          `top=${base.topUsed} topAnchor=${base.headerOffset + TOP_GAP}`)
        check(label, tag, 'mode 2: bottom anchor = viewport - 24 - column',
          Math.abs(base.topUsed - base.expectedTallTop) <= TOLERANCE,
          `top=${base.topUsed} expected=${base.expectedTallTop} column=${base.columnHeight} vh=${base.viewportHeight}`)
      }
    } else {
      check(label, tag, 'sidebar is static below the two-column breakpoint',
        base.position === 'static', base.position)
      check(label, tag, 'no is-tall class outside the two-column layout',
        !base.isTall, 'is-tall present in one-column layout')
    }

    /* ── behaviour, measured while scrolling ──────────────────────────── */
    const observed = []
    for (const q of SCROLL_POINTS) {
      await page.evaluate((v) => window.scrollTo(0, (document.documentElement.scrollHeight - window.innerHeight) * v), q)
      await page.waitForTimeout(260)
      observed.push(await page.evaluate(({ BOTTOM_GAP }) => {
        const inner = document.querySelector('.gcalls-post-aside__inner')
        const i = inner.getBoundingClientRect()
        const f = document.getElementById('gcalls-footer').getBoundingClientRect()
        const layout = document.querySelector('.gcalls-article-layout').getBoundingClientRect()
        const body = document.querySelector('.gcalls-article__body').getBoundingClientRect()
        const last = inner.lastElementChild ? inner.lastElementChild.getBoundingClientRect() : null
        return {
          top: Math.round(i.top),
          bottom: Math.round(i.bottom),
          // Pinned by the bottom: the column's foot resting on the gap.
          bottomPinned: Math.abs(i.bottom - (window.innerHeight - BOTTOM_GAP)) <= 6,
          topPinned: i.top >= 0 && i.top < 220,
          // Does the column still cover part of the viewport at all?
          inViewport: i.bottom > 0 && i.top < window.innerHeight,
          overlapsFooter: i.bottom > f.top + 1,
          /*
           * Stacking, not geometry. A tall column's head legitimately passes
           * UNDER the header as it scrolls — the header is opaque and paints
           * over it. The failure worth catching is the opposite: the column
           * painting OVER the header, which is what a `fixed`/z-index mistake
           * does. So probe the pixel: whatever owns a point inside the header
           * band above the sidebar column must not be part of the sidebar.
           */
          coversHeader: (() => {
            const h = document.getElementById('gcalls-header')
            if (!h) return false
            const hr = h.getBoundingClientRect()
            const x = Math.round(Math.min(i.left + i.width / 2, window.innerWidth - 2))
            const y = Math.round(hr.top + hr.height / 2)
            const el = document.elementFromPoint(x, y)
            return !!el && !!el.closest && !!el.closest('.gcalls-post-aside')
          })(),
          escapesLayout: i.bottom > layout.bottom + 2,
          layoutEnded: layout.bottom < window.innerHeight,
          coversBody: i.left < body.right - 1 && i.right > body.left + 1,
          // The consultation CTA fully on screen — mode 2's whole purpose.
          lastModuleVisible: !!last && last.top >= -1 && last.bottom <= window.innerHeight + 1,
          /*
           * A column that has COME TO REST must rest below all the fixed chrome
           * above it — the WordPress admin bar and the sticky site header. The
           * admin bar alone is not the right yardstick: WordPress pushes the
           * document down by the bar's height, so an offset that ignores the bar
           * hides the column behind the HEADER, which has moved down, while the
           * bar itself is still comfortably cleared.
           *
           * Only meaningful while top-pinned: a tall column's head legitimately
           * scrolls up past everything.
           */
          underFixedChrome: (() => {
            /*
             * MODE 1 ONLY. A tall column is pinned by its FOOT, so its head
             * sitting under the header is the intended geometry, not a defect —
             * and the bottom anchor does not read the header offset at all, so
             * the admin bar cannot affect it. Measured: at 1440x900 a tall
             * column rests at top=50 under 98px of chrome, which is correct.
             * Scoping this to mode 1 is what makes it a real assertion instead
             * of a restatement of the bottom anchor.
             */
            const aside = document.querySelector('.gcalls-post-aside')
            if (aside && aside.classList.contains('is-tall')) return false
            /*
             * PINNED means resting AT THE ANCHOR, not merely "somewhere near the
             * top". A short article runs out of container before it runs out of
             * scroll, and the column then rides down with it — measured on
             * `hello-world`: tops 86, 86, 50, -484, -805, where 50 is the column
             * being carried away by the end of the layout, not held under the
             * header. Comparing against the used `top` is what separates the two.
             */
            const anchor = parseFloat(getComputedStyle(inner).top)
            if (!Number.isFinite(anchor) || Math.abs(i.top - anchor) > 2) return false
            let chromeBottom = 0
            const bar = document.getElementById('wpadminbar')
            if (bar) chromeBottom = Math.max(chromeBottom, bar.getBoundingClientRect().bottom)
            const header = document.getElementById('gcalls-header')
            if (header) {
              const hp = getComputedStyle(header).position
              if ('fixed' === hp || 'sticky' === hp) {
                chromeBottom = Math.max(chromeBottom, header.getBoundingClientRect().bottom)
              }
            }
            return i.top < chromeBottom - 2
          })(),
          horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        }
      }, { BOTTOM_GAP }))
    }

    const at = (f) => observed.map(f).join(',')

    check(label, tag, 'never overlaps the site footer', observed.every((o) => !o.overlapsFooter), at((o) => o.bottom))
    check(label, tag, 'no horizontal overflow', observed.every((o) => o.horizontalOverflow <= 0), at((o) => o.horizontalOverflow))

    if (vp.twoColumn) {
      check(label, tag, 'never escapes the article layout', observed.every((o) => !o.escapesLayout), at((o) => o.bottom))
      check(label, tag, 'never covers the article body', observed.every((o) => !o.coversBody), '')
      check(label, tag, 'a resting column clears the fixed chrome (header + admin bar)',
        observed.every((o) => !o.underFixedChrome),
        `tops ${at((o) => o.top)} — pinned underneath the header/admin bar`)
      check(label, tag, 'never paints over the site header', observed.every((o) => !o.coversHeader),
        `sidebar owns a pixel inside the header band; tops ${at((o) => o.top)}`)

      /*
       * The column must FOLLOW THE READER. Whichever mode applies, it has to be
       * on screen at every sample where its container is still going — that is
       * the single behaviour 0.8.7 failed, and it is measured, not inferred
       * from the declaration.
       */
      const abandoned = observed.filter((o) => !o.inViewport && !o.layoutEnded)
      check(label, tag, 'follows the reader for the whole article',
        abandoned.length === 0,
        `tops ${at((o) => o.top)} layoutEnded ${at((o) => (o.layoutEnded ? 'Y' : 'n'))}`)

      if (fits) {
        const engaged = observed.filter((o) => o.topPinned).length
        const ended = observed.filter((o) => o.layoutEnded).length
        check(label, tag, 'mode 1: top-pinned while the article continues',
          engaged + ended >= SCROLL_POINTS.length - 1,
          `tops ${at((o) => o.top)}`)
      } else {
        /*
         * Mode 2 scrolls naturally first and pins later, so pinning is required
         * at SOME sample, not all — and the CTA has to become fully visible,
         * which is the reader-facing promise.
         */
        check(label, tag, 'mode 2: bottom-pins once the column end is reached',
          observed.some((o) => o.bottomPinned),
          `bottoms ${at((o) => o.bottom)} viewport ${base.viewportHeight}`)
        check(label, tag, 'mode 2: the sidebar CTA becomes reachable',
          observed.some((o) => o.lastModuleVisible),
          `last-module never fully on screen; bottoms ${at((o) => o.bottom)}`)
      }
    } else {
      check(label, tag, 'one column: the sidebar scrolls away with the page',
        observed.some((o) => !o.inViewport) || base.position === 'static', base.position)
    }

    await page.close()
  }
}

await browser.close()

/*
 * Both modes must have been EXERCISED. A fixture whose sidebar happens to fit
 * everywhere would pass every assertion above while testing half the feature.
 */
if (!BREAK) {
  check('—', 'suite', 'mode 1 (short column) was exercised', modes.short > 0, `${modes.short} cases`)
  check('—', 'suite', 'mode 2 (tall column) was exercised', modes.tall > 0, `${modes.tall} cases`)
}

const summary = {
  generatedAt: new Date().toISOString(),
  base: BASE,
  breakCase: BREAK,
  adminBar: ADMINBAR,
  posts: posts.length,
  viewports: VIEWPORTS.map((v) => `${v.width}x${v.height}`),
  scrollPoints: SCROLL_POINTS,
  modeCases: modes,
  checks: rows.length,
  passed: rows.filter((r) => r.pass).length,
  failed: failures.length,
  failures: failures.slice(0, 60),
}
fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, JSON.stringify(summary, null, 2))

console.log(`blog-smart-sticky-audit: ${summary.passed}/${summary.checks} checks — ${posts.length} post(s) × ${VIEWPORTS.length} viewports × ${SCROLL_POINTS.length} scroll points`)
console.log(`  modes exercised: short ${modes.short}, tall ${modes.tall}, one-column ${modes.oneColumn}`)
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
console.log('PASS — the sidebar sticks in both modes, reaches its CTA, and stops before the footer.')
