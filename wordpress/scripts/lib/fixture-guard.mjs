/**
 * An audit must know what it is testing before it tests anything.
 *
 * Three audits defaulted to http://127.0.0.1:9600. That port turned out to be
 * a long-lived WordPress from another project holding Content Studio 0.2.8 and
 * React Shell 0.3.10. They passed against it repeatedly, and those passes were
 * reported as evidence for releases whose code the install had never seen. The
 * audits were not wrong about what they measured; they were wrong about where.
 *
 * So there is no default base any more. A caller passes one, and this module
 * asks the site to identify itself — marker, source commit, plugin versions —
 * and refuses, before any request that could write, if the answer is not the
 * tree under test. Refusing is an INCONCLUSIVE exit (2), distinct from a
 * failing audit (1), because "I could not tell" and "I found a defect" should
 * never look alike in CI.
 */

export const INCONCLUSIVE = 2

/** Reads --base from argv, or GCALLS_FIXTURE_BASE. No fallback by design. */
export function baseFromArgs(argv = process.argv.slice(2)) {
  const eq = argv.find((a) => a.startsWith('--base='))
  if (eq) return eq.slice('--base='.length).replace(/\/$/, '')
  const i = argv.indexOf('--base')
  if (i >= 0 && argv[i + 1]) return argv[i + 1].replace(/\/$/, '')
  if (process.env.GCALLS_FIXTURE_BASE) return process.env.GCALLS_FIXTURE_BASE.replace(/\/$/, '')
  return null
}

/** The descriptor written by wordpress/fixture/boot.sh, if the caller used it. */
export function markerFromRunDir(port) {
  return process.env.GCALLS_FIXTURE_MARKER ?? null
}

/**
 * Verifies the site at `base` is the tree under test.
 *
 * `expect` may name a commit, a marker, and required plugin versions. Anything
 * omitted is not checked — but the base itself is always checked against the
 * known-foreign install, because that is the mistake this exists to prevent.
 */
export async function assertFixture(base, expect = {}) {
  const problems = []

  if (!base) {
    problems.push('no --base given (and there is deliberately no default)')
    return report(null, null, problems)
  }
  if (/:9600(\/|$)/.test(base)) {
    problems.push('refusing :9600 — that install belongs to GCALLS-WP-LOCAL, not to this tree')
    return report(base, null, problems)
  }

  let identity = null
  try {
    const res = await fetch(`${base}/?gcalls_fixture_identity=1`, { redirect: 'follow' })
    if (!res.ok) problems.push(`identity endpoint returned HTTP ${res.status}`)
    else identity = await res.json()
  } catch (e) {
    problems.push(`identity endpoint unreachable: ${e.message.slice(0, 70)}`)
  }

  if (identity) {
    const v = identity.versions ?? {}
    if (expect.marker && identity.marker !== expect.marker) {
      problems.push(`marker mismatch: fixture says ${identity.marker}, expected ${expect.marker}`)
    }
    if (expect.commit && identity.sourceCommit !== expect.commit) {
      problems.push(`commit mismatch: fixture built at ${identity.sourceCommit}, expected ${expect.commit}`)
    }
    for (const [key, want] of Object.entries(expect.versions ?? {})) {
      if (v[key] !== want) problems.push(`${key} is ${v[key] ?? 'absent'}, expected ${want}`)
    }
    if (!identity.marker) problems.push('fixture has no identity marker — it was not booted by wordpress/fixture/boot.sh')
  }

  return report(base, identity, problems)
}

function report(base, identity, problems) {
  const v = identity?.versions ?? {}
  console.log(`fixture: ${base ?? '(none)'}`)
  if (identity) {
    console.log(`  commit ${identity.sourceCommit} (${identity.sourceBranch})  marker ${identity.marker}`)
    console.log(`  content-studio ${v.contentStudio}  react-shell ${v.reactShell}  theme ${v.theme}  core ${v.core}`)
    console.log(`  wordpress ${v.wordpress}  php ${v.php}`)
  }
  if (problems.length) {
    console.log(`\nINCONCLUSIVE — not running against this fixture:`)
    for (const p of problems) console.log(`  • ${p}`)
  }
  return { ok: problems.length === 0, base, identity, problems }
}

/** Convenience: verify or exit(2) without writing anything. */
export async function requireFixture(expect = {}) {
  const base = baseFromArgs()
  const r = await assertFixture(base, { marker: markerFromRunDir(), ...expect })
  if (!r.ok) process.exit(INCONCLUSIVE)
  return r
}
