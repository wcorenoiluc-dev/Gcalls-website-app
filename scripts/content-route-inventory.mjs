#!/usr/bin/env node
/**
 * What every route would need before Content Studio could edit it.
 *
 * Release C configures the 29 review-only routes. Deciding that from memory, or
 * from the admin's own labels, would be guessing: "review-only" is a line in the
 * manifest, and it says nothing about whether the page component can actually
 * receive an override, whether it reads live WordPress data that must not be
 * frozen into JSON, or how many sections it really has.
 *
 * So this reads the registry and the source, and reports what is there.
 *
 * Sources of truth, in order:
 *   - routes.json                     the canonical route list AND its order
 *   - src/content/manifest.ts         which routes are editable today
 *   - src/app/router.tsx              route key -> page component
 *   - the component file itself       sections, the content hook, live WP data
 *
 * Nothing here hard-codes a route or a count. If routes.json grows, so does the
 * report.
 *
 * Usage:
 *   node scripts/content-route-inventory.mjs
 *   node scripts/content-route-inventory.mjs --json
 */
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const asJson = args.includes('--json')
const OUT = 'scripts/content-route-inventory.json'

const ROOT = process.cwd()
const routes = JSON.parse(fs.readFileSync('wordpress/wp-content/plugins/gcalls-react-shell/routes.json', 'utf8'))
const manifestSrc = fs.readFileSync('src/content/manifest.ts', 'utf8')
const routerSrc = fs.readFileSync('src/app/router.tsx', 'utf8')

/* Which routes are editable: the EDITABLE map in manifest.ts, read, not assumed. */
const editableBlock = manifestSrc.slice(
  manifestSrc.indexOf('const EDITABLE'),
  manifestSrc.indexOf('}', manifestSrc.indexOf('const EDITABLE')),
)
const editableKeys = new Set(
  [...editableBlock.matchAll(/^\s*([A-Za-z0-9_]+):/gm)].map((m) => m[1]),
)

/**
 * route key -> component name, from the router's own table.
 *
 * Scans a WINDOW after the route key rather than the rest of that one line.
 * The first version required `<Name />` on the same line with no props, so it
 * missed `<IndustryPage industry="education" />` and every entry whose `path:`
 * sits on its own line — and then reported those routes as "component not
 * found / high risk", which is a scary way of saying the regex was too narrow.
 *
 * `props` is captured too: six industry routes share ONE component and differ
 * only by prop, which is the kind of thing that decides how they are grouped.
 */
function componentFor(key) {
  const at = routerSrc.search(new RegExp(`ROUTES\\.${key}\\b`))
  if (at < 0) return { name: null, props: null }
  const window = routerSrc.slice(at, at + 400)
  const m = window.match(/<([A-Z][A-Za-z0-9_]*)\s*([^/>]*)\/>/)
  if (!m) return { name: null, props: null }
  return { name: m[1], props: (m[2] || '').trim() || null }
}

/* The home route is an index child, so its element sits before the next `path:`. */
function homeComponent() {
  const m = routerSrc.match(/\{\s*index:\s*true,\s*element:\s*<([A-Z][A-Za-z0-9_]*)/)
  return m ? { name: m[1], props: null } : { name: null, props: null }
}

function findComponentFile(name) {
  if (!name) return null
  for (const dir of ['src/pages', 'src/components']) {
    const stack = [dir]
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
  }
  return null
}

/* Section definitions for routes that already have them. */
function sectionsForEditable(key) {
  const m = manifestSrc.match(new RegExp(`^\\s*${key}:\\s*([A-Z0-9_]+),`, 'm'))
  if (!m) return null
  const constName = m[1]
  const importLine = manifestSrc.match(new RegExp(`import \\{ ${constName} \\} from '([^']+)'`))
  if (!importLine) return null
  const file = path.join('src/content', importLine[1].replace(/^\.\//, '') + '.ts')
  if (!fs.existsSync(file)) return null
  const src = fs.readFileSync(file, 'utf8')
  return [...src.matchAll(/\{\s*key:\s*'([^']+)'/g)].map((x) => x[1])
}

/*
 * Live WordPress data a route reads at runtime.
 *
 * This is the thing that must NOT be copied into Content Studio as static JSON
 * — blog cards, hub counts, related posts. A route that reads the REST API
 * needs its dynamic parts left alone even after it becomes editable, so the
 * report names them rather than leaving it to be remembered.
 */
const DYNAMIC_MARKERS = [
  ['wp/v2', 'WP REST'],
  ['fetchPosts', 'posts'],
  ['fetchFeaturedPost', 'featured post'],
  ['useWpPosts', 'posts hook'],
  ['gcalls_hub', 'hub taxonomy'],
  ['wpRestBase', 'WP REST'],
]

/**
 * Resolves a local `@/...` import to a file on disk, if it is one.
 */
function resolveLocal(spec) {
  if (!spec.startsWith('@/')) return null
  const base = path.join('src', spec.slice(2))
  for (const cand of [`${base}.tsx`, `${base}.ts`, path.join(base, 'index.tsx'), path.join(base, 'index.ts')]) {
    if (fs.existsSync(cand)) return cand
  }
  return null
}

/**
 * Reads a page AND the local components it pulls in, one level down.
 *
 * Looking only at the page file was wrong in a way that mattered: `HomePage`
 * renders section components that each call `useGcallsContent` themselves, so
 * the page file contains no hook call and the route — which is editable and
 * working — was reported as needing a shell binding. Routes built on a shared
 * layout showed 0 sections for the same reason.
 *
 * One level is enough for this codebase's shape (page -> section components)
 * and keeps the scan honest about what it did look at, which `scanDepth`
 * records. It is a survey, not a type checker.
 */
function inspectComponent(file) {
  if (!file) return { exists: false, dynamic: [], imports: [], usesContentHook: false, hookCalls: 0, renderedSections: 0 }
  const own = fs.readFileSync(file, 'utf8')
  const childFiles = [...own.matchAll(/from '(@\/[^']+)'/g)]
    .map((m) => resolveLocal(m[1]))
    .filter((f) => f && f !== file)
  const src = own + '\n' + childFiles.map((f) => {
    try { return fs.readFileSync(f, 'utf8') } catch { return '' }
  }).join('\n')
  const dynamic = []
  for (const [needle, label] of DYNAMIC_MARKERS) {
    if (src.includes(needle) && !dynamic.includes(label)) dynamic.push(label)
  }
  // Count rendered sections the way the manifest's previewSelectors address them.
  const sectionCount = (src.match(/<Section\b/g) || []).length
    || (src.match(/<section\b/g) || []).length
  return {
    exists: true,
    file,
    scanDepth: `page + ${childFiles.length} local import(s)`,
    usesContentHook: src.includes('useGcallsContent'),
    hookCalls: (src.match(/useGcallsContent\(/g) || []).length,
    renderedSections: sectionCount,
    dynamic,
    imports: [...own.matchAll(/from '@\/data\/([A-Za-z0-9_]+)'/g)].map((m) => m[1]),
  }
}

const rows = routes.map((r) => {
  const isEditable = editableKeys.has(r.key)
  const comp = r.path === '/' ? homeComponent() : componentFor(r.key)
  const file = findComponentFile(comp.name)
  const info = inspectComponent(file)
  const sections = isEditable ? sectionsForEditable(r.key) : null

  /*
   * What stands between this route and being editable.
   *
   * A route is only "schema only" when its component ALREADY takes overrides.
   * If it does not call the hook, React Shell has to change too — which is a
   * Shell release, not a Content Studio one, and saying so here is what stops
   * that being discovered halfway through a deploy.
   */
  let migration = 'none'
  if (!isEditable) {
    migration = info.usesContentHook ? 'schema only' : 'schema + shell binding'
  }

  let risk = 'low'
  if (info.dynamic.length) risk = 'high — live WP data must stay dynamic'
  else if (!info.exists) risk = 'high — component not found'
  else if ((info.renderedSections || 0) > 12) risk = 'medium — large page'

  return {
    routeKey: r.key,
    path: r.path,
    component: comp.name,
    componentProps: comp.props,
    componentFile: info.file || null,
    currentStatus: isEditable ? 'editable' : 'review-only',
    sections: sections ? sections.length : (info.renderedSections || 0),
    sectionKeys: sections,
    formSchema: isEditable ? 'present' : 'missing',
    shellBinding: info.usesContentHook ? `present (${info.hookCalls} calls)` : 'missing',
    migrationRequired: migration,
    dynamicData: info.dynamic.length ? info.dynamic.join(', ') : 'none',
    dataModules: info.imports || [],
    risk,
  }
})

const summary = {
  generatedAt: new Date().toISOString(),
  routesTotal: rows.length,
  editable: rows.filter((r) => r.currentStatus === 'editable').length,
  reviewOnly: rows.filter((r) => r.currentStatus === 'review-only').length,
  needingShellBinding: rows.filter((r) => r.migrationRequired === 'schema + shell binding').length,
  needingSchemaOnly: rows.filter((r) => r.migrationRequired === 'schema only').length,
  withDynamicData: rows.filter((r) => r.dynamicData !== 'none').map((r) => r.routeKey),
  rows,
}

fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, JSON.stringify(summary, null, 2))

if (asJson) {
  console.log(JSON.stringify(summary, null, 2))
} else {
  const pad = (s, n) => String(s ?? '').padEnd(n).slice(0, n)
  console.log(`content-route-inventory: ${summary.routesTotal} routes from routes.json`)
  console.log(`  editable ${summary.editable} · review-only ${summary.reviewOnly}`)
  console.log(`  migration: schema only ${summary.needingSchemaOnly} · schema + shell binding ${summary.needingShellBinding}`)
  console.log(`  dynamic WordPress data on: ${summary.withDynamicData.join(', ') || '(none)'}`)
  console.log()
  console.log(`${pad('ROUTE', 22)}${pad('STATUS', 12)}${pad('SECT', 5)}${pad('SCHEMA', 8)}${pad('SHELL BINDING', 16)}${pad('MIGRATION', 24)}${pad('DYNAMIC', 18)}RISK`)
  for (const r of rows) {
    console.log(
      pad(r.routeKey, 22) + pad(r.currentStatus, 12) + pad(r.sections, 5) +
      pad(r.formSchema, 8) + pad(r.shellBinding, 16) + pad(r.migrationRequired, 24) +
      pad(r.dynamicData, 18) + r.risk,
    )
  }
  console.log(`\nfull table: ${OUT}`)
}
