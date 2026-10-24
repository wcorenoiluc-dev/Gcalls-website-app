#!/usr/bin/env node
/**
 * Does every editable TEXT field change what a visitor can see?
 *
 * The text-orphan audit loads each route once and reports the fields whose
 * sentinel is absent from the first render (`notRenderedInInitialView`). That
 * list mixed three things: copy behind an interaction (FAQ answers until
 * opened), copy behind data (the blog filter label, shown only when topic hubs
 * exist), and fields that never reached the page at all. Only the last is a
 * defect, and this audit is what tells them apart.
 *
 * Every route is loaded in a real browser with the bootstrap's published
 * sections replaced, before any page script runs, by the row Content Studio
 * would store with every text field (text, textarea, ctaLabel, checklist line,
 * repeater sub-field) set to its own sentinel — flat dotted keys, repeater items
 * carrying only their schema sub-fields. The page is then walked, every
 * collapsed control in the content is opened, and the blog's hub list is
 * answered with one hub. A field has effect when its sentinel is in what a
 * visitor gets: rendered text (not script, style or template), the document
 * title, or a user-facing attribute (alt, title, aria-label, placeholder,
 * meta content) — at desktop or phone width. A value that reaches only `id`,
 * `data-*`, `class` or a React key is a code, not copy, and counts as no effect.
 *
 * Nothing is written to WordPress; the override lives in page memory only.
 *
 * Usage:
 *   node scripts/text-field-effect-audit.mjs --base=http://127.0.0.1:98xx
 *   node scripts/text-field-effect-audit.mjs --base=... --break=<control>
 *     rename-field  one text key sent under a misspelled name → reported without effect
 *     no-trap       no override → every text field reported without effect
 *     no-expand     collapsed content left closed → the FAQ answers reported
 *     no-hubs       hub list left empty → the blog filter label reported
 *     attr-only     one field's text moved into a data- attribute → reported without effect
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { auditProvenance } from './lib/audit-provenance.mjs'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const arg = (n) => { const h = process.argv.slice(2).find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : null }
const BASE = arg('base')?.replace(/\/$/, '')
const BREAK = arg('break')
const CONTROLS = ['rename-field', 'no-trap', 'no-expand', 'no-hubs', 'attr-only']
if (!BASE) { console.error('INCONCLUSIVE — no --base given'); process.exit(2) }
if (/:9600(\/|$)/.test(BASE)) { console.error('refusing :9600'); process.exit(2) }
if (BREAK && !CONTROLS.includes(BREAK)) { console.error(`unknown control "${BREAK}" — one of ${CONTROLS.join(', ')}`); process.exit(2) }

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json'), 'utf8'))
const TEXT = new Set(['text', 'textarea', 'ctaLabel', 'richtext'])
let counter = 0
const sentinel = () => `zqt${(counter++).toString(36)}t`
const nested = (obj, dotted) => dotted.split('.').reduce((v, k) => (v && typeof v === 'object' ? v[k] : undefined), obj)

/** The stored row for one section: every text instance its own sentinel, every other value its default. */
function storedRow(page, section) {
  const row = {}
  const fields = []
  for (const [key, f] of Object.entries(section.fields ?? {})) {
    const def = key.includes('.') ? nested(section.defaults, key) : section.defaults?.[key]
    if (TEXT.has(f.type)) {
      row[key] = sentinel()
      fields.push({ id: `${page.key}.${section.key}.${key}`, sentinel: row[key] })
    } else if (f.type === 'checklist') {
      const n = Array.isArray(def) && def.length ? def.length : 1
      row[key] = Array.from({ length: n }, (_, i) => {
        const v = sentinel()
        fields.push({ id: `${page.key}.${section.key}.${key}[${i}]`, sentinel: v })
        return v
      })
    } else if (f.item && typeof f.item === 'object') {
      const items = Array.isArray(def) && def.length ? def : [{}]
      row[key] = items.map((item, i) => {
        const out = {}
        for (const [sub, sf] of Object.entries(f.item)) {
          if (TEXT.has(sf?.type)) {
            out[sub] = sentinel()
            fields.push({ id: `${page.key}.${section.key}.${key}[${i}].${sub}`, sentinel: out[sub] })
          } else if (item && sub in item) out[sub] = item[sub]
        }
        return out
      })
    } else if (def !== undefined) {
      row[key] = def
    }
  }
  return { row, fields }
}

let controlTarget = null
const plan = manifest.pages.filter((p) => p.capability === 'content').map((page) => {
  const sections = {}
  const fields = []
  for (const s of page.sections ?? []) {
    const { row, fields: f } = storedRow(page, s)
    sections[s.key] = row
    fields.push(...f)
  }
  return { page, sections, fields }
})
if (BREAK === 'attr-only') controlTarget = 'crmIntegration.overview.description'
if (BREAK === 'rename-field') {
  const p = plan.find((x) => x.page.key === 'crmIntegration')
  p.sections.overview.descriptionZz = p.sections.overview.description
  delete p.sections.overview.description
  controlTarget = 'crmIntegration.overview.description'
}

function initScript({ sections, trap }) {
  let config
  Object.defineProperty(window, '__GCALLS_SHELL_CONFIG__', {
    configurable: true,
    get() { return config },
    set(next) {
      config = next ?? {}
      if (trap) {
        const gc = config.gcallsContent ?? { schemaVersion: 2, version: 0 }
        gc.publishedContent = { sections }
        gc.previewMode = false
        config.gcallsContent = gc
      }
      window.__textAuditRoute = config.routePath ?? null
    },
  })
}

/**
 * What a visitor gets, lower-cased: rendered text, the title and user-facing
 * attributes. Runs in the page. `moveToAttr` (the attr-only control) takes one
 * sentinel out of the text and puts it in a data- attribute first.
 */
function visible(moveToAttr) {
  if (moveToAttr) {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (n.nodeValue.includes(moveToAttr)) {
        n.parentElement.setAttribute('data-moved', moveToAttr)
        n.nodeValue = n.nodeValue.split(moveToAttr).join('')
      }
    }
  }
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'])
  const ATTRS = ['alt', 'title', 'aria-label', 'placeholder']
  const parts = [document.title]
  const w = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT)
  for (let n = w.nextNode(); n; n = w.nextNode()) if (!SKIP.has(n.parentElement?.tagName)) parts.push(n.nodeValue)
  for (const el of document.querySelectorAll('*')) {
    for (const a of ATTRS) { const v = el.getAttribute(a); if (v) parts.push(v) }
    if (el.tagName === 'META' && el.getAttribute('content')) parts.push(el.getAttribute('content'))
  }
  return parts.join('\n').toLowerCase()
}

const HUB = [{ id: 901, name: 'Chủ đề kiểm thử', slug: 'chu-de-kiem-thu', count: 1 }]
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const rows = []
for (const { page, sections, fields } of plan) {
  if (!fields.length) continue
  const moved = BREAK === 'attr-only' ? fields.find((f) => f.id === controlTarget)?.sentinel ?? null : null
  let html = ''
  let status = 0
  let routePath = null
  let opened = 0
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const tab = await browser.newPage({ viewport })
    await tab.addInitScript(initScript, { sections, trap: BREAK !== 'no-trap' })
    if (BREAK !== 'no-hubs') {
      await tab.route((url) => /wp\/v2\/gcalls_hub(\?|&|$)|wp%2Fv2%2Fgcalls_hub/.test(url.href), (r) =>
        r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(HUB) }))
    }
    const res = await tab.goto(`${BASE}${page.path}`, { waitUntil: 'networkidle', timeout: 60000 })
    status = res?.status() ?? 0
    await tab.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 50)) } })
    let expandedHtml = ''
    if (BREAK !== 'no-expand') {
      // Open every collapsed control in the page content, one at a time, and
      // read the DOM after each: an accordion that keeps one panel open
      // unmounts the previous answer when the next one opens.
      const r = await tab.evaluate(async ([visibleSrc, moved]) => {
        const visible = new Function(`return (${visibleSrc})`)()
        const closed = [...document.querySelectorAll('main [aria-expanded="false"], #root section [aria-expanded="false"]')]
        let html = visible(moved) // before any click: what opens on load
        for (const b of closed) {
          b.click()
          await new Promise((res) => setTimeout(res, 60))
          html += visible(moved)
        }
        return { n: closed.length, html }
      }, [visible.toString(), moved])
      opened += r.n
      expandedHtml = r.html
    }
    await tab.waitForTimeout(500)
    const got = await tab.evaluate(([visibleSrc, m]) => ({ route: window.__textAuditRoute, html: new Function(`return (${visibleSrc})`)()(m) }), [visible.toString(), moved])
    got.html += expandedHtml
    routePath = got.route
    html += got.html
    await tab.close()
  }
  rows.push({
    route: page.key, path: page.path, status, routeMatches: routePath === page.path, opened,
    fields: fields.length,
    withEffect: fields.filter((f) => html.includes(f.sentinel)).map((f) => f.id),
    withoutEffect: fields.filter((f) => !html.includes(f.sentinel)).map((f) => f.id),
  })
}
await browser.close()

const total = rows.reduce((n, r) => n + r.fields, 0)
const without = rows.flatMap((r) => r.withoutEffect)
const out = {
  suite: 'text field effect', provenance: auditProvenance(BASE, { root: ROOT }), control: BREAK, controlTarget,
  routes: rows.length, status200: rows.filter((r) => r.status === 200).length, routeMismatch: rows.filter((r) => !r.routeMatches).map((r) => r.route),
  textFieldInstances: total, withEffect: total - without.length, withoutEffect: without.length, withoutEffectList: without, rows,
}
console.log(`text-field-effect-audit: ${out.routes} content routes, ${total} text field instances`)
console.log(`  status200        ${out.status200}/${out.routes}`)
console.log(`  withEffect       ${out.withEffect}`)
console.log(`  withoutEffect    ${out.withoutEffect}`)
for (const f of without.slice(0, 60)) console.log(`  ✗ ${f}`)

if (BREAK) {
  const faq = without.filter((f) => /\.faq\.items\[\d+\]\.a$/.test(f))
  const fired =
    BREAK === 'no-trap' ? without.length === total && total > 0
      : BREAK === 'rename-field' ? without.length === 1 && without[0] === controlTarget
        : BREAK === 'no-expand' ? faq.length > 0 && faq.length === without.length
          : BREAK === 'attr-only' ? without.length === 1 && without[0] === controlTarget
            : without.length === 1 && without[0] === 'blog.archive.allFilterLabel'
  console.log(fired ? `control "${BREAK}" fired (${BREAK === 'no-expand' ? `${faq.length} FAQ answers` : controlTarget ?? without.slice(0, 1).join() ?? 'all fields'})` : `CONTROL DID NOT FIRE — ${BREAK}`)
  process.exit(fired ? 0 : 1)
}
fs.writeFileSync(path.join(ROOT, 'scripts/text-field-effect-results.json'), JSON.stringify(out, null, 2) + '\n')
process.exit(out.status200 === out.routes && !out.routeMismatch.length && without.length === 0 ? 0 : 1)
