#!/usr/bin/env node
/**
 * Negative controls for the mounted-visual inventory.
 *
 * The inventory's headline numbers are only worth reading if the scanner can
 * be shown to NOTICE things. Each control plants a specific construct in real
 * source, re-runs the inventory, and requires a specific, predicted movement.
 *
 *   INERT  the metric did not move — the scanner is blind to that construct,
 *          so every number it reports about that construct is unearned.
 *   FAIL   the metric moved by the wrong amount (double count, wrong bucket).
 *   OK     the metric moved exactly as predicted.
 *
 * An INERT control exits non-zero. A control that asserts correct behaviour
 * without mutating anything cannot fail and is not a control.
 *
 * Source is restored from an in-memory snapshot in a finally block, and the
 * run refuses to start on a dirty tree so a crash can never be mistaken for
 * an edit the author made.
 */
import fs from 'node:fs'
import { execFileSync, spawnSync } from 'node:child_process'

const GHOST_FILE = 'src/components/__control__/GhostControlMockup.tsx'
const GHOST_SRC = `export function GhostControlMockup() {
  return <div className="h-40 w-full rounded-xl bg-slate-100" aria-hidden="true" />
}
`
const INVENTORY = 'scripts/visual-inventory.mjs'
const ARTIFACT = 'scripts/visual-inventory.json'
/*
 * The reconciliation artifact is written by the same run, so a control's
 * mutated pass overwrites it too. Restoring only the inventory left a ghost
 * component sitting in the published MISSING_MEDIA_SLOT_IDS list.
 */
const RECONCILE = 'scripts/visual-inventory-reconciliation.json'

const read = (p) => fs.readFileSync(p, 'utf8')
const dirty = execFileSync('git', ['status', '--porcelain', '--', 'src', 'scripts']).toString()
  .split('\n').filter((l) => l.trim() && !/visual-(granular-)?inventory/.test(l))
if (dirty.length) {
  console.error('REFUSING: working tree has unstaged changes under src/ — restore would be ambiguous:')
  console.error(dirty.join('\n'))
  process.exit(2)
}

function run() {
  /*
   * The inventory exits 1 when a reconciliation equation fails. Under a
   * control's mutation that is a RESULT, not a crash, so the runner reads the
   * artifact and lets the control judge it. Anything else really is a crash.
   */
  const r = spawnSync('node', [INVENTORY, '--json'], { encoding: 'utf8' })
  if (r.status !== 0 && r.status !== 1) throw new Error(r.stderr?.split('\n')[0] || `inventory exited ${r.status}`)
  return JSON.parse(read(ARTIFACT))
}

/** Insert `text` immediately after the first line matching `anchor`. */
function insertAfter(file, anchor, text) {
  const lines = read(file).split('\n')
  const i = lines.findIndex((l) => l.includes(anchor))
  if (i < 0) throw new Error(`anchor not found in ${file}: ${anchor}`)
  lines.splice(i + 1, 0, text)
  fs.writeFileSync(file, lines.join('\n'))
}

function importGhost(file) {
  const src = read(file)
  fs.writeFileSync(file, `import { GhostControlMockup } from '@/components/__control__/GhostControlMockup'\n${src}`)
}

const ids = (inv, route) => new Set(
  [...inv.rows, ...inv.withoutOwner, ...inv.blocked]
    .filter((r) => r.routeKey === route)
    .flatMap((r) => [r.mountedSlotId, ...r.mountedLayerSlotIds].filter(Boolean)),
)

/* --------------------------------------------------------------- controls */

const CONTROLS = [
  {
    name: '1-wrapper-and-fallback-not-double-counted',
    mutate() {
      importGhost('src/pages/HomePage.tsx')
      insertAfter('src/pages/HomePage.tsx', '<Hero />',
        '      <ProductVisual><GhostControlMockup /></ProductVisual>')
    },
    check(base, now) {
      const d = now.summary.MOUNTED_VISUAL_SITES - base.summary.MOUNTED_VISUAL_SITES
      if (d === 0) return { verdict: 'INERT', note: 'a mounted wrapper+fallback pair changed nothing' }
      if (d !== 1) return { verdict: 'FAIL', note: `wrapper+fallback counted as ${d} sites, expected 1` }
      return { verdict: 'OK', note: 'one site, not two' }
    },
  },
  {
    name: '2-unmounted-component-excluded',
    /*
     * Two halves, because either alone is unfalsifiable: declaring a visual and
     * never rendering it must move nothing, AND rendering the same component
     * must move the count. Only the pair proves exclusion rather than blindness.
     */
    mutate() {},
    check(base) {
      const declaredOnly = run()  // ghost file exists, nothing mounts it
      const a = declaredOnly.summary.MOUNTED_VISUAL_SITES - base.summary.MOUNTED_VISUAL_SITES
      importGhost('src/pages/HomePage.tsx')
      insertAfter('src/pages/HomePage.tsx', '<Hero />', '      <GhostControlMockup />')
      const mounted = run()
      const b = mounted.summary.MOUNTED_VISUAL_SITES - base.summary.MOUNTED_VISUAL_SITES
      if (b === 0) return { verdict: 'INERT', note: 'mounting a declared visual changed nothing' }
      if (a !== 0) return { verdict: 'FAIL', note: `unmounted declaration counted ${a} site(s)` }
      if (b !== 1) return { verdict: 'FAIL', note: `mounting counted ${b} sites, expected 1` }
      return { verdict: 'OK', note: 'declared-only 0, mounted +1' }
    },
  },
  {
    name: '3-home-page-level-composite-detected',
    mutate() {
      const f = 'src/components/home/HeroSection.tsx'
      fs.writeFileSync(f, read(f).replace('              <FloatingAnalytics />\n', ''))
    },
    check(base, now) {
      const layers = (inv) => inv.rows.find((r) => r.routeKey === 'home' && r.sectionKey === 'hero')
        ?.proposedLayerSlotIds.length ?? 0
      const b = layers(base), n = layers(now)
      if (b === n) return { verdict: 'INERT', note: `home hero stayed at ${n} layers after removing one` }
      if (n !== b - 1) return { verdict: 'FAIL', note: `layers went ${b} -> ${n}, expected ${b - 1}` }
      return { verdict: 'OK', note: `home hero composite ${b} -> ${n}` }
    },
  },
  {
    name: '4-shared-component-across-routes-mapped-per-route',
    mutate() {
      importGhost('src/pages/IndustryPage.tsx')
      insertAfter('src/pages/IndustryPage.tsx', '<ProductVisual maxWidth="520px"', '          <GhostControlMockup />')
    },
    check(base, now) {
      if (now.summary.MOUNTED_VISUAL_SITES === base.summary.MOUNTED_VISUAL_SITES) {
        return { verdict: 'INERT', note: 'mounting a shared component on 6 routes changed nothing' }
      }
      if (now.summary.DUPLICATE_SLOT_IDS !== 0) {
        return { verdict: 'FAIL', note: `shared component produced ${now.summary.DUPLICATE_SLOT_IDS} duplicate slot ids` }
      }
      const edu = ids(now, 'education'), fin = ids(now, 'finance')
      const leak = [...edu].filter((x) => fin.has(x) && /ghost/i.test(x))
      if (leak.length) return { verdict: 'FAIL', note: `route A id reachable from route B: ${leak.join(', ')}` }
      if (![...edu].some((x) => /ghost/i.test(x))) {
        return { verdict: 'FAIL', note: 'shared component did not appear on education at all' }
      }
      return { verdict: 'OK', note: 'per-route ids, no duplicates, no cross-route reachability' }
    },
  },
  {
    name: '5-blog-dynamic-image-stays-category-C',
    mutate() {
      insertAfter('src/components/blog/WpBlogArchive.tsx', '<PostVisual post={post}',
        '      <PostVisual post={post} sizes="100vw" />')
    },
    check(base, now) {
      const d = now.summary.DYNAMIC_WORDPRESS_VISUALS - base.summary.DYNAMIC_WORDPRESS_VISUALS
      if (d === 0) return { verdict: 'INERT', note: 'a second PostVisual changed nothing' }
      const a = now.summary.AUTHORED_SINGLE_VISUALS - base.summary.AUTHORED_SINGLE_VISUALS
      if (a !== 0) return { verdict: 'FAIL', note: `a WordPress image leaked into authored slots (+${a})` }
      return { verdict: 'OK', note: `dynamic +${d}, authored +0` }
    },
  },
  {
    name: '6-review-only-authored-visual-is-editability-work',
    mutate() {
      importGhost('src/pages/PricingPage.tsx')
      insertAfter('src/pages/PricingPage.tsx', 'return (', '    <><GhostControlMockup />')
      const f = 'src/pages/PricingPage.tsx'
      fs.writeFileSync(f, read(f).replace(/\n  \)\n}\s*$/, '\n    </>\n  )\n}\n'))
    },
    check(base, now) {
      const d = now.summary.BLOCKED_BY_ROUTE_EDITABILITY - base.summary.BLOCKED_BY_ROUTE_EDITABILITY
      if (d === 0) return { verdict: 'INERT', note: 'a visual on a review-only route was not reported as blocked' }
      if (d !== 1) return { verdict: 'FAIL', note: `blocked moved by ${d}, expected 1` }
      return { verdict: 'OK', note: 'review-only visual reported as media-editability work' }
    },
  },
  {
    name: '7-system-decorative-asset-excluded-and-counted',
    mutate() {
      insertAfter('src/pages/HomePage.tsx', '<Hero />', '      <GcallsLogo />')
    },
    check(base, now) {
      const mounted = now.summary.MOUNTED_VISUAL_SITES - base.summary.MOUNTED_VISUAL_SITES
      const ex = now.summary.EXCLUDED_SYSTEM_ASSETS - base.summary.EXCLUDED_SYSTEM_ASSETS
      if (ex === 0) return { verdict: 'INERT', note: 'a planted brand asset was not counted as excluded' }
      if (mounted !== 0) return { verdict: 'FAIL', note: `brand asset became ${mounted} authored site(s)` }
      return { verdict: 'OK', note: `excluded +${ex}, mounted +0` }
    },
  },
  {
    name: '8-ownerless-mounted-layer-appears-in-VISUALS_WITHOUT_OWNER',
    /*
     * Mounted on gcallsPlus/overview — an EDITABLE route section that declares
     * no image slot. The first draft planted it in the home hero, which already
     * owns `heroImage`, so the visual had an owner and the control was INERT:
     * it was testing the wrong premise, not a blind scanner.
     */
    mutate() {
      importGhost('src/components/gcalls-plus/GcallsPlusOverview.tsx')
      insertAfter('src/components/gcalls-plus/GcallsPlusOverview.tsx', 'return (', '    <><GhostControlMockup />')
      const f = 'src/components/gcalls-plus/GcallsPlusOverview.tsx'
      fs.writeFileSync(f, read(f).replace(/\n  \)\n}\s*$/, '\n    </>\n  )\n}\n'))
    },
    check(base, now) {
      /*
       * The COUNT is the wrong assertion here: the ghost joins the section's
       * existing ownerless visual into one composite row, so a correct
       * inventory reports the same number of ownerless ENTRIES. What must move
       * is the backlog's content — the ghost has to be named in it.
       */
      const named = (inv) => inv.withoutOwner.some((r) => /Ghost/.test(r.componentName))
      if (named(base)) return { verdict: 'FAIL', note: 'ghost present before mutation — restore leaked' }
      if (now.summary.MOUNTED_VISUAL_SITES === base.summary.MOUNTED_VISUAL_SITES) {
        return { verdict: 'INERT', note: 'mounting the ownerless visual changed nothing' }
      }
      if (!named(now)) return { verdict: 'FAIL', note: 'a mounted visual with no media slot is absent from VISUALS_WITHOUT_OWNER' }
      return { verdict: 'OK', note: 'ownerless visual named in the implementation backlog' }
    },
  },
]

/* ------------------------------------------------------------------- run */

const TOUCHED = [
  'src/pages/HomePage.tsx', 'src/pages/IndustryPage.tsx', 'src/pages/PricingPage.tsx',
  'src/components/home/HeroSection.tsx', 'src/components/blog/WpBlogArchive.tsx',
  'src/components/gcalls-plus/GcallsPlusOverview.tsx',
]
const snapshot = new Map(TOUCHED.map((f) => [f, read(f)]))
const artifactBefore = read(ARTIFACT)
const reconcileBefore = read(RECONCILE)

const restore = () => {
  for (const [f, src] of snapshot) fs.writeFileSync(f, src)
  fs.rmSync('src/components/__control__', { recursive: true, force: true })
}

const results = []
let base
try {
  base = run()
  for (const c of CONTROLS) {
    fs.mkdirSync('src/components/__control__', { recursive: true })
    fs.writeFileSync(GHOST_FILE, GHOST_SRC)
    let r
    try {
      c.mutate()
      const mutated = JSON.stringify(TOUCHED.map((f) => read(f))) !== JSON.stringify(TOUCHED.map((f) => snapshot.get(f)))
      const now = run()
      r = c.check(base, now)
      // A control whose mutation never reached disk proves nothing either.
      if (!mutated && c.name !== '2-unmounted-component-excluded') {
        r = { verdict: 'INERT', note: 'mutation did not reach disk' }
      }
    } catch (e) {
      r = { verdict: 'FAIL', note: `control threw: ${e.message.split('\n')[0]}` }
    } finally {
      restore()
    }
    results.push({ name: c.name, ...r })
  }
} finally {
  restore()
  fs.writeFileSync(ARTIFACT, artifactBefore)
  fs.writeFileSync(RECONCILE, reconcileBefore)
}

console.log('visual-inventory negative controls\n')
for (const r of results) console.log(`  ${r.verdict.padEnd(5)} ${r.name.padEnd(56)} ${r.note}`)

const ok = results.filter((r) => r.verdict === 'OK').length
const inert = results.filter((r) => r.verdict === 'INERT').length
console.log(`\n  NEGATIVE_CONTROLS  ${ok}/${CONTROLS.length}`)
console.log(`  INERT_CONTROLS     ${inert}`)
fs.writeFileSync('scripts/visual-inventory-controls.json', JSON.stringify({ results, ok, inert }, null, 2))
process.exit(ok === CONTROLS.length && inert === 0 ? 0 : 1)
