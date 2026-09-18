#!/usr/bin/env node
/**
 * One-shot codemod: attach a declared media slot group to its section.
 *
 * Written as a script rather than done by hand because it edits 29 section
 * definitions across 13 files, and the failure mode of doing it by hand (or
 * with a looser regex) is silent and specific: merging a slot's fields into the
 * NEIGHBOURING section, which type-checks, generates a manifest, and gives an
 * editor a control that edits a different part of the page.
 *
 * The safety here is that every edit is confined to ONE section object's text
 * span, found by brace-matching from its `key:`, never by searching forward.
 *
 * Run: node scripts/wire-media-slots.mjs /tmp/slot-plan.json
 */
import fs from 'node:fs'

const SECTION_FILE = {
  home: 'home', gcallsPlus: 'gcallsPlus', qcCenter: 'qcBotAi', gcallsCx: 'gcallsCx',
  voicebotAi: 'voicebotAi', crmIntegration: 'crmIntegration', helpdeskIntegration: 'helpdeskIntegration',
  posIntegration: 'posIntegration', hubspot: 'hubspot', salesforce: 'salesforce',
  zohoCrm: 'zohoCrm', freshdesk: 'freshdesk', zendesk: 'zendesk',
}

const rows = JSON.parse(fs.readFileSync(process.argv[2] ?? '/tmp/slot-plan.json', 'utf8'))

/** Byte span of the `{ ... }` object literal that declares section `key`. */
function sectionSpan(src, key) {
  const at = src.search(new RegExp(`key:\\s*'${key}'`))
  if (at < 0) return null
  // Walk back to the '{' that opens this object.
  let start = at
  while (start > 0 && src[start] !== '{') start -= 1
  let depth = 0
  for (let i = start; i < src.length; i++) {
    if (src[i] === '{') depth += 1
    else if (src[i] === '}') {
      depth -= 1
      if (depth === 0) return { start, end: i + 1 }
    }
  }
  return null
}

const bySection = new Map()
for (const r of rows) {
  const k = `${r.route}/${r.section}`
  if (!bySection.has(k)) bySection.set(k, [])
  bySection.get(k).push(r)
}

const byFile = new Map()
for (const k of bySection.keys()) {
  const [route, section] = k.split('/')
  const file = `src/content/sections/${SECTION_FILE[route]}.ts`
  if (!byFile.has(file)) byFile.set(file, [])
  byFile.get(file).push({ route, section, id: k.replace(/[^A-Za-z0-9]/g, '_').toUpperCase() })
}

let patched = 0
const problems = []

for (const [file, sections] of byFile) {
  let src = fs.readFileSync(file, 'utf8')
  const needed = []

  for (const { section, id } of sections) {
    const span = sectionSpan(src, section)
    if (!span) { problems.push(`${file}: no section object for '${section}'`); continue }

    let body = src.slice(span.start, span.end)

    // crmIntegration/hero already carries a slot group; extend, do not replace.
    const already = /defaults:\s*([A-Z_0-9]+)_CONTENT/.exec(body)
    if (already) { problems.push(`${file}: '${section}' already wired (${already[1]}_CONTENT) — handled separately`); continue }

    const dm = /defaults:\s*([A-Z_0-9]+)/.exec(body)
    if (!dm) { problems.push(`${file}: '${section}' has no defaults constant`); continue }

    body = body.replace(dm[0], `defaults: ${id}_CONTENT`)

    if (/fields:\s*\{/.test(body)) {
      body = body.replace(/fields:\s*\{/, `fields: { ...mediaFieldsFor(${id}_SLOTS),`)
    } else if (/fields:\s*mediaFieldsFor\(/.test(body)) {
      problems.push(`${file}: '${section}' already has a mediaFieldsFor-only fields block`)
      continue
    } else {
      // No fields block: add one right after the defaults entry.
      body = body.replace(`defaults: ${id}_CONTENT`, `defaults: ${id}_CONTENT,\n    fields: mediaFieldsFor(${id}_SLOTS)`)
      // Guard against a doubled comma when defaults was followed by one.
      body = body.replace(/fields: mediaFieldsFor\((\w+)\)\s*,\s*,/, 'fields: mediaFieldsFor($1),')
      body = body.replace(/fields: mediaFieldsFor\((\w+)\)\s*,(\s*\})/, 'fields: mediaFieldsFor($1)$2')
    }

    src = src.slice(0, span.start) + body + src.slice(span.end)
    needed.push(id)
    patched += 1
  }

  if (!needed.length) { fs.writeFileSync(file, src); continue }

  // --- imports -------------------------------------------------------------
  if (!/from '\.\.\/mediaFields'/.test(src)) {
    const anchor = /import type \{[^}]*\} from '\.\.\/types'/.exec(src)
    if (!anchor) { problems.push(`${file}: no types import to anchor to`); continue }
    src = src.replace(anchor[0], `${anchor[0]}\nimport { mediaFieldsFor } from '../mediaFields'`)
  }

  const names = needed.flatMap((id) => [`${id}_CONTENT`, `${id}_SLOTS`]).sort()
  /*
   * Anchor on the import's OWN opening brace.
   *
   * `import \{([\s\S]*?)\} from '../mediaSlots'` looks right and is not: the
   * lazy match starts at the FIRST `import {` in the file and runs to the
   * mediaSlots clause, swallowing every import in between. On a file that
   * already had a mediaSlots import that merged the new names into the
   * `@/config/navigation` import instead. `[^{}]*` cannot cross a brace, so it
   * can only match one clause.
   */
  const existing = /import \{([^{}]*)\} from '\.\.\/mediaSlots'/.exec(src)
  if (existing) {
    const have = existing[1].split(',').map((s) => s.trim()).filter(Boolean)
    const merged = [...new Set([...have, ...names])].sort()
    src = src.replace(existing[0], `import {\n  ${merged.join(',\n  ')},\n} from '../mediaSlots'`)
  } else {
    const anchor = /import \{ mediaFieldsFor \} from '\.\.\/mediaFields'/.exec(src)
    src = src.replace(anchor[0], `${anchor[0]}\nimport {\n  ${names.join(',\n  ')},\n} from '../mediaSlots'`)
  }

  fs.writeFileSync(file, src)
  console.log(`patched ${file} — ${needed.length} section(s)`)
}

console.log(`\nsections wired: ${patched}`)
if (problems.length) {
  console.log(`\nNOT patched (${problems.length}):`)
  for (const p of problems) console.log(`  • ${p}`)
}
