#!/usr/bin/env node
/**
 * Generates src/lib/gcallsContent/urlFields.ts — which `url` fields each route
 * and section declares, as paths into the content row AFTER dotted expansion.
 *
 * `dropUnsafeUrls()` checks exactly these values before `mergeKnown()` sees
 * them, so an unsafe href falls back to the component's default instead of
 * reaching an anchor. Like the dotted registry, the list comes from the shipped
 * manifest and is committed; `--check` fails when it is stale.
 *
 * Path syntax: `primaryCta.path` is a nested key; `items[].path` is the `path`
 * of every item in the `items` list.
 *
 * Usage: node scripts/generate-url-fields.mjs [--check]
 */
import fs from 'node:fs'

const MANIFEST = 'wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json'
const OUT = 'src/lib/gcallsContent/urlFields.ts'
const CHECK = process.argv.includes('--check')

const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'))
const entries = []
for (const page of manifest.pages) {
  for (const section of page.sections ?? []) {
    const paths = []
    for (const [key, field] of Object.entries(section.fields ?? {})) {
      if (field.type === 'url') paths.push(key)
      for (const [sub, subField] of Object.entries(field.item ?? {})) {
        if (subField?.type === 'url') paths.push(`${key}[].${sub}`)
      }
    }
    if (paths.length) entries.push([`${page.path}::${section.key}`, paths.sort()])
  }
}
entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
const total = entries.reduce((n, [, paths]) => n + paths.length, 0)

const source = `/**
 * \`url\` fields per route path and section. GENERATED — do not edit by hand.
 *
 * Run \`node scripts/generate-url-fields.mjs\` to regenerate from the shipped
 * content-manifest.json; \`--check\` fails if this file is stale.
 * ${total} fields in ${entries.length} sections.
 */
export const URL_FIELDS: Readonly<Record<string, readonly string[]>> = {
${entries.map(([id, paths]) => `  ${JSON.stringify(id)}: [${paths.map((p) => JSON.stringify(p)).join(', ')}],`).join('\n')}
}

export function urlFieldsFor(routePath: string, section: string): readonly string[] | undefined {
  const key = \`\${routePath}::\${section}\`
  return Object.prototype.hasOwnProperty.call(URL_FIELDS, key) ? URL_FIELDS[key] : undefined
}
`

if (CHECK) {
  const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : ''
  if (current !== source) {
    console.error(`generate-url-fields: ${OUT} is stale — run \`node scripts/generate-url-fields.mjs\``)
    process.exit(1)
  }
  console.log(`generate-url-fields: up to date — ${total} fields in ${entries.length} sections`)
} else {
  fs.writeFileSync(OUT, source)
  console.log(`generate-url-fields: wrote ${OUT} — ${total} fields in ${entries.length} sections`)
}
