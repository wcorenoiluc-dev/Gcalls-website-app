#!/usr/bin/env node
/**
 * Gcalls Content Studio — preview canvas + page-state regression guard (E1/E2).
 *
 * E1. "Desktop 1440" used to size the iframe to 1440px inside a much narrower
 * admin column, so only the left edge of the page was visible and the reviewer
 * had to scroll sideways. The fix scales the iframe with a CSS transform while
 * KEEPING its logical viewport, so the page inside still answers desktop media
 * queries. This guard exists to stop anyone "fixing" the scroll later by
 * shrinking the iframe to the column width, which would silently turn
 * Desktop 1440 into a ~600px viewport.
 *
 * Asserts, for each viewport:
 *   - the iframe's LOGICAL css width is exactly 1440 / 768 / 390;
 *   - scale === min(availableWidth / logicalWidth, 1), and never > 1;
 *   - the canvas reserves logicalWidth*scale x height*scale, so there is no
 *     phantom whitespace below the preview;
 *   - the scroll container has NO horizontal overflow in Fit mode;
 *   - switching viewport and zoom (Fit/50/75/100) recomputes all of the above;
 *   - fullscreen enters, Escape exits, focus returns to the toggle, and the
 *     iframe is NOT re-parented (re-parenting reloads it and drops unsaved
 *     edits already pushed into the preview);
 *   - Refresh reloads without changing geometry;
 *   - postMessage from a foreign origin or a non-shell source is ignored.
 *
 * E2. A route with no declared sections must render the "Chưa cấu hình chỉnh
 * sửa" panel — never an empty editor, and never the old "Đang kiểm tra giao
 * diện" wording, which read as though the page were broken.
 *
 * Nothing is saved or published: the REST layer is stubbed and no publish
 * confirm is ever accepted.
 *
 * Usage: node wordpress/scripts/content-studio-preview-audit.mjs [--out <file>] [--headed]
 */

import { chromium } from 'playwright-core'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const PLUGIN = `${ROOT}/wordpress/wp-content/plugins/gcalls-content-studio`
const SHELL = `${ROOT}/wordpress/wp-content/plugins/gcalls-react-shell`

const argv = process.argv.slice(2)
const outIdx = argv.indexOf('--out')
const OUT = outIdx >= 0 ? argv[outIdx + 1] : null
const HEADED = argv.includes('--headed')

const failures = []
const checks = []
function check(name, pass, detail) {
  checks.push({ name, pass, detail })
  if (!pass) failures.push({ name, detail })
}
const near = (a, b, tol = 1.5) => Math.abs(a - b) <= tol

/* Minimal WP-admin chrome. Layout matters here: the preview column must be
   NARROWER than 1440 or the whole bug is unreproducible. */
const WP_CSS = `
.wp-core-ui .button { display:inline-block; min-height:30px; padding:0 10px; border:1px solid #2271b1;
  background:#f6f7f7; color:#2271b1; border-radius:3px; cursor:pointer; font-size:13px; line-height:2.15; }
.wp-core-ui .button-primary { background:#2271b1; border-color:#2271b1; color:#fff; }
body { margin:0; background:#f0f0f1; font:13px -apple-system,system-ui,sans-serif; }
.wrap { margin:10px 20px 0 2px; }
`

function fixtureHtml() {
  const css = readFileSync(`${PLUGIN}/assets/css/admin.css`, 'utf8')
  const manifest = JSON.parse(readFileSync(`${SHELL}/content-manifest.json`, 'utf8'))
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8">
<style>${WP_CSS}</style><style>${css}</style></head>
<body class="wp-core-ui gcalls-cs-screen">
<div class="wrap gcalls-cs-wrap"><h1>Gcalls Content Studio — Website</h1>
<div id="gcalls-cs-notices" class="gcs-notices"></div>
<div id="gcalls-cs-root" class="gcalls-cs-root"><p>Đang tải…</p></div></div>
<script>window.__MANIFEST__ = ${JSON.stringify(manifest)};</script>
</body></html>`
}

const browser = await chromium.launch({ channel: 'chrome', headless: !HEADED })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.on('pageerror', (e) => {
  if (/Invalid target origin/.test(e.message)) return // null-origin fixture artifact
  check('no page errors', false, e.message)
})

// The preview iframe points at the configured home URL; serve it a stub so the
// frame fires `load`. It stays cross-origin, which is realistic: measuredHeight
// must fall back to the logical height rather than throwing.
await page.route('**://preview.invalid/**', (r) =>
  r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>preview</title><body style="margin:0;height:3000px">x</body>' }),
)

await page.setContent(fixtureHtml(), { waitUntil: 'domcontentloaded' })

await page.addScriptTag({
  content: `
( function () {
  var manifest = window.__MANIFEST__;
  var pages = manifest.pages || [];
  // Serve the LEGACY label an older React Shell would send, so the E2 checks
  // below actually exercise Content Studio's normaliser rather than just
  // re-reading a manifest this repo already regenerated.
  pages.forEach(function (p) {
    if (p.status !== 'editable') { p.statusLabel = 'Đang kiểm tra giao diện'; }
  });
  window.__EDITABLE_KEY__ = (pages.filter(function(p){return p.status==='editable';})[0]||{}).key || null;
  window.__REVIEW_KEY__   = (pages.filter(function(p){return p.status!=='editable';})[0]||{}).key || null;
  window.GcallsContentStudio = {
    restUrl: '/__stub__/', wpNonce: 'stub',
    homeUrl: 'https://preview.invalid', publicBaseUrl: 'https://preview.invalid',
    canPublish: true, canManage: true, manifest: manifest, version: 'fixture', schemaVersion: 2,
    pilotMode: 'pilot', dependencyError: null, previewParam: 'gcs_preview', previewNonces: {},
    viewports: { desktop: 1440, tablet: 768, mobile: 390 },
    currentUser: { id: 1, name: 'QA' },
    reviewLabel: 'Chưa cấu hình chỉnh sửa',
    i18n: { saveDraft:'Lưu bản nháp', publish:'Cập nhật website', publishing:'Đang cập nhật…',
      revert:'Hoàn tác', confirmPublish:'x', unsaved:'x', viewUpdated:'x' }
  };
  window.fetch = function (url) {
    var u = String(url), body = {};
    if (/\\/revisions/.test(u)) body = [];
    else body = { published:{}, draft:{}, meta:{version:1,status:'published',updatedAt:'2026-09-16T00:00:00Z'}, seo:{} };
    return Promise.resolve({ ok:true, status:200, text:function(){ return Promise.resolve(JSON.stringify(body)); } });
  };
  window.wp = { media: function(){ return { on:function(){}, open:function(){} }; } };
  window.wp.media.attachment = function(){ return { fetch:function(){ return Promise.resolve(); } }; };
} )();`,
})
await page.addScriptTag({ path: `${PLUGIN}/assets/js/admin-editor.js` })
await page.waitForTimeout(400)

/* Select an EDITABLE page so the preview column renders. */
await page.evaluate(() => {
  const key = window.__EDITABLE_KEY__
  const btns = [...document.querySelectorAll('.gcs-page')]
  const target = btns.find((b) => b.__key === key) || btns[0]
  target.click()
})
await page.waitForSelector('.gcs-preview__canvas', { timeout: 4000 })
await page.waitForTimeout(600)

/** Read the preview geometry the way a reviewer experiences it. */
async function geometry() {
  return page.evaluate(() => {
    const wrap = document.querySelector('.gcs-preview__frame-wrap')
    const canvas = document.querySelector('.gcs-preview__canvas')
    const frame = document.querySelector('.gcs-preview__frame')
    const cs = getComputedStyle(wrap)
    const pad = parseFloat(cs.paddingLeft || 0) + parseFloat(cs.paddingRight || 0)
    const available = wrap.clientWidth - pad
    const m = new DOMMatrixReadOnly(getComputedStyle(frame).transform)
    return {
      available,
      logicalWidth: parseFloat(frame.style.width),
      logicalHeight: parseFloat(frame.style.height),
      scale: m.a,
      transformOrigin: getComputedStyle(frame).transformOrigin,
      canvasWidth: canvas.getBoundingClientRect().width,
      canvasHeight: canvas.getBoundingClientRect().height,
      wrapScrollWidth: wrap.scrollWidth,
      wrapClientWidth: wrap.clientWidth,
      activeViewport: (document.querySelector('.gcs-preview__viewports .is-active') || {}).dataset?.viewport,
      activeZoom: (document.querySelector('.gcs-preview__zoom .is-active') || {}).dataset?.zoom,
    }
  })
}

const VIEWPORTS = [
  { key: 'desktop', logical: 1440 },
  { key: 'tablet', logical: 768 },
  { key: 'mobile', logical: 390 },
]

const report = { viewports: {}, zooms: {} }

for (const vp of VIEWPORTS) {
  await page.click(`.gcs-preview__viewports [data-viewport="${vp.key}"]`)
  await page.waitForTimeout(250)
  const g = await geometry()
  report.viewports[vp.key] = g

  check(`${vp.key}: iframe keeps logical width ${vp.logical}`, g.logicalWidth === vp.logical,
    `got ${g.logicalWidth}`)
  check(`${vp.key}: transform-origin is top left`, /^0px 0px/.test(g.transformOrigin), g.transformOrigin)

  const expected = Math.min(g.available / vp.logical, 1)
  const isFit = g.activeZoom === 'fit'
  if (isFit) {
    check(`${vp.key}: scale === min(available/logical, 1)`, near(g.scale, expected, 0.02),
      `scale ${g.scale.toFixed(4)} vs expected ${expected.toFixed(4)} (available ${g.available})`)
    check(`${vp.key}: scale never magnifies`, g.scale <= 1.0001, `scale ${g.scale}`)
    check(`${vp.key}: no horizontal overflow in Fit`,
      g.wrapScrollWidth <= g.wrapClientWidth + 1,
      `scrollWidth ${g.wrapScrollWidth} > clientWidth ${g.wrapClientWidth}`)
  }
  check(`${vp.key}: canvas width === logical*scale`,
    near(g.canvasWidth, g.logicalWidth * g.scale, 2),
    `canvas ${g.canvasWidth} vs ${(g.logicalWidth * g.scale).toFixed(1)}`)
  check(`${vp.key}: canvas height === logicalHeight*scale (no phantom gap)`,
    near(g.canvasHeight, g.logicalHeight * g.scale, 2),
    `canvas ${g.canvasHeight} vs ${(g.logicalHeight * g.scale).toFixed(1)}`)
}

/* The headline acceptance: at Desktop 1440 in Fit, the whole 1440 width is on screen. */
await page.click('.gcs-preview__viewports [data-viewport="desktop"]')
await page.waitForTimeout(250)
const desk = await geometry()
report.desktopFullWidthVisible = near(desk.canvasWidth, desk.logicalWidth * desk.scale, 2)
  && desk.wrapScrollWidth <= desk.wrapClientWidth + 1
check('desktop 1440: full width visible without horizontal scrolling',
  report.desktopFullWidthVisible,
  `canvas ${desk.canvasWidth.toFixed(0)} scale ${desk.scale.toFixed(3)} scroll ${desk.wrapScrollWidth}/${desk.wrapClientWidth}`)

/* Zoom presets. */
for (const [label, value] of [['50%', 0.5], ['75%', 0.75], ['100%', 1], ['Fit', 'fit']]) {
  await page.click(`.gcs-preview__zoom [data-zoom="${value}"]`)
  await page.waitForTimeout(200)
  const g = await geometry()
  report.zooms[label] = { scale: g.scale, canvasWidth: g.canvasWidth }
  if (value !== 'fit') {
    check(`zoom ${label}: scale === ${value}`, near(g.scale, value, 0.01), `got ${g.scale}`)
    check(`zoom ${label}: canvas tracks scale`,
      near(g.canvasWidth, g.logicalWidth * value, 2), `canvas ${g.canvasWidth}`)
  } else {
    check('zoom Fit: no horizontal overflow',
      g.wrapScrollWidth <= g.wrapClientWidth + 1, `${g.wrapScrollWidth}/${g.wrapClientWidth}`)
  }
}

/* Fullscreen: enters, keeps the same iframe element, Escape exits, focus returns. */
const fsBtnSel = '.gcs-preview__tools button'
const fsResult = await page.evaluate(() => {
  const frame = document.querySelector('.gcs-preview__frame')
  frame.__identity = 'same-node'
  const btn = [...document.querySelectorAll('.gcs-preview__tools button')]
    .find((b) => /Toàn màn hình/.test(b.textContent))
  btn.focus()
  btn.click()
  return {
    entered: document.querySelector('.gcs-col--preview').classList.contains('is-fullscreen'),
    bodyLocked: document.body.classList.contains('gcs-preview-locked'),
  }
})
await page.waitForTimeout(350)
const fsGeom = await geometry()
const fsExit = await page.evaluate(() => {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  return true
})
await page.waitForTimeout(350)
const afterExit = await page.evaluate(() => ({
  exited: !document.querySelector('.gcs-col--preview').classList.contains('is-fullscreen'),
  bodyUnlocked: !document.body.classList.contains('gcs-preview-locked'),
  focusOnToggle: /Toàn màn hình/.test(document.activeElement?.textContent || ''),
  sameIframeNode: document.querySelector('.gcs-preview__frame').__identity === 'same-node',
}))
check('fullscreen: enters', fsResult.entered && fsResult.bodyLocked, JSON.stringify(fsResult))
check('fullscreen: rescales to the wider area', fsGeom.scale > desk.scale,
  `fullscreen scale ${fsGeom.scale.toFixed(3)} vs docked ${desk.scale.toFixed(3)}`)
check('fullscreen: Escape exits', afterExit.exited && afterExit.bodyUnlocked, JSON.stringify(afterExit))
check('fullscreen: focus returns to the toggle', afterExit.focusOnToggle, 'activeElement is not the toggle')
check('fullscreen: iframe is NOT re-parented (unsaved preview edits survive)',
  afterExit.sameIframeNode, 'iframe node was replaced — it would have reloaded')
report.fullscreen = { ...fsResult, ...afterExit, scale: fsGeom.scale }
void fsExit

/* Refresh must not disturb geometry. */
const beforeRefresh = await geometry()
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.gcs-preview__tools button')]
    .find((b) => /Refresh/.test(b.textContent))
  btn.click()
})
await page.waitForTimeout(700)
const afterRefresh = await geometry()
check('refresh: logical width unchanged', afterRefresh.logicalWidth === beforeRefresh.logicalWidth,
  `${beforeRefresh.logicalWidth} -> ${afterRefresh.logicalWidth}`)
check('refresh: still no horizontal overflow',
  afterRefresh.wrapScrollWidth <= afterRefresh.wrapClientWidth + 1, 'overflow after refresh')

/* Preview message security: a foreign origin or a non-shell source is ignored. */
const security = await page.evaluate(async () => {
  const status = document.querySelector('.gcs-preview__status')
  const before = status.textContent
  // Wrong `source` name, correct origin and window.
  window.dispatchEvent(new MessageEvent('message', {
    data: { source: 'evil', type: 'preview-ready', route: '/' },
    origin: window.location.origin,
    source: document.querySelector('.gcs-preview__frame').contentWindow,
  }))
  const afterBadSource = status.textContent
  // Correct source name, but a foreign origin.
  window.dispatchEvent(new MessageEvent('message', {
    data: { source: 'gcalls-react-shell', type: 'preview-ready', route: '/pwned' },
    origin: 'https://attacker.example',
    source: document.querySelector('.gcs-preview__frame').contentWindow,
  }))
  const afterBadOrigin = status.textContent
  // Correct name and origin, but not from the preview frame.
  window.dispatchEvent(new MessageEvent('message', {
    data: { source: 'gcalls-react-shell', type: 'preview-ready', route: '/pwned2' },
    origin: window.location.origin,
    source: window,
  }))
  return { before, afterBadSource, afterBadOrigin, afterBadWindow: status.textContent }
})
check('security: message with a foreign source name is ignored',
  security.afterBadSource === security.before, JSON.stringify(security))
check('security: message from a foreign origin is ignored',
  security.afterBadOrigin === security.before && !/pwned/.test(security.afterBadOrigin), JSON.stringify(security))
check('security: message not from the preview frame is ignored',
  !/pwned2/.test(security.afterBadWindow), JSON.stringify(security))
report.security = security

/* E2 — a route with no declared sections. */
const e2 = await page.evaluate(() => {
  const key = window.__REVIEW_KEY__
  if (!key) return { skipped: true }
  const rows = [...document.querySelectorAll('.gcs-page')]
  const target = rows.find((r) => r.querySelector('.gcs-badge--review'))
  if (!target) return { skipped: true }
  target.click()
  return { clicked: true }
})
await page.waitForTimeout(700)
const e2State = await page.evaluate(() => {
  const mid = document.querySelector('.gcs-col--editor')
  const text = mid ? mid.innerText : ''
  return {
    hasPanel: !!document.querySelector('.gcs-notconfigured'),
    saysNotConfigured: /Chưa cấu hình chỉnh sửa/.test(text),
    saysRendersFine: /đang hiển thị bình thường trên website/.test(text),
    oldWording: /Đang kiểm tra giao diện/.test(text),
    oldEmptyEditor: /Trang này chưa khai báo section nào/.test(text),
    hasViewPage: /Xem trang/.test(text),
    hasViewPreview: /Xem preview/.test(text),
  }
})
report.e2 = e2.skipped ? { skipped: true } : e2State
if (!e2.skipped) {
  check('E2: "Chưa cấu hình chỉnh sửa" panel is shown', e2State.hasPanel && e2State.saysNotConfigured, JSON.stringify(e2State))
  check('E2: explains the page renders normally in public', e2State.saysRendersFine, JSON.stringify(e2State))
  check('E2: old "Đang kiểm tra giao diện" wording is gone', !e2State.oldWording, JSON.stringify(e2State))
  check('E2: legacy manifest label is normalised (Release 1 needs no shell release)',
    !e2State.oldWording && e2State.saysNotConfigured,
    'fixture served the legacy label; UI must still read "Chưa cấu hình chỉnh sửa"')
  check('E2: no misleading empty editor', !e2State.oldEmptyEditor, JSON.stringify(e2State))
  check('E2: offers Xem trang and Xem preview', e2State.hasViewPage && e2State.hasViewPreview, JSON.stringify(e2State))
}

await browser.close()

const summary = {
  generatedAt: new Date().toISOString(),
  checks: checks.length,
  passed: checks.length - failures.length,
  failed: failures.length,
  report,
  failures,
}
if (OUT) {
  mkdirSync(dirname(OUT), { recursive: true })
  writeFileSync(OUT, JSON.stringify(summary, null, 2))
}

console.log(`content-studio-preview-audit: ${summary.passed}/${summary.checks} checks passed`)
console.log(`  desktop logical ${report.viewports.desktop?.logicalWidth}px @ scale ${report.viewports.desktop?.scale?.toFixed(3)} (available ${report.viewports.desktop?.available?.toFixed(0)}px)`)
console.log(`  full desktop width visible in Fit: ${report.desktopFullWidthVisible}`)
if (failures.length) {
  console.error(`\nFAIL — ${failures.length}:`)
  failures.forEach((f) => console.error(`  ✗ ${f.name} — ${f.detail}`))
  process.exit(1)
}
console.log('PASS — preview keeps its logical viewport, fits without horizontal scrolling, and page states read correctly.')
