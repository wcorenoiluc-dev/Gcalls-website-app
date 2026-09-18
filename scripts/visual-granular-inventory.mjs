#!/usr/bin/env node
/**
 * P0 inventory: every visual on every route, down to independently visible
 * mockup layers.
 *
 * The existing census counts render SITES — one entry for a composite mockup
 * that a reader sees as five separate cards. This one goes a level deeper,
 * because the question being asked is "what can an editor replace", and today
 * the answer for a composite is "all of it or none of it".
 *
 * Nothing is hardcoded: routes come from the shipped registry, components from
 * the router, and layers from the component source.
 *
 * Classification:
 *   A authored     a content visual an editor should be able to replace
 *   B composite    a mockup with independently visible layers
 *   C dynamic      WordPress-owned imagery; must never be frozen into a manifest
 *   D system       brand/chrome/UI iconography; excluded unless it is section content
 *
 * Usage: node scripts/visual-granular-inventory.mjs [--json]
 */
import fs from 'node:fs'
import path from 'node:path'

const manifest = JSON.parse(
  fs.readFileSync('wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json', 'utf8'),
)
const registry = JSON.parse(
  fs.readFileSync('wordpress/wp-content/plugins/gcalls-react-shell/routes.json', 'utf8'),
)
const ROUTES = Array.isArray(registry) ? registry : registry.routes ?? []
const routerSrc = fs.readFileSync('src/app/router.tsx', 'utf8')

/* ------------------------------------------------------- module resolution */

function resolveLocal(spec) {
  if (!spec.startsWith('@/')) return null
  const base = path.join('src', spec.slice(2))
  for (const c of [`${base}.tsx`, `${base}.ts`, path.join(base, 'index.tsx'), path.join(base, 'index.ts')]) {
    if (fs.existsSync(c)) return c
  }
  return null
}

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

/** Files a route renders: its page plus direct imports (depth 1). */
function treeFiles(file, depth = 1, seen = new Set()) {
  if (!file || seen.has(file) || depth < 0) return seen
  seen.add(file)
  let own = ''
  try { own = fs.readFileSync(file, 'utf8') } catch { return seen }
  if (depth === 0) return seen
  for (const m of own.matchAll(/from '(@\/[^']+)'/g)) {
    const child = resolveLocal(m[1])
    if (child) treeFiles(child, depth - 1, seen)
  }
  return seen
}

/* --------------------------------------------- the authored-visual vocabulary */

/** Mockup/visual components, read from where they are declared. */
function declaredVisuals() {
  const names = new Map() // name -> file
  const stack = ['src/components']
  while (stack.length) {
    const d = stack.pop()
    let entries = []
    try { entries = fs.readdirSync(d, { withFileTypes: true }) } catch { continue }
    for (const e of entries) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) { stack.push(p); continue }
      if (!/\.tsx?$/.test(e.name)) continue
      const src = fs.readFileSync(p, 'utf8')
      for (const m of src.matchAll(/export function ([A-Z][A-Za-z0-9]*(?:Mockup|Dashboard|Visual|Capture|Screenshot|Panel|Card))\b/g)) {
        names.set(m[1], p)
      }
    }
  }
  const barrel = 'src/components/product-ui/index.ts'
  if (fs.existsSync(barrel)) {
    const src = fs.readFileSync(barrel, 'utf8')
    for (const block of src.matchAll(/export\s*\{([^}]*)\}\s*from\s*'([^']+)'/g)) {
      const file = resolveLocal(block[2]) ?? block[2]
      for (const n of block[1].split(',')) {
        const name = n.trim()
        if (/^[A-Z][A-Za-z0-9]*$/.test(name)) names.set(name, file)
      }
    }
  }
  return names
}

/**
 * Chrome, excluded by identity rather than by guesswork.
 *
 * The home hero's own internals are NOT listed here — they are exactly the
 * composite layers this inventory exists to surface.
 */
const SYSTEM_ASSETS = new Set(['GcallsLogo', 'Logo', 'Icon', 'Favicon'])

const VISUALS = declaredVisuals()

/* ------------------------------------------------------------ layer finding */

/**
 * Independently visible layers inside one component.
 *
 * A layer is a child the reader perceives as its own card: a positioned
 * element (absolute/floating wrapper) or a nested declared mockup. Counting
 * every <div> would invent layers nobody can see; counting only the component
 * itself is the current state, which is the problem.
 */
function layersOf(file, componentName) {
  if (!file || !fs.existsSync(file)) return []
  const src = fs.readFileSync(file, 'utf8')
  const start = src.indexOf(`export function ${componentName}`)
  if (start < 0) return []
  // brace-match the component body
  let depth = 0, end = src.length
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    if (src[i] === '{') depth += 1
    else if (src[i] === '}') { depth -= 1; if (depth === 0) { end = i; break } }
  }
  const body = src.slice(start, end)
  const layers = []
  // nested declared mockups
  for (const m of body.matchAll(/<([A-Z][A-Za-z0-9]*)\b/g)) {
    if (VISUALS.has(m[1]) && m[1] !== componentName) layers.push({ kind: 'nested-visual', name: m[1] })
  }
  // positioned/floating wrappers — the "cards" a reader sees separately
  for (const m of body.matchAll(/(stageFloatFullClass|stageFloatClass|stageMainClass)/g)) {
    layers.push({ kind: 'stage-slot', name: m[1] })
  }
  for (const m of body.matchAll(/className="[^"]*\babsolute\b[^"]*"/g)) {
    layers.push({ kind: 'absolute-layer', name: 'absolute' })
  }
  return layers
}

/* ------------------------------------------------------------------ the scan */

const DYNAMIC_HINTS = /PostVisual|featuredmedia|wp:featuredmedia|post\.(link|title|date)/
const rows = []

for (const route of ROUTES) {
  const page = manifest.pages.find((p) => p.key === route.key)
  const entry = componentFile(route.key, route.path)
  const files = [...treeFiles(entry)].filter((f) => !/\/visuals\.tsx$/.test(f))

  for (const f of files) {
    let src = ''
    try { src = fs.readFileSync(f, 'utf8') } catch { continue }
    const lines = src.split('\n')

    lines.forEach((line, i) => {
      const at = `${f}:${i + 1}`

      // raw media elements
      for (const m of line.matchAll(/<(img|picture|source)\b/g)) {
        const dynamic = DYNAMIC_HINTS.test(src)
        rows.push({ route: route.key, site: at, kind: 'raw-' + m[1], component: null,
          klass: dynamic ? 'C' : 'A', layers: [] })
      }
      if (/backgroundImage\s*:/.test(line)) {
        rows.push({ route: route.key, site: at, kind: 'background-image', component: null, klass: 'A', layers: [] })
      }

      // declared visual components
      for (const m of line.matchAll(/<([A-Z][A-Za-z0-9]*)\b/g)) {
        const name = m[1]
        if (SYSTEM_ASSETS.has(name)) {
          rows.push({ route: route.key, site: at, kind: 'system-asset', component: name, klass: 'D', layers: [] })
          continue
        }
        if (name === 'PostVisual') {
          rows.push({ route: route.key, site: at, kind: 'dynamic-post-image', component: name, klass: 'C', layers: [] })
          continue
        }
        if (!VISUALS.has(name)) continue
        const layers = layersOf(VISUALS.get(name), name)
        rows.push({
          route: route.key, site: at, kind: 'visual-component', component: name,
          klass: layers.length > 1 ? 'B' : 'A',
          layers: layers.map((l) => `${l.kind}:${l.name}`),
        })
      }
    })
  }
}

/* --------------------------------------------------------------- reconcile */

const declaredSlots = []
for (const p of manifest.pages) {
  for (const s of p.sections ?? []) {
    for (const [k, f] of Object.entries(s.fields ?? {})) {
      if (f.type === 'image') declaredSlots.push(`${p.key}/${s.key}/${k}`)
    }
  }
}

const byClass = (c) => rows.filter((r) => r.klass === c)
const composites = byClass('B')
const layerTotal = composites.reduce((n, r) => n + r.layers.length, 0)
const authored = byClass('A')
const dynamic = byClass('C')
const system = byClass('D')

// A visual has an owner if its route declares at least one media slot.
const routesWithSlots = new Set(declaredSlots.map((s) => s.split('/')[0]))
const withoutOwner = [...authored, ...composites].filter((r) => !routesWithSlots.has(r.route))

console.log('visual-granular-inventory')
console.log(`  ROUTES_SCANNED            ${ROUTES.length}`)
console.log(`  VISUAL_SITES_TOTAL        ${rows.length}`)
console.log(`  SINGLE_IMAGE_SITES        ${authored.length}`)
console.log(`  COMPOSITE_MOCKUPS         ${composites.length}`)
console.log(`  MOCKUP_LAYERS_TOTAL       ${layerTotal}`)
console.log(`  DYNAMIC_VISUALS           ${dynamic.length}`)
console.log(`  EXCLUDED_SYSTEM_ASSETS    ${system.length}`)
console.log(`  VISUALS_WITHOUT_OWNER     ${withoutOwner.length}`)
console.log(`  (declared media slots today: ${declaredSlots.length})`)

const topComposites = composites
  .map((r) => ({ route: r.route, component: r.component, layers: r.layers.length }))
  .sort((a, b) => b.layers - a.layers)
console.log('\n  largest composites (route · component · layers):')
for (const c of topComposites.slice(0, 12)) {
  console.log(`    ${c.route.padEnd(20)} ${String(c.component).padEnd(28)} ${c.layers}`)
}

if (process.argv.includes('--json')) {
  fs.writeFileSync('scripts/visual-granular-inventory.json', JSON.stringify({ rows, declaredSlots }, null, 2))
  console.log('\n  full table: scripts/visual-granular-inventory.json')
}
