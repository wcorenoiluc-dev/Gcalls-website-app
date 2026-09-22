/**
 * A fixture a suite boots for itself, and is the only one allowed to stop.
 *
 * `test:media-groups` used to boot on :9777 by default — the demo fixture's
 * port — and then run `teardown.sh` with no port, which also defaulted to
 * 9777. With the demo up, the second boot wrote its PID over the demo's
 * pidfile and teardown killed the demo; run on another port, teardown stopped
 * nothing it had started and left that server running as an orphan.
 *
 * The rules here:
 *   - no default port: one is allocated from a range nobody else uses, or the
 *     caller names one explicitly — and a busy port is a refusal, never a kill;
 *   - the PID is the one THIS process's boot returned, and teardown is handed
 *     both port and PID, so it refuses if the pidfile names anyone else;
 *   - cleanup is registered before the boot returns and runs on exit, on
 *     SIGINT/SIGTERM/SIGHUP and on an uncaught error — pass, fail or interrupt.
 */
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..')
const BOOT = path.join(ROOT, 'wordpress/fixture/boot.sh')
const TEARDOWN = path.join(ROOT, 'wordpress/fixture/teardown.sh')

/** Ports the demo and the foreign install live on. Never allocated. */
const RESERVED = new Set([9600, 9777])
export const SUITE_PORT_RANGE = [9800, 9899]

export function portBusy(port) {
  try {
    return execFileSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { encoding: 'utf8' }).trim().length > 0
  } catch {
    return false // lsof exits 1 when nothing listens
  }
}

export function allocatePort() {
  for (let p = SUITE_PORT_RANGE[0]; p <= SUITE_PORT_RANGE[1]; p++) {
    if (!RESERVED.has(p) && !portBusy(p)) return p
  }
  throw new Error(`no free port in ${SUITE_PORT_RANGE.join('–')}`)
}

let owned = null

function teardownSync() {
  if (!owned) return
  const { port, pid } = owned
  owned = null
  try {
    execFileSync('bash', [TEARDOWN, String(port), String(pid)], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] })
  } catch {
    process.stderr.write(`owned-fixture: teardown of :${port} pid ${pid} reported a failure\n`)
  }
}

let hooked = false
function hookCleanup() {
  if (hooked) return
  hooked = true
  process.on('exit', teardownSync)
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(sig, () => {
      teardownSync()
      process.exit(130)
    })
  }
  process.on('uncaughtException', (error) => {
    teardownSync()
    console.error(error)
    process.exit(1)
  })
}

/**
 * Boots a fixture this process owns. `port` is optional; if given and busy,
 * this throws rather than touching whoever holds it.
 *
 * @returns {{ base: string, port: number, pid: number, marker: string, commit: string }}
 */
export function bootOwnedFixture({ port = null } = {}) {
  if (owned) throw new Error(`already own a fixture on :${owned.port}`)
  const chosen = port === null ? allocatePort() : Number(port)
  if (RESERVED.has(chosen) && port !== null && portBusy(chosen)) {
    throw new Error(`refusing :${chosen} — it is in use and is not this suite's (reserved for the demo / a foreign install)`)
  }
  if (portBusy(chosen)) throw new Error(`refusing :${chosen} — already in use; not started by this suite, so not stopped by it either`)
  hookCleanup()
  const out = execFileSync('bash', [BOOT, String(chosen)], { cwd: ROOT, encoding: 'utf8', timeout: 600_000 })
  const descriptor = JSON.parse(out.trim().split('\n').pop())
  owned = { port: chosen, pid: descriptor.pid }
  return { ...descriptor, port: chosen }
}

export function teardownOwnedFixture() {
  teardownSync()
}
