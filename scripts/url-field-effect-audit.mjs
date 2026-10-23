#!/usr/bin/env node
/**
 * Does every editable `url` field change an href?
 *
 * The text-orphan audit asks whether a field is READ and whether its sentinel
 * reaches the HTML anywhere. A url field can pass both and still do nothing a
 * visitor can use: 21 of them were read and never became a link (a lead-form
 * CTA that ignored its path, a "current page" row whose path never rendered).
 *
 * So this loads every route in a real browser with the bootstrap's published
 * sections replaced, before any page script runs, by the row Content Studio
 * would store with every url field set to its own sentinel site path — flat
 * dotted keys, repeater items carrying only their schema sub-fields. A field
 * has effect when its sentinel is the path of an `<a href>` on the page, at
 * desktop or phone width. Every other value keeps its default.
 *
 * Nothing is written to WordPress; the override lives in page memory only.
 *
 * Usage:
 *   node scripts/url-field-effect-audit.mjs --base=http://127.0.0.1:98xx
 *   node scripts/url-field-effect-audit.mjs --base=... --break=<control>
 *     rename-field  one url key sent under a misspelled name → reported without effect
 *     no-trap       no override → every url field must be reported without effect
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { auditProvenance } from './lib/audit-provenance.mjs'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const arg = (n) => { const h = process.argv.slice(2).find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : null }
const BASE = arg('base')?.replace(/\/$/, '')
const BREAK = arg('break')
const CONTROLS = ['rename-field', 'no-trap']
if (!BASE) { console.error('INCONCLUSIVE — no --base given'); process.exit(2) }
if (/:9600(\/|$)/.test(BASE)) { console.error('refusing :9600'); process.exit(2) }
if (BREAK && !CONTROLS.includes(BREAK)) { console.error(`unknown control "${BREAK}" — one of ${CONTROLS.join(', ')}`); process.exit(2) }

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json'), 'utf8'))
let counter = 0
const sentinel = () => `/zqu${(counter++).toString(36)}u/`
const nested = (obj, dotted) => dotted.split('.').reduce((v, k) => (v && typeof v === 'object' ? v[k] : undefined), obj)

/** The stored row for one section, and the url instances it carries. */
function storedRow(page, section) {
  const row = {}
  const fields = []
  for (const [key, f] of Object.entries(section.fields ?? {})) {
    if (f.type === 'url') {
      const v = sentinel()
      row[key] = v
      fields.push({ id: `${page.key}.${section.key}.${key}`, sentinel: v })
    } else if (f.item && Object.values(f.item).some((sf) => sf?.type === 'url')) {
      const def = key.includes('.') ? nested(section.defaults, key) : section.defaults?.[key]
      const items = Array.isArray(def) && def.length ? def : [{}]
      row[key] = items.map((item, i) => {
        const out = {}
        for (const [sub, sf] of Object.entries(f.item)) {
          if (sf?.type === 'url') {
            out[sub] = sentinel()
            fields.push({ id: `${page.key}.${section.key}.${key}[${i}].${sub}`, sentinel: out[sub] })
          } else if (item && sub in item) out[sub] = item[sub]
        }
        return out
      })
    }
  }
  return { row, fields }
}

let controlTarget = null
const plan = manifest.pages.map((page) => {
  const sections = {}
  const fields = []
  for (const s of page.sections ?? []) {
    const { row, fields: f } = storedRow(page, s)
    if (f.length) { sections[s.key] = row; fields.push(...f) }
  }
  return { page, sections, fields }
})
if (BREAK === 'rename-field') {
  const p = plan.find((x) => x.page.key === 'qcCenter')
  p.sections.finalCta['primaryCta.pathZz'] = p.sections.finalCta['primaryCta.path']
  delete p.sections.finalCta['primaryCta.path']
  controlTarget = 'qcCenter.finalCta.primaryCta.path'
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
      window.__urlAuditRoute = config.routePath ?? null
    },
  })
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const rows = []
for (const { page, sections, fields } of plan) {
  if (!fields.length) continue
  const hrefs = new Set()
  let status = 0
  let routePath = null
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const tab = await browser.newPage({ viewport })
    await tab.addInitScript(initScript, { sections, trap: BREAK !== 'no-trap' })
    const res = await tab.goto(`${BASE}${page.path}`, { waitUntil: 'networkidle', timeout: 60000 })
    status = res?.status() ?? 0
    await tab.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 50)) } })
    await tab.waitForTimeout(500)
    const got = await tab.evaluate(() => ({ route: window.__urlAuditRoute, hrefs: [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')) }))
    routePath = got.route
    got.hrefs.forEach((h) => hrefs.add(h))
    await tab.close()
  }
  const linked = (s) => [...hrefs].some((h) => h === s || h.startsWith(s) || h.startsWith(`${BASE}${s}`))
  rows.push({
    route: page.key, path: page.path, status, routeMatches: routePath === page.path,
    fields: fields.length,
    withEffect: fields.filter((f) => linked(f.sentinel)).map((f) => f.id),
    withoutEffect: fields.filter((f) => !linked(f.sentinel)).map((f) => f.id),
  })
}
await browser.close()

const total = rows.reduce((n, r) => n + r.fields, 0)
const without = rows.flatMap((r) => r.withoutEffect)
const out = {
  suite: 'url field effect', provenance: auditProvenance(BASE, { root: ROOT }), control: BREAK, controlTarget,
  routes: rows.length, status200: rows.filter((r) => r.status === 200).length, routeMismatch: rows.filter((r) => !r.routeMatches).map((r) => r.route),
  urlFieldInstances: total, withEffect: total - without.length, withoutEffect: without.length, withoutEffectList: without, rows,
}
console.log(`url-field-effect-audit: ${out.routes} routes, ${total} url field instances`)
console.log(`  status200        ${out.status200}/${out.routes}`)
console.log(`  withEffect       ${out.withEffect}`)
console.log(`  withoutEffect    ${out.withoutEffect}`)
for (const f of without.slice(0, 40)) console.log(`  ✗ ${f}`)

if (BREAK) {
  const fired = BREAK === 'no-trap' ? without.length === total && total > 0 : without.includes(controlTarget) && without.length === 1
  console.log(fired ? `control "${BREAK}" fired (${controlTarget ?? 'all fields'})` : `CONTROL DID NOT FIRE — ${BREAK}`)
  process.exit(fired ? 0 : 1)
}
fs.writeFileSync(path.join(ROOT, 'scripts/url-field-effect-results.json'), JSON.stringify(out, null, 2) + '\n')
process.exit(out.status200 === out.routes && !out.routeMismatch.length && without.length === 0 ? 0 : 1)
