#!/usr/bin/env node
/**
 * The manifest and the React pages must describe the same page.
 *
 * A route can be marked editable and still be broken in ways nothing else
 * notices: a section whose `previewSelector` points at an id the page stopped
 * rendering, a section key that exists twice, a schema field the component
 * never reads, or — the one that actually loses work — a component that renders
 * a value the schema does not expose, so an editor publishes an override and
 * that part of the page silently ignores it.
 *
 * None of that is visible from the endpoint, and none of it is visible from a
 * screenshot. It is visible by reading both sides and comparing them, which is
 * what this does.
 *
 * Checks, per editable route:
 *   - the page component calls `useGcallsContent` once per manifest section
 *   - every section key in the manifest is bound in the component
 *   - every bound key exists in the manifest (no orphan bindings)
 *   - section keys are unique
 *   - every `previewSelector` id is actually rendered by the component
 *   - no schema field is a JSX/JS/CSS/template escape hatch
 *   - routes reading live WordPress data do not freeze it into the schema
 *
 * Usage:
 *   node scripts/content-schema-audit.mjs
 *   node scripts/content-schema-audit.mjs --break orphan-field
 */
import fs from 'node:fs'
import path from 'node:path'
import { auditProvenance } from './lib/audit-provenance.mjs'

const args = process.argv.slice(2)
const opt = (n, d) => {
  const i = args.indexOf(n)
  if (i >= 0) return args[i + 1]
  const eq = args.find((a) => a.startsWith(`${n}=`))
  return eq ? eq.slice(n.length + 1) : d
}
const KNOWN = ['--break', '--out']
for (let i = 0; i < args.length; i++) {
  const a = args[i]
  if (!a.startsWith('--')) continue
  const name = a.includes('=') ? a.slice(0, a.indexOf('=')) : a
  if (!KNOWN.includes(name)) { console.error(`Unknown flag: ${a}`); process.exit(2) }
  if (!a.includes('=')) i++
}
const OUT = opt('--out', 'scripts/content-schema-audit-results.json')
const BREAK = opt('--break', null)
const BREAK_CASES = [
  'missing-schema', 'orphan-field', 'unbound-section', 'duplicate-key',
  'dead-selector', 'unsafe-field', 'frozen-dynamic',
]
if (BREAK && !BREAK_CASES.includes(BREAK)) {
  console.error(`Unknown --break case: ${BREAK}\nKnown: ${BREAK_CASES.join(', ')}`)
  process.exit(2)
}

/*
 * The groups are read out of the SHIPPED manifest rather than by bundling the
 * TypeScript contract: the manifest is what the renderer and Content Studio
 * both see, so an audit that read the source would be checking a different
 * artefact from the one that ships.
 */
const MEDIA_GROUPS = []

const manifest = JSON.parse(
  fs.readFileSync('wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json', 'utf8'),
)
for (const page of manifest.pages) {
  for (const group of page.mediaGroups ?? []) MEDIA_GROUPS.push(group)
}

const routerSrc = fs.readFileSync('src/app/router.tsx', 'utf8')


/** Resolves a local `@/...` import to a file, if it is one. */
function resolveLocal(spec) {
  if (!spec.startsWith('@/')) return null
  const base = path.join('src', spec.slice(2))
  for (const c of [`${base}.tsx`, `${base}.ts`, path.join(base, 'index.tsx'), path.join(base, 'index.ts')]) {
    if (fs.existsSync(c)) return c
  }
  return null
}

/**
 * A component's own source plus that of the local components it imports.
 *
 * Two levels: pages import section components, and a barrel file
 * (`@/components/product-ui`) imports the components that actually render. One
 * level stopped at the barrel and saw nothing.
 */
function readWithLocalImports(file, depth = 2, seen = new Set()) {
  if (seen.has(file) || depth < 0) return ''
  seen.add(file)
  let own = ''
  try { own = fs.readFileSync(file, 'utf8') } catch { return '' }
  if (depth === 0) return own
  const children = [...own.matchAll(/from '(@\/[^']+)'/g)]
    .map((m) => resolveLocal(m[1]))
    .filter(Boolean)
  return own + '\n' + children.map((c) => readWithLocalImports(c, depth - 1, seen)).join('\n')
}

const checks = []
const failures = []
function check(name, pass, detail) {
  checks.push({ name, pass, detail })
  if (!pass) failures.push({ name, detail })
}

/** route key -> component file, via the router table. */
function componentFile(key, routePath) {
  const at = routePath === '/'
    ? routerSrc.search(/\{\s*index:\s*true,\s*element:\s*</)
    : routerSrc.search(new RegExp(`ROUTES\\.${key}\\b`))
  if (at < 0) return null
  const m = routerSrc.slice(at, at + 400).match(/<([A-Z][A-Za-z0-9_]*)/)
  if (!m) return null
  const name = m[1]
  const stack = ['src/pages', 'src/components']
  while (stack.length) {
    const d = stack.pop()
    let entries = []
    try { entries = fs.readdirSync(d, { withFileTypes: true }) } catch { continue }
    for (const e of entries) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) stack.push(p)
      else if (e.name === `${name}.tsx`) return p
    }
  }
  return null
}

/*
 * Field types that would let an editor put code on the page.
 *
 * C2 forbids JSX, JavaScript, CSS, component names, template paths, raw HTML
 * and route logic as editable fields. The schema has no type for any of those,
 * so the check is that none appears — and it names the shape rather than a
 * blocklist of words, because the risk is a TYPE being added later, not a
 * particular string being typed today.
 */
const UNSAFE_TYPES = new Set(['html', 'raw', 'jsx', 'component', 'template', 'script', 'css'])
/** Field keys that carry structure rather than content. */
const STRUCTURAL_KEYS = /^(anchorId|componentName|templatePath|className|style|route|path)$/

/* Routes whose content is read from WordPress at runtime and must stay dynamic. */
const DYNAMIC_ROUTES = new Set(
  JSON.parse(fs.existsSync('scripts/content-route-inventory.json')
    ? fs.readFileSync('scripts/content-route-inventory.json', 'utf8')
    : '{"withDynamicData":[]}').withDynamicData || [],
)

const pages = manifest.pages || []
const editable = pages.filter((p) => Array.isArray(p.sections) && p.sections.length > 0)

const report = []
let dynamicRoutesChecked = 0
for (const page of editable) {
  const tag = `[${page.key}]`
  const file = componentFile(page.key, page.path)
  check(`${tag} component resolved from the router`, !!file, `no component for ${page.key}`)
  if (!file) continue
  /*
   * Read the page AND the local components it renders.
   *
   * Reading only the page file was wrong in a way that pointed at the wrong
   * culprit: `HomePage` and friends render section components that each call
   * `useGcallsContent` and each own the heading id, so the page file contains
   * neither. The audit reported five routes that demonstrably work as
   * completely unbound with every selector dead — a wall of red about the
   * scanner, not the code.
   */
  let src = readWithLocalImports(file)

  /* Breakers mutate the data this audit reads, the way a real mistake would. */
  let sections = page.sections.map((s) => ({ ...s }))
  if (BREAK === 'missing-schema') sections = []
  if (BREAK === 'orphan-field') sections[0] = { ...sections[0], fields: { ...sections[0].fields, __notRendered: { type: 'text', label: 'x' } } }
  if (BREAK === 'unbound-section') sections.push({ ...sections[0], key: '__unbound' })
  if (BREAK === 'duplicate-key') sections.push({ ...sections[0] })
  if (BREAK === 'dead-selector') sections[0] = { ...sections[0], previewSelector: 'section[aria-labelledby="no-such-id-anywhere"]' }
  if (BREAK === 'unsafe-field') sections[0] = { ...sections[0], fields: { ...sections[0].fields, className: { type: 'text', label: 'x' } } }
  if (BREAK === 'frozen-dynamic') {
    const i = sections.findIndex((s) => Array.isArray(s.dynamic) && s.dynamic.length)
    if (i >= 0) sections[i] = { ...sections[i], fields: { ...sections[i].fields, posts: { type: 'repeater', label: 'Bài viết' } } }
  }

  check(`${tag} has at least one section`, sections.length > 0, `${sections.length} sections`)

  /* Section keys must be unique. */
  const keys = sections.map((s) => s.key)
  const dupes = keys.filter((k, i) => keys.indexOf(k) !== i)
  check(`${tag} section keys are unique`, dupes.length === 0, `duplicated: ${[...new Set(dupes)].join(', ')}`)

  /* Every manifest section must be bound in the component, and vice versa. */
  const bound = new Set(
    [...src.matchAll(/useGcallsContent\([^,]+,\s*'([^']+)'/g)].map((m) => m[1]),
  )
  const unbound = keys.filter((k) => !bound.has(k))
  check(`${tag} every section is bound in the component`, unbound.length === 0,
    `not bound: ${unbound.join(', ')}`)

  /*
   * Orphan bindings are judged from the PAGE'S OWN FILE, not the transitive
   * scan.
   *
   * The transitive read reaches shared components — a product-ui barrel pulls
   * in the home page's sections — so their bindings appeared to belong to every
   * page that renders one. That reported `callTimeline`, `crm`, `analytics` as
   * orphans on three integration routes that never mention them. A binding this
   * route is responsible for is one written in this route's file.
   */
  const ownSrc = fs.readFileSync(file, 'utf8')
  const ownBound = [...ownSrc.matchAll(/useGcallsContent\([^,]+,\s*'([^']+)'/g)].map((m) => m[1])
  const orphanBindings = ownBound.filter((k) => !keys.includes(k))
  check(`${tag} no binding without a schema section`, orphanBindings.length === 0,
    `bound but not in manifest: ${[...new Set(orphanBindings)].join(', ')}`)

  /* previewSelector must address something the component renders. */
  const deadSelectors = []
  for (const s of sections) {
    const sel = s.previewSelector || ''
    const idMatch = sel.match(/aria-labelledby="([^"]+)"/)
    if (!idMatch) continue // structural selectors like `main > section:first-of-type`
    const id = idMatch[1]
    /*
     * The id may be COMPOSED rather than literal.
     *
     * Hub pages build theirs as `${PRODUCTS_HUB.id}-h1`, so the string
     * "products-h1" never appears in the source even though the DOM renders it.
     * Searching only for the literal marked six healthy selectors dead. Falling
     * back to the trailing segment matches the template form; it is weaker, and
     * says so, but it stops the check reporting the opposite of the truth.
     */
    const literal = src.includes(`"${id}"`) || src.includes(`'${id}'`)
    const suffix = id.includes('-') ? id.slice(id.indexOf('-')) : null
    const composed = suffix ? new RegExp(`\\}${suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["\`]`).test(src) : false
    if (!literal && !composed) deadSelectors.push(`${s.key} → ${id}`)
  }
  check(`${tag} every previewSelector id is rendered`, deadSelectors.length === 0,
    deadSelectors.join('; '))

  /*
   * Every schema field must be something the component actually reads.
   *
   * This is the check C6 asks for by name — "schema có field Shell không sử
   * dụng" — and it was missing: the `orphan-field` control was in the list,
   * planted a field nothing renders, and the audit passed it. A control for a
   * check that does not exist reports success for a rule nobody enforces, which
   * is the same failure shape as the bugs this release is guarding against.
   *
   * A field is "used" when the source mentions `.field` — the components read
   * overrides as `hero.eyebrow`. Only TOP-LEVEL keys are checked; repeater item
   * fields are rendered through a map callback whose parameter name varies, and
   * asserting those by text search would produce noise rather than safety.
   */
  /*
   * Media slots are read as a GROUP, not as `.field` each.
   *
   * `readMediaSlot(content, 'visual')` consumes `visual` and its six sibling
   * keys in one call, because the siblings are what the resolver folds into the
   * media object (and what the live preview needs read client-side). None of
   * them ever appears as `.visualFocalX` in a component, so the text rule below
   * reported all seven as unread on eleven routes.
   *
   * This stays deliberately narrow: only the exact key named in a
   * `readMediaSlot(_, '<key>')` call is credited, and only for that key's own
   * six suffixes. A planted orphan field still fails, which is the point of the
   * control — the rule is being taught a second way a field can be read, not
   * relaxed.
   */
  /*
   * A composite group is the third way a media field is read, and the only one
   * where the key never appears in the component at all.
   *
   * `<CompositeStage groupId="home.hero">` hands the group to the resolver,
   * which looks its whole slot and its layer slots up in mediaContract.ts and
   * draws each one. The keys live in the CONTRACT, which is the entire point —
   * P1 forbade precedence being read off the source — so crediting them here
   * means asking the same contract the renderer asks, not loosening the rule.
   *
   * Still narrow: only groups this component actually MOUNTS are credited, and
   * only the slots those groups declare. A field outside every mounted group
   * fails exactly as before.
   */
  const MEDIA_SUFFIXES = ['', 'Alt', 'Decorative', 'DisplayMode', 'FocalX', 'FocalY', 'VisualMode']
  const mediaSlotKeys = new Set()
  for (const m of src.matchAll(/readMediaSlot\(\s*[A-Za-z_$][\w$]*\s*,\s*'([A-Za-z_][\w]*)'/g)) {
    for (const suffix of MEDIA_SUFFIXES) mediaSlotKeys.add(m[1] + suffix)
  }
  for (const m of src.matchAll(/groupId="([^"]+)"/g)) {
    const group = MEDIA_GROUPS.find((g) => g.groupId === m[1])
    if (!group) continue
    for (const slotId of [group.wholeSlotId, ...group.layerSlotIds]) {
      const key = slotId.split('.').pop()
      for (const suffix of MEDIA_SUFFIXES) mediaSlotKeys.add(key + suffix)
    }
  }

  const unusedFields = []
  for (const sec of sections) {
    for (const fk of Object.keys(sec.fields || {})) {
      if (mediaSlotKeys.has(fk)) continue
      /*
       * A nested field is used when its PARENT is read.
       *
       * `inferFields` flattens objects into dotted paths, and components pass
       * the object whole — `secondaryCta={hero.secondaryCta}` — so the leaf
       * `.label` never appears in the source. Matching on the leaf reported
       * every nested field on eight routes as unread.
       */
      const root = fk.split('.')[0]
      if (!new RegExp(`\\.${root}\\b`).test(src)) unusedFields.push(`${sec.key}.${fk}`)
    }
  }
  check(`${tag} every schema field is read by the component`, unusedFields.length === 0,
    unusedFields.slice(0, 6).join(', '))

  /* No field may be an escape hatch into code or structure. */
  const unsafe = []
  for (const s of sections) {
    for (const [fk, def] of Object.entries(s.fields || {})) {
      if (UNSAFE_TYPES.has(String(def?.type))) unsafe.push(`${s.key}.${fk}:${def.type}`)
      if (STRUCTURAL_KEYS.test(fk)) unsafe.push(`${s.key}.${fk} (structural)`)
    }
  }
  check(`${tag} no field exposes code or structure`, unsafe.length === 0, unsafe.join(', '))

  /*
   * A route that reads WordPress at runtime must not also carry that data as a
   * static schema field — publishing it once would freeze a live list.
   */
  /*
   * Sections that declare WordPress-owned data must not also STORE it.
   *
   * Driven by the section's own `dynamic` list rather than by the route name
   * plus a guess at field names. The guess flagged `faq.items` on /blog/ — an
   * authored list of questions that has nothing to do with WordPress — because
   * it was a repeater called "items" on a route that happens to read the REST
   * API. A rule that cannot tell authored content from live data is not a rule.
   */
  const dynamicSections = sections.filter((s) => Array.isArray(s.dynamic) && s.dynamic.length)
  if (dynamicSections.length) {
    dynamicRoutesChecked += 1
    const frozen = []
    for (const s of dynamicSections) {
      const owned = new Set(s.dynamic)
      for (const fk of Object.keys(s.fields || {})) {
        // A field named after data this section declared as WordPress's.
        if (owned.has(fk)) frozen.push(`${s.key}.${fk}`)
      }
    }
    check(`${tag} live WordPress data is not frozen into the schema`, frozen.length === 0,
      frozen.join(', '))
  }

  report.push({ route: page.key, file, sections: keys.length, bound: bound.size })
}

const summary = {
  provenance: auditProvenance(null),
  generatedAt: new Date().toISOString(), breakCase: BREAK,
  editableRoutes: editable.length, totalRoutes: pages.length,
  checks: checks.length, passed: checks.length - failures.length, failed: failures.length,
  report, failures,
}
fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, JSON.stringify(summary, null, 2))

if (BREAK) {
  console.log(`content-schema-audit --break ${BREAK}: ${failures.length} check(s) failed`)
  /*
   * A control that COULD NOT RUN is not a control that passed.
   *
   * `frozen-dynamic` only applies to a route that both reads WordPress at
   * runtime and is editable. Today that set is empty — `blog` is the only
   * dynamic route and it is not configured yet — so the breaker planted its
   * field where no check looks and the run came back clean, reading exactly
   * like a pass. It now says so instead.
   */
  if (BREAK === 'frozen-dynamic' && dynamicRoutesChecked === 0) {
    console.error('\nINERT — no route is both dynamic and editable, so this control exercised nothing.')
    console.error('  It becomes meaningful when the blog route is configured.')
    process.exit(1)
  }
  if (failures.length === 0) {
    console.error(`\nNOT CAUGHT — "${BREAK}" produced a clean run.`)
    process.exit(1)
  }
  console.log('CONTROL OK — the guard failed, as it must:')
  failures.slice(0, 3).forEach((f) => console.log(`  • ${f.name} — ${f.detail}`))
  process.exit(0)
}

console.log(`content-schema-audit: ${summary.passed}/${summary.checks} checks across ${editable.length} editable route(s) of ${pages.length}`)
if (failures.length) {
  console.error(`\nFAIL — ${failures.length}:`)
  failures.slice(0, 20).forEach((f) => console.error(`  ✗ ${f.name} — ${f.detail}`))
  process.exit(1)
}
console.log('PASS — every schema section is bound, addressable, and free of code fields.')
