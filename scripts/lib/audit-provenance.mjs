/**
 * The stamp every audit artifact carries.
 *
 * An audit that cannot say WHICH tree and WHICH install it measured is a number
 * without a subject. Three audits in this project reported results for a
 * pre-existing install on another port for a long time, passing against the
 * wrong plugin versions the whole way; the fix is not vigilance, it is that a
 * result file says what it measured and a reader can check.
 *
 * `fixtureCommit` comes from the running fixture's own identity endpoint, not
 * from git — that is the point. If it disagrees with `sourceCommit`, the audit
 * measured a build that is not this working tree, and `matchesSource` says so
 * in the file rather than leaving a reader to compare two hashes by eye.
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

/** Audit result files: `scripts/<suite>-results.json`. */
const ARTIFACT = /^scripts\/[^/]+-results\.json$/

const HEADERS = {
  contentStudio: 'wordpress/wp-content/plugins/gcalls-content-studio/gcalls-content-studio.php',
  reactShell: 'wordpress/wp-content/plugins/gcalls-react-shell/gcalls-react-shell.php',
  theme: 'wordpress/wp-content/themes/gcalls-theme/style.css',
  core: 'wordpress/wp-content/plugins/gcalls-core/gcalls-core.php',
}

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..')

/** CS / Shell / Theme / Core versions as the tree's own headers declare them. */
export function sourceVersions(repo = REPO) {
  const out = {}
  for (const [key, file] of Object.entries(HEADERS)) {
    try {
      out[key] = fs.readFileSync(path.join(repo, file), 'utf8').match(/^[ \t/*#@]*Version:\s*([0-9][0-9A-Za-z.\-]*)/m)?.[1] ?? null
    } catch {
      out[key] = null
    }
  }
  return out
}

export function auditProvenance(base, { root, port = null, identity: known = null } = {}) {
  // The pidfile is the one for the port actually measured, never a fixed 9777.
  if (port === null && base) port = new URL(base).port || null
  const repo = root ?? process.cwd()
  const git = (...args) => {
    try {
      return execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()
    } catch {
      return null
    }
  }

  /*
   * A suite that has already read the fixture's identity passes it in. On the
   * Playground fixture an extra request is not free: php-wasm's heap fails at
   * a request count, and one more identity read moved the media matrix's
   * crash forward into its own run.
   */
  let identity = known
  if (!identity && base) {
    try {
      identity = JSON.parse(execFileSync('curl', ['-fsS', '--max-time', '20', `${base}/?gcalls_fixture_identity=1`], { encoding: 'utf8' }))
    } catch {
      identity = null
    }
  }

  const pidFile = port ? path.join(repo, `wordpress/fixture/.run/fixture-${port}.pid`) : null
  const sourceCommit = git('rev-parse', 'HEAD')
  /*
   * Result artifacts are what the audits write, not what they measure. Counting
   * them made every suite after the first in a run report a dirty tree, so a
   * real uncommitted source change was indistinguishable from a sibling
   * suite's output. Everything else still counts, untracked files included.
   */
  let porcelain = ''
  try {
    // Not git(): its trim() would eat the status column of the first line.
    porcelain = execFileSync('git', ['status', '--porcelain=v1', '-uall'], { cwd: repo, encoding: 'utf8' })
  } catch {
    porcelain = '?? <git status failed>'
  }
  const dirtyPaths = porcelain
    .split('\n')
    .filter(Boolean)
    .map((line) => line.slice(3))
    .filter((p) => !ARTIFACT.test(p))

  return {
    base: base ?? null,
    marker: identity?.marker ?? null,
    pid: pidFile && fs.existsSync(pidFile) ? Number(fs.readFileSync(pidFile, 'utf8').trim()) : null,
    sourceCommit,
    sourceBranch: git('rev-parse', '--abbrev-ref', 'HEAD'),
    // A dirty tree means the artifact describes something no commit contains.
    sourceDirty: dirtyPaths.length > 0,
    dirtyPaths,
    fixtureCommit: identity?.sourceCommit ?? null,
    /*
     * `null`, not `false`, when there is no fixture to compare against — a
     * disk-based audit did not measure a mismatched build, it measured no
     * build. Reporting that as a failed match would be an untrue red flag.
     */
    matchesSource: identity ? String(identity.sourceCommit).slice(0, 7) === String(sourceCommit).slice(0, 7) : null,
    versions: identity?.versions ?? null,
    // What the tree itself declares — the only versions a disk audit has.
    sourceVersions: sourceVersions(repo),
    measuredAt: new Date().toISOString(),
  }
}
