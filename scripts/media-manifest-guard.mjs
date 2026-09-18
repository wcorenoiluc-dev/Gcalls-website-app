#!/usr/bin/env node
/**
 * Invariants the generated manifest must hold for media slots.
 *
 * The schema audit checks that fields are read and sections are bound; this
 * checks the shape of the media contract itself — that a slot is a complete
 * group, that two slots in one section cannot address the same key group, that
 * WordPress-owned imagery never becomes a static field, and that the legacy
 * home hero keeps the shape a published page already depends on.
 *
 * Usage: node scripts/media-manifest-guard.mjs
 */
import fs from 'node:fs'

const manifest = JSON.parse(
  fs.readFileSync('wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json', 'utf8'),
)

const SIBLINGS = { Alt: 'imageAlt', Decorative: 'decorative', DisplayMode: 'select', FocalX: 'number', FocalY: 'number' }
const DISPLAY_MODES = ['cover', 'contain', 'natural']

const problems = []
let slots = 0

for (const page of manifest.pages) {
  for (const section of page.sections ?? []) {
    const fields = section.fields ?? {}
    const defaults = section.defaults ?? {}
    const imageKeys = Object.entries(fields).filter(([, f]) => f.type === 'image').map(([k]) => k)

    /*
     * Two slots in one section must not share a key group.
     *
     * `visual` and `visualMode` would collide: the sibling of `visual` is
     * `visualVisualMode`, but a slot literally named `visualMode` owns
     * `visualModeAlt`… and an editor changing one would move the other. The
     * check is for one key being a prefix of another, not for equal names,
     * because equal names cannot exist in an object literal at all — which is
     * exactly why a duplicate-key bug shows up as a SHARED GROUP instead.
     */
    for (const a of imageKeys) {
      for (const b of imageKeys) {
        if (a === b) continue
        if (b.startsWith(a)) problems.push(`${page.key}/${section.key}: slot '${b}' shares the key group of '${a}'`)
      }
      // A sibling that is itself declared as an image field means two slots
      // are addressing one group.
      for (const suffix of Object.keys(SIBLINGS)) {
        if (fields[a + suffix]?.type === 'image') {
          problems.push(`${page.key}/${section.key}: '${a}${suffix}' is both a sibling of '${a}' and its own image slot`)
        }
      }
    }

    for (const key of imageKeys) {
      slots += 1
      const where = `${page.key}/${section.key}/${key}`

      // The legacy home hero predates the sibling group and keeps its shape.
      if (page.key === 'home' && key === 'heroImage') {
        if (fields.heroImageDisplayMode || fields.heroImageFocalX) {
          problems.push(`${where}: legacy hero must NOT gain display-mode/focal siblings`)
        }
        if (defaults.heroImage !== null) problems.push(`${where}: legacy hero default must stay null`)
        continue
      }

      for (const [suffix, type] of Object.entries(SIBLINGS)) {
        const f = fields[key + suffix]
        if (!f) { problems.push(`${where}: missing sibling ${key}${suffix}`); continue }
        if (f.type !== type) problems.push(`${where}: sibling ${key}${suffix} is '${f.type}', expected '${type}'`)
      }

      const dm = defaults[`${key}DisplayMode`]
      if (!DISPLAY_MODES.includes(dm)) problems.push(`${where}: default displayMode '${dm}' is not in the allowlist`)

      for (const axis of ['FocalX', 'FocalY']) {
        const v = defaults[`${key}${axis}`]
        if (typeof v !== 'number' || v < 0 || v > 100) problems.push(`${where}: default ${axis} '${v}' out of 0..100`)
      }

      if (fields[`${key}VisualMode`]) {
        const vm = defaults[`${key}VisualMode`]
        if (vm !== 'default') problems.push(`${where}: mockup slot must default to 'default', got '${vm}'`)
      }

      if (defaults[key] !== null) problems.push(`${where}: a slot must ship empty, got ${JSON.stringify(defaults[key])}`)
    }

    // WordPress-owned imagery must never be frozen into a static field.
    if (Array.isArray(section.dynamic) && section.dynamic.length && imageKeys.length) {
      problems.push(`${page.key}/${section.key}: dynamic section must not declare image fields (${imageKeys.join(', ')})`)
    }
  }
}

console.log(`media-manifest-guard: ${slots} media slot(s) across ${manifest.pages.filter((p) => p.sections?.length).length} editable route(s)`)
if (problems.length) {
  console.log(`\nFAIL — ${problems.length}:`)
  for (const p of problems.slice(0, 20)) console.log(`  ✗ ${p}`)
  process.exit(1)
}
console.log('PASS — every media slot is a complete, uncollided group; dynamic imagery stays dynamic.')
