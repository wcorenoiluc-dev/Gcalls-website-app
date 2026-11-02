#!/usr/bin/env node
/**
 * Translation manifest for the React Shell UI catalogue.
 *
 *   node scripts/i18n-manifest.mjs           # writes docs/i18n/TRANSLATION-MANIFEST.tsv
 *   node scripts/i18n-manifest.mjs --check   # exit 1 if the committed manifest is stale,
 *                                            # or if a non-Vietnamese catalogue gained
 *                                            # strings without an owner approval entry
 *
 * Columns: key, vi, missing, route, owner, status, note.
 * The Vietnamese catalogue (src/i18n/messages/vi.ts) is the source. A translation
 * is only "approved" when its key is listed in docs/i18n/APPROVED.tsv
 * (key<TAB>locale<TAB>approved_by<TAB>date) — nothing here is machine translated.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const OUT = path.join(ROOT, 'docs/i18n/TRANSLATION-MANIFEST.tsv')
const APPROVED = path.join(ROOT, 'docs/i18n/APPROVED.tsv')
const LOCALES = ['en', 'th', 'ja', 'ko', 'zh']

/** Load a TS module that only exports object literals (no imports). */
function loadTs(file) {
  const src = fs.readFileSync(file, 'utf8')
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const mod = { exports: {} }
  new Function('module', 'exports', js)(mod, mod.exports)
  return mod.exports
}

const vi = loadTs(path.join(ROOT, 'src/i18n/messages/vi.ts')).vi
const catalogues = {}
for (const l of LOCALES) {
  const f = path.join(ROOT, `src/i18n/messages/${l}.ts`)
  catalogues[l] = fs.existsSync(f) ? Object.values(loadTs(f))[0] || {} : {}
}
const approved = new Set(
  fs.existsSync(APPROVED)
    ? fs.readFileSync(APPROVED, 'utf8').split('\n').slice(1).filter(Boolean).map((r) => r.split('\t').slice(0, 2).join('|'))
    : [],
)

/** Where each key group renders, who owns its wording, and its state. */
const GROUPS = [
  { prefix: 'contact.', route: 'all 38 routes (floating contact)', owner: 'Gcalls (chủ site)', status: 'vi-live', note: 'hotline number is data, not a translatable string' },
  { prefix: 'lang.', route: 'header + mobile menu (switcher)', owner: 'Gcalls (chủ site)', status: 'vi-ready', note: 'switcher renders only when ≥2 locales are public' },
  { prefix: 'a11y.', route: 'all routes', owner: 'Gcalls (chủ site)', status: 'vi-ready', note: '' },
  { prefix: 'form.consent', route: '/lien-he/ (lead form, next lane)', owner: 'Gcalls (chủ site) + pháp lý', status: 'vi-proposed', note: 'LEGAL — never translate without owner/legal approval' },
  { prefix: 'form.privacyLink', route: '/lien-he/ (lead form, next lane)', owner: 'Gcalls (chủ site) + pháp lý', status: 'vi-proposed', note: 'LEGAL — privacy page is 404 today' },
  { prefix: 'form.', route: '/lien-he/ (lead form, next lane)', owner: 'Gcalls (chủ site)', status: 'vi-proposed', note: 'form not deployed; wording awaits owner approval' },
]
const groupOf = (k) => GROUPS.find((g) => k.startsWith(g.prefix)) || { route: '?', owner: '?', status: 'unmapped', note: 'add a GROUPS entry' }

const problems = []
const rows = [['key', 'vi', 'missing', 'route', 'owner', 'status', 'note'].join('\t')]
for (const [key, text] of Object.entries(vi)) {
  const g = groupOf(key)
  if (g.status === 'unmapped') problems.push(`unmapped key ${key}`)
  const missing = LOCALES.filter((l) => catalogues[l][key] === undefined)
  for (const l of LOCALES) {
    if (catalogues[l][key] !== undefined && !approved.has(`${key}|${l}`)) problems.push(`${l}:${key} has a string but no owner approval in docs/i18n/APPROVED.tsv`)
  }
  rows.push([key, String(text).replace(/\t|\n/g, ' '), missing.join(',') || '—', g.route, g.owner, g.status, g.note].join('\t'))
}
for (const l of LOCALES) for (const k of Object.keys(catalogues[l])) if (!(k in vi)) problems.push(`${l}:${k} is not a Vietnamese source key`)

const body = rows.join('\n') + '\n'
if (process.argv.includes('--check')) {
  const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : ''
  if (cur !== body) problems.push('docs/i18n/TRANSLATION-MANIFEST.tsv is stale — run node scripts/i18n-manifest.mjs')
  console.log(`i18n-manifest: ${Object.keys(vi).length} keys, ${LOCALES.length} target locales, problems ${problems.length}`)
  for (const p of problems) console.log('  FAIL ' + p)
  process.exit(problems.length ? 1 : 0)
}
fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, body)
if (!fs.existsSync(APPROVED)) fs.writeFileSync(APPROVED, 'key\tlocale\tapproved_by\tdate\n')
console.log(`wrote ${path.relative(ROOT, OUT)} (${Object.keys(vi).length} keys); problems ${problems.length}`)
for (const p of problems) console.log('  ' + p)
process.exit(problems.length ? 1 : 0)
