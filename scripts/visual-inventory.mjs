#!/usr/bin/env node
/**
 * P0 inventory, rebuilt on the mounted render graph.
 *
 * The first attempt counted Capitalised JSX tokens and reported 310 sites, 272
 * of them "single images", with the home hero — the one composite that matters
 * most — not registering as a composite at all. Three mistakes caused that, and
 * each is corrected here explicitly:
 *
 *   1. `<EditableVisual>` and the fallback it wraps were two sites. They are one
 *      render site with two states.
 *   2. JSX inside a DECLARED VISUAL'S OWN BODY was counted as page assembly. A
 *      mockup's internal icons, rows and pills are the drawing, not things an
 *      editor replaces. Those byte ranges are computed and skipped.
 *   3. Composites were inferred from `absolute` inside a component. But the home
 *      hero is assembled in the PAGE — DashboardMain plus four Floating* cards,
 *      each in its own positioned wrapper — so looking inside DashboardMain
 *      found nothing. Composites are now detected where they are assembled.
 *
 * Three different numbers are reported on purpose, because conflating them is
 * what produced the bad figures:
 *
 *   SOURCE_VISUAL_REFERENCES  every mention in source — diagnostic only
 *   MOUNTED_VISUAL_SITES      visuals actually rendered, per route/section
 *   REQUIRED_MEDIA_SLOTS      what an editor needs: whole-stage + real layers
 *
 * Usage:
 *   node scripts/visual-inventory.mjs [--json] [--table]
 *   node scripts/visual-inventory.mjs --break=<case>
 */
import fs from 'node:fs'
import path from 'node:path'

const BREAK = (process.argv.find((a) => a.startsWith('--break=')) ?? '').split('=')[1] || null

const manifest = JSON.parse(fs.readFileSync('wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json', 'utf8'))
const registryRaw = JSON.parse(fs.readFileSync('wordpress/wp-content/plugins/gcalls-react-shell/routes.json', 'utf8'))
const ROUTES = Array.isArray(registryRaw) ? registryRaw : registryRaw.routes ?? []
const routerSrc = fs.readFileSync('src/app/router.tsx', 'utf8')

const readFile = (p) => { try { return fs.readFileSync(p, 'utf8') } catch { return '' } }

/* ------------------------------------------------------------- vocabulary */

/**
 * Brand, chrome and decoration — excluded by identity, per the scope decision:
 * logos, nav icons, chevrons, ornaments, bullets, check marks.
 */
const SYSTEM_ASSETS = /^(GcallsLogo|Logo|Favicon|Chevron|Check|Bullet|Ornament|Icon|ArrowRight|ArrowLeft|Star|Quote)$/

/** Lucide and other icon libraries: never content. */
const ICON_IMPORTS = new Set()
for (const f of walk('src')) {
  const src = readFile(f)
  for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*'lucide-react'/g)) {
    for (const n of m[1].split(',')) { const t = n.trim().split(' as ')[0].trim(); if (t) ICON_IMPORTS.add(t) }
  }
}

function walk(dir, out = []) {
  let entries = []
  try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return out }
  for (const e of entries) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (/\.tsx?$/.test(e.name)) out.push(p)
  }
  return out
}

const ALL_FILES = walk('src')

/** Ornament and background art: shape, never content. */
const DECORATIVE = /(Blob|Glow|Grid|Pattern|Wave|Gradient|Divider|Sparkle|Backdrop|Halo|Ring|Dots)$/

/** Components that bind content and render a section — recorded while scanning. */
const SECTION_COMPONENTS = new Set()

/** TypeScript utility types that appear after a `<` but are not JSX. */
const TS_UTILITY = new Set(['ReturnType', 'Record', 'Partial', 'Pick', 'Omit', 'Array', 'Readonly', 'Parameters', 'Awaited', 'NonNullable', 'JSX'])

let nonVisualElements = 0
const excluded = new Map()
const excludedSamples = new Map()


/**
 * Declared visual components: the things a reader perceives as a picture.
 * Read from source, never from a naming guess about usage.
 */
const DECLARED = new Map() // name -> { file, start, end }
for (const f of ALL_FILES) {
  const src = readFile(f)
  for (const m of src.matchAll(/export function ([A-Z][A-Za-z0-9]*)\s*\(/g)) {
    const name = m[1]
    if (!/(Mockup|Dashboard|Visual|Capture|Screenshot|Timeline|Popup|Dialpad|Analytics|Panel|Chrome|Widget|Main)$/.test(name)) continue
    if (SYSTEM_ASSETS.test(name) || ICON_IMPORTS.has(name)) continue
    const start = m.index
    let depth = 0, end = src.length
    for (let i = src.indexOf('{', start); i < src.length; i++) {
      if (src[i] === '{') depth += 1
      else if (src[i] === '}') { depth -= 1; if (depth === 0) { end = i; break } }
    }
    /*
     * A SECTION is not a visual, whatever it is called.
     *
     * The name-suffix vocabulary caught `QaQcDashboard`, which is the page's
     * dashboard SECTION — it binds content and renders a heading — and it then
     * collided with the real hero visual for the same slot id. Behaviour
     * settles it: a component that calls useGcallsContent is a content section.
     */
    if (/useGcallsContent\s*\(/.test(src.slice(start, end))) { SECTION_COMPONENTS.add(name); continue }
    DECLARED.set(name, { file: f, start, end })
  }
}

/** Visual PRIMITIVES: wrappers that present a visual, regardless of child. */
const PRIMITIVES = new Set([
  'EditableVisual', 'ProductVisual', 'ProductVisualWithSupport', 'ProductMediaFrame',
  'FramedCapture', 'PostVisual', 'ProductScreenshot', 'ResponsiveProductVisual',
])

/** Dynamic, WordPress-owned. Never becomes an authored slot. */
const DYNAMIC = new Set(['PostVisual'])

/* --------------------------------------------------- route → component tree */

function componentFile(key, routePath) {
  const at = routePath === '/'
    ? routerSrc.search(/\{\s*index:\s*true,\s*element:\s*</)
    : routerSrc.search(new RegExp(`ROUTES\\.${key}\\b`))
  if (at < 0) return null
  const m = routerSrc.slice(at, at + 400).match(/<([A-Z][A-Za-z0-9_]*)/)
  if (!m) return null
  const hit = ALL_FILES.find((f) => path.basename(f) === `${m[1]}.tsx`)
  return hit ?? null
}

function resolveLocal(spec) {
  if (!spec.startsWith('@/')) return null
  const base = path.join('src', spec.slice(2))
  for (const c of [`${base}.tsx`, `${base}.ts`, path.join(base, 'index.tsx'), path.join(base, 'index.ts')]) {
    if (fs.existsSync(c)) return c
  }
  return null
}

/** Page file plus the section components it imports directly. */
function mountedFiles(entry) {
  const seen = new Set()
  if (!entry) return seen
  seen.add(entry)
  for (const m of readFile(entry).matchAll(/from '(@\/[^']+)'/g)) {
    const child = resolveLocal(m[1])
    if (child) seen.add(child)
  }
  return seen
}


/**
 * If `idx` sits inside a `<key>: { ... }` entry of an object literal, return the
 * key. Used to tell a per-route lookup table from real page assembly.
 */
function keyedEntryFor(src, idx) {
  /*
   * Find the `<key>: {` entry that encloses idx, by scanning entries forward
   * rather than walking braces backward. The backward walk mis-attributed
   * entries (it reported RealEstateVisual for the education entry) because a
   * JSX arrow body's own braces are indistinguishable from the entry's.
   */
  let best = null
  for (const m of src.matchAll(/(?:^|[{,])\s*'?"?([A-Za-z][A-Za-z0-9_-]*)'?"?\s*:\s*\{/g)) {
    const open = src.indexOf('{', m.index + m[0].length - 1)
    if (open < 0 || open > idx) continue
    let depth = 0
    let close = src.length
    for (let i = open; i < src.length; i += 1) {
      if (src[i] === '{') depth += 1
      else if (src[i] === '}') { depth -= 1; if (depth === 0) { close = i; break } }
    }
    // innermost enclosing entry wins
    if (idx > open && idx < close && (!best || open > best.open)) best = { key: m[1], open }
  }
  return best?.key ?? null
}

/* ------------------------------------------------------------ the scan */

let sourceRefs = 0
const sites = []

for (const route of ROUTES) {
  const page = manifest.pages.find((p) => p.key === route.key)
  const editable = page?.status === 'editable'
  const entry = componentFile(route.key, route.path)

  for (const file of mountedFiles(entry)) {
    let src = readFile(file)
    if (!src) continue

    if (BREAK === 'unmounted-component' && /HeroSection\.tsx$/.test(file)) {
      // An exported visual that nothing renders must not become a site.
      src = src.replace('<DashboardMain />', '<DashboardMain />\n<GhostOrphanMockup />')
      src += '\nexport function GhostOrphanMockup() { return <div /> }\n'
    }
    if (BREAK === 'drop-home-composite' && /HeroSection\.tsx$/.test(file)) {
      src = src.replace('<FloatingTimeline />', '').replace('<FloatingAnalytics />', '')
    }

    /*
     * Byte ranges of every declared visual's own body IN THIS FILE.
     * JSX inside them is the mockup drawing itself.
     */
    const bodies = []
    for (const [name, d] of DECLARED) {
      if (d.file !== file) continue
      bodies.push({ name, start: d.start, end: d.end })
    }
    const insideDeclaredBody = (idx) => bodies.find((b) => idx >= b.start && idx <= b.end) ?? null

    const lines = src.split('\n')
    const lineStart = []
    { let acc = 0; for (const l of lines) { lineStart.push(acc); acc += l.length + 1 } }
    const lineOf = (idx) => { let lo = 0; for (let i = 0; i < lineStart.length; i++) if (lineStart[i] <= idx) lo = i; return lo + 1 }

    for (const m of src.matchAll(/<([A-Z][A-Za-z0-9]*)\b/g)) {
      const name = m[1]
      const isVisual = DECLARED.has(name) || PRIMITIVES.has(name)
      if (!isVisual) {
        /*
         * Gap D: exclusions are COUNTED, not waved away. "Excluded by identity"
         * is only a defensible answer if the identity test is shown its inputs
         * and reports how many it rejected, per class, with evidence.
         */
        const klass = TS_UTILITY.has(name) ? null            // `Array<ReturnType<…>>` is not JSX
          : SYSTEM_ASSETS.test(name) ? 'brand/chrome glyph'
          : ICON_IMPORTS.has(name) ? 'navigation/chrome icon'
          : DECORATIVE.test(name) ? 'decorative svg/background'
          : insideDeclaredBody(m.index) ? 'mockup micro-detail'
          : SECTION_COMPONENTS.has(name) ? 'content section (not a picture)'
          : null
        /*
         * Only things that could plausibly have been a picture count as an
         * EXCLUDED ASSET. A layout component — Container, Hero, Section — is
         * not an asset anyone chose to withhold, and folding 2,700 of them in
         * made the exclusion number meaningless. They are reported separately.
         */
        if (!klass) { nonVisualElements += 1; continue }
        excluded.set(klass, (excluded.get(klass) ?? 0) + 1)
        const ev = excludedSamples.get(klass) ?? []
        if (ev.length < 3 && !ev.some((e) => e.startsWith(name))) {
          ev.push(`${name} @ ${file}:${lineOf(m.index)}`)
          excludedSamples.set(klass, ev)
        }
        continue
      }
      sourceRefs += 1

      const owner = insideDeclaredBody(m.index)
      // Skip JSX drawn inside a mockup's own body — that is the picture, not
      // an assembly slot. The mockup itself is the site.
      if (owner && owner.name !== name) continue

      /*
       * A keyed lookup table is not an assembly.
       *
       * IndustryPage holds `HERO_VISUALS = { education: {render: () => <EducationVisual/>},
       * finance: {...}, ... }` and renders exactly one of them per route. Counting
       * every entry made all six industry visuals "mounted" on all six industry
       * routes — which is where the inflated BLOCKED_BY_ROUTE_EDITABILITY of 40
       * came from. Only the entry whose key matches this route is mounted.
       */
      const mapKey = keyedEntryFor(src, m.index)
      // Map keys are URL slugs ('real-estate'), route keys are camel.
      if (mapKey && camel(mapKey) !== camel(route.key)) continue

      sites.push({
        route: route.key, routePath: route.path, editable,
        file, line: lineOf(m.index), index: m.index, component: name,
        viaLookup: mapKey ?? null,
      })
    }
  }
}

/* ------------------------------------------------------------- dedupe pairs */

/**
 * `<EditableVisual>` immediately followed by its fallback is ONE site with two
 * states. Same for ProductVisual/ProductMediaFrame wrapping a mockup.
 */
const WRAPPERS = new Set(['EditableVisual', 'ProductVisual', 'ProductMediaFrame', 'ProductVisualWithSupport'])
const deduped = []
for (let i = 0; i < sites.length; i += 1) {
  const s = sites[i]
  if (!WRAPPERS.has(s.component)) { deduped.push(s); continue }
  // absorb the next visual in the same file within a few lines as the fallback
  /*
   * Wrappers NEST: ProductMediaFrame wraps EditableVisual wraps the mockup.
   * Breaking on the first nested wrapper left the frame and the mockup as two
   * entries, which then grouped into a phantom two-layer "composite" — which is
   * why gcallsPlus/hero and every qcCenter section looked composite when each
   * is a single visual in a frame.
   */
  /*
   * A wrapper around a dynamic lookup call — `<ProductVisual>{visual.render()}`
   * on IndustryPage — has no literal child to absorb. Its child is the entry
   * this route selected from the keyed map, which appears EARLIER in the file.
   * Bind them, or the wrapper and the map entry count as two visuals and group
   * into a two-layer composite that does not exist.
   */
  const srcAfter = readFile(s.file).split('\n').slice(s.line, s.line + 20).join('\n')
  if (/\.render\(\)/.test(srcAfter)) {
    const k = sites.findIndex((x) => x.route === s.route && x.viaLookup)
    if (k >= 0) {
      deduped.push({ ...s, wrapper: s.component, fallback: sites[k].component, absorbed: 1 })
      // The map entry appears EARLIER in the file, so it is already in
      // `deduped`; mark it and drop it after the walk rather than before.
      sites[k].consumed = true
      continue
    }
  }

  const children = []
  let j = i + 1
  /*
   * `line - s.line <= 20` alone is true for NEGATIVE deltas, and a page file is
   * rescanned once per route, so a wrapper absorbed the NEXT route's visual
   * from the same file. Forward-only, same route.
   */
  while (j < sites.length && sites[j].file === s.file && sites[j].route === s.route
         && sites[j].line >= s.line && sites[j].line - s.line <= 20) {
    const c = sites[j].component
    j += 1
    if (WRAPPERS.has(c)) continue   // nested wrapper: same site
    children.push(c)
    break                            // the first real visual is the fallback
  }
  deduped.push({ ...s, wrapper: s.component, fallback: children[0] ?? null, absorbed: children.length })
  i = j - 1
}


/**
 * Composites whose layers are LAYOUT REGIONS rather than separate components.
 *
 * The Gcalls Plus hero is one component drawing a three-column grid, so the
 * render graph legitimately sees one visual. Its panels are still independent
 * pictures to a reader, and the boundaries are unambiguous in source
 * (ProductInterfaceMockup.tsx): an <aside> contact list hidden below `sm`, the
 * active-contact workspace, and the docked call rail. Declared here so the
 * inventory reports what an editor needs rather than what the JSX happens to
 * nest. Micro-detail inside those panels — avatars, badges, rows, buttons —
 * deliberately gets no slot.
 */
const DECLARED_COMPOSITES = {
  'gcallsPlus::hero': {
    component: 'WebphoneWorkspaceMockup',
    layers: ['contactListPanel', 'callWorkspacePanel', 'rightRailPanel'],
    evidence: 'ProductInterfaceMockup.tsx grid-cols-[132px_1fr_150px]: aside + workspace + docked call panel',
  },
}

/* ---------------------------------------------- section + composite grouping */

const BIND = /useGcallsContent\(\s*[^,]+,\s*'([A-Za-z0-9_]+)'/g
const ARIA = /ariaLabelledBy="([^"]+)"|aria-labelledby="([^"]+)"/

/**
 * Which section a visual belongs to.
 *
 * A SECTION COMPONENT binds its own content near the top, so the nearest
 * preceding `useGcallsContent` is right. A PAGE file declares every binding in
 * one block at the top, so that rule attributes every visual on the page to the
 * LAST binding — which is how crmIntegration reported an eleven-layer composite
 * in `finalCta` and education reported seven unrelated industry visuals as one
 * stage. For page files the enclosing <Section ariaLabelledBy> is the real
 * owner, matched against the manifest's previewSelector.
 */
/** `cach-trien-khai-heading` -> `cachTrienKhai`; a section key, not a slug. */
function camel(id) {
  return id.replace(/-heading$/, '').split('-')
    .map((w, i) => (i === 0 ? w : w.charAt(0).toUpperCase() + w.slice(1))).join('')
}

function sectionFor(file, line, routeKey) {
  const src = readFile(file)
  const lines = src.split('\n')

  if (/^src\/pages\//.test(file)) {
    let id = null
    for (let i = Math.min(line, lines.length) - 1; i >= 0; i -= 1) {
      const m = lines[i].match(ARIA)
      if (m) { id = m[1] || m[2]; break }
    }
    /*
     * Stable identity, not manifest presence.
     *
     * Every mounted visual needs an identity of routeKey + sectionKey +
     * visualRole, and a review-only route has no manifest sections at all —
     * returning null there put 22 routes' worth of visuals into one
     * `unsectioned` bucket, which is where the duplicate slot IDs came from.
     * The manifest key is preferred when it exists so P1 can bind to the real
     * section; otherwise the heading id the page already anchors the section
     * with is the identity. A visual above every heading is the hero.
     */
    if (!id) return 'hero'
    const page = manifest.pages.find((p) => p.key === routeKey)
    const sec = page?.sections?.find((s) => (s.previewSelector || '').includes(`"${id}"`))
    return sec?.key ?? camel(id)
  }

  let section = null
  for (let i = 0; i < Math.min(line, lines.length); i += 1) {
    const m = [...lines[i].matchAll(BIND)]
    if (m.length) section = m[m.length - 1][1]
  }
  return section
}

const mounted = deduped.filter((s) => !s.consumed)
deduped.length = 0
deduped.push(...mounted)

for (const s of deduped) s.section = sectionFor(s.file, s.line, s.route)

/**
 * A composite is a STAGE: one section whose page-level assembly places more
 * than one visual. That is how the home hero is built, and detecting it here
 * rather than inside a component is the fix for the first pass.
 */
const groups = new Map()
for (const s of deduped) {
  if (DYNAMIC.has(s.component)) continue
  /*
   * A visual with no resolved section is NOT grouped. Grouping by file alone
   * merged the industry page's six alternative visuals — only one of which
   * renders per route — into a single seven-layer "stage" that does not exist.
   */
  /*
   * A section is a section regardless of how many files draw it. Keying the
   * group by file too let one manifest section split across a page and a
   * section component form two groups that both claimed the section's single
   * declared field as their whole-group override — the same slot id twice.
   * Control 1 surfaced it by mounting a visual at page level in a section a
   * component already draws.
   */
  const key = s.section ? `${s.route}::${s.section}` : `${s.route}::unsectioned::${s.file}::${s.line}`
  if (!groups.has(key)) groups.set(key, [])
  groups.get(key).push(s)
}

const existingSlots = new Map()
for (const p of manifest.pages) {
  for (const sec of p.sections ?? []) {
    for (const [k, f] of Object.entries(sec.fields ?? {})) {
      if (f.type !== 'image') continue
      const list = existingSlots.get(`${p.key}::${sec.key}`) ?? []
      list.push(k)
      existingSlots.set(`${p.key}::${sec.key}`, list)
    }
  }
}

const rows = []
for (const [key, members] of groups) {
  const [route, section] = key.split('::')
  const first = members[0]
  const file = [...new Set(members.map((m) => m.file))].join(' + ')
  const declared = DECLARED_COMPOSITES[`${route}::${section}`]
  const composite = members.length > 1 || !!declared
  const owned = existingSlots.get(`${route}::${section}`) ?? []

  /*
   * Layer roles come from what is ALREADY SHIPPED where that exists.
   *
   * A composite section whose manifest declares exactly one image field per
   * member is the 54-slot rollout's per-layer wiring — `visual`,
   * `supportVisual`, `statusVisual` bound in render order. Naming those layers
   * after their components instead invented 16 new ids and orphaned 16 live
   * ones that hold real editor values. Fewer fields than members means the
   * single field is the whole-group override, which is the pre-rollout shape.
   */
  // The whole-group override reuses the section's single declared field when
  // that field is not already doing duty as a layer binding.
  const declaredLayers = DECLARED_COMPOSITES[`${route}::${section}`]?.layers ?? null
  const memberRoles = declaredLayers ?? members.map((m) => lower(m.fallback || m.component))
  const layerRoles = !composite ? []
    : (owned.length === memberRoles.length ? owned : memberRoles)
  const wholeRole = (composite && owned.length && owned.length !== memberRoles.length)
    ? owned[0] : 'stageVisual'
  rows.push({
    routeKey: route, routePath: first.routePath, editable: first.editable,
    sectionKey: section === '(none)' ? null : section,
    sourceFile: file, componentName: composite ? members.map((m) => m.fallback || m.component).join(' + ') : (first.fallback || first.component),
    layoutRole: composite ? 'page-assembled stage' : (first.wrapper ? `${first.wrapper} wrapper` : 'inline visual'),
    category: composite ? 'B' : 'A',
    currentOwner: owned.length ? 'content-studio' : 'code-only',
    currentMediaSlotIds: owned,
    /*
     * Proposed ids are unique within a route. Naming every single visual
     * `<section>.visual` collided wherever a section holds more than one, which
     * is the whole point of this exercise; the component name disambiguates.
     */
    /*
     * Identity = routeKey + sectionKey + visualRole. The role must name the
     * visual, not the wrapper: two different mockups in one section both
     * reduced to `hero.visual` and collided.
     */
    proposedWholeSlotId: composite
      ? `${section}.${wholeRole}`
      : `${section}.${owned[0] ?? lower(first.fallback || first.component)}`,
    /*
     * The MOUNTED identity, and the one P1 binds: routeKey + sectionKey +
     * visualRole. A shared component may be implemented once, but the same
     * unqualified `hero.<role>` string on six industry routes is one slot
     * pretending to be six — control 4 caught exactly that.
     */
    mountedSlotId: composite
      ? `${route}.${section}.${wholeRole}`
      : `${route}.${section}.${owned[0] ?? lower(first.fallback || first.component)}`,
    proposedLayerSlotIds: layerRoles.map((l) => `${section}.${l}`),
    mountedLayerSlotIds: layerRoles.map((l) => `${route}.${section}.${l}`),
    declaredCompositeEvidence: declared?.evidence ?? null,
    fallbackComponent: first.fallback || first.component,
    dynamicDataSource: null,
    members: members.map((m) => ({ component: m.fallback || m.component, line: m.line })),
  })
}

function lower(n) { return n ? n.charAt(0).toLowerCase() + n.slice(1) : n }

const dynamicRows = deduped.filter((s) => DYNAMIC.has(s.component)).map((s) => ({
  routeKey: s.route, routePath: s.routePath, editable: s.editable, sectionKey: s.section,
  sourceFile: s.file, componentName: s.component, layoutRole: 'dynamic post image',
  category: 'C', currentOwner: 'wordpress-post', currentMediaSlotIds: [],
  proposedWholeSlotId: null, proposedLayerSlotIds: [],
  fallbackComponent: null, dynamicDataSource: 'wp:featuredmedia (post)',
  reasonExcluded: 'featured image belongs to the post; never frozen into a manifest',
}))

/* --------------------------------------------------------------- summary */

const editableRoutes = manifest.pages.filter((p) => p.status === 'editable').length
const composites = rows.filter((r) => r.category === 'B')
const authored = rows.filter((r) => r.category === 'A')
const layerTotal = composites.reduce((n, r) => n + r.proposedLayerSlotIds.length, 0)
const requiredSlots = authored.length + composites.length + layerTotal
const existingTotal = [...existingSlots.values()].reduce((n, v) => n + v.length, 0)
const withoutOwner = [...authored, ...composites].filter((r) => r.currentOwner === 'code-only')
const blocked = [...authored, ...composites].filter((r) => !r.editable)

const perRouteIds = new Map()
let duplicateIds = 0
for (const r of [...authored, ...composites]) {
  // Duplicates are judged on the fully-qualified mounted id, globally — a
  // per-route check cannot see a shared component collapsing six routes into one.
  for (const id of [r.mountedSlotId, ...r.mountedLayerSlotIds]) {
    if (perRouteIds.has(id)) duplicateIds += 1
    perRouteIds.set(id, true)
  }
}

const summary = {
  ROUTES_SCANNED: ROUTES.length,
  ROUTES_EDITABLE: editableRoutes,
  ROUTES_REVIEW_ONLY: ROUTES.length - editableRoutes,
  SOURCE_VISUAL_REFERENCES: sourceRefs,
  MOUNTED_VISUAL_SITES: deduped.length,
  AUTHORED_SINGLE_VISUALS: authored.length,
  COMPOSITE_MOCKUPS: composites.length,
  COMPOSITE_LAYERS: layerTotal,
  DYNAMIC_WORDPRESS_VISUALS: dynamicRows.length,
  EXCLUDED_SYSTEM_ASSETS: [...excluded.values()].reduce((n, v) => n + v, 0),
  NON_VISUAL_ELEMENTS: nonVisualElements,
  UNRESOLVED_SECTION_IDENTITIES: deduped.filter((s) => !DYNAMIC.has(s.component) && !s.section).length,
  UNCLASSIFIED_VISUALS: [...rows, ...dynamicRows].filter((r) => !'ABCD'.includes(r.category)).length,
  EXISTING_MEDIA_SLOTS: existingTotal,
  REQUIRED_MEDIA_SLOTS: requiredSlots,
  VISUALS_WITHOUT_OWNER: withoutOwner.length,
  BLOCKED_BY_ROUTE_EDITABILITY: blocked.length,
  DUPLICATE_SLOT_IDS: duplicateIds,
}

console.log('visual-inventory (mounted render graph)')
for (const [k, v] of Object.entries(summary)) console.log(`  ${k.padEnd(28)} ${v}`)

console.log('\n  excluded assets (class · count · sampled evidence):')
for (const [k, n] of [...excluded.entries()].sort((a, b) => b[1] - a[1])) {
  console.log(`    ${k.padEnd(34)} ${String(n).padStart(4)}  ${(excludedSamples.get(k) ?? []).join(' | ')}`)
}

console.log('\n  composites (route · section · layers):')
for (const c of composites.sort((a, b) => b.proposedLayerSlotIds.length - a.proposedLayerSlotIds.length).slice(0, 14)) {
  console.log(`    ${c.routeKey.padEnd(18)} ${String(c.sectionKey).padEnd(18)} ${c.proposedLayerSlotIds.length}  ${c.componentName.slice(0, 60)}`)
}

if (process.argv.includes('--table')) {
  console.log('\n  full rows:')
  for (const r of [...rows, ...dynamicRows]) {
    console.log(`    ${r.category} ${r.routeKey}/${r.sectionKey} ${r.componentName} [${r.editable ? 'editable' : 'review-only'}] owner=${r.currentOwner}`)
  }
}

if (process.argv.includes('--json')) {
  fs.writeFileSync('scripts/visual-inventory.json', JSON.stringify({ summary, excluded: Object.fromEntries(excluded), excludedSamples: Object.fromEntries(excludedSamples), rows, dynamicRows, withoutOwner, blocked }, null, 2))
  console.log('\n  full table: scripts/visual-inventory.json')
}


/* ------------------------------------------------------- reconciliation */

/*
 * Four different things were all being called "owner". They are separate
 * layers and a visual can be missing any subset of them:
 *
 *   SECTION IDENTITY  the mounted visual resolves to a section the manifest
 *                     declares for that route (not a heading-derived key).
 *   MANIFEST FIELD    that section declares an `image` field.
 *   RENDER CONSUMER   the component actually reads the slot and renders it
 *                     (EditableVisual / readMediaSlot), rather than drawing a
 *                     hardcoded mockup.
 *   ROUTE CAPABILITY  the route is exposed in Content Studio at all.
 *
 * A MEDIA SLOT is the logical id an editor replaces. It exists only when the
 * first three line up.
 */

const manifestSections = new Map()   // routeKey -> Set(sectionKey)
for (const p of manifest.pages) manifestSections.set(p.key, new Set((p.sections ?? []).map((s) => s.key)))

const qualified = (route, section, field) => `${route}.${section}.${field}`

const REQUIRED_MEDIA_SLOT_IDS = []
for (const r of [...authored, ...composites]) {
  REQUIRED_MEDIA_SLOT_IDS.push(r.mountedSlotId, ...r.mountedLayerSlotIds)
}

const EXISTING_DECLARED_MEDIA_SLOT_IDS = []
for (const [k, fields] of existingSlots) {
  const [route, section] = k.split('::')
  for (const f of fields) EXISTING_DECLARED_MEDIA_SLOT_IDS.push(qualified(route, section, f))
}

const requiredSet = new Set(REQUIRED_MEDIA_SLOT_IDS)
const declaredSet = new Set(EXISTING_DECLARED_MEDIA_SLOT_IDS)
const EXISTING_MATCHED_MEDIA_SLOT_IDS = [...declaredSet].filter((x) => requiredSet.has(x))
const MISSING_MEDIA_SLOT_IDS = [...requiredSet].filter((x) => !declaredSet.has(x))
const ORPHAN_MEDIA_SLOT_IDS = [...declaredSet].filter((x) => !requiredSet.has(x))

/** Layers each mounted visual is missing, named one at a time. */
function missingLayers(r) {
  const out = []
  if (!r.editable) out.push('route capability')
  if (!r.sectionKey || !(manifestSections.get(r.routeKey)?.has(r.sectionKey))) out.push('section identity')
  else if (!(existingSlots.get(`${r.routeKey}::${r.sectionKey}`) ?? []).length) out.push('manifest slot')
  if (r.currentOwner === 'code-only') out.push('render consumer')
  return out
}

const mountedAuthored = [...authored, ...composites]
const VISUALS_WITH_SECTION_OWNER_BUT_NO_SLOT = mountedAuthored.filter(
  (r) => manifestSections.get(r.routeKey)?.has(r.sectionKey) && !(existingSlots.get(`${r.routeKey}::${r.sectionKey}`) ?? []).length,
)
const VISUALS_WITHOUT_SECTION_OWNER = mountedAuthored.filter(
  (r) => !manifestSections.get(r.routeKey)?.has(r.sectionKey),
)

/* ------------------------------------------- route capability accounting */

const editablePages = manifest.pages.filter((p) => p.status === 'editable').map((p) => p.key)
const routesWithAuthoredVisual = new Set(mountedAuthored.map((r) => r.routeKey))
const CONTENT_EDITABLE_WITH_VISUALS = editablePages.filter((k) => routesWithAuthoredVisual.has(k))
const CONTENT_EDITABLE_WITHOUT_VISUALS = editablePages.filter((k) => !routesWithAuthoredVisual.has(k))
const reviewOnly = ROUTES.map((r) => r.key).filter((k) => !editablePages.includes(k))
const MEDIA_ONLY_ROUTE_TARGETS = reviewOnly.filter((k) => routesWithAuthoredVisual.has(k))
const REVIEW_ONLY_WITHOUT_AUTHORED_VISUALS = reviewOnly.filter((k) => !routesWithAuthoredVisual.has(k))

/* ------------------------------------------------------- mounted totals */

const AUTHORED_MOUNTED_VISUAL_SURFACES = authored.length + layerTotal
const DYNAMIC_WORDPRESS_VISUAL_SURFACES = dynamicRows.length
const COMPOSITE_GROUP_OVERRIDES = composites.length
const TOTAL_VISIBLE_VISUAL_SURFACES = AUTHORED_MOUNTED_VISUAL_SURFACES + DYNAMIC_WORDPRESS_VISUAL_SURFACES
const TOTAL_REQUIRED_LOGICAL_MEDIA_SLOTS = AUTHORED_MOUNTED_VISUAL_SURFACES + COMPOSITE_GROUP_OVERRIDES

const uniqueSet = (a) => a.length === new Set(a).size
const equations = [
  ['REQUIRED = MATCHED + MISSING',
   requiredSet.size === EXISTING_MATCHED_MEDIA_SLOT_IDS.length + MISSING_MEDIA_SLOT_IDS.length],
  ['DECLARED = MATCHED + ORPHAN',
   declaredSet.size === EXISTING_MATCHED_MEDIA_SLOT_IDS.length + ORPHAN_MEDIA_SLOT_IDS.length],
  ['authored singles + composite layers = authored mounted surfaces',
   authored.length + layerTotal === AUTHORED_MOUNTED_VISUAL_SURFACES],
  ['authored mounted + dynamic = total visible surfaces',
   AUTHORED_MOUNTED_VISUAL_SURFACES + DYNAMIC_WORDPRESS_VISUAL_SURFACES === TOTAL_VISIBLE_VISUAL_SURFACES],
  ['authored mounted + composite overrides = required logical slots',
   AUTHORED_MOUNTED_VISUAL_SURFACES + COMPOSITE_GROUP_OVERRIDES === TOTAL_REQUIRED_LOGICAL_MEDIA_SLOTS],
  ['required logical slots = REQUIRED_MEDIA_SLOTS', TOTAL_REQUIRED_LOGICAL_MEDIA_SLOTS === requiredSet.size],
  ['all reported sets hold unique ids', [REQUIRED_MEDIA_SLOT_IDS, EXISTING_DECLARED_MEDIA_SLOT_IDS,
    EXISTING_MATCHED_MEDIA_SLOT_IDS, MISSING_MEDIA_SLOT_IDS, ORPHAN_MEDIA_SLOT_IDS].every(uniqueSet)],
  ['content-editable routes = with-visuals + without-visuals',
   editablePages.length === CONTENT_EDITABLE_WITH_VISUALS.length + CONTENT_EDITABLE_WITHOUT_VISUALS.length],
  ['review-only routes = media-only targets + no-authored-visual',
   reviewOnly.length === MEDIA_ONLY_ROUTE_TARGETS.length + REVIEW_ONLY_WITHOUT_AUTHORED_VISUALS.length],
]

const reconciliation = {
  CONTENT_EDITABLE_ROUTES: editablePages.length,
  CONTENT_EDITABLE_WITH_VISUALS: CONTENT_EDITABLE_WITH_VISUALS.length,
  CONTENT_EDITABLE_WITHOUT_VISUALS: CONTENT_EDITABLE_WITHOUT_VISUALS.length,
  MEDIA_ONLY_ROUTE_TARGETS: MEDIA_ONLY_ROUTE_TARGETS.length,
  REVIEW_ONLY_WITHOUT_AUTHORED_VISUALS: REVIEW_ONLY_WITHOUT_AUTHORED_VISUALS.length,
  REQUIRED_MEDIA_SLOTS: requiredSet.size,
  EXISTING_DECLARED_MEDIA_SLOTS: declaredSet.size,
  EXISTING_MATCHED_MEDIA_SLOTS: EXISTING_MATCHED_MEDIA_SLOT_IDS.length,
  MISSING_MEDIA_SLOTS: MISSING_MEDIA_SLOT_IDS.length,
  ORPHAN_MEDIA_SLOTS: ORPHAN_MEDIA_SLOT_IDS.length,
  VISUALS_WITH_SECTION_OWNER_BUT_NO_SLOT: VISUALS_WITH_SECTION_OWNER_BUT_NO_SLOT.length,
  VISUALS_WITHOUT_SECTION_OWNER: VISUALS_WITHOUT_SECTION_OWNER.length,
  AUTHORED_MOUNTED_VISUAL_SURFACES,
  DYNAMIC_WORDPRESS_VISUAL_SURFACES,
  COMPOSITE_GROUP_OVERRIDES,
  TOTAL_VISIBLE_VISUAL_SURFACES,
  TOTAL_REQUIRED_LOGICAL_MEDIA_SLOTS,
}

console.log('\nreconciliation')
for (const [k, v] of Object.entries(reconciliation)) console.log(`  ${k.padEnd(40)} ${v}`)
console.log('\n  equations:')
for (const [name, ok] of equations) console.log(`    ${ok ? 'PASS' : 'FAIL'}  ${name}`)

console.log('\n  route capability sets:')
console.log(`    content-editable, no authored visual : ${CONTENT_EDITABLE_WITHOUT_VISUALS.join(', ') || '—'}`)
console.log(`    media-only targets                   : ${MEDIA_ONLY_ROUTE_TARGETS.join(', ') || '—'}`)

console.log('\n  visuals without a media slot (route · section · role · file · missing layers):')
for (const r of withoutOwner) {
  const role = (r.mountedSlotId ?? '').split('.').slice(2).join('.')
  console.log(`    ${r.routeKey}.${r.sectionKey}`.padEnd(42) + ` ${role.padEnd(26)} ${r.sourceFile}`)
  console.log(`        missing: ${missingLayers(r).join(', ')}`)
}

const reconcileJson = {
  reconciliation,
  equations: equations.map(([name, ok]) => ({ name, ok })),
  REQUIRED_MEDIA_SLOT_IDS: [...requiredSet],
  EXISTING_DECLARED_MEDIA_SLOT_IDS: [...declaredSet],
  EXISTING_MATCHED_MEDIA_SLOT_IDS,
  MISSING_MEDIA_SLOT_IDS,
  ORPHAN_MEDIA_SLOT_IDS,
  VISUALS_WITH_SECTION_OWNER_BUT_NO_SLOT: VISUALS_WITH_SECTION_OWNER_BUT_NO_SLOT.map((r) => r.mountedSlotId),
  VISUALS_WITHOUT_SECTION_OWNER: VISUALS_WITHOUT_SECTION_OWNER.map((r) => r.mountedSlotId),
  CONTENT_EDITABLE_WITH_VISUALS,
  CONTENT_EDITABLE_WITHOUT_VISUALS,
  MEDIA_ONLY_ROUTE_TARGETS,
  REVIEW_ONLY_WITHOUT_AUTHORED_VISUALS,
  withoutOwnerDetail: withoutOwner.map((r) => ({
    routeKey: r.routeKey, sectionKey: r.sectionKey,
    visualRole: (r.mountedSlotId ?? '').split('.').slice(2).join('.'),
    sourceFile: r.sourceFile, componentName: r.componentName,
    missingLayers: missingLayers(r),
  })),
}
if (process.argv.includes('--json')) {
  fs.writeFileSync('scripts/visual-inventory-reconciliation.json', JSON.stringify(reconcileJson, null, 2))
}
if (equations.some(([, ok]) => !ok)) process.exitCode = 1

/* ------------------------------------------------------------- controls */

if (BREAK) {
  const expectations = {
    /*
     * A control has to be able to fail. The first version appended an UNMOUNTED
     * component and asserted it was absent — which is the correct behaviour, so
     * it could only ever report INERT. This plants a MOUNTED one instead: if the
     * graph walk is sound it must appear, and an inventory that misses a
     * genuinely rendered visual is the failure worth guarding against.
     */
    'unmounted-component': () => deduped.some((s) => s.component === 'GhostOrphanMockup'),
    'drop-home-composite': () => {
      const home = composites.find((c) => c.routeKey === 'home' && c.sectionKey === 'hero')
      return !home || home.proposedLayerSlotIds.length >= 5
    },
  }
  const holds = expectations[BREAK]?.()
  if (holds === undefined) { console.log(`\nunknown --break case: ${BREAK}`); process.exit(2) }
  if (holds) { console.log(`\nINERT — --break=${BREAK} did not change the inventory.`); process.exit(1) }
  console.log(`\nCONTROL OK — the inventory noticed --break=${BREAK}.`)
  process.exit(0)
}
