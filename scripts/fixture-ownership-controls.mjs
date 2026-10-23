#!/usr/bin/env node
/**
 * Negative controls for fixture port/PID ownership.
 *
 * The defect these pin: `test:media-groups` booted on the demo's port, wrote
 * its PID into the demo's pidfile, and `teardown.sh` (port defaulting to 9777)
 * killed the demo; on any other port it stopped nothing and left an orphan.
 *
 * Every control states a PRECONDITION that must actually hold — a busy port
 * that is really busy, a foreign PID that is really alive — and a control whose
 * precondition did not hold is INERT and fails the run. One control also runs
 * the pre-fix teardown against a decoy to prove the check would have caught
 * the original defect.
 *
 * Never signals the demo. The only processes this starts and stops are its own
 * decoys and fixtures on ports from the suite range.
 *
 * Usage: node scripts/fixture-ownership-controls.mjs [--demo-port=9777]
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { portBusy, allocatePort } from './lib/owned-fixture.mjs'
import { auditProvenance } from './lib/audit-provenance.mjs'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const RUN = path.join(ROOT, 'wordpress/fixture/.run')
const BOOT = path.join(ROOT, 'wordpress/fixture/boot.sh')
const TEARDOWN = path.join(ROOT, 'wordpress/fixture/teardown.sh')
const DEMO = Number((process.argv.find((a) => a.startsWith('--demo-port=')) ?? '--demo-port=9777').split('=')[1])

const controls = []
const control = (name, precondition, pass, detail = '') => controls.push({ name, precondition: !!precondition, pass: !!pass, detail: String(detail) })
const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
const listener = (port) => { try { return Number(execFileSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { encoding: 'utf8' }).trim().split('\n')[0]) } catch { return null } }
const identity = (port) => { try { return JSON.parse(execFileSync('curl', ['-fsS', '--max-time', '15', `http://127.0.0.1:${port}/?gcalls_fixture_identity=1`], { encoding: 'utf8' })) } catch { return null } }
const run = (cmd, args) => spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', timeout: 600_000 })
// Reparented to init, so a killed decoy is reaped rather than lingering as our
// zombie — a zombie still answers kill(pid, 0) and would read as "survived".
const decoy = () => Number(execFileSync('bash', ['-c', 'nohup sleep 600 >/dev/null 2>&1 & echo $!'], { encoding: 'utf8' }).trim())
const orphanScan = () => {
  const out = []
  for (let p = 9800; p <= 9899; p++) { const l = listener(p); if (l) out.push(`${p}:${l}`) }
  return out
}

const demoPid0 = listener(DEMO)
const demoId0 = identity(DEMO)
const orphansBefore = orphanScan()
console.log(`demo :${DEMO} pid ${demoPid0 ?? 'none'} marker ${demoId0?.marker ?? 'none'} · suite-range listeners before: ${orphansBefore.join(',') || 'none'}`)

/* 1 — a busy demo port is refused, and the demo is untouched. */
{
  const pre = demoPid0 !== null && portBusy(DEMO)
  const pidfile = path.join(RUN, `fixture-${DEMO}.pid`)
  const pidfileBefore = fs.existsSync(pidfile) ? fs.readFileSync(pidfile, 'utf8') : null
  const r = run('bash', [BOOT, String(DEMO)])
  const helper = run('node', ['-e', `import('${path.join(ROOT, 'scripts/lib/owned-fixture.mjs')}').then(m=>{try{m.bootOwnedFixture({port:${DEMO}});process.exit(0)}catch(e){console.error(e.message);process.exit(3)}})`])
  const pidfileAfter = fs.existsSync(pidfile) ? fs.readFileSync(pidfile, 'utf8') : null
  const idAfter = identity(DEMO)
  control('boot.sh refuses the busy demo port', pre, r.status === 3, `exit ${r.status}: ${r.stderr.trim().slice(0, 90)}`)
  control('the suite helper refuses the busy demo port', pre, helper.status === 3, `exit ${helper.status}: ${helper.stderr.trim().slice(0, 90)}`)
  control('the demo keeps its PID, pidfile and marker', pre,
    listener(DEMO) === demoPid0 && alive(demoPid0) && pidfileAfter === pidfileBefore && idAfter?.marker === demoId0?.marker,
    `pid ${listener(DEMO)} marker ${idAfter?.marker}`)
}

/* 2 — teardown with the wrong owner PID refuses and kills nothing. */
{
  const pre = demoPid0 !== null && fs.existsSync(path.join(RUN, `fixture-${DEMO}.pid`))
  const r = run('bash', [TEARDOWN, String(DEMO), '1'])
  control('teardown refuses a PID it does not own', pre, r.status === 4 && alive(demoPid0) && listener(DEMO) === demoPid0, `exit ${r.status}`)
}

/* 3 — teardown refuses a pidfile that names a non-fixture process. */
{
  const port = 9899
  const pid = decoy()
  const pidfile = path.join(RUN, `fixture-${port}.pid`)
  fs.writeFileSync(pidfile, `${pid}\n`)
  const pre = alive(pid)
  const r = run('bash', [TEARDOWN, String(port)])
  control('teardown refuses a pidfile naming a foreign process', pre, r.status === 5 && alive(pid), `exit ${r.status}: ${r.stderr.trim().slice(0, 90)}`)
  fs.rmSync(pidfile, { force: true })
  process.kill(pid, 'SIGTERM')
}

/* 4 — the port is required. */
{
  const r = run('bash', [TEARDOWN])
  control('teardown without a port is a usage error, not a 9777 default', true, r.status === 2, `exit ${r.status}`)
}

/* 5 — mutation: the PRE-FIX teardown, run in a sandbox, kills a decoy that holds the demo's pidfile slot. */
{
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'gcalls-own-'))
  fs.mkdirSync(path.join(sandbox, 'wordpress/fixture/.run'), { recursive: true })
  fs.mkdirSync(path.join(sandbox, 'wordpress/fixture/mu'), { recursive: true })
  const legacy = execFileSync('git', ['show', 'b858472:wordpress/fixture/teardown.sh'], { cwd: ROOT, encoding: 'utf8' })
  fs.writeFileSync(path.join(sandbox, 'wordpress/fixture/teardown.sh'), legacy)
  const pid = decoy()
  fs.writeFileSync(path.join(sandbox, 'wordpress/fixture/.run/fixture-9777.pid'), `${pid}\n`)
  const pre = alive(pid)
  spawnSync('bash', [path.join(sandbox, 'wordpress/fixture/teardown.sh')], { encoding: 'utf8' })
  const legacyKilled = !alive(pid)
  // The same decoy, the fixed script: refused.
  const pid2 = decoy()
  fs.writeFileSync(path.join(sandbox, 'wordpress/fixture/.run/fixture-9777.pid'), `${pid2}\n`)
  fs.copyFileSync(TEARDOWN, path.join(sandbox, 'wordpress/fixture/teardown.sh'))
  const fixed = spawnSync('bash', [path.join(sandbox, 'wordpress/fixture/teardown.sh'), '9777'], { encoding: 'utf8' })
  control('mutation: the pre-fix teardown kills whatever the 9777 pidfile names (the original defect)', pre, legacyKilled, legacyKilled ? 'decoy killed' : 'decoy survived')
  control('mutation: the fixed teardown refuses the same decoy', alive(pid2), fixed.status === 5 && alive(pid2), `exit ${fixed.status}`)
  if (alive(pid2)) process.kill(pid2, 'SIGTERM')
  fs.rmSync(sandbox, { recursive: true, force: true })
}

/* 6 — an owned fixture is torn down on normal exit, on a thrown error and on SIGINT. */
for (const mode of ['exit', 'throw', 'sigint']) {
  const script = `
    import('${path.join(ROOT, 'scripts/lib/owned-fixture.mjs')}').then((m) => {
      const d = m.bootOwnedFixture()
      console.log(JSON.stringify({ port: d.port, pid: d.pid }))
      if ('${mode}' === 'throw') setTimeout(() => { throw new Error('planted') }, 5000)
      else if ('${mode}' === 'sigint') setInterval(() => {}, 1000)
    })`
  const child = spawn('node', ['-e', script], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] })
  let out = ''
  child.stdout.on('data', (b) => { out += b })
  const descriptor = await new Promise((resolve) => {
    const t = setInterval(() => { const line = out.split('\n').find((l) => l.startsWith('{"port"')); if (line) { clearInterval(t); resolve(JSON.parse(line)) } }, 250)
    child.on('exit', () => { clearInterval(t); const line = out.split('\n').find((l) => l.startsWith('{"port"')); resolve(line ? JSON.parse(line) : null) })
  })
  // boot.sh returns a descriptor only after the fixture answered with ITS
  // marker, so a descriptor is proof a real fixture existed on that port.
  const pre = !!descriptor && Number.isInteger(descriptor.pid)
  const wasListening = !!descriptor && listener(descriptor.port) === descriptor.pid
  if (mode === 'sigint') { await new Promise((f) => setTimeout(f, 500)); child.kill('SIGINT') }
  await new Promise((f) => (child.exitCode !== null ? f() : child.on('exit', f)))
  await new Promise((f) => setTimeout(f, 1500))
  const gone = !!descriptor && listener(descriptor.port) === null && !alive(descriptor.pid) && !fs.existsSync(path.join(RUN, `fixture-${descriptor.port}.pid`))
  control(`owned fixture torn down on ${mode}`, pre && (mode === 'exit' || wasListening), gone, descriptor ? `:${descriptor.port} pid ${descriptor.pid}` : 'boot failed')
}

/* 7 — the allocator never hands out the demo port or a busy one. */
{
  const p = allocatePort()
  control('allocator never picks the demo port or a busy port', true, p !== DEMO && p !== 9600 && !portBusy(p), `picked ${p}`)
}

const orphansAfter = orphanScan()
control('no orphan fixture in the suite range afterwards', true, orphansAfter.length === 0 || orphansAfter.join() === orphansBefore.join(), orphansAfter.join(',') || 'none')
control('the demo is still the same process, same marker, at the end', demoPid0 !== null, listener(DEMO) === demoPid0 && identity(DEMO)?.marker === demoId0?.marker, `pid ${listener(DEMO)}`)

const inert = controls.filter((c) => !c.precondition)
const failed = controls.filter((c) => !c.pass)
for (const c of controls) console.log(`${c.pass && c.precondition ? 'PASS' : c.precondition ? 'FAIL' : 'INERT'}  ${c.name}${c.detail ? ` — ${c.detail}` : ''}`)
/*
 * The fixture these controls protect is the demo; its identity is the one a
 * reader needs to know was measured. The controls' own fixtures are recorded
 * per control in `detail`.
 */
const provenance = auditProvenance(demoPid0 !== null ? `http://127.0.0.1:${DEMO}` : null, { root: ROOT, port: DEMO })
const summary = { suite: 'fixture ownership controls', provenance, total: controls.length, passed: controls.length - failed.length, inert: inert.length, demo: { port: DEMO, pid: demoPid0, marker: demoId0?.marker ?? null }, orphansBefore, orphansAfter, controls }
fs.writeFileSync(path.join(ROOT, 'scripts/fixture-ownership-controls-results.json'), JSON.stringify(summary, null, 2) + '\n')
console.log(`${summary.passed}/${summary.total} · INERT ${summary.inert} · orphans before [${orphansBefore.join(',') || 'none'}] after [${orphansAfter.join(',') || 'none'}]`)
process.exit(failed.length === 0 && inert.length === 0 ? 0 : 1)
