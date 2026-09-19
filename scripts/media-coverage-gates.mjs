#!/usr/bin/env node
/**
 * The P2 coverage gates, measured rather than asserted.
 *
 * Each number is derived from a different artefact, and they are compared as
 * SETS wherever a set exists. Two counts that agree prove nothing on their own:
 * the P0 accounting was wrong for a whole release while every count matched,
 * because each side was counting a different thing.
 *
 *   CONTRACT_REQUIRED_SLOTS   src/content/mediaContract.ts (generated from P0)
 *   DECLARED_IN_MANIFEST      content-manifest.json image fields
 *   MATCHED_RENDER_CONSUMERS  a component that actually reads the slot
 *   WIRED_IN_CURRENT_SOURCE   declared AND matched
 *   LIVE_AVAILABLE_SLOTS      not measurable here — nothing is deployed
 *
 * Usage: node scripts/media-coverage-gates.mjs [--identity=<file>]
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const arg = (name) => {
  const hit = process.argv.slice(2).find((a) => a === `--${name}` || a.startsWith(`--${name}=`))
  if (hit === undefined) return null
  const eq = hit.indexOf('=')
  return eq === -1 ? true : hit.slice(eq + 1)
}

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json'), 'utf8'))
const contractSrc = fs.readFileSync(path.join(ROOT, 'src/content/mediaContract.ts'), 'utf8')

/** Slot ids the contract requires, read out of the generated table. */
const CONTRACT = [...contractSrc.matchAll(/mediaSlotId: "([^"]+)"/g)].map((m) => m[1])

/** Slot ids the manifest declares as editable image fields. */
const DECLARED = []
const bySection = new Map()
for (const page of manifest.pages) {
  for (const section of page.sections ?? []) {
    for (const [key, field] of Object.entries(section.fields ?? {})) {
      if (field.type !== 'image') continue
      const id = `${page.key}.${section.key}.${key}`
      DECLARED.push(id)
      bySection.set(id, { route: page.key, section: section.key, key, page })
    }
  }
}

/*
 * A render consumer is a component that reads the slot — directly by key, or
 * through a composite group it MOUNTS. Both are text facts about the source,
 * which is the point: a slot whose only evidence is the manifest declaring it
 * has no consumer, and that is precisely the state P2 exists to end.
 */
const srcFiles = []
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full)
    else if (/\.tsx?$/.test(entry.name)) srcFiles.push(full)
  }
}
walk(path.join(ROOT, 'src'))
const sources = srcFiles.map((f) => ({ file: f, text: fs.readFileSync(f, 'utf8') }))
const allSource = sources.map((s) => s.text).join('\n')

const mountedGroups = new Set([...allSource.matchAll(/groupId="([^"]+)"/g)].map((m) => m[1]))
const readKeys = new Set([...allSource.matchAll(/readMediaSlot\(\s*[A-Za-z_$][\w$]*\s*,\s*'([A-Za-z_][\w]*)'/g)].map((m) => m[1]))
const layerKeys = new Set([...allSource.matchAll(/\blayer\(\s*'([A-Za-z_][\w]*)'/g)].map((m) => m[1]))
const panelKeys = new Set([...allSource.matchAll(/panel\(\s*'([A-Za-z_][\w]*)'/g)].map((m) => m[1]))

const groupOf = new Map()
for (const page of manifest.pages) {
  for (const group of page.mediaGroups ?? []) {
    for (const id of [group.wholeSlotId, ...group.layerSlotIds]) groupOf.set(id, group.groupId)
  }
}

const MATCHED = []
const UNMATCHED = []
for (const id of DECLARED) {
  const info = bySection.get(id)
  const viaGroup = groupOf.has(id) && mountedGroups.has(groupOf.get(id))
  const viaRead = readKeys.has(info.key)
  const viaLayer = layerKeys.has(info.key) || panelKeys.has(info.key)
  if (viaGroup || viaRead || viaLayer) MATCHED.push(id)
  else UNMATCHED.push(id)
}

/** A control nobody can reach: declared, but no consumer. */
const INERT_CONTROLS = UNMATCHED.length
const ORPHAN = DECLARED.filter((id) => !CONTRACT.includes(id))
const MISSING = CONTRACT.filter((id) => !DECLARED.includes(id))
const DUPLICATES = DECLARED.length - new Set(DECLARED).size
const COMPOSITE_GROUPS = manifest.pages.reduce((n, p) => n + (p.mediaGroups?.length ?? 0), 0)
const MEDIA_ONLY_ROUTES = manifest.pages.filter((p) => p.capability === 'media').length

/*
 * The blog archive's post imagery belongs to the post, not to the page. A
 * field that could override it would freeze the archive at whatever it held
 * that afternoon, so the count of such fields must be zero — checked against
 * the section's declared `dynamic` names rather than against a hard-coded list.
 */
let DYNAMIC_POSTVISUAL_OVERRIDES = 0
for (const page of manifest.pages) {
  for (const section of page.sections ?? []) {
    for (const name of section.dynamic ?? []) {
      if (Object.keys(section.fields ?? {}).includes(name)) DYNAMIC_POSTVISUAL_OVERRIDES++
    }
  }
}

const gates = {
  CONTRACT_REQUIRED_SLOTS: CONTRACT.length,
  DECLARED_IN_MANIFEST: DECLARED.length,
  MATCHED_RENDER_CONSUMERS: MATCHED.length,
  WIRED_IN_CURRENT_SOURCE: MATCHED.length,
  PLANNED_NOT_WIRED: CONTRACT.length - MATCHED.length,
  ORPHAN_MEDIA_SLOTS: ORPHAN.length,
  MISSING_MEDIA_SLOTS: MISSING.length,
  COMPOSITE_GROUPS,
  DUPLICATE_SLOT_IDS: DUPLICATES,
  MEDIA_ONLY_ROUTES,
  DYNAMIC_POSTVISUAL_OVERRIDES,
  INERT_CONTROLS,
  LIVE_AVAILABLE_SLOTS: 'not measured — nothing deployed',
}

const EXPECTED = {
  CONTRACT_REQUIRED_SLOTS: 78,
  DECLARED_IN_MANIFEST: 78,
  MATCHED_RENDER_CONSUMERS: 78,
  PLANNED_NOT_WIRED: 0,
  ORPHAN_MEDIA_SLOTS: 0,
  MISSING_MEDIA_SLOTS: 0,
  COMPOSITE_GROUPS: 7,
  DUPLICATE_SLOT_IDS: 0,
  MEDIA_ONLY_ROUTES: 7,
  DYNAMIC_POSTVISUAL_OVERRIDES: 0,
  INERT_CONTROLS: 0,
}

const failures = []
for (const [name, want] of Object.entries(EXPECTED)) {
  if (gates[name] !== want) failures.push(`${name}: ${gates[name]} (expected ${want})`)
}
if (UNMATCHED.length) failures.push(`no render consumer: ${UNMATCHED.slice(0, 6).join(', ')}`)
if (ORPHAN.length) failures.push(`orphan: ${ORPHAN.slice(0, 6).join(', ')}`)
if (MISSING.length) failures.push(`missing: ${MISSING.slice(0, 6).join(', ')}`)

/*
 * Provenance. An audit that cannot say which tree it measured is a number
 * without a subject — three audits reported results for the wrong install for
 * a long time before anyone noticed.
 */
const identityFile = typeof arg('identity') === 'string' ? arg('identity') : null
const identity = identityFile && fs.existsSync(identityFile) ? JSON.parse(fs.readFileSync(identityFile, 'utf8')) : null
const provenance = {
  sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(),
  branch: execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(),
  dirty: execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).trim().length > 0,
  fixture: identity,
  measuredAt: new Date().toISOString(),
}

const out = { suite: 'P2 media coverage gates', provenance, gates, failures }
fs.writeFileSync(path.join(ROOT, 'scripts/media-coverage-gates-results.json'), JSON.stringify(out, null, 2) + '\n')

for (const [k, v] of Object.entries(gates)) console.log(`${k.padEnd(28)} ${v}`)
if (failures.length) {
  console.log('')
  for (const f of failures) console.log(`FAIL  ${f}`)
  process.exit(1)
}
console.log('\nPASS — every declared slot has a render consumer, and every required slot is declared.')
