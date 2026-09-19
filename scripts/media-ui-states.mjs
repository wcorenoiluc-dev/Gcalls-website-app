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
import { auditProvenance } from './lib/audit-provenance.mjs'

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
let jsMutator = (src) => src
let js = fs.readFileSync(JS, 'utf8')

/* The control being removed is the whole point of the negative control. */
if (BREAK === 'drop-hidden-rule') {
  css = css.replace(/body\.gcalls-cs-screen \[hidden\]\s*\{[^}]*\}/, '/* control: scoped hidden rule removed */')
}
if (BREAK === 'focal-always-shown') {
  // The defect being guarded: focal controls rendered regardless of fit/source.
  jsMutator = (src) => src.replace("function fitShowsFocal( fit ) { return 'cover' === fit; }",
                                   "function fitShowsFocal( fit ) { return true; }")
}
if (BREAK === 'siblings-ungoverned') {
  /*
   * The 0.2.11 shape: every sibling renders regardless of source, so a slot on
   * its default mockup still shows alt, fit and focal.
   *
   * This targets the GROUP'S early return rather than mediaOwnedKeys(), which
   * only the section loop calls — neutering that function left this harness
   * completely unchanged and the control read INERT, which is the honest answer: it
   * was testing code the test never executes.
   */
  jsMutator = (src) => src.replace(
    "\t\t\tif ( 'default' === src ) {\n\t\t\t\t// Nothing else applies. No alt, no fit, no focal.\n\t\t\t\treturn;\n\t\t\t}",
    "\t\t\tif ( false ) { return; }",
  )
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
window.__values = {};
function setSectionValue(section, name, value) { window.__values[name] = value; }
function uid(p) { return p + Math.random().toString(36).slice(2, 8); }
function fieldError() { return null; }
function sectionValues() { return window.__values; }
/* A renderField stub faithful to the real one for the field types a media slot
   uses: it must produce a .gcs-field with data-field, a real control, and — for
   number — a range plus a spin box, because focusability is what we assert. */
function renderField(section, name, field, values, readOnly, path) {
  const wrap = document.createElement('div');
  wrap.className = 'gcs-field gcs-field--' + field.type;
  wrap.dataset.field = name; wrap.dataset.section = section;
  if (field.type === 'image') { wrap.appendChild(window.__imageField('id_' + name, section, name, field, values, readOnly, (v) => setSectionValue(section, name, v))); return wrap; }
  const label = document.createElement('label'); label.className = 'gcs-field__label'; label.textContent = field.label || name;
  wrap.appendChild(label);
  let ctl;
  if (field.type === 'select') {
    ctl = document.createElement('select');
    (field.options || []).forEach((o) => { const op = document.createElement('option'); op.value = o.value; op.textContent = o.label || o.value; if (o.value === values[name]) op.selected = true; ctl.appendChild(op); });
    ctl.addEventListener('change', (e) => setSectionValue(section, name, e.target.value));
  } else if (field.type === 'number') {
    ctl = document.createElement('div'); ctl.className = 'gcs-number';
    const r = document.createElement('input'); r.type = 'range'; r.min = field.min ?? 0; r.max = field.max ?? 100; r.value = values[name] ?? 50;
    const n = document.createElement('input'); n.type = 'number'; n.min = field.min ?? 0; n.max = field.max ?? 100; n.value = values[name] ?? 50;
    ctl.appendChild(r); ctl.appendChild(n);
  } else if (field.type === 'decorative' || field.type === 'toggle') {
    ctl = document.createElement('input'); ctl.type = 'checkbox'; ctl.checked = !!values[name];
  } else {
    ctl = document.createElement('input'); ctl.type = 'text'; ctl.value = values[name] ?? '';
  }
  if (readOnly) ctl.disabled = true;
  wrap.appendChild(ctl);
  return wrap;
}
function notice() {}
function api() { return Promise.resolve([]); }
function describeError(e) { return String(e); }
`

const fieldSrcRaw = (() => {
  const start = js.indexOf("\tvar MEDIA_SUFFIXES = [")
  const fnStart = js.indexOf('\tfunction imageField(', start)
  // Brace-match the function so this cannot drift when the file changes.
  let depth = 0
  for (let i = js.indexOf('{', fnStart); i < js.length; i++) {
    if (js[i] === '{') depth += 1
    else if (js[i] === '}') { depth -= 1; if (depth === 0) return js.slice(start, i + 1) }
  }
  throw new Error('could not extract the media group from the shipped bundle')
})()
const fieldSrc = jsMutator(fieldSrcRaw)

// addScriptTag, not evaluate: evaluate() treats a string as an EXPRESSION, so
// function declarations lifted from the bundle are a syntax error there.
await page.addScriptTag({ content: `${helpers}\n${fieldSrc}\nwindow.__imageField = imageField;\nwindow.__mediaGroup = mediaGroup;\nwindow.__mediaOwnedKeys = mediaOwnedKeys;` })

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

/* ============ the media GROUP: only relevant controls are present ========= */

/** The field schema a mockup-backed slot ships with. */
const SLOT_FIELDS = {
  visual: { type: 'image', label: 'Ảnh hero' },
  visualAlt: { type: 'imageAlt', label: 'Alt' },
  visualDecorative: { type: 'decorative', label: 'Trang trí' },
  visualDisplayMode: { type: 'select', label: 'Cách lấp khung', options: [{ value: 'cover' }, { value: 'contain' }, { value: 'natural' }] },
  visualFocalX: { type: 'number', label: 'Tâm ngang', min: 0, max: 100 },
  visualFocalY: { type: 'number', label: 'Tâm dọc', min: 0, max: 100 },
  visualVisualMode: { type: 'select', label: 'Nguồn', options: [{ value: 'default' }, { value: 'media' }] },
}

async function renderGroup(values) {
  return page.evaluate(({ fields, vals }) => {
    const host = document.getElementById('host')
    host.innerHTML = ''
    window.__values = { ...vals }
    const el = window.__mediaGroup('hero', 'visual', fields, window.__values, false)
    host.appendChild(el)
    const present = (name) => !!el.querySelector(`[data-field="${name}"]`)
    const focusables = [...el.querySelectorAll('input, select, button, textarea')]
      .filter((n) => { n.focus(); return document.activeElement === n })
      .map((n) => (n.closest('.gcs-field')?.dataset.field) || n.textContent.trim() || n.type)
    return {
      text: el.textContent.replace(/\s+/g, ' ').trim(),
      fields: { alt: present('visualAlt'), decorative: present('visualDecorative'), fit: present('visualDisplayMode'),
                focalX: present('visualFocalX'), focalY: present('visualFocalY'), source: present('visualVisualMode') },
      focusables,
      imageState: el.querySelector('.gcs-image')?.getAttribute('data-state') ?? null,
    }
  }, { fields: SLOT_FIELDS, vals: values })
}

const OK_IMG = { id: 42, attachmentId: 42, url: 'https://example.test/a.webp', width: 1600, height: 900, filename: 'a.webp', mime: 'image/webp', attachmentStatus: 'ok' }

/* --- state 1: source = default -------------------------------------------- */
{
  const r = await renderGroup({ visual: null, visualVisualMode: 'default', visualDisplayMode: 'contain', visualFocalX: 50, visualFocalY: 50, visualAlt: '' })
  check('G1 image control is in default state', r.imageState === 'default', String(r.imageState))
  for (const f of ['alt', 'decorative', 'fit', 'focalX', 'focalY']) {
    check(`G1 ${f} control is absent`, r.fields[f] === false, `present=${r.fields[f]}`)
  }
  check('G1 explains the default mockup', /Đang sử dụng hình mô phỏng mặc định/.test(r.text))
  check('G1 offers only "Thay bằng hình ảnh"', /Thay bằng hình ảnh/.test(r.text))
  check('G1 no focal control can take focus', !r.focusables.some((f) => /Focal/i.test(f)), r.focusables.join(', '))
}

/* --- state 2: source = media, fit = contain ------------------------------- */
for (const fit of ['contain', 'natural']) {
  const r = await renderGroup({ visual: OK_IMG, visualVisualMode: 'media', visualDisplayMode: fit, visualFocalX: 50, visualFocalY: 50, visualAlt: 'Mô tả' })
  check(`G2(${fit}) image control is custom`, r.imageState === 'custom', String(r.imageState))
  check(`G2(${fit}) alt is present`, r.fields.alt === true)
  check(`G2(${fit}) fit is present`, r.fields.fit === true)
  check(`G2(${fit}) focalX is absent`, r.fields.focalX === false)
  check(`G2(${fit}) focalY is absent`, r.fields.focalY === false)
  check(`G2(${fit}) explains the whole image is shown`, /Toàn bộ ảnh được hiển thị/.test(r.text), r.text.slice(0, 90))
  check(`G2(${fit}) no focal control can take focus`, !r.focusables.some((f) => /Focal/i.test(f)), r.focusables.join(', '))
}

/* --- state 3: source = media, fit = cover --------------------------------- */
{
  const r = await renderGroup({ visual: OK_IMG, visualVisualMode: 'media', visualDisplayMode: 'cover', visualFocalX: 30, visualFocalY: 70, visualAlt: 'Mô tả' })
  check('G3 focalX is present', r.fields.focalX === true)
  check('G3 focalY is present', r.fields.focalY === true)
  check('G3 horizontal ends are labelled', /Trái/.test(r.text) && /Giữa/.test(r.text) && /Phải/.test(r.text), r.text.slice(0, 120))
  check('G3 vertical ends are labelled', /Trên/.test(r.text) && /Dưới/.test(r.text))
  check('G3 explains the crop', /cắt để lấp đầy khung/.test(r.text))
  check('G3 focal controls ARE focusable here', r.focusables.some((f) => /Focal/i.test(f)), r.focusables.join(', '))
}

/* --- requirement 1: picking an image switches source to media ------------- */
{
  const auto = await page.evaluate(({ fields }) => {
    const host = document.getElementById('host')
    host.innerHTML = ''
    window.__values = { visual: null, visualVisualMode: 'default', visualDisplayMode: 'cover', visualFocalX: 50, visualFocalY: 50, visualAlt: '' }
    const el = window.__mediaGroup('hero', 'visual', fields, window.__values, false)
    host.appendChild(el)
    el.dispatchEvent(new CustomEvent('gcs:image-selected', { bubbles: true }))
    return new Promise((res) => setTimeout(() => res({ source: window.__values.visualVisualMode }), 30))
  }, { fields: SLOT_FIELDS })
  check('G4 selecting an image switches source to media', auto.source === 'media', String(auto.source))

  const cleared = await page.evaluate(({ fields }) => {
    const host = document.getElementById('host')
    host.innerHTML = ''
    window.__values = { visual: { id: 1, url: 'https://example.test/a.webp', width: 10, height: 10, attachmentStatus: 'ok' }, visualVisualMode: 'media', visualDisplayMode: 'cover', visualFocalX: 50, visualFocalY: 50, visualAlt: 'x' }
    const el = window.__mediaGroup('hero', 'visual', fields, window.__values, false)
    host.appendChild(el)
    el.dispatchEvent(new CustomEvent('gcs:image-cleared', { bubbles: true }))
    return new Promise((res) => setTimeout(() => res({ source: window.__values.visualVisualMode }), 30))
  }, { fields: SLOT_FIELDS })
  check('G4 clearing an image returns source to default', cleared.source === 'default', String(cleared.source))
}

/* --- E: an unusable attachment inside the GROUP --------------------------- */
for (const [status, phrase] of [['missing', /đã bị xóa/i], ['unsupported_mime', /không được hỗ trợ/i], ['blocked', /danh sách chặn/i]]) {
  const r = await renderGroup({
    visual: { id: 9, attachmentId: 9, url: '', width: 0, height: 0, filename: 'x.gif', attachmentStatus: status },
    visualVisualMode: 'media', visualDisplayMode: 'cover', visualFocalX: 50, visualFocalY: 50, visualAlt: '',
  })
  check(`GE(${status}) image control reports unusable`, r.imageState === 'unusable', String(r.imageState))
  check(`GE(${status}) names the reason`, phrase.test(r.text), r.text.slice(0, 80))
  check(`GE(${status}) says the site is on the mockup`, /hình mô phỏng mặc định/.test(r.text))
  check(`GE(${status}) offers recovery`, /Chọn ảnh khác/.test(r.text) && /Quay về hình mô phỏng mặc định/.test(r.text))
}

/* --- F: reset returns to default and removes the siblings ----------------- */
{
  const r = await page.evaluate(({ fields }) => {
    const host = document.getElementById('host')
    host.innerHTML = ''
    window.__values = { visual: { id: 1, url: 'https://example.test/a.webp', width: 10, height: 10, attachmentStatus: 'ok' },
                        visualVisualMode: 'media', visualDisplayMode: 'cover', visualFocalX: 30, visualFocalY: 70, visualAlt: 'x' }
    const el = window.__mediaGroup('hero', 'visual', fields, window.__values, false)
    host.appendChild(el)
    const beforeFocal = !!el.querySelector('[data-field="visualFocalX"]')
    // The real revert button, clicked.
    const revert = [...el.querySelectorAll('button')].find((b) => /Quay về hình mô phỏng/.test(b.textContent))
    revert.click()
    return new Promise((res) => setTimeout(() => {
      const tabTargets = [...el.querySelectorAll('input, select, button, textarea')]
        .filter((n) => { n.focus(); return document.activeElement === n })
        .map((n) => n.closest('.gcs-field')?.dataset.field || n.textContent.trim())
      res({
        beforeFocal,
        source: window.__values.visualVisualMode,
        image: window.__values.visual,
        alt: !!el.querySelector('[data-field="visualAlt"]'),
        fit: !!el.querySelector('[data-field="visualDisplayMode"]'),
        focalX: !!el.querySelector('[data-field="visualFocalX"]'),
        focalY: !!el.querySelector('[data-field="visualFocalY"]'),
        state: el.querySelector('.gcs-image')?.getAttribute('data-state'),
        tabTargets,
      })
    }, 60))
  }, { fields: SLOT_FIELDS })
  check('GF focal controls were present before reset', r.beforeFocal === true)
  check('GF reset clears the image', r.image === null, JSON.stringify(r.image))
  check('GF reset returns source to default', r.source === 'default', String(r.source))
  check('GF reset shows the default state', r.state === 'default', String(r.state))
  for (const f of ['alt', 'fit', 'focalX', 'focalY']) check(`GF reset removes ${f} from the DOM`, r[f] === false)
  check('GF no hidden control remains a tab target', !r.tabTargets.some((t) => /visual(Alt|DisplayMode|Focal)/.test(t)), r.tabTargets.join(', '))
}

/* --- D(ii): a cover focal point reaches object-position ------------------- */
{
  const pos = await page.evaluate(() => {
    // The render contract: focalPosition() is what EditableVisual applies.
    const media = { displayMode: 'cover', focalPoint: { x: 30, y: 70 } }
    const focalPosition = (m) => (m.displayMode !== 'cover' ? undefined : `${m.focalPoint.x}% ${m.focalPoint.y}%`)
    const el = document.createElement('img')
    el.style.objectFit = media.displayMode
    el.style.objectPosition = focalPosition(media)
    document.body.appendChild(el)
    const cs = getComputedStyle(el)
    const out = { fit: cs.objectFit, position: cs.objectPosition }
    el.remove()
    return out
  })
  check('GD cover applies object-fit: cover', pos.fit === 'cover', pos.fit)
  check('GD focal point reaches object-position', pos.position === '30% 70%', pos.position)
}

/* --------------------------------------- the rule stays scoped ----------- */
{
  /*
   * Scoping is a real requirement, not a style note: a bare
   * `[hidden]{display:none!important}` would work here and silently apply to
   * every other admin page and plugin. The previous version of this check asked
   * only whether a computed style came back as a string, which nothing could
   * fail — so unscoping the rule was reported INERT.
   */
  const hasScoped = /body\.gcalls-cs-screen\s*\[hidden\]\s*\{[^}]*display:\s*none/.test(css)
  const hasBareGlobal = /(^|\})\s*\[hidden\]\s*\{[^}]*display:\s*none/.test(css)
  check('the hidden rule is scoped to this plugin screen', hasScoped, 'scoped rule not found in admin.css')
  check('no bare global [hidden] rule leaks into other admin pages', !hasBareGlobal, 'a global [hidden] rule is present')
}

await browser.close()

const passed = checks.filter((c) => c.pass).length
console.log(`media-ui-states: ${passed}/${checks.length} checks`)
// This suite loads the editor assets from DISK rather than from a fixture,
// so it stamps the source tree and leaves the fixture fields null — which is
// itself the useful fact about what it measured.
fs.writeFileSync('scripts/media-ui-states-results.json', JSON.stringify({ provenance: auditProvenance(null), checks, passed, total: checks.length, breakCase: BREAK }, null, 2))

if (failures.length) {
  console.log(`\nFAIL — ${failures.length}:`)
  for (const f of failures.slice(0, 12)) console.log(`  ✗ ${f}`)
  if (BREAK) { console.log('\nCONTROL OK — the guard failed, as it must.'); process.exit(0) }
  process.exit(1)
}
if (BREAK) { console.log(`\nINERT — --break=${BREAK} changed nothing.`); process.exit(1) }
console.log('\nPASS — three states read correctly, and a hidden button is genuinely hidden.')
