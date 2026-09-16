#!/usr/bin/env node
/**
 * Resource + industry route audit (Checkpoints D1 and D2).
 *
 * One script, two modes, because the two route families share every structural
 * assertion and differ only in what each additionally requires:
 *   --mode resources   grid completeness, no placeholders, no removed section
 *   --mode industries  a unique hero visual per industry
 *
 * Routes come from the canonical routes.json, never a list typed here, so a
 * route added to the app is audited without editing this file.
 *
 * Usage:
 *   node scripts/resource-industry-audit.mjs --mode resources --serve
 *   node scripts/resource-industry-audit.mjs --mode industries --base https://…
 *   flags: --break <case>   (negative controls, see BREAKERS)
 */
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const flag = (n) => args.includes(n)
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d }

const MODE = opt('--mode', 'resources')
const SERVE = flag('--serve')
const PORT = MODE === 'industries' ? 4206 : 4205
const BASE = opt('--base', `http://localhost:${PORT}`).replace(/\/$/, '')
const BREAK = opt('--break', null)
const OUT = opt('--out', `scripts/${MODE}-audit-results.json`)

const WIDTHS = [1440, 1280, 1024, 768, 430, 390]
const DESKTOP = 1280   // four-column grids only apply from `lg` up

/* Canonical routes — the same file the shell ships. */
const ROUTES_JSON = JSON.parse(
  fs.readFileSync('wordpress/wp-content/plugins/gcalls-react-shell/routes.json', 'utf8'),
)
const ALL = Array.isArray(ROUTES_JSON) ? ROUTES_JSON : ROUTES_JSON.routes || []
const ROUTES = ALL.map((r) => r.path).filter((p) =>
  MODE === 'industries' ? /^\/nganh\// .test(p) || p === '/nganh/' : /^\/tai-nguyen\/|^\/blog\/|^\/tai-nguyen\/$/.test(p) || p === '/tai-nguyen/',
)

/*
 * Placeholder language this site is not allowed to publish.
 *
 * Split deliberately. `NEVER_OK` phrases have no legitimate use — they always
 * mean "no content here yet". The `HEADING_ONLY` phrases DO have legitimate
 * uses in prose: "Doanh nghiệp đang chuẩn bị mở rộng phạm vi sử dụng" is a
 * reader persona, and "Gcalls chưa phát hành tài liệu dạng tệp, nội dung hiện
 * nằm trên các trang Guides, Glossary, FAQ" is an honest answer to a real
 * question. Flagging those would push the site toward saying LESS that is true,
 * which is the opposite of the intent.
 *
 * So HEADING_ONLY fires only when the phrase is attached to a CONTENT noun —
 * "thư viện tài liệu đang chuẩn bị" is an empty section; "doanh nghiệp đang
 * chuẩn bị mở rộng" is a reader persona and stays.
 */
const NEVER_OK = /đang cập nhật|sẽ bổ sung|coming soon|nội dung đang được xây dựng/i
const HEADING_ONLY =
  /(nội dung|tài liệu|bài viết|thư viện|case study|ebook|hướng dẫn|danh mục)[^.\n]{0,40}(đang (được )?chuẩn bị|chưa phát hành|chưa có)|(đang (được )?chuẩn bị|chưa phát hành|chưa có)[^.\n]{0,40}(nội dung|tài liệu|bài viết|thư viện)/i
const REMOVED_SECTION = /TIÊU CHUẨN NỘI DUNG/i

const BREAKERS = {
  'three-in-four': () => {
    const grid = [...document.querySelectorAll('main ul')].find((g) => {
      const cs = getComputedStyle(g)
      return cs.display === 'grid' && cs.gridTemplateColumns.split(' ').filter(Boolean).length === 4
    })
    if (grid && grid.lastElementChild) grid.lastElementChild.remove()
  },
  'restore-content-standard': () => {
    const main = document.querySelector('main')
    if (main) main.insertAdjacentHTML('beforeend',
      '<section><p>TIÊU CHUẨN NỘI DUNG</p><h2>Một tài liệu chuyên sâu của Gcalls cần có gì</h2></section>')
  },
  'placeholder-text': () => {
    const main = document.querySelector('main')
    if (main) main.insertAdjacentHTML('beforeend', '<section><p>Nội dung đang cập nhật</p></section>')
  },
  'remove-hero-visual': () => { document.querySelector('main [role="img"][aria-label]')?.remove() },
  'duplicate-hero-visual': () => {
    // Give this page the same visual signature as another industry.
    const v = document.querySelector('main [role="img"][aria-label]')
    if (v) { v.innerHTML = '<span>IDENTICAL</span>'; v.setAttribute('aria-label', 'IDENTICAL') }
  },
  'broken-image': () => {
    const main = document.querySelector('main')
    if (main) main.insertAdjacentHTML('beforeend', '<img src="/does-not-exist-xyz.png" alt="broken">')
  },
}

let server
if (SERVE) {
  server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' })
  await new Promise((r) => setTimeout(r, 4500))
}

const failures = []
const rows = []
function check(route, width, name, pass, detail) {
  rows.push({ route, width, name, pass })
  if (!pass) failures.push({ route, width, name, detail })
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const visualSignatures = {}

for (const route of ROUTES) {
  for (const width of WIDTHS) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } })
    const consoleErrors = []
    const httpErrors = []
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/i.test(m.text())) consoleErrors.push(m.text().slice(0, 120)) })
    page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message.slice(0, 120)))
    /*
     * Third-party requests this site does not own are excluded by URL shape:
     *   /wp-json/  — absent off a WordPress origin (static preview), by design.
     *   /_osh/     — the host's OneShield edge beacon. It is injected at the
     *               edge, appears nowhere in our source or bundle, 404s when
     *               requested directly, and returns 429 purely because this
     *               audit issues requests faster than a human would.
     * Everything the site actually ships is still asserted.
     */
    const THIRD_PARTY = /\/wp-json\/|\/_osh\//
    page.on('response', (r) => { if (r.status() >= 400 && !THIRD_PARTY.test(r.url())) httpErrors.push(`${r.status()} ${r.url().slice(-60)}`) })

    const resp = await page.goto(BASE + route, { waitUntil: 'networkidle' })
    check(route, width, 'HTTP 200', resp && resp.status() === 200, `status ${resp && resp.status()}`)
    if (!resp || resp.status() !== 200) { await page.close(); continue }
    await page.waitForTimeout(350)

    if (BREAK && BREAKERS[BREAK]) { await page.evaluate(BREAKERS[BREAK]); await page.waitForTimeout(120) }

    const m = await page.evaluate(({ neverOkSrc, headingOnlySrc, removedSrc }) => {
      const main = document.querySelector('main') || document.body
      const neverOk = new RegExp(neverOkSrc, 'i')
      const headingOnly = new RegExp(headingOnlySrc, 'i')
      const removed = new RegExp(removedSrc, 'i')
      const text = main.innerText
      const headingText = [...main.querySelectorAll('h1, h2, h3, h4, li > strong, [class*=card] h3')]
        .map((h) => h.textContent || '').join(' \n ')

      /* Every multi-column grid, with its column count and visible children. */
      const grids = []
      for (const s of main.querySelectorAll('section')) {
        for (const g of s.querySelectorAll('ul, div')) {
          // A hero mockup draws its own internal grid (a pipeline board, a card
          // row). That is artwork, not a content grid, and holding it to the
          // page's column rules would fail a correct design.
          if (g.closest('[role="img"]')) continue
          const cs = getComputedStyle(g)
          if (cs.display !== 'grid') continue
          const cols = cs.gridTemplateColumns.split(' ').filter(Boolean).length
          if (cols < 2) continue
          const kids = [...g.children].filter((c) => c.getBoundingClientRect().height > 0)
          grids.push({ cols, items: kids.length,
            empty: kids.filter((c) => !c.innerText.trim()).length,
            h2: (s.querySelector('h2')?.textContent || '').trim().slice(0, 50) })
          break
        }
      }

      const imgs = [...main.querySelectorAll('img')]
      const ctas = [...main.querySelectorAll('a[data-gcalls-button]')]
      const lum = (c) => { const p = (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number).map((v) => v / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))); return 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2] }
      const contrast = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) }
      const effBg = (el) => { let n = el; while (n && n !== document.documentElement) {
        const c = getComputedStyle(n).backgroundColor; if (c && !/rgba\(0, 0, 0, 0\)/.test(c)) return c; n = n.parentElement } return 'rgb(255,255,255)' }

      const hero = main.querySelector('section')
      const visual = hero ? hero.querySelector('[role="img"][aria-label]') : null
      const heroRect = hero?.getBoundingClientRect()
      const visRect = visual?.getBoundingClientRect()
      const h1El = main.querySelector('h1')
      const h1Rect = h1El?.getBoundingClientRect()

      // Ink beyond the padding box means a clipped diacritic.
      const clipped = [...main.querySelectorAll('h1, h2, h3')].filter((h) => {
        const rg = document.createRange(); rg.selectNodeContents(h)
        const rects = [...rg.getClientRects()]; if (!rects.length) return false
        const r = h.getBoundingClientRect()
        return Math.max(...rects.map((x) => x.bottom)) > r.bottom + 0.6 || r.top - Math.min(...rects.map((x) => x.top)) > 0.6
      }).length

      return {
        h1: main.querySelectorAll('h1').length,
        header: document.querySelectorAll('header').length,
        footer: document.querySelectorAll('footer').length,
        grids,
        placeholder: neverOk.test(text) || headingOnly.test(headingText),
        placeholderSample: (text.match(neverOk) || headingText.match(headingOnly) || [''])[0],
        removedSection: removed.test(text),
        brokenImages: imgs.filter((i) => i.complete && i.naturalWidth === 0).length,
        internalHrefs: [...main.querySelectorAll('a[href^="/"]')].map((a) => a.getAttribute('href').split('#')[0].split('?')[0]),
        ctaMultiline: ctas.filter((a) => a.getClientRects().length > 1).length,
        /*
         * Contrast is only judged where the background is a solid colour this
         * probe can actually resolve. Gradient and image backgrounds are left to
         * scripts/cta-contrast-audit.mjs, which understands the CTA variants and
         * the WordPress cascade; duplicating a weaker check here produced false
         * failures on the dark CTA bands.
         */
        ctaContrastFail: ctas.filter((a) => {
          const c = getComputedStyle(a)
          let n = a, solid = null
          while (n && n !== document.documentElement) {
            const s2 = getComputedStyle(n)
            if (s2.backgroundImage && s2.backgroundImage !== 'none') return false
            if (s2.backgroundColor && !/rgba\(0, 0, 0, 0\)/.test(s2.backgroundColor)) { solid = s2.backgroundColor; break }
            n = n.parentElement
          }
          if (!solid) return false
          const fg = c.webkitTextFillColor && c.webkitTextFillColor !== 'currentcolor' ? c.webkitTextFillColor : c.color
          return contrast(fg, solid) < 4.5
        }).length,
        headingClipped: clipped,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        heroVisual: visual ? visual.getAttribute('aria-label') : null,
        visualSignature: visual ? `${visual.innerHTML.length}:${visual.querySelectorAll('*').length}` : null,
        visualCount: main.querySelectorAll('[role="img"][aria-label]').length,
        visualInsideHero: !!(visRect && heroRect && visRect.right <= heroRect.right + 1 && visRect.left >= heroRect.left - 1),
        visualOverlapsH1: !!(visRect && h1Rect && !(visRect.top > h1Rect.bottom || visRect.bottom < h1Rect.top || visRect.left > h1Rect.right || visRect.right < h1Rect.left)),
        textBeforeVisual: !!(h1Rect && visRect) ? h1Rect.top <= visRect.top : null,
      }
    }, { neverOkSrc: NEVER_OK.source, headingOnlySrc: HEADING_ONLY.source, removedSrc: REMOVED_SECTION.source })

    /* ---- shared ---- */
    check(route, width, 'exactly one H1', m.h1 === 1, `${m.h1}`)
    check(route, width, 'has a header', m.header >= 1, `${m.header}`)
    check(route, width, 'has a footer', m.footer >= 1, `${m.footer}`)
    check(route, width, 'no broken images', m.brokenImages === 0, `${m.brokenImages}`)
    check(route, width, 'no horizontal overflow', m.overflow <= 0, `${m.overflow}px`)
    check(route, width, 'no heading clipping', m.headingClipped === 0, `${m.headingClipped}`)
    check(route, width, 'no multiline CTA', m.ctaMultiline === 0, `${m.ctaMultiline}`)
    check(route, width, 'no CTA contrast failure', m.ctaContrastFail === 0, `${m.ctaContrastFail}`)
    check(route, width, 'no 4xx/5xx assets', httpErrors.length === 0, httpErrors[0] || '')
    check(route, width, 'no console errors', consoleErrors.length === 0, consoleErrors[0] || '')

    /* Internal links must resolve to a canonical route. */
    const knownPaths = new Set(ALL.map((r) => r.path))
    const unknown = m.internalHrefs.filter((h) => h && h !== '/' && !knownPaths.has(h.endsWith('/') ? h : h + '/'))
    check(route, width, 'internal links point at canonical routes', unknown.length === 0, unknown.slice(0, 3).join(', '))

    /* Grids: no visibly short row, and no empty cell. */
    const short = m.grids.filter((g) => g.items > 0 && g.items < g.cols)
    check(route, width, 'no grid row shorter than its column count',
      short.length === 0, short.map((g) => `cols=${g.cols} items=${g.items} (${g.h2})`).slice(0, 2).join('; '))
    check(route, width, 'no empty cards',
      m.grids.every((g) => g.empty === 0), 'a grid cell rendered with no content')

    if (width >= DESKTOP) {
      const four = m.grids.filter((g) => g.cols === 4)
      check(route, width, 'four-column grids carry four items',
        four.every((g) => g.items === 4), four.filter((g) => g.items !== 4).map((g) => g.h2).join('; '))
    }
    if (width === 768) {
      check(route, width, 'tablet collapses to at most two columns',
        m.grids.every((g) => g.cols <= 2), m.grids.filter((g) => g.cols > 2).map((g) => g.cols).join(','))
    }
    if (width === 390) {
      check(route, width, 'mobile is a single column',
        m.grids.every((g) => g.cols === 1), m.grids.filter((g) => g.cols !== 1).map((g) => `${g.cols}:${g.h2}`).slice(0, 2).join('; '))
    }

    if (MODE === 'resources') {
      check(route, width, 'no placeholder copy', !m.placeholder, m.placeholderSample)
      check(route, width, 'the "Tiêu chuẩn nội dung" section is gone', !m.removedSection, 'still rendered')
    }

    if (MODE === 'industries' && route !== '/nganh/') {
      check(route, width, 'hero has exactly one visual', m.visualCount === 1, `${m.visualCount}`)
      check(route, width, 'hero visual is labelled', !!m.heroVisual, 'no aria-label')
      check(route, width, 'hero visual stays inside the hero', m.visualInsideHero, 'escapes container')
      check(route, width, 'hero visual does not overlap the H1', !m.visualOverlapsH1, 'overlaps')
      if (width <= 768) {
        check(route, width, 'text comes before the visual', m.textBeforeVisual !== false, 'visual precedes the heading')
      }
      if (width === 1440 && m.visualSignature) {
        visualSignatures[route] = m.visualSignature
      }
    }

    await page.close()
  }
}

if (MODE === 'industries') {
  const sigs = Object.values(visualSignatures)
  check('(all)', 1440, 'every industry has its own visual',
    new Set(sigs).size === sigs.length,
    `${sigs.length} visuals, ${new Set(sigs).size} unique`)
  check('(all)', 1440, 'every industry detail route has a visual',
    sigs.length === ROUTES.filter((r) => r !== '/nganh/').length,
    `${sigs.length} of ${ROUTES.filter((r) => r !== '/nganh/').length}`)
}

await browser.close()
if (server) server.kill()

const summary = {
  generatedAt: new Date().toISOString(), mode: MODE, base: BASE, breakCase: BREAK,
  routes: ROUTES.length, viewports: WIDTHS,
  checks: rows.length, passed: rows.filter((r) => r.pass).length, failed: failures.length,
  visualSignatures, failures: failures.slice(0, 50),
}
fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, JSON.stringify(summary, null, 2))

console.log(`${MODE}-audit: ${summary.passed}/${summary.checks} checks across ${ROUTES.length} route(s) × ${WIDTHS.length} viewports`)
if (failures.length) {
  console.error(`\nFAIL — ${failures.length}:`)
  const seen = new Set()
  for (const f of failures) {
    const k = f.name + '|' + f.width
    if (seen.has(k)) continue
    seen.add(k)
    console.error(`  ✗ [${f.route} @${f.width}] ${f.name} — ${f.detail}`)
  }
  process.exit(1)
}
console.log('PASS')
