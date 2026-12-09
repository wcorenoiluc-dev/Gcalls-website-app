#!/usr/bin/env node
/**
 * Generates gcalls-theme/assets/data/navigation.json from the React app's own
 * navigation source.
 *
 * WHY: the theme renders the site header and footer on every non-React page
 * (single posts, archives, 404). Those were built from `wp_nav_menu('primary')`
 * and a hand-written footer, which drifted from the React Shell header — most
 * visibly, the WordPress menu carried "Blog" as a SEVENTH top-level item that
 * the canonical header does not have.
 *
 * Rather than keep two lists in step by hand, this parses the real TypeScript
 * — same approach as generate-shell-routes.mjs — so the theme cannot drift from
 * the app it sits beside. A contract test compares the rendered header against
 * this file.
 *
 * Usage: node wordpress/scripts/generate-theme-navigation.mjs
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const WP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ROOT = path.resolve(WP_DIR, '..')
const NAV_SRC = path.join(ROOT, 'src/config/navigation.ts')
const SITEMAP_SRC = path.join(ROOT, 'src/config/sitemap.ts')
const OUT_DIR = path.join(WP_DIR, 'wp-content/themes/gcalls-theme/assets/data')
const OUT = path.join(OUT_DIR, 'navigation.json')

const nav = await readFile(NAV_SRC, 'utf8')
const sitemap = await readFile(SITEMAP_SRC, 'utf8')

/* ROUTES.<key> -> '/path/' */
const ROUTES = {}
for (const m of sitemap.matchAll(/^\s*([a-zA-Z][a-zA-Z0-9]*):\s*'(\/[^']*)'/gm)) ROUTES[m[1]] = m[2]
if (Object.keys(ROUTES).length === 0) throw new Error('No ROUTES parsed from sitemap.ts')

/** Slice a balanced `[...]` array literal that follows a declaration. */
function arrayLiteral(source, declaration) {
  const start = source.indexOf(declaration)
  if (start === -1) throw new Error(`${declaration} not found`)
  // Skip the type annotation: `export const X: Y[] = [` — the first `[` belongs
  // to `Y[]`, not to the literal. Anchor on the assignment instead.
  const assign = source.indexOf('=', start)
  if (assign === -1) throw new Error(`${declaration} has no assignment`)
  const open = source.indexOf('[', assign)
  let depth = 0
  for (let i = open; i < source.length; i++) {
    if (source[i] === '[') depth++
    else if (source[i] === ']') { depth--; if (depth === 0) return source.slice(open, i + 1) }
  }
  throw new Error(`Unbalanced array for ${declaration}`)
}

/** Split an array literal into its top-level `{...}` members. */
function objects(literal) {
  const out = []
  let depth = 0, start = -1
  for (let i = 0; i < literal.length; i++) {
    const c = literal[i]
    if (c === '{') { if (depth === 0) start = i; depth++ }
    else if (c === '}') { depth--; if (depth === 0) out.push(literal.slice(start, i + 1)) }
  }
  return out
}

const RESOLVE = (routeKey) => {
  const p = ROUTES[routeKey]
  if (!p) throw new Error(`ROUTES.${routeKey} is not a known route`)
  return p
}

/** `item(ROUTES.x)` / `item(ROUTES.x, { label: 'y' })` -> { label?, path } */
function items(block) {
  const out = []
  for (const m of block.matchAll(/item\(\s*ROUTES\.([a-zA-Z][a-zA-Z0-9]*)\s*(?:,\s*\{([^}]*)\})?\s*\)/g)) {
    const label = (m[2] || '').match(/label:\s*'([^']*)'/)?.[1] || null
    out.push({ label, path: RESOLVE(m[1]) })
  }
  return out
}

/* Route path -> sitemap label, so the theme prints the same names as the Shell. */
const LABELS = {}
for (const m of sitemap.matchAll(/\{\s*id:\s*'[^']*',\s*label:\s*'([^']*)',\s*route:\s*ROUTES\.([a-zA-Z][a-zA-Z0-9]*)/g)) {
  if (ROUTES[m[2]]) LABELS[ROUTES[m[2]]] = m[1]
}
for (const m of sitemap.matchAll(/\[\s*'([a-zA-Z][a-zA-Z0-9]*)',\s*'([^']*)',/g)) {
  if (ROUTES[m[1]] && !LABELS[ROUTES[m[1]]]) LABELS[ROUTES[m[1]]] = m[2]
}
const labelled = (list) => list.map((i) => ({ label: i.label || LABELS[i.path] || null, path: i.path }))

const navGroups = objects(arrayLiteral(nav, 'export const NAV_GROUPS')).map((block) => {
  const id = block.match(/\bid:\s*'([^']+)'/)?.[1]
  const label = block.match(/\blabel:\s*'([^']+)'/)?.[1]
  const overviewM = block.match(/overview:\s*item\(\s*ROUTES\.([a-zA-Z][a-zA-Z0-9]*)\s*(?:,\s*\{[^}]*label:\s*'([^']*)'[^}]*\})?/)
  const colStart = block.indexOf('columns:')
  const ctaAt = block.indexOf('cta:', colStart)
  const colSrc = colStart === -1 ? '' : block.slice(colStart, ctaAt === -1 ? undefined : ctaAt)
  const columns = colSrc
    ? objects(colSrc.slice(colSrc.indexOf('['))).map((c) => ({
        heading: c.match(/heading:\s*'([^']*)'/)?.[1] || null,
        items: labelled(items(c)),
      }))
    : []
  const ctaM = ctaAt === -1 ? null : block.slice(ctaAt).match(/label:\s*'([^']*)',\s*path:\s*ROUTES\.([a-zA-Z][a-zA-Z0-9]*)/)
  return {
    id,
    label,
    path: overviewM ? RESOLVE(overviewM[1]) : null,
    overviewLabel: overviewM?.[2] || label,
    compact: /\bcompact:\s*true/.test(block),
    columns,
    cta: ctaM ? { label: ctaM[1], path: RESOLVE(ctaM[2]) } : null,
    children: columns.flatMap((c) => c.items),
  }
})

const footerColumns = objects(arrayLiteral(nav, 'export const FOOTER_COLUMNS')).map((block) => ({
  id: block.match(/\bid:\s*'([^']+)'/)?.[1],
  label: block.match(/\blabel:\s*'([^']+)'/)?.[1],
  items: items(block),
}))

const ctaBlock = nav.slice(nav.indexOf('export const PRIMARY_CTA'))
const primaryCta = {
  label: ctaBlock.match(/label:\s*'([^']+)'/)?.[1],
  path: RESOLVE(ctaBlock.match(/path:\s*ROUTES\.([a-zA-Z][a-zA-Z0-9]*)/)?.[1]),
}

const contactBlock = nav.slice(nav.indexOf('export const CONTACT'))
const contact = {
  email: contactBlock.match(/email:\s*'([^']+)'/)?.[1],
  phone: contactBlock.match(/phone:\s*'([^']+)'/)?.[1],
  phoneHref: contactBlock.match(/phoneHref:\s*'([^']+)'/)?.[1],
}

/* --- sanity: refuse to write something the header cannot render ----------- */
const problems = []
if (navGroups.length !== 6) problems.push(`expected 6 nav groups, parsed ${navGroups.length}`)
for (const g of navGroups) {
  if (!g.label || !g.path) problems.push(`nav group ${g.id || '?'} missing label or path`)
  if (!g.children.length) problems.push(`nav group ${g.id} has no children`)
  for (const c of g.children) if (!c.label) problems.push(`nav group ${g.id}: no label for ${c.path}`)
}
if (!footerColumns.length) problems.push('no footer columns parsed')
if (!primaryCta.label || !primaryCta.path) problems.push('PRIMARY_CTA not parsed')
if (!contact.email || !contact.phoneHref) problems.push('CONTACT not parsed')
if (navGroups.some((g) => /blog/i.test(g.label))) {
  problems.push('"Blog" is a top-level nav group — the canonical header groups it under Tài nguyên')
}
if (problems.length) {
  console.error('generate-theme-navigation: refusing to write\n')
  for (const p of problems) console.error(`  FAIL ${p}`)
  process.exit(1)
}

const payload = {
  generatedFrom: 'src/config/navigation.ts',
  note: 'Generated file — do not edit. Run: node wordpress/scripts/generate-theme-navigation.mjs',
  primaryCta,
  contact,
  navGroups,
  footerColumns,
}

await mkdir(OUT_DIR, { recursive: true })
await writeFile(OUT, JSON.stringify(payload, null, 2) + '\n', 'utf8')

console.log('generate-theme-navigation:')
console.log(`  nav groups     ${navGroups.length} — ${navGroups.map((g) => g.label).join(' / ')}`)
console.log(`  children       ${navGroups.reduce((a, g) => a + g.children.length, 0)}`)
console.log(`  footer columns ${footerColumns.length} — ${footerColumns.map((c) => c.label).join(' / ')}`)
console.log(`  cta            ${primaryCta.label} -> ${primaryCta.path}`)
console.log(`  written        ${path.relative(ROOT, OUT)}`)
