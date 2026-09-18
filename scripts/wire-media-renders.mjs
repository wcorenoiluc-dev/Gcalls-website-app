#!/usr/bin/env node
/**
 * One-shot codemod: wrap each authored visual in `<EditableVisual>`.
 *
 * Edits are applied BOTTOM-UP per file so that earlier line numbers stay valid
 * while later ones are rewritten — the ordinary way this kind of pass corrupts
 * a file is by shifting the lines it has not reached yet.
 *
 * Run: node scripts/wire-media-renders.mjs /tmp/slot-plan.json
 */
import fs from 'node:fs'

const rows = JSON.parse(fs.readFileSync(process.argv[2] ?? '/tmp/slot-plan.json', 'utf8'))

const byFile = new Map()
for (const r of rows) {
  if (!byFile.has(r.file)) byFile.set(r.file, [])
  byFile.get(r.file).push(r)
}

const problems = []
let wrapped = 0

for (const [file, sites] of byFile) {
  let src = fs.readFileSync(file, 'utf8')
  let lines = src.split('\n')

  // Section key -> the variable holding its content in this file.
  const varFor = new Map()
  for (const m of src.matchAll(/const\s+([A-Za-z0-9_]+)\s*=\s*useGcallsContent\(\s*[^,]+,\s*'([A-Za-z0-9_]+)'/g)) {
    varFor.set(m[2], m[1])
  }

  for (const site of [...sites].sort((a, b) => b.line - a.line)) {
    const v = varFor.get(site.section)
    if (!v) { problems.push(`${file}:${site.line} — no content binding for section '${site.section}'`); continue }

    const i = site.line - 1
    const line = lines[i]
    if (!line.includes(`<${site.visual}`)) { problems.push(`${file}:${site.line} — expected <${site.visual}>, found: ${line.trim().slice(0, 60)}`); continue }

    const indent = line.slice(0, line.length - line.trimStart().length)
    const self = line.trim()

    // Only self-closing single-line elements are rewritten here; anything else
    // is reported rather than guessed at.
    if (!/^<[A-Za-z0-9]+\s*\/>$/.test(self)) {
      problems.push(`${file}:${site.line} — not a simple self-closing element: ${self.slice(0, 60)}`)
      continue
    }

    lines[i] = `${indent}<EditableVisual media={readMediaSlot(${v}, '${site.slot}')}>\n${indent}  ${self}\n${indent}</EditableVisual>`
    wrapped += 1
  }

  src = lines.join('\n')

  // Point the binding at the merged defaults so the slot keys survive mergeKnown.
  for (const site of sites) {
    const id = `${site.route}/${site.section}`.replace(/[^A-Za-z0-9]/g, '_').toUpperCase()
    src = src.replace(
      new RegExp(`(useGcallsContent\\(\\s*[^,]+,\\s*'${site.section}'\\s*,\\s*)([A-Z_0-9]+)(\\s*\\))`),
      (all, a, konst, b) => (konst.endsWith('_CONTENT') ? all : `${a}${id}_CONTENT${b}`),
    )
  }

  fs.writeFileSync(file, src)
  console.log(`wrapped ${sites.length} site(s) in ${file}`)
}

console.log(`\nsites wrapped: ${wrapped}`)
if (problems.length) {
  console.log(`\nNOT wrapped (${problems.length}):`)
  for (const p of problems) console.log(`  • ${p}`)
}
