#!/usr/bin/env node
/**
 * Generates src/lib/gcallsContent/dottedFields.ts — which dotted schema keys
 * each route and section declares.
 *
 * The browser never loads content-manifest.json, but `expandDottedFields()`
 * may only expand keys the manifest declares for THAT route and section. So
 * the list is derived from the shipped manifest (the schema Content Studio
 * sanitizes against) and committed; `--check` fails when it is stale, which is
 * what keeps a new dotted field from silently becoming an orphan again.
 *
 * Usage: node scripts/generate-dotted-fields.mjs [--check]
 */
import fs from 'node:fs'

const MANIFEST = 'wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json'
const OUT = 'src/lib/gcallsContent/dottedFields.ts'
const CHECK = process.argv.includes('--check')

const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'))
const entries = []
for (const page of manifest.pages) {
  for (const section of page.sections ?? []) {
    const keys = Object.keys(section.fields ?? {}).filter((k) => k.includes('.')).sort()
    if (keys.length) entries.push([`${page.path}::${section.key}`, keys])
  }
}
entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
const total = entries.reduce((n, [, keys]) => n + keys.length, 0)

const source = `/**
 * Dotted schema keys per route path and section. GENERATED — do not edit by hand.
 *
 * Run \`node scripts/generate-dotted-fields.mjs\` to regenerate from the shipped
 * content-manifest.json; \`--check\` fails if this file is stale.
 * ${total} keys in ${entries.length} sections.
 */
export const DOTTED_FIELDS: Readonly<Record<string, readonly string[]>> = {
${entries.map(([id, keys]) => `  ${JSON.stringify(id)}: [${keys.map((k) => JSON.stringify(k)).join(', ')}],`).join('\n')}
}

export function dottedFieldsFor(routePath: string, section: string): readonly string[] | undefined {
  const key = \`\${routePath}::\${section}\`
  return Object.prototype.hasOwnProperty.call(DOTTED_FIELDS, key) ? DOTTED_FIELDS[key] : undefined
}
`

if (CHECK) {
  const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : ''
  if (current !== source) {
    console.error(`generate-dotted-fields: ${OUT} is stale — run \`node scripts/generate-dotted-fields.mjs\``)
    process.exit(1)
  }
  console.log(`generate-dotted-fields: up to date — ${total} keys in ${entries.length} sections`)
} else {
  fs.writeFileSync(OUT, source)
  console.log(`generate-dotted-fields: wrote ${OUT} — ${total} keys in ${entries.length} sections`)
}
