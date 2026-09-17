#!/usr/bin/env node
/**
 * Refuses to let a self-matching process waiter into the repository.
 *
 * On 2026-09-17 three shells hung forever on:
 *
 *   until ! pgrep -f "route-sweep|race-probe" > /dev/null; do sleep 10; done
 *
 * The audits had already finished. Each waiter's own command line contained the
 * pattern it was searching for, so every waiter matched all three waiters —
 * itself included — and the loop could never end.
 *
 * The `[r]oute-sweep` trick does not fix this, which is the part worth encoding
 * in a guard rather than in a comment nobody re-reads. That trick stops a
 * pattern matching the *grep* that carries it; it does nothing for a waiter
 * whose script text contains the plain word. Both forms were measured matching
 * all three PIDs on the day.
 *
 * So the rule is: do not wait on a process by NAME. Save the PID and `wait` on
 * it — see scripts/run-and-wait.sh. A name-based wait is flagged here whether
 * or not it uses brackets.
 *
 * Usage: node scripts/waiter-safety-audit.mjs
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'

const ROOTS = ['scripts', 'wordpress/scripts', '.github']
const EXTS = new Set(['.sh', '.bash', '.zsh', '.mjs', '.js', '.yml', '.yaml'])
const SELF = path.resolve('scripts/waiter-safety-audit.mjs')
const HELPER = path.resolve('scripts/run-and-wait.sh')

function walk(dir, out = []) {
  let entries
  try { entries = readdirSync(dir) } catch { return out }
  for (const e of entries) {
    const p = path.join(dir, e)
    let st
    try { st = statSync(p) } catch { continue }
    if (st.isDirectory()) walk(p, out)
    else if (EXTS.has(path.extname(p))) out.push(p)
  }
  return out
}

/*
 * A polling loop that decides when to stop by looking for a process by name.
 * `pgrep`, `pidof`, and `ps | grep` are all the same mistake wearing different
 * hats, and the bracket form is deliberately NOT excused.
 */
const NAME_WAIT = /(until|while)\b[^\n]{0,200}?\b(pgrep|pidof|ps\s+-[a-z]*\s*\|\s*grep)\b/i

const findings = []
for (const root of ROOTS) {
  for (const file of walk(root)) {
    const abs = path.resolve(file)
    if (abs === SELF || abs === HELPER) continue
    const src = readFileSync(file, 'utf8')
    src.split('\n').forEach((line, i) => {
      if (NAME_WAIT.test(line)) {
        findings.push({
          file, line: i + 1,
          text: line.trim().slice(0, 120),
          why: 'waits on a process by name; a waiter whose own command line contains the pattern matches itself and never exits. Save the PID and `wait "$pid"` (scripts/run-and-wait.sh).',
        })
      }
    })
  }
}

/*
 * Self-test: the guard has to actually fire. A detector that silently matches
 * nothing looks exactly like a clean repository, which is the failure mode this
 * whole incident was made of.
 */
const MUST_MATCH = [
  'until ! pgrep -f "route-sweep" > /dev/null; do sleep 15; done',
  'until ! pgrep -f "[r]oute-sweep|[r]ace-probe"; do sleep 10; done',
  'while pgrep -f race-probe >/dev/null; do sleep 5; done',
]
const MUST_NOT_MATCH = [
  'wait "$pid"',
  'npm run test:blog',
  'pgrep -f something   # one-shot check, not a loop',
]
const selfFailures = []
for (const s of MUST_MATCH) if (!NAME_WAIT.test(s)) selfFailures.push(`should have flagged: ${s}`)
for (const s of MUST_NOT_MATCH) if (NAME_WAIT.test(s)) selfFailures.push(`should NOT have flagged: ${s}`)

if (selfFailures.length) {
  console.error('waiter-safety-audit: the detector itself is broken:')
  selfFailures.forEach((f) => console.error(`  ✗ ${f}`))
  process.exit(2)
}

console.log(`waiter-safety-audit: ${MUST_MATCH.length + MUST_NOT_MATCH.length}/${MUST_MATCH.length + MUST_NOT_MATCH.length} detector self-tests passed`)
if (findings.length) {
  console.error(`\nFAIL — ${findings.length} name-based process waiter(s):`)
  for (const f of findings) {
    console.error(`  ✗ ${f.file}:${f.line}\n      ${f.text}\n      ${f.why}`)
  }
  process.exit(1)
}
console.log('PASS — no script waits on a process by name.')
