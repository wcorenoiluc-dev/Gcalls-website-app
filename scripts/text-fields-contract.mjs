#!/usr/bin/env node
/**
 * Contract for the 24 text fields that used to be editable with no effect.
 *
 *   content    `overview.description` on crm / helpdesk / pos / hubspot and
 *              `blog.faq.h2` — a published value must reach the page, in the
 *              section it belongs to, and the default must render without one.
 *   technical  `benefits.items[].n` (qcCenter, gcallsCx),
 *              `helpdeskIntegration.useCases.items[].n`, `platforms[].id`
 *              (crm, helpdesk), `testimonials.items[].id` (gcallsPlus, home) — React
 *              keys and codes. They must not be in the
 *              manifest (so the editor has no control and Content Studio's
 *              repeater sanitizer drops them), and a stored value must change
 *              nothing in the markup, element ids included.
 *
 * Pages are rendered with react-dom/server inside a MemoryRouter, with
 * `window.__GCALLS_SHELL_CONFIG__` carrying the stored row. The manifest is
 * rebuilt from source with the real `buildManifest`. Nothing reaches WordPress.
 *
 * Every group runs against the real source and then against planted defects.
 * A control must make ITS group fail; one that does not is INERT and fails the
 * run.
 *
 * Usage:
 *   node scripts/text-fields-contract.mjs                 # real + all controls
 *   node scripts/text-fields-contract.mjs --break=<case>  # one control only
 */
import fs from 'node:fs'
import path from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { auditProvenance } from './lib/audit-provenance.mjs'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const BREAK = (process.argv.find((a) => a.startsWith('--break=')) ?? '').slice(8) || null
const SRC = (p) => path.join(ROOT, 'src', p)
const PLUGIN = path.join(ROOT, 'wordpress/wp-content/plugins/gcalls-react-shell')
const COMMITTED = fs.readFileSync(path.join(PLUGIN, 'content-manifest.json'), 'utf8')
const ROUTES = JSON.parse(fs.readFileSync(path.join(PLUGIN, 'routes.json'), 'utf8')).map((r) => ({ key: String(r.key), path: String(r.path) }))

/* ── Planted defects: source edits applied at bundle time only ─────────── */
const MUTANTS = {
  'lead-unwired': {
    target: 'overview description renders',
    edits: [[SRC('pages/CRMIntegrationPage.tsx'), '        lead={overview.description}\n', '']],
  },
  'lead-reads-default': {
    target: 'overview description renders',
    edits: [[SRC('pages/HubspotIntegrationPage.tsx'), 'lead={overview.description}', 'lead={HS_OVERVIEW.description}']],
  },
  'faq-title-unwired': {
    target: 'blog FAQ heading renders',
    edits: [[SRC('pages/BlogPage.tsx'), 'faqTitle: faq.h2, ', '']],
  },
  'structural-ignored': {
    target: 'technical fields are not in the manifest',
    edits: [[SRC('content/manifest.ts'), 'withoutStructuralKeys(def.defaults, def.structural)', 'withoutStructuralKeys(def.defaults)']],
  },
  'technical-renders': {
    target: 'stored technical values change nothing',
    edits: [[SRC('components/integration/IntegrationPlatforms.tsx'), '                {platform.name}\n', '                {platform.name}{platform.id}\n']],
  },
  'testimonial-attr-from-row': {
    target: 'stored technical values change nothing',
    edits: [[SRC('components/gcalls-plus/CustomerStory.tsx'), 'sourceId={TESTIMONIALS_CONTENT.items[i]?.id ?? i}', 'sourceId={t.id}']],
  },
}
if (BREAK && !MUTANTS[BREAK]) { console.error(`unknown control "${BREAK}" — one of ${Object.keys(MUTANTS).join(', ')}`); process.exit(2) }

const PAGES = {
  crmIntegration: ['CRMIntegrationPage', '/tong-dai-tich-hop-crm/', 'tong-quan-crm'],
  helpdeskIntegration: ['HelpdeskIntegrationPage', '/tong-dai-tich-hop-helpdesk/', 'tong-quan-helpdesk'],
  posIntegration: ['POSIntegrationPage', '/tong-dai-tich-hop-pos/', 'tong-quan-pos'],
  hubspot: ['HubspotIntegrationPage', '/tich-hop/hubspot/', 'tong-quan-hubspot'],
  blog: ['BlogPage', '/blog/', null],
  qcCenter: ['QaQcCenterPage', '/qc-bot-ai/', null],
  gcallsCx: ['GcallsCxPage', '/gcalls-cx/', null],
  gcallsPlus: ['GcallsPlusPage', '/gcalls-plus-webphone/', null],
  home: ['HomePage', '/', null],
}

async function bundle(edits = []) {
  const dir = mkdtempSync(path.join(tmpdir(), 'gcalls-text-'))
  const entry = path.join(dir, 'entry.tsx')
  fs.writeFileSync(entry, [
    `import { createElement } from 'react'`,
    `import { renderToStaticMarkup } from 'react-dom/server'`,
    `import { MemoryRouter } from 'react-router'`,
    ...[...new Set(Object.values(PAGES).map(([name]) => name))].map((name) => `export { ${name} } from '${SRC(`pages/${name}.tsx`)}'`),
    `export { buildManifest } from '${SRC('content/manifest.ts')}'`,
    `export function render(Page, routePath) { return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [routePath] }, createElement(Page))) }`,
  ].join('\n'))
  const byFile = new Map()
  for (const [file, find, replace] of edits) byFile.set(file, [...(byFile.get(file) ?? []), [find, replace]])
  const applied = []
  const mutate = {
    name: 'mutate',
    setup(b) {
      b.onLoad({ filter: /\.(ts|tsx)$/ }, (args) => {
        const list = byFile.get(args.path)
        if (!list) return undefined
        let text = fs.readFileSync(args.path, 'utf8')
        for (const [find, replace] of list) {
          if (!text.includes(find)) throw new Error(`control edit not found in ${path.relative(ROOT, args.path)}: ${find.slice(0, 60)}`)
          text = text.replace(find, replace)
          applied.push(find)
        }
        return { contents: text, loader: args.path.endsWith('x') ? 'tsx' : 'ts' }
      })
    },
  }
  await build({
    entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: path.join(dir, 'out.mjs'), logLevel: 'silent', jsx: 'automatic',
    nodePaths: [path.join(ROOT, 'node_modules')], alias: { '@': path.join(ROOT, 'src') }, plugins: [mutate],
    banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' },
    loader: { '.css': 'empty', '.webp': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl', '.svg': 'dataurl', '.avif': 'dataurl', '.csv': 'text' },
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': JSON.stringify({ DEV: false, PROD: true, MODE: 'production', BASE_URL: '/' }) },
  })
  if (applied.length !== edits.length) throw new Error(`control applied ${applied.length}/${edits.length} edits`)
  const mod = await import(pathToFileURL(path.join(dir, 'out.mjs')).href)
  rmSync(dir, { recursive: true, force: true })
  return mod
}

/* ── Rendering helpers ──────────────────────────────────────────────────── */
globalThis.window = { addEventListener() {}, removeEventListener() {}, location: { origin: 'https://example.test', pathname: '/', search: '', hash: '' } }
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
const text = (html) => decode(html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).trim()
const ids = (html) => [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])
/** The markup of the <section> labelled by `labelId`. */
function sectionHtml(html, labelId) {
  const start = html.indexOf(`aria-labelledby="${labelId}"`)
  if (start < 0) return ''
  const open = html.lastIndexOf('<section', start)
  const close = html.indexOf('</section>', start)
  return html.slice(open, close)
}

function runGroups(m, manifest) {
  const render = (route, sections) => {
    const [name, routePath] = PAGES[route]
    window.__GCALLS_SHELL_CONFIG__ = { routePath, gcallsContent: { schemaVersion: 2, version: 1, previewMode: false, publishedContent: { sections } } }
    return m.render(m[name], routePath)
  }
  const section = (route, key) => manifest.pages.find((p) => p.key === route).sections.find((s) => s.key === key)
  const groups = []
  const group = (name, fn) => {
    const checks = []
    const check = (label, pass, detail = '') => checks.push({ label, pass: !!pass, detail: String(detail).slice(0, 200) })
    try { fn(check) } catch (e) { check('threw', false, e.message) }
    groups.push({ name, pass: checks.length > 0 && checks.every((c) => c.pass), checks })
  }

  group('overview description renders', (check) => {
    for (const route of ['crmIntegration', 'helpdeskIntegration', 'posIntegration', 'hubspot']) {
      const labelId = PAGES[route][2]
      const def = section(route, 'overview').defaults.description
      check(`${route}: description is a declared textarea`, section(route, 'overview').fields.description?.type === 'textarea')
      check(`${route}: default description renders in its section`, text(sectionHtml(render(route, {}), labelId)).includes(def), def.slice(0, 40))
      const v = `Mô tả tổng quan ${route} — đã xuất bản ✓`
      const own = text(sectionHtml(render(route, { overview: { description: v } }), labelId))
      check(`${route}: published description renders in its section`, own.includes(v), own.slice(0, 120))
      check(`${route}: published description replaces the default`, !own.includes(def))
      const restored = text(sectionHtml(render(route, { overview: {} }), labelId))
      check(`${route}: row without the key → default again`, restored.includes(def) && !restored.includes(v))
    }
  })

  group('blog FAQ heading renders', (check) => {
    const def = section('blog', 'faq').defaults.h2
    const heading = (html) => decode(html.match(/<h2[^>]*id="[^"]*-faq"[^>]*>([\s\S]*?)<\/h2>/)?.[1]?.replace(/<[^>]+>/g, '') ?? '').trim()
    check('default heading is the one the page has always shown', def === 'Câu hỏi thường gặp — Blog', def)
    check('default heading renders', heading(render('blog', {})) === def, heading(render('blog', {})))
    const v = 'Hỏi đáp về blog Gcalls'
    check('published heading renders as the FAQ <h2>', heading(render('blog', { faq: { h2: v } })) === v, heading(render('blog', { faq: { h2: v } })))
    check('row without the key → default again', heading(render('blog', { faq: {} })) === def)
  })

  group('technical fields are not in the manifest', (check) => {
    const tech = [['qcCenter', 'benefits', 'items', 'n'], ['gcallsCx', 'benefits', 'items', 'n'], ['helpdeskIntegration', 'useCases', 'items', 'n'],
      ['crmIntegration', 'platforms', 'platforms', 'id'], ['helpdeskIntegration', 'platforms', 'platforms', 'id'], ['gcallsPlus', 'testimonials', 'items', 'id'], ['home', 'testimonials', 'items', 'id']]
    for (const [route, sec, list, sub] of tech) {
      const s = section(route, sec)
      check(`${route}.${sec}.${list}[].${sub} has no editor control`, s.fields[list]?.item && !(sub in s.fields[list].item), Object.keys(s.fields[list]?.item ?? {}).join(','))
      check(`${route}.${sec}.${list}[].${sub} has no manifest default`, s.defaults[list].length > 0 && s.defaults[list].every((it) => !(sub in it)))
    }
    // The flow step number IS shown (the numbered badge), so it must stay.
    check('a displayed `n` stays editable (crm overview flow)', 'n' in section('crmIntegration', 'overview').fields.flow.item)
    check('the committed manifest is the one this source builds', JSON.stringify(manifest, null, 2) + '\n' === COMMITTED)
  })

  group('stored technical values change nothing', (check) => {
    const cases = [
      ['qcCenter', { benefits: { items: [0, 1, 2, 3].map((i) => ({ n: `ZTECHN${i}` })) } }],
      ['gcallsCx', { benefits: { items: [0, 1, 2, 3].map((i) => ({ n: `ZTECHN${i}` })) } }],
      ['helpdeskIntegration', { useCases: { items: [0, 1, 2, 3].map((i) => ({ n: `ZTECHN${i}` })) }, platforms: { platforms: [0, 1, 2].map((i) => ({ id: `ZTECHID${i}` })) } }],
      ['crmIntegration', { platforms: { platforms: [0, 1, 2, 3].map((i) => ({ id: `ZTECHID${i}` })) } }],
      ['gcallsPlus', { testimonials: { items: [0, 1, 2].map((i) => ({ id: `ZTECHID${i}` })) } }],
      ['home', { testimonials: { items: [0, 1, 2].map((i) => ({ id: `ZTECHID${i}` })) } }],
    ]
    for (const [route, sections] of cases) {
      const base = render(route, {})
      const html = render(route, sections)
      check(`${route}: no stored technical value in the markup`, !/ZTECH/.test(html), (html.match(/.{30}ZTECH.{10}/) ?? [''])[0])
      check(`${route}: element ids unchanged`, JSON.stringify(ids(html)) === JSON.stringify(ids(base)))
      check(`${route}: markup identical to the default render`, html === base)
    }
  })
  return groups
}

/* ── Run: real source, then each control ───────────────────────────────── */
async function evaluate(edits) {
  const m = await bundle(edits)
  return runGroups(m, m.buildManifest(ROUTES))
}

const results = { real: null, controls: [] }
if (!BREAK) {
  results.real = await evaluate()
  for (const g of results.real) {
    console.log(`${g.pass ? 'PASS' : 'FAIL'}  ${g.name} (${g.checks.filter((c) => c.pass).length}/${g.checks.length})`)
    for (const c of g.checks.filter((c) => !c.pass)) console.log(`        ✗ ${c.label} — ${c.detail}`)
  }
}
for (const [name, mutant] of Object.entries(MUTANTS)) {
  if (BREAK && name !== BREAK) continue
  const groups = await evaluate(mutant.edits)
  const target = groups.find((g) => g.name === mutant.target)
  const fired = !!target && !target.pass
  results.controls.push({ control: name, target: mutant.target, fired, failing: target?.checks.filter((c) => !c.pass).map((c) => c.label) ?? [] })
  console.log(`${fired ? 'fired' : 'INERT'}  control ${name} → ${mutant.target}`)
}

const checks = results.real ? results.real.flatMap((g) => g.checks) : []
const inert = results.controls.filter((c) => !c.fired).map((c) => c.control)
const summary = {
  checks: checks.length,
  passed: checks.filter((c) => c.pass).length,
  groups: results.real?.length ?? 0,
  groupsPassed: results.real?.filter((g) => g.pass).length ?? 0,
  controls: results.controls.length,
  controlsFired: results.controls.filter((c) => c.fired).length,
  inert,
}
console.log(`text-fields-contract: ${summary.passed}/${summary.checks} · groups ${summary.groupsPassed}/${summary.groups} · controls ${summary.controlsFired}/${summary.controls} fired · INERT ${inert.length}`)
if (!BREAK) {
  fs.writeFileSync(path.join(ROOT, 'scripts/text-fields-contract-results.json'),
    JSON.stringify({ suite: 'text fields contract', provenance: auditProvenance(null, { root: ROOT }), ...summary, groups: results.real, controls: results.controls }, null, 2) + '\n')
}
const ok = BREAK ? inert.length === 0 : summary.passed === summary.checks && summary.checks > 0 && inert.length === 0
process.exit(ok ? 0 : 1)
