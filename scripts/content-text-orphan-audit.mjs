#!/usr/bin/env node
/**
 * Text-field orphans, measured on the running page rather than read off source.
 *
 * Two questions the manifest cannot answer about itself:
 *
 *   ORPHAN FIELD     a schema field no render consumer ever reads. Content
 *                    Studio shows it, an editor fills it in, it publishes —
 *                    and `mergeKnown()` drops it because the component's
 *                    defaults never declared that key. The exporter's
 *                    key-vocabulary trap is exactly this.
 *   ORPHAN CONSUMER  a `useGcallsContent(route, section)` call whose section
 *                    the manifest does not declare: a render path nobody can
 *                    edit, which looks editable in code review.
 *
 * Reading source cannot settle either: the route argument is a variable in a
 * third of the call sites, and which consumers mount is decided at runtime.
 * So this loads every route in a real browser with the bootstrap's
 * `publishedContent.sections` replaced, before any page script runs, by
 * recording Proxies. `mergeKnown()` probes every key its defaults declare
 * (`key in source`), so the proxy sees each consumer's full key set — whether
 * or not the value is later rendered. Strings in that payload are unique
 * sentinels, so the same pass also says which fields reach the DOM.
 *
 * Nothing is written to WordPress. The override lives in the page's memory
 * only; the stored and published content is untouched. Safe on any base.
 *
 * Usage:
 *   node scripts/content-text-orphan-audit.mjs --base=http://127.0.0.1:98xx
 *   node scripts/content-text-orphan-audit.mjs --base=... --break=<control>
 *     rename-field   one schema key renamed → must be reported as an orphan field
 *     drop-section   one section removed from the schema → its consumer is an orphan
 *     dup-section    one section key duplicated → must be reported as a duplicate
 *     no-trap        recording disabled → every route must be inconclusive
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { auditProvenance } from './lib/audit-provenance.mjs'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const MANIFEST_FILE = path.join(ROOT, 'wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json')
const arg = (n) => { const h = process.argv.slice(2).find((a) => a.startsWith(`--${n}=`)); return h ? h.slice(n.length + 3) : null }
const BASE = arg('base')?.replace(/\/$/, '')
const BREAK = arg('break')
const OUT = arg('out') ?? path.join(ROOT, 'scripts/content-text-orphan-results.json')
const CONTROLS = ['rename-field', 'drop-section', 'dup-section', 'no-trap']
if (!BASE) { console.error('INCONCLUSIVE — no --base given'); process.exit(2) }
if (/:9600(\/|$)/.test(BASE)) { console.error('refusing :9600'); process.exit(2) }
if (BREAK && !CONTROLS.includes(BREAK)) { console.error(`unknown control "${BREAK}" — one of ${CONTROLS.join(', ')}`); process.exit(2) }

/* ── Duplicate keys, from the raw text ───────────────────────────────────
 * JSON.parse keeps the last of two equal keys and says nothing, so a
 * duplicate is invisible to anything that parses first. This walks the text.
 */
function duplicateObjectKeys(text) {
  const dups = []
  const stack = []
  let i = 0
  const pathOf = () => stack.map((f) => f.lastKey ?? '?').join('.')
  while (i < text.length) {
    const c = text[i]
    if (c === '"') {
      let j = i + 1
      while (text[j] !== '"') j += text[j] === '\\' ? 2 : 1
      const str = JSON.parse(text.slice(i, j + 1))
      let k = j + 1
      while (/\s/.test(text[k])) k++
      const top = stack[stack.length - 1]
      if (text[k] === ':' && top?.type === 'object') {
        if (top.keys.has(str)) dups.push(`${pathOf()}→${str}`)
        top.keys.add(str)
        top.lastKey = str
      }
      i = j + 1
      continue
    }
    if (c === '{') stack.push({ type: 'object', keys: new Set(), lastKey: null })
    else if (c === '[') stack.push({ type: 'array' })
    else if (c === '}' || c === ']') stack.pop()
    i++
  }
  return dups
}

const rawManifest = fs.readFileSync(MANIFEST_FILE, 'utf8')
const manifest = JSON.parse(rawManifest)
const rawDuplicateKeys = duplicateObjectKeys(rawManifest)

/* ── Planted defects (in memory only; the file is never written) ───────── */
let controlTarget = null
const firstContent = manifest.pages.find((p) => (p.sections ?? []).length > 1 && p.capability === 'content')
if (BREAK === 'rename-field') {
  const s = firstContent.sections[0]
  const key = Object.keys(s.fields).find((k) => ['text', 'textarea'].includes(s.fields[k].type))
  s.fields[`${key}Zz`] = s.fields[key]
  delete s.fields[key]
  controlTarget = `${firstContent.key}.${s.key}.${key}→${key}Zz`
}
if (BREAK === 'drop-section') {
  const s = firstContent.sections.pop()
  controlTarget = `${firstContent.key}.${s.key}`
}
if (BREAK === 'dup-section') {
  firstContent.sections.push({ ...firstContent.sections[0] })
  controlTarget = `${firstContent.key}.${firstContent.sections[0].key}`
}

/* ── Duplicates across the parsed structure ─────────────────────────────── */
const dupList = (xs) => xs.filter((x, i) => xs.indexOf(x) !== i)
const duplicates = {
  rawKeys: rawDuplicateKeys,
  routeKeys: dupList(manifest.pages.map((p) => p.key)),
  routePaths: dupList(manifest.pages.map((p) => p.path)),
  sectionKeys: manifest.pages.flatMap((p) => dupList((p.sections ?? []).map((s) => s.key)).map((k) => `${p.key}.${k}`)),
}

/* ── The payload: every text-ish field gets a sentinel ──────────────────── */
const TEXTISH = new Set(['text', 'textarea', 'ctaLabel', 'url'])
let counter = 0
const sentinel = (type) => {
  const s = `zqk${(counter++).toString(36)}k`
  return type === 'url' ? `/${s}/` : s
}

function buildPayload(page) {
  const sections = {}
  const expected = [] // { field, sentinel } — what a rendered page should contain
  const schemaKeys = [] // `section.key` and `section.key[].sub`
  for (const s of page.sections ?? []) {
    const values = {}
    for (const [key, f] of Object.entries(s.fields ?? {})) {
      const def = s.defaults?.[key]
      schemaKeys.push({ id: `${s.key}.${key}`, type: f.type })
      if (TEXTISH.has(f.type)) {
        const v = sentinel(f.type)
        values[key] = v
        expected.push({ field: `${s.key}.${key}`, type: f.type, sentinel: v.replace(/\//g, '') })
      } else if (f.type === 'checklist') {
        const n = Array.isArray(def) && def.length ? def.length : 1
        values[key] = Array.from({ length: n }, () => sentinel('text'))
        values[key].forEach((v, i) => expected.push({ field: `${s.key}.${key}[${i}]`, type: 'checklist', sentinel: v }))
      } else if (f.item && typeof f.item === 'object') {
        const items = Array.isArray(def) && def.length ? def : [{}]
        for (const sub of Object.keys(f.item)) schemaKeys.push({ id: `${s.key}.${key}[].${sub}`, type: f.item[sub].type })
        values[key] = items.map((item, i) => {
          const out = { ...(item && typeof item === 'object' ? item : {}) }
          for (const [sub, sf] of Object.entries(f.item)) {
            if (!TEXTISH.has(sf.type)) continue
            out[sub] = sentinel(sf.type)
            expected.push({ field: `${s.key}.${key}[${i}].${sub}`, type: sf.type, sentinel: out[sub].replace(/\//g, '') })
          }
          return out
        })
      } else if (def !== undefined) {
        values[key] = def
      }
    }
    sections[s.key] = values
  }
  return { sections, expected, schemaKeys }
}

/* ── In the page, before any script: replace and record ────────────────── */
function initScript({ sections, trap }) {
  const reads = new Set()
  window.__textOrphanReads = reads
  const wrap = (value, at) => {
    if (Array.isArray(value)) return value.map((v) => wrap(v, `${at}[]`))
    if (value === null || typeof value !== 'object') return value
    const inner = {}
    for (const k of Object.keys(value)) inner[k] = wrap(value[k], `${at}.${k}`)
    return new Proxy(inner, {
      has(t, k) { if (typeof k === 'string') reads.add(`${at}.${k}`); return k in t },
      get(t, k) { if (typeof k === 'string') reads.add(`${at}.${k}`); return t[k] },
    })
  }
  const sectionReads = new Set()
  window.__textOrphanSections = sectionReads
  const recordedSections = trap
    ? new Proxy(Object.fromEntries(Object.entries(sections).map(([k, v]) => [k, wrap(v, k)])), {
        get(t, k) { if (typeof k === 'string' && k !== 'then' && k !== 'toJSON') sectionReads.add(k); return t[k] },
      })
    : sections
  let config
  Object.defineProperty(window, '__GCALLS_SHELL_CONFIG__', {
    configurable: true,
    get() { return config },
    set(next) {
      config = next ?? {}
      const gc = config.gcallsContent ?? { schemaVersion: 2, version: 0, previewMode: false }
      gc.publishedContent = { sections: recordedSections }
      gc.previewMode = false
      config.gcallsContent = gc
      window.__textOrphanRoutePath = config.routePath ?? null
    },
  })
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const rows = []
for (const page of manifest.pages) {
  const { sections, expected, schemaKeys } = buildPayload(page)
  const tab = await context.newPage()
  await tab.addInitScript(initScript, { sections, trap: BREAK !== 'no-trap' })
  let status = 0
  let m = null
  try {
    const res = await tab.goto(`${BASE}${page.path}`, { waitUntil: 'networkidle', timeout: 60000 })
    status = res?.status() ?? 0
    // Walk the page so anything mounted on scroll gets its chance to read.
    await tab.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)) }
      window.scrollTo(0, 0)
    })
    await tab.waitForTimeout(800)
    m = await tab.evaluate(() => ({
      routePath: window.__textOrphanRoutePath,
      reads: [...(window.__textOrphanReads ?? [])],
      sections: [...(window.__textOrphanSections ?? [])],
      html: document.documentElement.outerHTML.toLowerCase(),
    }))
  } catch (e) {
    m = { error: e.message.slice(0, 160), reads: [], sections: [], html: '' }
  }
  await tab.close()

  const readSet = new Set(m.reads)
  const declared = new Set((page.sections ?? []).map((s) => s.key))
  const consumed = [...new Set(m.sections)].filter((k) => !/^__|^\$\$|^Symbol/.test(k))
  rows.push({
    route: page.key,
    path: page.path,
    capability: page.capability,
    status,
    routePath: m.routePath ?? null,
    routeMatches: m.routePath === page.path,
    error: m.error ?? null,
    sectionsDeclared: declared.size,
    sectionsConsumed: consumed,
    fieldsDeclared: schemaKeys.length,
    keysRead: readSet.size,
    orphanFields: schemaKeys.filter((k) => declared.size && !readSet.has(k.id)).map((k) => `${k.id} (${k.type})`),
    orphanConsumers: consumed.filter((k) => !declared.has(k)),
    textFields: expected.length,
    notRendered: expected.filter((e) => readSet.has(e.field.replace(/\[\d+\]/g, '[]').replace(/\[\]$/, '')) && !m.html.includes(e.sentinel)).map((e) => e.field),
  })
}
await browser.close()

const sum = (k) => rows.reduce((n, r) => n + (Array.isArray(r[k]) ? r[k].length : r[k]), 0)
// A route with a schema whose consumers read nothing has not been measured.
const inconclusive = rows.filter((r) => r.sectionsDeclared > 0 && r.keysRead === 0).map((r) => r.route)
const out = {
  suite: 'content text-field orphans',
  provenance: auditProvenance(BASE, { root: ROOT }),
  control: BREAK,
  controlTarget,
  routes: rows.length,
  status200: rows.filter((r) => r.status === 200).length,
  routeMismatch: rows.filter((r) => !r.routeMatches).map((r) => `${r.route}: ${r.routePath}`),
  sectionsConfigured: rows.reduce((n, r) => n + r.sectionsDeclared, 0),
  fieldsConfigured: sum('fieldsDeclared'),
  textFieldsProbed: sum('textFields'),
  orphanFields: sum('orphanFields'),
  orphanConsumers: sum('orphanConsumers'),
  duplicateKeys: duplicates.rawKeys.length + duplicates.routeKeys.length + duplicates.routePaths.length + duplicates.sectionKeys.length,
  duplicates,
  notRenderedInInitialView: sum('notRendered'),
  inconclusive,
  rows,
}
const failed =
  out.status200 !== out.routes || out.routeMismatch.length || out.orphanFields || out.orphanConsumers || out.duplicateKeys || inconclusive.length

console.log(`content-text-orphan-audit: ${out.routes} routes, ${out.sectionsConfigured} sections, ${out.fieldsConfigured} schema keys, ${out.textFieldsProbed} text values probed`)
for (const k of ['status200', 'orphanFields', 'orphanConsumers', 'duplicateKeys', 'notRenderedInInitialView']) console.log(`  ${k.padEnd(26)} ${out[k]}`)
console.log(`  routeMismatch              ${out.routeMismatch.length}`)
console.log(`  inconclusive               ${inconclusive.length}`)
for (const r of rows) {
  for (const f of r.orphanFields.slice(0, 8)) console.log(`  ✗ orphan field    ${r.route}.${f}`)
  for (const c of r.orphanConsumers) console.log(`  ✗ orphan consumer ${r.route}.${c}`)
}
for (const d of [...duplicates.rawKeys, ...duplicates.routeKeys, ...duplicates.routePaths, ...duplicates.sectionKeys]) console.log(`  ✗ duplicate ${d}`)

if (BREAK) {
  /*
   * Each control must catch ITS planted defect, not merely see a non-zero
   * count: a tree that already has orphans would make "> 0" true with the
   * check doing nothing at all.
   */
  const target = rows.find((r) => r.route === firstContent.key)
  const [, plantedSection, renamed] = (controlTarget ?? '').match(/^[^.]+\.([^.]+)\..*→(.+)$/) ?? []
  const fired = {
    'rename-field': !!target?.orphanFields.some((f) => f.startsWith(`${plantedSection}.${renamed} `)),
    'drop-section': !!target?.orphanConsumers.includes(controlTarget?.split('.')[1]),
    'dup-section': duplicates.sectionKeys.includes(controlTarget),
    'no-trap': inconclusive.length === rows.filter((r) => r.sectionsDeclared > 0).length && inconclusive.length > 0,
  }[BREAK]
  console.log(fired ? `control "${BREAK}" fired (${controlTarget ?? 'all routes'})` : `CONTROL DID NOT FIRE — ${BREAK}`)
  process.exit(fired ? 0 : 1)
}
fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n')
process.exit(failed ? 1 : 0)
