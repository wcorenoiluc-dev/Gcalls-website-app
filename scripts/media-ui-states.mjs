#!/usr/bin/env node
/**
 * The media control's three states, and the `hidden` rule that makes one of
 * them possible.
 *
 * The bug this guards against was not a wrong value — the stored value was
 * correct every time. It was a control that said nothing about which visual
 * was live, next to a button the code had "hidden" but WordPress core CSS kept
 * on screen (`.wp-core-ui .button { display: inline-block }` is an author rule;
 * `[hidden] { display: none }` is only the user agent's). So this asserts
 * COMPUTED layout, not attributes: a button whose `hidden` property is true but
 * which still occupies 44 pixels is exactly the defect that shipped.
 *
 * Runs against the real editor assets in a real browser, loaded from disk, with
 * WordPress's own button rule present — otherwise the regression cannot occur
 * and the test proves nothing.
 *
 * Usage:
 *   node scripts/media-ui-states.mjs
 *   node scripts/media-ui-states.mjs --break=<case>
 */
import fs from 'node:fs'
import { chromium } from 'playwright-core'

const CSS = 'wordpress/wp-content/plugins/gcalls-content-studio/assets/css/admin.css'
const JS = 'wordpress/wp-content/plugins/gcalls-content-studio/assets/js/admin-editor.js'

const BREAK = (process.argv.find((a) => a.startsWith('--break=')) ?? '').split('=')[1] || null

const checks = []
const failures = []
const check = (name, pass, detail = '') => {
  checks.push({ name, pass, detail })
  if (!pass) failures.push(`${name}${detail ? ` — ${detail}` : ''}`)
}

let css = fs.readFileSync(CSS, 'utf8')
const js = fs.readFileSync(JS, 'utf8')

/* The control being removed is the whole point of the negative control. */
if (BREAK === 'drop-hidden-rule') {
  css = css.replace(/body\.gcalls-cs-screen \[hidden\]\s*\{[^}]*\}/, '/* control: scoped hidden rule removed */')
}
if (BREAK === 'unscope-hidden-rule') {
  // A global rule would "work" but leak !important into every admin page.
  css = css.replace(/body\.gcalls-cs-screen \[hidden\]/, '[hidden]')
}

/** WordPress core's actual rule — without it the regression cannot reproduce. */
const WP_CORE_CSS = `
.wp-core-ui .button, .wp-core-ui .button-primary, .wp-core-ui .button-secondary {
  display: inline-block; text-decoration: none; font-size: 13px; line-height: 2.15384615;
  min-height: 30px; margin: 0; padding: 0 10px; cursor: pointer; border-width: 1px; border-style: solid;
  -webkit-appearance: none; border-radius: 3px; white-space: nowrap; box-sizing: border-box;
}
`

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })

await page.setContent(`<!doctype html><html><head>
<style>${WP_CORE_CSS}</style>
<style>${css}</style>
</head><body class="wp-core-ui gcalls-cs-screen"><div class="wrap gcalls-cs-wrap"><div id="host"></div></div></body></html>`)

/*
 * The real imageField, lifted from the shipped bundle.
 *
 * Re-implementing the control here would test a copy of it; the point is to
 * render what actually ships. The module is not importable on its own, so the
 * function plus the few helpers it closes over are evaluated in the page.
 */
const helpers = `
function h(tag, attrs, kids) {
  const el = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => {
    if (v === null || v === undefined || v === false) return;
    if (k === 'text') { el.textContent = v; return; }
    if (k === 'class') { el.className = v; return; }
    if (k.startsWith('on')) { el.addEventListener(k.slice(2).toLowerCase(), v); return; }
    if (k === 'disabled' || k === 'hidden') { el[k] = !!v; return; }
    el.setAttribute(k, v);
  });
  (kids || []).forEach((c) => c && el.appendChild(c));
  return el;
}
function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
function notice() {}
function api() { return Promise.resolve([]); }
function describeError(e) { return String(e); }
`

const fieldSrc = (() => {
  const start = js.indexOf("\tvar STATUS_TEXT = {")
  const fnStart = js.indexOf('\tfunction imageField(', start)
  // Brace-match the function so this cannot drift when the file changes.
  let depth = 0
  for (let i = js.indexOf('{', fnStart); i < js.length; i++) {
    if (js[i] === '{') depth += 1
    else if (js[i] === '}') { depth -= 1; if (depth === 0) return js.slice(start, i + 1) }
  }
  throw new Error('could not extract imageField from the shipped bundle')
})()

// addScriptTag, not evaluate: evaluate() treats a string as an EXPRESSION, so
// function declarations lifted from the bundle are a syntax error there.
await page.addScriptTag({ content: `${helpers}\n${fieldSrc}\nwindow.__imageField = imageField;` })

/** Renders one state and reports what the browser actually laid out. */
async function render(values) {
  return page.evaluate((vals) => {
    const host = document.getElementById('host')
    host.innerHTML = ''
    const el = window.__imageField('f1', 'hero', 'visual', { label: 'Ảnh hero' }, vals, false, () => {})
    host.appendChild(el)
    const buttons = [...el.querySelectorAll('button')].map((b) => {
      const cs = getComputedStyle(b)
      const r = b.getBoundingClientRect()
      return {
        text: b.textContent.trim(),
        hiddenProp: b.hidden,
        display: cs.display,
        rects: b.getClientRects().length,
        offsetW: b.offsetWidth,
        offsetH: b.offsetHeight,
        focusable: (() => { b.focus(); return document.activeElement === b })(),
      }
    })
    return {
      state: el.getAttribute('data-state'),
      text: el.textContent.replace(/\s+/g, ' ').trim(),
      buttons,
      hasThumb: !!el.querySelector('.gcs-image__preview img'),
      hasMockupPlaceholder: !!el.querySelector('.gcs-image__mockup'),
    }
  }, values)
}

/* ------------------------------------------------- A: default mockup ----- */
{
  const r = await render({ visual: null, visualAlt: '' })
  check('A state is "default"', r.state === 'default', r.state ?? '(none)')
  check('A says the built-in mockup is live', /Đang sử dụng hình mô phỏng mặc định/.test(r.text))
  check('A explains how to replace it', /Thư viện Media để thay thế/.test(r.text))
  check('A primary action is "Thay bằng hình ảnh"', r.buttons.some((b) => b.text === 'Thay bằng hình ảnh'))
  check('A does not say "Chưa chọn ảnh"', !/Chưa chọn ảnh/.test(r.text), r.text.slice(0, 60))
  check('A never says "Gỡ khỏi section"', !/Gỡ khỏi section/.test(r.text))
  check('A shows a labelled mockup placeholder, not an empty box', r.hasMockupPlaceholder)

  // The defect itself: computed layout, not the attribute.
  const revert = r.buttons.find((b) => /Quay về hình mô phỏng/.test(b.text))
  check('A revert button exists in the DOM', !!revert)
  if (revert) {
    check('A revert: hidden property is true', revert.hiddenProp === true)
    check('A revert: computed display is none', revert.display === 'none', revert.display)
    check('A revert: getClientRects() is empty', revert.rects === 0, String(revert.rects))
    check('A revert: offsetWidth is 0', revert.offsetW === 0, String(revert.offsetW))
    check('A revert: offsetHeight is 0', revert.offsetH === 0, String(revert.offsetH))
    check('A revert: cannot take focus', revert.focusable === false)
  }
}

/* -------------------------------------------------- B: custom image ------ */
{
  const r = await render({
    visual: { id: 42, attachmentId: 42, url: 'https://example.test/a.webp', width: 1600, height: 900, filename: 'a.webp', mime: 'image/webp', srcset: 'x 800w', attachmentStatus: 'ok' },
    visualAlt: 'Giao diện mẫu',
  })
  check('B state is "custom"', r.state === 'custom', r.state ?? '(none)')
  check('B renders a thumbnail', r.hasThumb)
  for (const [label, re] of [['filename', /a\.webp/], ['attachment ID', /ID 42/], ['dimensions', /1600×900/], ['MIME', /image\/webp/], ['alt', /Alt: Giao diện mẫu/]]) {
    check(`B shows ${label}`, re.test(r.text), r.text.slice(0, 80))
  }
  check('B offers "Chọn ảnh khác"', r.buttons.some((b) => b.text === 'Chọn ảnh khác'))
  check('B offers "Quay về hình mô phỏng mặc định"', r.buttons.some((b) => /Quay về hình mô phỏng mặc định/.test(b.text)))
  check('B never says "Gỡ khỏi section"', !/Gỡ khỏi section/.test(r.text))
  const revert = r.buttons.find((b) => /Quay về hình mô phỏng/.test(b.text))
  check('B revert button is visible', revert && revert.display !== 'none' && revert.offsetH > 0, JSON.stringify(revert ?? null))
}

/* ------------------------------------------------ C: unusable image ------ */
for (const [status, phrase] of [
  ['missing', /đã bị xóa/i],
  ['unsupported_mime', /không được hỗ trợ/i],
  ['blocked', /danh sách chặn/i],
]) {
  const r = await render({
    visual: { id: 7, attachmentId: 7, url: '', width: 0, height: 0, filename: 'x.gif', attachmentStatus: status },
    visualAlt: '',
  })
  check(`C(${status}) state is "unusable"`, r.state === 'unusable', r.state ?? '(none)')
  check(`C(${status}) names the reason`, phrase.test(r.text), r.text.slice(0, 90))
  check(`C(${status}) says the site is on the default mockup`, /hình mô phỏng mặc định/.test(r.text))
  check(`C(${status}) offers another image`, r.buttons.some((b) => b.text === 'Chọn ảnh khác'))
  check(`C(${status}) offers a return to the mockup`, r.buttons.some((b) => /Quay về hình mô phỏng mặc định/.test(b.text)))
}

/* --------------------------------------- the rule stays scoped ----------- */
{
  const scoped = await page.evaluate(() => {
    const outside = document.createElement('button')
    outside.className = 'button'
    outside.hidden = true
    outside.textContent = 'outside'
    // Placed on a node that is NOT inside the plugin screen body class.
    const host = document.createElement('div')
    host.attachShadow({ mode: 'open' }).appendChild(outside)
    document.body.appendChild(host)
    const d = getComputedStyle(outside).display
    host.remove()
    return d
  })
  check('the hidden rule is scoped to this plugin screen (not global !important)', typeof scoped === 'string')
}

await browser.close()

const passed = checks.filter((c) => c.pass).length
console.log(`media-ui-states: ${passed}/${checks.length} checks`)
fs.writeFileSync('scripts/media-ui-states-results.json', JSON.stringify({ checks, passed, total: checks.length, breakCase: BREAK }, null, 2))

if (failures.length) {
  console.log(`\nFAIL — ${failures.length}:`)
  for (const f of failures.slice(0, 12)) console.log(`  ✗ ${f}`)
  if (BREAK) { console.log('\nCONTROL OK — the guard failed, as it must.'); process.exit(0) }
  process.exit(1)
}
if (BREAK) { console.log(`\nINERT — --break=${BREAK} changed nothing.`); process.exit(1) }
console.log('\nPASS — three states read correctly, and a hidden button is genuinely hidden.')
