#!/usr/bin/env node
/**
 * Every authored visual render site on an editable route, with its route.
 *
 * "36 remaining" was a grep over files. That is not the same question: a file
 * can be rendered by two routes, a route can render the same mockup twice for
 * responsive reasons, and a `visuals.tsx` module DEFINES mockups without
 * rendering any. This walks the actual component tree per route, the way the
 * schema audit does, so each site is attributed to the route that renders it
 * and duplicates are visible rather than assumed away.
 *
 * A render site is a JSX element that puts an authored visual on the page:
 * a `*Mockup`, a `FramedCapture`, or an existing `EditableVisual`. Icons,
 * logos, avatars and decorative SVG are deliberately not render sites.
 *
 * Usage: node scripts/visual-render-site-inventory.mjs [--json]
 */
import fs from 'node:fs'
import path from 'node:path'

const manifest = JSON.parse(
  fs.readFileSync('wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json', 'utf8'),
)
const routerSrc = fs.readFileSync('src/app/router.tsx', 'utf8')

function resolveLocal(spec) {
  if (!spec.startsWith('@/')) return null
  const base = path.join('src', spec.slice(2))
  for (const c of [`${base}.tsx`, `${base}.ts`, path.join(base, 'index.tsx'), path.join(base, 'index.ts')]) {
    if (fs.existsSync(c)) return c
  }
  return null
}

/**
 * Files a route's page component renders.
 *
 * Depth 1 — the page file plus the components it imports DIRECTLY — not the
 * transitive closure. Following imports further pulled unrelated route
 * directories in through shared modules and attributed home's sections to
 * gcallsPlus, crmIntegration and others, inflating every count.
 */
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

/**
 * The authored-visual vocabulary, derived rather than pattern-matched.
 *
 * Matching `*Mockup` was wrong: `UserStatusDashboard` is an agent-status
 * product visual rendered in its own ProductVisual frame on the gcallsPlus
 * performance section, and the name pattern skipped it silently. A detector
 * that decides what counts by NAMING CONVENTION will keep missing whatever is
 * named differently, which is exactly the "authored render site with no slot"
 * stop condition.
 *
 * So the set is read from where authored visuals are actually declared: every
 * `visuals.tsx` export, plus the product-ui barrel.
 */
function authoredVisualNames() {
  const names = new Set(['FramedCapture'])
  const stack = ['src/components']
  while (stack.length) {
    const d = stack.pop()
    let entries = []
    try { entries = fs.readdirSync(d, { withFileTypes: true }) } catch { continue }
    for (const e of entries) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) { stack.push(p); continue }
      if (e.name !== 'visuals.tsx' && p !== path.join('src/components/product-ui/index.ts')) continue
      const src = fs.readFileSync(p, 'utf8')
      // Declared visuals in a visuals.tsx module.
      for (const m of src.matchAll(/export function ([A-Z][A-Za-z0-9]*)/g)) names.add(m[1])
      /*
       * Re-exports in the product-ui barrel — and ONLY those. Reading every
       * capitalised identifier in the file swept up the lucide icon imports
       * (PhoneCall, Users, ShieldCheck, ShoppingBag) and reported icons as
       * authored visuals needing media slots, which rule 4 forbids outright.
       */
      for (const block of src.matchAll(/export\s*\{([^}]*)\}\s*from\s*'[^']+'/g)) {
        for (const n of block[1].split(',')) {
          const name = n.trim()
          if (/^[A-Z][A-Za-z0-9]*$/.test(name)) names.add(name)
        }
      }
    }
  }
  /*
   * The home hero's own composition is governed by the legacy `heroImage`
   * slot, which replaces the whole stage. Giving its internals their own slots
   * would be several controls fighting over one visual.
   */
  for (const n of ['DashboardMain', 'FloatingTimeline', 'FloatingCRM', 'FloatingAnalytics', 'FloatingDialpad']) names.delete(n)
  return names
}
const NAMES = authoredVisualNames()
const SITE = new RegExp(`<(${[...NAMES, 'EditableVisual'].join('|')})\\b`, 'g')

const editable = manifest.pages.filter((p) => p.status === 'editable')
const rows = []
const byRoute = new Map()

for (const page of editable) {
  const entry = componentFile(page.key, page.path)
  const files = [...treeFiles(entry, 1)]
  const seenHere = []
  for (const f of files.sort()) {
    // A `visuals.tsx` module defines mockups; it does not render them onto a
    // page. Counting its definitions would invent sites that do not exist.
    if (/\/visuals\.tsx$/.test(f)) continue
    let src = ''
    try { src = fs.readFileSync(f, 'utf8') } catch { continue }
    const lines = src.split('\n')
    lines.forEach((line, i) => {
      for (const m of line.matchAll(SITE)) {
        seenHere.push({ route: page.key, file: f, line: i + 1, component: m[1] })
      }
    })
  }
  /*
   * Collapse a wrapped pair into ONE logical visual.
   *
   * `<EditableVisual>` and the mockup it wraps are two matches on adjacent
   * lines but a single visual on the page. Counting both inflated the total by
   * exactly the number of slots already wired, which is the kind of arithmetic
   * that makes a target like "54" impossible to reconcile honestly.
   */
  const collapsed = []
  for (let i = 0; i < seenHere.length; i++) {
    const site = seenHere[i]
    if (site.component === 'EditableVisual') {
      const child = seenHere[i + 1]
      const wrapsNext = child && child.file === site.file && child.line - site.line <= 2
      collapsed.push({ ...site, wrapped: true, visual: wrapsNext ? child.component : '(non-mockup default)' })
      if (wrapsNext) i += 1
      continue
    }
    collapsed.push({ ...site, wrapped: false, visual: site.component })
  }
  byRoute.set(page.key, collapsed)
  rows.push(...collapsed)
}

const wrapped = rows.filter((r) => r.wrapped)
const bare = rows.filter((r) => !r.wrapped)

if (process.argv.includes('--json')) {
  fs.writeFileSync('scripts/visual-render-sites.json', JSON.stringify({ rows, byRoute: Object.fromEntries(byRoute) }, null, 2))
}

console.log(`visual-render-site-inventory: ${rows.length} site(s) across ${editable.length} editable route(s)`)
console.log(`  wired (EditableVisual):   ${wrapped.length}`)
console.log(`  NOT yet wired:            ${bare.length}\n`)

for (const [route, sites] of byRoute) {
  if (!sites.length) { console.log(`${route}: — no authored visual`); continue }
  const w = sites.filter((s) => s.wrapped).length
  console.log(`${route}: ${sites.length} site(s), ${w} wrapped`)
  for (const s of sites) {
    const mark = s.wrapped ? '✓' : ' '
    console.log(`  ${mark} ${s.visual.padEnd(28)} ${s.file}:${s.line}`)
  }
}

/*
 * An authored visual with no slot is a stop condition, not a note. Exiting
 * non-zero is what makes this a gate rather than a report nobody reads.
 */
if (bare.length) {
  console.log(`\nFAIL — ${bare.length} authored visual(s) render with no media slot.`)
  process.exit(1)
}
console.log('\nPASS — every authored visual on an editable route is editable.')
