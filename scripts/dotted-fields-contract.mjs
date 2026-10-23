#!/usr/bin/env node
/**
 * Contract for expandDottedFields() — Content Studio's flat dotted keys read
 * through useGcallsContent's mergeKnown().
 *
 * Every assertion group is run against the real implementation and then
 * against eight planted defects. A control must make ITS group fail; a control
 * whose group still passes is INERT and fails the run, because a check nobody
 * has seen fail is not a check.
 *
 * Usage:
 *   node scripts/dotted-fields-contract.mjs                 # real + all controls
 *   node scripts/dotted-fields-contract.mjs --break=<case>  # one control only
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

const dir = mkdtempSync(path.join(tmpdir(), 'gcalls-dotted-'))
const entry = path.join(dir, 'entry.ts')
fs.writeFileSync(entry, [
  `export { expandDottedFields, dottedPath } from '${ROOT}/src/lib/gcallsContent/dotted.ts'`,
  `export { DOTTED_FIELDS, dottedFieldsFor } from '${ROOT}/src/lib/gcallsContent/dottedFields.ts'`,
  `export { mergeKnown } from '${ROOT}/src/lib/gcallsContent/useGcallsContent.ts'`,
].join('\n'))
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: path.join(dir, 'out.mjs'), logLevel: 'silent' })
const real = await import(pathToFileURL(path.join(dir, 'out.mjs')).href)
rmSync(dir, { recursive: true, force: true })
const { mergeKnown, dottedFieldsFor, DOTTED_FIELDS } = real
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json'), 'utf8'))

/* ── Planted defects: each is a plausible way to get this wrong ─────────── */
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const setPath = (out, segs, value) => {
  let node = out
  for (const s of segs.slice(0, -1)) { node[s] = isObj(node[s]) ? { ...node[s] } : {}; node = node[s] }
  node[segs[segs.length - 1]] = value
}
const ALL_DECLARED = [...new Set(Object.values(DOTTED_FIELDS).flat())]
const MUTANTS = {
  'no-unflatten': () => (source) => source,
  'precedence-reversed': () => (source, declared) => {
    // flat first, nested copied over it afterwards
    if (!isObj(source)) return source
    const out = {}
    for (const k of [...declared].sort()) if (Object.hasOwn(source, k)) setPath(out, k.split('.'), source[k])
    for (const k of Object.keys(source)) if (!declared.includes(k)) out[k] = isObj(source[k]) && isObj(out[k]) ? { ...out[k], ...source[k] } : source[k]
    return out
  },
  'falsy-dropped': () => (source, declared) => {
    const out = real.expandDottedFields(source, declared)
    if (!isObj(source)) return out
    // a truthiness test where a presence test belongs
    for (const k of declared) if (Object.hasOwn(source, k) && !source[k]) { const segs = k.split('.'); let n = out; for (const s of segs.slice(0, -1)) n = n?.[s]; if (n) delete n[segs[segs.length - 1]] }
    return out
  },
  'array-broken': () => (source, declared) => {
    if (!isObj(source)) return source
    const out = { ...source }
    for (const k of [...declared].sort()) if (Object.hasOwn(source, k)) { const v = source[k]; setPath(out, k.split('.'), Array.isArray(v) ? { ...v } : v); delete out[k] }
    return out
  },
  'proto-accepted': () => (source, declared) => {
    if (!isObj(source)) return source
    const out = {}
    for (const k in source) out[k] = source[k] // copies through __proto__ too
    for (const k of declared) if (k in source) { let node = out; const segs = k.split('.'); for (const s of segs.slice(0, -1)) { node[s] = node[s] ?? {}; node = node[s] } node[segs[segs.length - 1]] = source[k] }
    return out
  },
  'wrong-scope': () => (source) => real.expandDottedFields(source, ALL_DECLARED),
  'undeclared-accepted': () => (source) => real.expandDottedFields(source, isObj(source) ? Object.keys(source).filter((k) => k.includes('.')) : []),
  'order-dependent': () => (source, declared) => {
    if (!isObj(source)) return source
    const out = {}
    // last writer wins, in whatever order the keys arrived
    for (const k of Object.keys(source)) { if (declared.includes(k)) setPath(out, k.split('.'), source[k]); else out[k] = source[k] }
    return out
  },
}
const TARGET = {
  'no-unflatten': 'flat payload renders',
  'precedence-reversed': 'flat wins over nested',
  'falsy-dropped': 'false, 0, empty string and null survive',
  'array-broken': 'arrays and image objects survive',
  'proto-accepted': 'prototype pollution refused',
  'wrong-scope': 'route and section scope',
  'undeclared-accepted': 'undeclared dotted keys stay flat',
  'order-dependent': 'key order does not change the result',
}
if (BREAK && !MUTANTS[BREAK]) { console.error(`unknown control "${BREAK}" — one of ${Object.keys(MUTANTS).join(', ')}`); process.exit(2) }

/* ── The assertion groups ───────────────────────────────────────────────── */
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const deepFreeze = (v) => { if (v && typeof v === 'object') { Object.values(v).forEach(deepFreeze); Object.freeze(v) } return v }
const permutations = (xs) => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])))
const reorder = (obj, order) => Object.fromEntries(order.map((k) => [k, obj[k]]))
const IMAGE = { id: 42, url: 'https://example.test/a.webp', width: 1600, height: 900, alt: 'Ảnh mẫu' }

function runGroups(expand) {
  const groups = {}
  const group = (name, fn) => {
    const checks = []
    const check = (label, pass, detail = '') => checks.push({ label, pass: !!pass, detail: String(detail) })
    try { fn(check) } catch (e) { check('threw', false, e.message) }
    groups[name] = checks
  }

  group('flat payload renders', (check) => {
    const declared = ['before.steps', 'primaryCta.label', 'secondaryCta.path']
    const defaults = { primaryCta: { label: 'Mặc định', path: '/a/' }, secondaryCta: { label: 'Phụ', path: '/b/' }, before: { label: 'Trước', steps: ['s1'] } }
    const stored = deepFreeze({ 'primaryCta.label': 'Đăng ký tư vấn ngay', 'secondaryCta.path': '/bang-gia/', 'before.steps': ['Gọi thủ công', 'Ghi chú rời rạc'] })
    const out = mergeKnown(defaults, expand(stored, declared))
    check('CTA label', out.primaryCta.label === 'Đăng ký tư vấn ngay', out.primaryCta.label)
    check('CTA path', out.secondaryCta.path === '/bang-gia/', out.secondaryCta.path)
    check('before.steps', same(out.before.steps, ['Gọi thủ công', 'Ghi chú rời rạc']), JSON.stringify(out.before.steps))
    check('untouched siblings keep defaults', out.primaryCta.path === '/a/' && out.secondaryCta.label === 'Phụ' && out.before.label === 'Trước')
    check('Unicode code points exact', [...out.primaryCta.label].length === [...'Đăng ký tư vấn ngay'].length && out.primaryCta.label.normalize('NFC') === out.primaryCta.label)
  })

  group('flat wins over nested', (check) => {
    const declared = ['primaryCta.label']
    const out = expand(deepFreeze({ primaryCta: { label: 'nested', path: '/giu-nguyen/' }, 'primaryCta.label': 'flat' }), declared)
    check('flat value wins', out.primaryCta?.label === 'flat', JSON.stringify(out.primaryCta))
    check('nested sibling kept', out.primaryCta?.path === '/giu-nguyen/', JSON.stringify(out.primaryCta))
  })

  group('false, 0, empty string and null survive', (check) => {
    const declared = ['a.count', 'a.empty', 'a.flag', 'a.none']
    const out = expand(deepFreeze({ 'a.flag': false, 'a.count': 0, 'a.empty': '', 'a.none': null }), declared)
    check('false', out.a && Object.hasOwn(out.a, 'flag') && out.a.flag === false)
    check('0', out.a && Object.hasOwn(out.a, 'count') && out.a.count === 0)
    check('empty string', out.a && Object.hasOwn(out.a, 'empty') && out.a.empty === '')
    check('null', out.a && Object.hasOwn(out.a, 'none') && out.a.none === null)
  })

  group('arrays and image objects survive', (check) => {
    const declared = ['before.steps', 'hero.image', 'related.links']
    const links = [{ label: 'Gcalls CX', path: '/gcalls-cx/' }, { label: 'Bảng giá', path: '/bang-gia/' }]
    const out = expand(deepFreeze({ 'before.steps': ['một', 'hai', 'ba'], 'related.links': links, 'hero.image': IMAGE }), declared)
    check('string array', Array.isArray(out.before?.steps) && same(out.before.steps, ['một', 'hai', 'ba']), JSON.stringify(out.before?.steps))
    check('object array', Array.isArray(out.related?.links) && same(out.related.links, links))
    check('image object', same(out.hero?.image, IMAGE))
    const merged = mergeKnown({ related: { title: 'T', links: [{ label: 'x', path: '/x/' }] } }, out)
    check('repeater through mergeKnown', same(merged.related.links, links), JSON.stringify(merged.related.links))
  })

  group('prototype pollution refused', (check) => {
    // One safe key alongside, so the copy-and-expand path really runs.
    const declared = ['__proto__.polluted', 'a.__proto__.polluted', 'constructor.prototype.polluted', 'prototype.polluted', 'a..b', 'primaryCta.label']
    const source = JSON.parse('{"__proto__.polluted":"x","a.__proto__.polluted":"x","constructor.prototype.polluted":"x","prototype.polluted":"x","a..b":"x","__proto__":{"polluted":"x"},"primaryCta.label":"an toàn"}')
    let out
    try { out = expand(source, declared) } finally {
      check('Object.prototype untouched', !Object.hasOwn(Object.prototype, 'polluted') && ({}).polluted === undefined)
      delete Object.prototype.polluted
    }
    check('result has the ordinary prototype', Object.getPrototypeOf(out) === Object.prototype)
    check('no own __proto__ key copied', !Object.hasOwn(out, '__proto__'))
    check('no prototype or constructor path built', !Object.hasOwn(out, 'prototype') && !Object.hasOwn(out, 'constructor') && !(out.a && Object.getPrototypeOf(out.a) !== Object.prototype))
    check('unsafe paths refused by dottedPath', declared.slice(0, -1).every((k) => real.dottedPath(k) === null))
    check('the safe key beside them still expands', out.primaryCta?.label === 'an toàn')
    // inherited properties are never read as values
    const inherited = Object.create({ 'primaryCta.label': 'inherited' })
    const fromInherited = expand(inherited, ['primaryCta.label'])
    check('inherited key not read', fromInherited?.primaryCta === undefined)
  })

  group('route and section scope', (check) => {
    const products = dottedFieldsFor('/san-pham/', 'hero') ?? []
    check('registry has /san-pham/ hero', products.includes('secondaryCta.path'), JSON.stringify(products))
    // A key one section declares and a sibling section of the same route does not.
    const [, declaredHere, declaredThere] = (() => {
      for (const page of MANIFEST.pages) for (const a of page.sections ?? []) for (const b of page.sections ?? []) {
        const ka = dottedFieldsFor(page.path, a.key) ?? []
        const kb = dottedFieldsFor(page.path, b.key) ?? []
        const k = ka.find((x) => kb.length && !kb.includes(x))
        if (a !== b && k) return [page, [k], kb]
      }
      return [null, [], []]
    })()
    const onlyHere = declaredHere[0]
    check('a section-exclusive key exists to test with', !!onlyHere)
    check('no route bleeds into home', dottedFieldsFor('/', 'hero') === undefined)
    check('unknown section is undefined', dottedFieldsFor('/san-pham/', 'nope') === undefined)
    check('prototype keys are not registry entries', dottedFieldsFor('__proto__', '') === undefined && dottedFieldsFor('constructor', '') === undefined)
    const out = expand(deepFreeze({ [onlyHere]: 'khác' }), declaredThere)
    check(`'${onlyHere}' is not expanded for a section that does not declare it`, Object.hasOwn(out, onlyHere) && out[onlyHere.split('.')[0]] === undefined, JSON.stringify(out))
    const homeHero = deepFreeze({ heading: 'Tiêu đề', 'secondaryCta.path': '/x/' })
    check('home (no dotted keys) is returned as is', expand(homeHero, dottedFieldsFor('/', 'hero')) === homeHero)
  })

  group('undeclared dotted keys stay flat', (check) => {
    const out = expand(deepFreeze({ 'primaryCta.label': 'ok', 'foo.bar': 1, 'tracking.id': 'x' }), ['primaryCta.label'])
    check('declared expanded', out.primaryCta?.label === 'ok')
    check('undeclared not expanded', Object.hasOwn(out, 'foo.bar') && out.foo === undefined && Object.hasOwn(out, 'tracking.id') && out.tracking === undefined, JSON.stringify(out))
  })

  group('key order does not change the result', (check) => {
    const declared = ['primaryCta.label', 'primaryCta.path', 'secondaryCta.label']
    const base = { 'primaryCta.label': 'flat', primaryCta: { label: 'nested', path: '/n/' }, 'secondaryCta.label': 'Phụ', heading: 'H' }
    const results = permutations(Object.keys(base)).map((order) => JSON.stringify(sortKeys(expand(deepFreeze(reorder(base, order)), declared))))
    check('every order gives one result', new Set(results).size === 1, `${new Set(results).size} distinct`)
    check('declared order does not matter either', JSON.stringify(sortKeys(expand(base, [...declared].reverse()))) === results[0])
  })

  group('input is never mutated', (check) => {
    const source = { 'primaryCta.label': 'a', primaryCta: { path: '/p/' } }
    const before = JSON.stringify(source)
    expand(source, ['primaryCta.label'])
    check('source unchanged', JSON.stringify(source) === before)
  })

  return groups
}
function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys)
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])]))
  return v
}

/* ── Registry ↔ manifest: every declared key has a nested default ──────── */
const registry = []
{
  const get = (o, p) => p.split('.').reduce((a, k) => (a && typeof a === 'object' && Object.hasOwn(a, k) ? a[k] : undefined), o)
  let dotted = 0
  let consumable = 0
  for (const page of MANIFEST.pages) for (const s of page.sections ?? []) for (const k of Object.keys(s.fields ?? {}).filter((x) => x.includes('.'))) {
    dotted++
    const listed = (dottedFieldsFor(page.path, s.key) ?? []).includes(k)
    const nested = get(s.defaults, k) !== undefined && !Object.hasOwn(s.defaults ?? {}, k)
    if (listed && nested && real.dottedPath(k)) consumable++
    else registry.push(`${page.key}.${s.key}.${k}`)
  }
  registry.unshift({ dotted, consumable })
}

/* ── Run ────────────────────────────────────────────────────────────────── */
const failedIn = (groups) => Object.entries(groups).filter(([, cs]) => cs.some((c) => !c.pass)).map(([n]) => n)
const controls = []
for (const name of BREAK ? [BREAK] : Object.keys(MUTANTS)) {
  const failed = failedIn(runGroups(MUTANTS[name]()))
  controls.push({ name, target: TARGET[name], fired: failed.includes(TARGET[name]), failedGroups: failed })
}
if (BREAK) {
  const c = controls[0]
  console.log(c.fired ? `control "${BREAK}" fired — ${c.target}` : `CONTROL DID NOT FIRE — ${BREAK} (failed: ${c.failedGroups.join(', ') || 'none'})`)
  process.exit(c.fired ? 0 : 1)
}

const groups = runGroups(real.expandDottedFields)
const checks = Object.entries(groups).flatMap(([g, cs]) => cs.map((c) => ({ group: g, ...c })))
const failures = checks.filter((c) => !c.pass)
const [{ dotted, consumable }, ...registryGaps] = registry
const inert = controls.filter((c) => !c.fired)
for (const c of checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  [${c.group}] ${c.label}${c.pass || !c.detail ? '' : ` — ${c.detail}`}`)
console.log(`registry: ${consumable}/${dotted} dotted manifest keys listed, safe and backed by a nested default`)
for (const c of controls) console.log(`${c.fired ? 'FIRED' : 'INERT'}  control ${c.name} → ${c.target}`)
const out = {
  suite: 'dotted fields contract',
  provenance: auditProvenance(null, { root: ROOT }),
  total: checks.length,
  passed: checks.length - failures.length,
  registry: { dotted, consumable, gaps: registryGaps },
  controls,
  inertControls: inert.length,
  checks,
}
fs.writeFileSync(path.join(ROOT, 'scripts/dotted-fields-contract-results.json'), JSON.stringify(out, null, 2) + '\n')
console.log(`${out.passed}/${out.total} · registry ${consumable}/${dotted} · controls ${controls.length - inert.length}/${controls.length} fired · INERT ${inert.length}`)
process.exit(failures.length === 0 && registryGaps.length === 0 && inert.length === 0 && dotted > 0 ? 0 : 1)
