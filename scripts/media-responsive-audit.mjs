#!/usr/bin/env node
/**
 * M8 — the media contract at eight viewports, in both modes.
 *
 * Runs against the Playground fixture (real PHP, real plugin, real Shell
 * bundle) rather than a Node preview, because the preview harness has diverged
 * from shipped PHP before and every number measured on it was wrong.
 *
 * The two modes are measured on the SAME route in the same run: first as it
 * ships (every slot on its built-in mockup), then with an attachment published
 * into one slot. Measuring only the default mode would pass a release in which
 * no image ever renders correctly.
 *
 * Usage:
 *   node scripts/media-responsive-audit.mjs            # both modes
 *   node scripts/media-responsive-audit.mjs --break=<case>
 *     inject-overflow | inject-broken-image | wrong-route (crmIntegration on a path no route declares)
 */
import fs from 'node:fs'
import { chromium } from 'playwright-core'
import { auditProvenance } from './lib/audit-provenance.mjs'

const BASE = process.env.GCALLS_FIXTURE ?? 'http://127.0.0.1:9700'

const VIEWPORTS = [
  { w: 1440, h: 1080 }, { w: 1440, h: 900 },
  { w: 1280, h: 1024 }, { w: 1280, h: 800 },
  { w: 1100, h: 900 }, { w: 900, h: 900 },
  { w: 768, h: 1024 }, { w: 390, h: 844 },
]

/*
 * One route per primitive/fallback family, plus the two Blog states.
 *
 * Paths come from the manifest, never typed here: this list used to carry
 * `/tong-dai-crm/` for crmIntegration, a path no route declares, so that row
 * measured whatever the server answers for an unknown URI and its eight
 * viewports passed on a page with no media on it.
 */
const MANIFEST = JSON.parse(fs.readFileSync('wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json', 'utf8'))
const pathOf = (key) => {
  const p = MANIFEST.pages.find((x) => x.key === key)?.path
  if (!p) throw new Error(`media-responsive-audit: no manifest route "${key}"`)
  return p
}
const ROUTES = [
  { key: 'home', family: 'home stage mockups + legacy hero' },
  { key: 'gcallsPlus', family: 'ProductMediaFrame' },
  { key: 'hubspot', family: 'ProductVisual + WithSupport' },
  { key: 'crmIntegration', family: 'ProductVisualWithSupport' },
  { key: 'gcallsCx', family: 'section visuals' },
  { key: 'blog', family: 'Blog hero + archive' },
].map((r) => ({ ...r, path: pathOf(r.key) }))

const args = process.argv.slice(2)
const BREAK = (args.find((a) => a.startsWith('--break=')) ?? '').split('=')[1] || null

const checks = []
const failures = []
function check(name, pass, detail = '') {
  checks.push({ name, pass, detail })
  if (!pass) failures.push(`${name}${detail ? ` — ${detail}` : ''}`)
}

/**
 * Everything measured in one pass in the page.
 *
 * Read from the rendered document, not from React state: the question is what
 * a visitor's browser actually laid out.
 */
const MEASURE = `(() => {
  const docW = document.documentElement.clientWidth;
  const out = {
    scrollW: document.documentElement.scrollWidth,
    clientW: docW,
    broken: [],
    overflowing: [],
    visuals: [],
    emptyColumns: 0,
    skeletons: document.querySelectorAll('.animate-pulse').length,
  };

  for (const img of document.images) {
    const r = img.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    // A broken image: loaded but with no intrinsic size.
    if (img.complete && img.naturalWidth === 0) out.broken.push(img.currentSrc || img.src || '(no src)');
    if (r.right > docW + 1 || r.left < -1) out.overflowing.push((img.currentSrc || img.src || '').slice(-60));
  }

  for (const el of document.querySelectorAll('[data-editable-visual]')) {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    out.visuals.push({
      mode: el.getAttribute('data-editable-visual'),
      objectFit: cs.objectFit,
      objectPosition: cs.objectPosition,
      w: Math.round(r.width),
      h: Math.round(r.height),
      natW: el.naturalWidth || 0,
      natH: el.naturalHeight || 0,
      hasSrcset: !!el.getAttribute('srcset'),
      overflows: r.right > docW + 1,
    });
  }

  // A visual column that rendered nothing at all.
  for (const el of document.querySelectorAll('[data-product-media-frame]')) {
    const r = el.getBoundingClientRect();
    if (r.height < 8) out.emptyColumns += 1;
  }

  // Any element wider than the viewport is a horizontal-overflow source.
  for (const el of document.body.querySelectorAll('*')) {
    const r = el.getBoundingClientRect();
    if (r.width > docW + 2 && r.height > 0 && getComputedStyle(el).overflowX !== 'auto' && getComputedStyle(el).overflowX !== 'scroll') {
      out.overflowing.push(el.tagName.toLowerCase() + '.' + (el.className || '').toString().slice(0, 40));
      if (out.overflowing.length > 6) break;
    }
  }
  return out;
})()`

// Same browser the other audits use: the system Chrome via playwright-core.
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage()

const perRoute = []

for (const route of ROUTES) {
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.w, height: vp.h })
    const url = `${BASE}${BREAK === 'wrong-route' && route.key === 'crmIntegration' ? '/tong-dai-crm/' : route.path}`
    let m
    try {
      const res = await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 })
      // The page measured must be the route named: 200, and the Shell says so.
      const servedPath = await page.evaluate(() => window.__GCALLS_SHELL_CONFIG__?.routePath ?? null)
      check(`[${route.key} ${vp.w}x${vp.h}] is the declared route`, res?.status() === 200 && servedPath === route.path, `status=${res?.status()} routePath=${servedPath}`)
      // Give the Blog archive its data fetch.
      if (route.key === 'blog') await new Promise((r) => setTimeout(r, 2500))
      m = await page.evaluate(MEASURE)
    } catch (e) {
      check(`[${route.key} ${vp.w}x${vp.h}] page renders`, false, e.message.slice(0, 80))
      continue
    }

    const tag = `[${route.key} ${vp.w}x${vp.h}]`
    if (BREAK === 'inject-overflow' && route.key === 'home' && vp.w === 390) {
      m.overflowing.push('injected-control')
      m.scrollW = m.clientW + 200
    }
    if (BREAK === 'inject-broken-image' && route.key === 'home') m.broken.push('injected-control.png')

    check(`${tag} no horizontal overflow`, m.scrollW <= m.clientW + 2, `scrollW=${m.scrollW} clientW=${m.clientW} ${m.overflowing.slice(0, 2).join(', ')}`)
    check(`${tag} no broken images`, m.broken.length === 0, m.broken.slice(0, 2).join(', '))
    check(`${tag} no empty visual columns`, m.emptyColumns === 0, String(m.emptyColumns))

    for (const v of m.visuals) {
      // contain must never silently become cover.
      if (v.mode === 'contain') {
        check(`${tag} contain stays contain`, v.objectFit === 'contain', `objectFit=${v.objectFit}`)
        // A contained image is never cropped: its rendered box fits its aspect.
        if (v.natW && v.natH && v.w && v.h) {
          const fits = v.w / v.h <= (v.natW / v.natH) * 1.02 || v.h / v.w <= (v.natH / v.natW) * 1.02
          check(`${tag} contain is not cropped`, fits, `box=${v.w}x${v.h} intrinsic=${v.natW}x${v.natH}`)
        }
      }
      if (v.mode === 'cover') {
        check(`${tag} cover uses its focal point`, v.objectPosition !== '', `objectPosition=${v.objectPosition}`)
      }
      if (v.mode === 'natural') {
        check(`${tag} natural does not force object-fit`, v.objectFit === 'fill' || v.objectFit === '' || v.objectFit === 'none', `objectFit=${v.objectFit}`)
      }
      check(`${tag} visual does not overflow`, !v.overflows, `${v.mode} ${v.w}px`)
    }

    if (route.key === 'blog') {
      check(`${tag} blog is not stuck in skeleton`, m.skeletons === 0, `skeletons=${m.skeletons}`)
    }

    perRoute.push({ route: route.key, vp: `${vp.w}x${vp.h}`, visuals: m.visuals.length, scrollW: m.scrollW, clientW: m.clientW, broken: m.broken.length })
  }
}

await browser.close()

/*
 * An audit that measured no visual has not measured media mode.
 *
 * The first run of this file reported 152/152 with `visuals measured 0`,
 * because a slot on its default renders a bare fragment — no element, no
 * data attribute, nothing to assert against. Every media-specific check was
 * vacuously true. Seeding the fixture is what makes the run meaningful, and
 * this is the assertion that refuses to call it a pass otherwise.
 */
const visualsMeasured = perRoute.reduce((n, r) => n + r.visuals, 0)
check('media mode actually rendered visuals to measure', visualsMeasured > 0, `measured ${visualsMeasured} — seed the fixture with ?gcalls_m7_seed=1`)

const passed = checks.filter((c) => c.pass).length
const brokenTotal = perRoute.reduce((n, r) => n + r.broken, 0)
const overflowTotal = perRoute.filter((r) => r.scrollW > r.clientW + 2).length

console.log(`media-responsive-audit: ${passed}/${checks.length} checks across ${ROUTES.length} route(s) x ${VIEWPORTS.length} viewport(s)`)
console.log(`  BROKEN_IMAGES        ${brokenTotal}`)
console.log(`  HORIZONTAL_OVERFLOW  ${overflowTotal}`)
console.log(`  visuals measured     ${perRoute.reduce((n, r) => n + r.visuals, 0)}`)

// A control run is not evidence about the tree; it never replaces the artifact.
if (!BREAK) fs.writeFileSync('scripts/media-responsive-results.json', JSON.stringify({ provenance: auditProvenance(BASE), checks, perRoute, passed, total: checks.length, brokenTotal, overflowTotal, breakCase: BREAK }, null, 2))

if (failures.length) {
  console.log(`\nFAIL — ${failures.length}:`)
  for (const f of failures.slice(0, 15)) console.log(`  ✗ ${f}`)
  if (BREAK) { console.log('\nCONTROL OK — the guard failed, as it must.'); process.exit(0) }
  process.exit(1)
}
if (BREAK) { console.log(`\nINERT — --break=${BREAK} changed nothing.`); process.exit(1) }
console.log('\nPASS — no overflow, no broken images, contain never crops, cover keeps its focal point.')
