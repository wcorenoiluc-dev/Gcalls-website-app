#!/usr/bin/env node
/**
 * Contract for Content Studio `url` fields: published value → useGcallsContent
 * (dotted expansion, href safety, mergeKnown) → the real page component →
 * the href in its server-rendered markup.
 *
 * Pages are rendered with react-dom/server inside a MemoryRouter at their own
 * path, with `window.__GCALLS_SHELL_CONFIG__` carrying the stored row exactly
 * as Content Studio keeps it (flat dotted keys). Nothing reaches WordPress.
 *
 * Every assertion group runs against the real source and then against planted
 * defects. A control must make ITS group fail; a control whose group still
 * passes is INERT and fails the run.
 *
 * Usage:
 *   node scripts/url-fields-contract.mjs                 # real + all controls
 *   node scripts/url-fields-contract.mjs --break=<case>  # one control only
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
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json'), 'utf8'))

/* ── Planted defects: source edits applied at bundle time only ─────────── */
const MUTANTS = {
  'no-url-consumer': {
    target: 'label and href change together',
    edits: [[SRC('components/common/FinalCtaBand.tsx'), 'leadAwareHref(primary.path, lead)', 'leadCtaHref(lead)'],
      [SRC('components/common/FinalCtaBand.tsx'), 'import { leadAwareHref, type LeadCtaContext }', 'import { leadCtaHref, type LeadCtaContext }']],
  },
  'wrong-field': {
    target: 'internal path',
    edits: [[SRC('pages/QaQcCenterPage.tsx'), 'leadAwareHref(finalCta.secondaryCta.path, QQ_CONSULT_LEAD)', 'leadAwareHref(finalCta.primaryCta.path, QQ_CONSULT_LEAD)']],
  },
  'precedence-reversed': {
    target: 'flat wins over nested',
    edits: [[SRC('lib/gcallsContent/dotted.ts'), '    node[path[path.length - 1]] = source[key]\n', '    if (!hasOwn(node, path[path.length - 1])) node[path[path.length - 1]] = source[key]\n']],
  },
  'accepts-javascript': {
    target: 'dangerous schemes refused',
    edits: [[SRC('lib/gcallsContent/urlSafety.ts'), "  if (typeof value !== 'string' || value === '') return null\n", "  if (typeof value !== 'string' || value === '') return null\n  if (value) return value\n"]],
  },
  'wrong-route': {
    target: 'route and section scope',
    edits: [[SRC('lib/gcallsContent/useGcallsContent.ts'), 'shellConfig?.routePath === route ? shellConfig.gcallsContent : undefined', 'shellConfig?.gcallsContent']],
  },
  'sanitizer-drops-path': {
    target: 'internal path',
    edits: [[SRC('lib/gcallsContent/urlSafety.ts'), "  if (value.startsWith('/') || value.startsWith('#')) return value\n", "  if (value.startsWith('#')) return value\n"]],
  },
  'href-unchanged': {
    target: 'nested legacy value',
    edits: [[SRC('lib/gcallsContent/useGcallsContent.ts'), 'mergeKnown(defaults, normalize(publishedRaw))', 'mergeKnown(defaults, undefined)']],
  },
  'current-by-index': {
    target: 'current row follows its path',
    edits: [[SRC('lib/currentRow.ts'), 'return item.current !== false && isSamePage(item.path, pathname)', 'return item.current === true']],
  },
  'undeclared-accepted': {
    target: 'undeclared keys do not reach the DOM',
    edits: [[SRC('lib/gcallsContent/useGcallsContent.ts'), 'const dotted = dottedFieldsFor(route, section);',
      'const dotted = Object.keys(bootstrap?.publishedContent?.sections?.[section] ?? {}).filter((k) => k.includes("."));']],
  },
}
if (BREAK && !MUTANTS[BREAK]) { console.error(`unknown control "${BREAK}" — one of ${Object.keys(MUTANTS).join(', ')}`); process.exit(2) }

async function bundle(edits = []) {
  const dir = mkdtempSync(path.join(tmpdir(), 'gcalls-url-'))
  const entry = path.join(dir, 'entry.tsx')
  fs.writeFileSync(entry, [
    `import { createElement } from 'react'`,
    `import { renderToStaticMarkup } from 'react-dom/server'`,
    `import { MemoryRouter } from 'react-router'`,
    `export { QaQcCenterPage } from '${SRC('pages/QaQcCenterPage.tsx')}'`,
    `export { GcallsCxPage } from '${SRC('pages/GcallsCxPage.tsx')}'`,
    `export { CRMIntegrationPage } from '${SRC('pages/CRMIntegrationPage.tsx')}'`,
    `export { SalesforceIntegrationPage } from '${SRC('pages/SalesforceIntegrationPage.tsx')}'`,
    `export { safeHref, dropUnsafeUrls } from '${SRC('lib/gcallsContent/urlSafety.ts')}'`,
    `export { URL_FIELDS, urlFieldsFor } from '${SRC('lib/gcallsContent/urlFields.ts')}'`,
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
    loader: { '.css': 'empty', '.webp': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl', '.svg': 'dataurl', '.avif': 'dataurl' },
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
function anchors(html) {
  return [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map(([, attrs, inner]) => ({
    href: decode(attrs.match(/\bhref="([^"]*)"/)?.[1] ?? ''),
    text: decode(inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()),
  }))
}
const ROUTE = { qc: '/qc-bot-ai/', cx: '/gcalls-cx/', crm: '/tong-dai-tich-hop-crm/', sf: '/tich-hop/salesforce/' }
const PAGE = { qc: 'QaQcCenterPage', cx: 'GcallsCxPage', crm: 'CRMIntegrationPage', sf: 'SalesforceIntegrationPage' }
const defaultsOf = (routePath, section) => MANIFEST.pages.find((p) => p.path === routePath).sections.find((s) => s.key === section).defaults

function runGroups(m) {
  const page = (key, sections, { bootRoute = ROUTE[key] } = {}) => {
    window.__GCALLS_SHELL_CONFIG__ = { routePath: bootRoute, gcallsContent: { schemaVersion: 2, version: 1, previewMode: false, publishedContent: { sections } } }
    const html = m.render(m[PAGE[key]], ROUTE[key])
    return { html, links: anchors(html) }
  }
  const linkBy = (r, text) => r.links.filter((l) => l.text.includes(text))
  const hrefOf = (r, text) => linkBy(r, text).map((l) => l.href)

  // The lead-form hrefs the page renders when nothing is published.
  const base = page('qc', {})
  const qcFinal = defaultsOf(ROUTE.qc, 'finalCta')
  const defaultPrimaryHref = hrefOf(base, qcFinal.primaryCta.label).at(-1)
  const A = 'Nút chính thử nghiệm ợ'
  const B = 'Nút phụ thử nghiệm ữ'

  const groups = {}
  const group = (name, fn) => {
    const checks = []
    const check = (label, pass, detail = '') => checks.push({ label, pass: !!pass, detail: String(detail) })
    try { fn(check) } catch (e) { check('threw', false, e.message) }
    groups[name] = checks
  }

  group('defaults unchanged', (check) => {
    check('primary CTA keeps the lead-form href', /^\/lien-he\/\?intent=/.test(defaultPrimaryHref ?? ''), defaultPrimaryHref)
    check('current row marked, no self-link', base.html.includes('Trang hiện tại') && !base.links.some((l) => l.href === ROUTE.qc), '')
  })

  group('label and href change together', (check) => {
    const r = page('qc', { finalCta: { 'primaryCta.label': A, 'primaryCta.path': '/bang-gia/' } })
    check('label renders', linkBy(r, A).length === 1, JSON.stringify(linkBy(r, A)))
    check('href is the published path', hrefOf(r, A)[0] === '/bang-gia/', hrefOf(r, A)[0])
  })

  group('label and href change independently', (check) => {
    const onlyLabel = page('qc', { finalCta: { 'primaryCta.label': A } })
    check('label only → href stays the lead form', hrefOf(onlyLabel, A)[0] === defaultPrimaryHref, hrefOf(onlyLabel, A)[0])
    const onlyPath = page('qc', { finalCta: { 'primaryCta.path': '/bang-gia/' } })
    check('path only → default label, new href', hrefOf(onlyPath, qcFinal.primaryCta.label).includes('/bang-gia/'), JSON.stringify(linkBy(onlyPath, qcFinal.primaryCta.label)))
  })

  group('internal path', (check) => {
    const r = page('qc', { finalCta: { 'secondaryCta.label': B, 'secondaryCta.path': '/tong-dai-quoc-te/?from=qc' } })
    check('secondary CTA reads its own field', hrefOf(r, B)[0] === '/tong-dai-quoc-te/?from=qc', hrefOf(r, B)[0])
    const p = page('qc', { finalCta: { 'primaryCta.label': A, 'primaryCta.path': '/giai-phap/' } })
    check('primary internal path kept byte for byte', hrefOf(p, A)[0] === '/giai-phap/', hrefOf(p, A)[0])
  })

  group('external https', (check) => {
    const r = page('qc', { finalCta: { 'primaryCta.label': A, 'primaryCta.path': 'https://example.com/gcalls?x=1&y=2' } })
    check('https href exact', hrefOf(r, A)[0] === 'https://example.com/gcalls?x=1&y=2', hrefOf(r, A)[0])
  })

  group('fragment anchor', (check) => {
    const r = page('qc', { finalCta: { 'primaryCta.label': A, 'primaryCta.path': '#bang-gia' } })
    check('fragment href exact', hrefOf(r, A)[0] === '#bang-gia', hrefOf(r, A)[0])
  })

  group('mailto and tel', (check) => {
    const mail = page('qc', { finalCta: { 'primaryCta.label': A, 'primaryCta.path': 'mailto:sales@example.com' } })
    check('mailto href exact', hrefOf(mail, A)[0] === 'mailto:sales@example.com', hrefOf(mail, A)[0])
    const tel = page('qc', { finalCta: { 'primaryCta.label': A, 'primaryCta.path': 'tel:+84 1900 0000' } })
    check('tel href exact', hrefOf(tel, A)[0] === 'tel:+84 1900 0000', hrefOf(tel, A)[0])
  })

  group('empty and null fall back', (check) => {
    const empty = page('qc', { finalCta: { 'primaryCta.label': A, 'primaryCta.path': '' } })
    check("'' → the default lead-form href", hrefOf(empty, A)[0] === defaultPrimaryHref, hrefOf(empty, A)[0])
    const nul = page('qc', { finalCta: { 'primaryCta.label': A, 'primaryCta.path': null } })
    check('null → the default lead-form href', hrefOf(nul, A)[0] === defaultPrimaryHref, hrefOf(nul, A)[0])
  })

  group('unicode label and path', (check) => {
    const label = 'Đăng ký tư vấn — Ưu đãi ổ ữ'
    const r = page('qc', { finalCta: { 'primaryCta.label': label, 'primaryCta.path': '/tin-t%E1%BB%A9c/?q=%C4%91' } })
    check('Vietnamese label byte-identical', linkBy(r, label).length === 1, '')
    check('percent-encoded path byte-identical', hrefOf(r, label)[0] === '/tin-t%E1%BB%A9c/?q=%C4%91', hrefOf(r, label)[0])
    const raw = page('qc', { finalCta: { 'primaryCta.label': label, 'primaryCta.path': '/tin-tức/' } })
    check('raw Unicode path kept as given', hrefOf(raw, label)[0] === '/tin-tức/', hrefOf(raw, label)[0])
  })

  group('nested legacy value', (check) => {
    const r = page('qc', { finalCta: { primaryCta: { label: A, path: '/bang-gia/' } } })
    check('nested label + path render', hrefOf(r, A)[0] === '/bang-gia/', hrefOf(r, A)[0])
  })

  group('flat wins over nested', (check) => {
    const r = page('qc', { finalCta: { primaryCta: { label: 'Nhãn lồng cũ', path: '/cu/' }, 'primaryCta.label': A, 'primaryCta.path': '/moi/' } })
    check('flat label wins', linkBy(r, A).length === 1 && linkBy(r, 'Nhãn lồng cũ').length === 0, '')
    check('flat path wins', hrefOf(r, A)[0] === '/moi/', hrefOf(r, A)[0])
  })

  group('route and section scope', (check) => {
    const other = page('qc', { finalCta: { 'primaryCta.label': A, 'primaryCta.path': '/bang-gia/' } }, { bootRoute: ROUTE.cx })
    check("another route's row is not applied", linkBy(other, A).length === 0 && hrefOf(other, qcFinal.primaryCta.label).at(-1) === defaultPrimaryHref, '')
    const section = page('qc', { pricing: { 'primaryCta.label': A, 'primaryCta.path': '/bang-gia/?wrong=section' }, finalCta: {} })
    check('a pricing value does not reach finalCta', hrefOf(section, qcFinal.primaryCta.label).at(-1) === defaultPrimaryHref, hrefOf(section, qcFinal.primaryCta.label).at(-1))
  })

  group('undeclared keys do not reach the DOM', (check) => {
    const r = page('qc', { finalCta: { 'primaryCta.label': A, 'primaryCta.pathx': '/khong-khai-bao/', 'primaryCta.href': '/khong-khai-bao-2/', 'tertiaryCta.path': '/khong-khai-bao-3/' } })
    check('no undeclared href anywhere', !r.links.some((l) => l.href.includes('khong-khai-bao')), JSON.stringify(r.links.filter((l) => l.href.includes('khong-khai-bao'))))
    check('declared field still applies', hrefOf(r, A)[0] === defaultPrimaryHref, hrefOf(r, A)[0])
    /*
     * The only nested link a component reads that the manifest does not
     * declare: Salesforce useCases.qaNote.link. Stored flat, it must stay an
     * unknown key — expanding it would put an uneditable href on the page.
     */
    const qaNote = defaultsOf(ROUTE.sf, 'useCases').qaNote.link
    const sfBase = page('sf', {})
    const sf = page('sf', { useCases: { 'qaNote.link': { label: qaNote.label, path: '/khong-khai-bao-4/' } } })
    check('component renders qaNote.link by default', sfBase.links.some((l) => l.href === qaNote.path), qaNote.path)
    check('undeclared qaNote.link stays inert', !sf.links.some((l) => l.href === '/khong-khai-bao-4/') && sf.links.some((l) => l.href === qaNote.path), '')
  })

  group('dangerous schemes refused', (check) => {
    const bad = ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', '\tjavascript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,<b>x</b>', 'vbscript:msgbox(1)', '//evil.example/x', '/\\evil.example', 'http:/missing-host', 'ftp://example.com/']
    for (const v of bad) {
      const r = page('qc', { finalCta: { 'primaryCta.label': A, 'primaryCta.path': v } })
      check(`${JSON.stringify(v)} → default href`, hrefOf(r, A)[0] === defaultPrimaryHref, hrefOf(r, A)[0])
    }
    const all = page('qc', { finalCta: { 'primaryCta.label': A, 'primaryCta.path': 'javascript:alert(1)' } })
    check('no javascript: href anywhere on the page', !all.links.some((l) => /^\s*javascript:/i.test(l.href)), '')
  })

  group('arrays and media untouched', (check) => {
    const IMAGE = { id: 42, url: 'https://example.test/a.webp', width: 1600, height: 900, alt: 'Ảnh' }
    const row = Object.freeze({ items: Object.freeze([Object.freeze({ need: 'Cần ổ', product: 'P', path: 'javascript:x' }), Object.freeze({ need: 'Cần 2', product: 'Q', path: '/ok/' })]), heroImage: IMAGE, steps: Object.freeze(['a', 'b']), flag: false, n: 0, empty: '' })
    const before = JSON.stringify(row)
    const out = m.dropUnsafeUrls(row, ['items[].path'])
    check('input not mutated', JSON.stringify(row) === before, '')
    check('only the unsafe path dropped', JSON.stringify(out.items) === JSON.stringify([{ need: 'Cần ổ', product: 'P' }, { need: 'Cần 2', product: 'Q', path: '/ok/' }]), JSON.stringify(out.items))
    check('image, list, false, 0, empty string kept', out.heroImage === IMAGE && out.steps === row.steps && out.flag === false && out.n === 0 && out.empty === '', '')
    check('nothing to drop → same object back', m.dropUnsafeUrls(row, ['missing.path']) === row, '')
  })

  group('current row follows its path', (check) => {
    const items = defaultsOf(ROUTE.qc, 'boundaries').items
    const stored = items.map(({ need, product, path: p }) => ({ need, product, path: p })) // as Content Studio stores them: no `current`
    const moved = page('qc', { boundaries: { items: stored.map((it, i) => (i === 3 ? { ...it, path: '/giai-phap/?from=boundaries' } : it)) } })
    check('edited current-row path becomes a link', moved.links.some((l) => l.href === '/giai-phap/?from=boundaries'), '')
    check('no row stays marked once the path moved', !moved.html.includes('Trang hiện tại'), '')
    const reordered = page('qc', { boundaries: { items: [stored[3], stored[0], stored[1], stored[2]] } })
    const marked = reordered.html.match(/Trang hiện tại/g)?.length ?? 0
    check('reordered list marks exactly the self row', marked === 1 && !reordered.links.some((l) => l.href === ROUTE.qc) && reordered.links.some((l) => l.href === stored[0].path), `marked=${marked}`)
    const crm = defaultsOf(ROUTE.crm, 'boundaries').items
    const off = page('crm', { boundaries: { items: crm.map((it) => (it.current ? { ...it, current: false } : it)) } })
    check('integration toggle current:false links the row', off.links.some((l) => l.href === ROUTE.crm), '')
    const sf = defaultsOf(ROUTE.sf, 'relationships').items.map(({ product, need, path: p }) => ({ product, need, path: p }))
    const sfMoved = page('sf', { relationships: { items: sf.map((it) => (it.path === ROUTE.sf ? { ...it, path: '/tich-hop/hubspot/?from=sf' } : it)) } })
    check('Salesforce relationship row path becomes a link', sfMoved.links.some((l) => l.href === '/tich-hop/hubspot/?from=sf'), '')
  })

  group('registry matches the manifest', (check) => {
    let declared = 0
    for (const p of MANIFEST.pages) for (const s of p.sections ?? []) for (const [k, f] of Object.entries(s.fields ?? {})) {
      if (f.type === 'url') { declared++; check(`${p.path}::${s.key} ${k}`, m.urlFieldsFor(p.path, s.key)?.includes(k)) }
      for (const [sub, sf] of Object.entries(f.item ?? {})) if (sf?.type === 'url') { declared++; check(`${p.path}::${s.key} ${k}[].${sub}`, m.urlFieldsFor(p.path, s.key)?.includes(`${k}[].${sub}`)) }
    }
    const registry = Object.values(m.URL_FIELDS).flat().length
    check(`registry ${registry} = manifest ${declared}`, registry === declared && declared > 0, `${registry}/${declared}`)
  })

  return groups
}

/* ── Run ────────────────────────────────────────────────────────────────── */
const summarize = (groups) => Object.entries(groups).map(([name, checks]) => ({ name, pass: checks.every((c) => c.pass), checks }))
const real = summarize(runGroups(await bundle()))
const total = real.reduce((n, g) => n + g.checks.length, 0)
const passed = real.reduce((n, g) => n + g.checks.filter((c) => c.pass).length, 0)
if (!BREAK) for (const g of real) for (const c of g.checks) if (!c.pass) console.log(`FAIL  [${g.name}] ${c.label}${c.detail ? ` — ${c.detail}` : ''}`)

const controls = []
for (const [name, mutant] of Object.entries(MUTANTS)) {
  if (BREAK && BREAK !== name) continue
  let groups
  try { groups = summarize(runGroups(await bundle(mutant.edits))) } catch (e) { controls.push({ name, target: mutant.target, fired: false, error: e.message }); continue }
  const target = groups.find((g) => g.name === mutant.target)
  controls.push({ name, target: mutant.target, fired: !!target && !target.pass, failedGroups: groups.filter((g) => !g.pass).map((g) => g.name) })
}
const inert = controls.filter((c) => !c.fired)
for (const c of controls) console.log(`${c.fired ? 'fired' : 'INERT'}  control ${c.name} → ${c.target}${c.error ? ` (${c.error})` : ''}`)

if (BREAK) process.exit(inert.length ? 1 : 0)
fs.writeFileSync(path.join(ROOT, 'scripts/url-fields-contract-results.json'), JSON.stringify({ suite: 'url fields contract', provenance: auditProvenance(null, { root: ROOT }), total, passed, groups: real, controls, inert: inert.length }, null, 2) + '\n')
console.log(`${passed}/${total} · groups ${real.filter((g) => g.pass).length}/${real.length} · controls ${controls.length - inert.length}/${controls.length} fired · INERT ${inert.length}`)
process.exit(passed === total && inert.length === 0 ? 0 : 1)
