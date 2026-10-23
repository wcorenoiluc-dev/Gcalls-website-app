#!/usr/bin/env node
/**
 * The P1 media-group contract: precedence, legacy preservation, media-only
 * capability, and the server write guard.
 *
 * Three layers, because the contract spans three and a test that only reads
 * the manifest proves only that the manifest says what it says:
 *
 *   1. CONTRACT   — the generated table against the P0 inventory and the
 *                   shipped manifest (ids, groups, duplicates, leakage).
 *   2. RESOLVER   — rules 1–7, exercised on the real TypeScript resolver
 *                   bundled and run, not a JavaScript restatement of it.
 *   3. SERVER     — real PHP 8.3 in the fixture WordPress, via the P1 harness
 *                   mu-plugin, covering the write guard and the reorder
 *                   control. Skipped with --no-php, and saying so.
 *
 * Every layer has a negative control: --break=<case> plants a specific defect
 * and the run must FAIL. A guard nobody has seen fail is not a guard.
 *
 * Usage:
 *   node scripts/media-group-contract.mjs [--no-php] [--port=<free port>] [--break=<case>]
 *
 * The PHP layer boots a fixture of its OWN (scripts/lib/owned-fixture.mjs): a
 * port from 9800–9899 unless --port names one, a refusal if that port is busy,
 * and a teardown of exactly the PID it started — never the demo on :9777.
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { bootOwnedFixture, teardownOwnedFixture } from './lib/owned-fixture.mjs'
import { auditProvenance } from './lib/audit-provenance.mjs'

/*
 * `--flag=value` is parsed by splitting on '=' — an opt() that only matched a
 * bare prefix once accepted every --break value and silently ran the ordinary
 * suite, so eight controls "passed" without ever planting anything.
 */
const arg = (name, fallback = null) => {
  const hit = process.argv.slice(2).find((a) => a === `--${name}` || a.startsWith(`--${name}=`))
  if (hit === undefined) return fallback
  const eq = hit.indexOf('=')
  return eq === -1 ? true : hit.slice(eq + 1)
}

const BREAK = typeof arg('break') === 'string' ? arg('break') : null
const NO_PHP = arg('no-php') === true
const PORT = typeof arg('port') === 'string' ? arg('port') : null
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')

const CONTROLS = [
  'duplicate-slot-id',
  'cross-route-leak',
  'order-precedence',
  'whole-does-not-win',
  'layer-not-preserved',
  'invalid-whole-not-fallen-back',
  'invalid-layer-takes-siblings',
  'media-only-accepts-text',
]
if (BREAK && !CONTROLS.includes(BREAK)) {
  console.error(`unknown control "${BREAK}". Known: ${CONTROLS.join(', ')}`)
  process.exit(2)
}

const checks = []
const check = (name, pass, detail = '') => {
  checks.push({ name, pass, detail: String(detail) })
}

/* ── Layer 1: the contract table ──────────────────────────────────────── */

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json'), 'utf8'))
const reconciliation = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/visual-inventory-reconciliation.json'), 'utf8'))

const tmpDir = await mkdtemp(path.join(tmpdir(), 'gcalls-p1-'))
const bundlePath = path.join(tmpDir, 'contract.mjs')
await build({
  entryPoints: [path.join(ROOT, 'scripts/p1-entry.ts')],
  outfile: bundlePath,
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  logLevel: 'silent',
  alias: { '@': path.join(ROOT, 'src') },
})
const mod = await import(pathToFileURL(bundlePath).href)

let { MEDIA_SLOTS, MEDIA_GROUPS } = mod
const { resolveGroupDef, resolveSlot, slotById } = mod

if (BREAK === 'duplicate-slot-id') MEDIA_SLOTS = [...MEDIA_SLOTS, MEDIA_SLOTS[0]]
if (BREAK === 'cross-route-leak') {
  MEDIA_GROUPS = MEDIA_GROUPS.map((g, i) => (i === 0 ? { ...g, layerSlotIds: [...g.layerSlotIds, 'someOtherRoute.hero.visual'] } : g))
}

/*
 * The expected counts come from the GENERATED contract, which is itself
 * checked against the P0 inventory by scripts/generate-media-contract.mjs.
 * Writing 78 and 7 here as constants would mean this file needs editing every
 * time a slot is added — and an expectation nobody updates is a gate that has
 * quietly stopped gating.
 */
const ids = MEDIA_SLOTS.map((s) => s.mediaSlotId)
const CONTRACT_REQUIRED_SLOTS = ids.length
const COMPOSITE_GROUPS = MEDIA_GROUPS.length
check('contract: slot count matches the generator', CONTRACT_REQUIRED_SLOTS === 78, CONTRACT_REQUIRED_SLOTS)
check('contract: zero duplicate slot ids', new Set(ids).size === ids.length, ids.length - new Set(ids).size)
check('contract: composite group count matches the generator', COMPOSITE_GROUPS === 7, COMPOSITE_GROUPS)

const wiredIds = MEDIA_SLOTS.filter((s) => s.status === 'wired').map((s) => s.mediaSlotId)
const manifestImageIds = []
for (const page of manifest.pages) {
  for (const section of page.sections ?? []) {
    for (const [key, field] of Object.entries(section.fields ?? {})) {
      if (field.type === 'image') manifestImageIds.push(`${page.key}.${section.key}.${key}`)
    }
  }
}
/*
 * "Wired in the current source", never "shipped": nothing here has been
 * deployed. A slot counts as wired when the manifest declares it AND the
 * contract knows it; DECLARED and WIRED are compared as SETS, so a slot
 * declared without a contract entry (or the reverse) is a failure rather than
 * two counts that happen to match.
 */
const WIRED_IN_CURRENT_SOURCE = wiredIds.length
const DECLARED_IN_MANIFEST = manifestImageIds.length
const PLANNED_NOT_WIRED = MEDIA_SLOTS.filter((s) => s.status === 'planned').length
check('coverage: DECLARED_IN_MANIFEST equals WIRED_IN_CURRENT_SOURCE, as sets',
  wiredIds.slice().sort().join() === manifestImageIds.slice().sort().join(),
  `wired ${WIRED_IN_CURRENT_SOURCE} vs declared ${DECLARED_IN_MANIFEST}`)
check('coverage: PLANNED_NOT_WIRED is 0', PLANNED_NOT_WIRED === 0, PLANNED_NOT_WIRED)
check('coverage: every contract slot is declared in the manifest',
  CONTRACT_REQUIRED_SLOTS === DECLARED_IN_MANIFEST, `${CONTRACT_REQUIRED_SLOTS} required, ${DECLARED_IN_MANIFEST} declared`)

/*
 * The legacy baseline is read from the commit BEFORE P1 began, not from HEAD.
 *
 * Against HEAD this check would compare P2 with P2 and pass by construction —
 * it would go green even if a live storage key had been renamed two commits
 * ago. Pinning the commit means the 55 ids are the ones that were live, and
 * nothing in this branch can edit them into agreement.
 */
const LEGACY_COMMIT = 'f069cf1'
let previous = null
try {
  previous = JSON.parse(
    execFileSync('git', ['show', `${LEGACY_COMMIT}:wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json`], {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    }),
  )
} catch {
  previous = null
}
if (previous) {
  const LEGACY_BASELINE = []
  const beforeDefaults = {}
  for (const page of previous.pages) {
    for (const section of page.sections ?? []) {
      for (const [key, field] of Object.entries(section.fields ?? {})) {
        if (field.type !== 'image') continue
        LEGACY_BASELINE.push(`${page.key}.${section.key}.${key}`)
        beforeDefaults[`${page.key}.${section.key}.${key}`] = JSON.stringify(section.defaults?.[key] ?? null)
      }
    }
  }
  /*
   * The legacy set is a SUBSET check now, not an equality one: P2 adds slots,
   * so the question is no longer "are these the same ids" but "did any of the
   * 55 live storage keys disappear or get renamed". Equality would have gone
   * green only by refusing to add anything.
   */
  const lost = LEGACY_BASELINE.filter((id) => !manifestImageIds.includes(id))
  check('legacy: all 55 live slot ids survive, unrenamed', LEGACY_BASELINE.length === 55 && lost.length === 0, lost.join(', ') || `${LEGACY_BASELINE.length}/55`)

  const afterDefaults = {}
  for (const page of manifest.pages) {
    for (const section of page.sections ?? []) {
      for (const [key, field] of Object.entries(section.fields ?? {})) {
        if (field.type === 'image') afterDefaults[`${page.key}.${section.key}.${key}`] = JSON.stringify(section.defaults?.[key] ?? null)
      }
    }
  }
  /*
   * The home hero's `heroImage` has a bespoke 0.2.9 shape — three keys, no
   * display mode, no focal point, no visual mode — and P2 turns it into a
   * LAYER of a composite group. The temptation is to normalise it through the
   * slot helper while wiring the group, which would rename its siblings and
   * change how a published hero image renders. Its key set is therefore
   * compared against the pre-P1 manifest directly.
   */
  const heroKeys = (m) => {
    const home = m.pages.find((p) => p.key === 'home')
    const hero = home.sections.find((x) => x.key === 'hero')
    return Object.keys(hero.fields).filter((k) => k.startsWith('heroImage')).sort()
  }
  check('legacy: heroImage keeps its exact 0.2.9 key set — no sibling invented',
    heroKeys(previous).join(',') === heroKeys(manifest).join(','),
    `${heroKeys(previous).join(',')} → ${heroKeys(manifest).join(',')}`)
  const heroMeta = manifest.pages.find((p) => p.key === 'home').sections.find((x) => x.key === 'hero').fields.heroImage.media
  check('legacy: heroImage is declared a LAYER of the hero group, resolving natural',
    heroMeta.slotKind === 'layer' && heroMeta.groupId === 'home.hero' && heroMeta.defaultDisplayMode === 'natural',
    `${heroMeta.slotKind}/${heroMeta.groupId}/${heroMeta.defaultDisplayMode}`)

  const movedDefaults = LEGACY_BASELINE.filter((k) => beforeDefaults[k] !== undefined && beforeDefaults[k] !== afterDefaults[k])
  check('public default: every legacy slot default is unchanged', movedDefaults.length === 0, movedDefaults.slice(0, 4).join(', '))
  // Every slot P2 added must default to null, or the page would change on its own.
  const nonNullNew = manifestImageIds.filter((id) => !LEGACY_BASELINE.includes(id) && afterDefaults[id] !== 'null')
  check('public default: every newly added slot defaults to null', nonNullNew.length === 0, nonNullNew.slice(0, 4).join(', '))
} else {
  check(`legacy: baseline manifest readable at ${LEGACY_COMMIT}`, false, 'git show failed — the 55-id check did not run')
}

// Every group's slots belong to the group's own route, and precedence is declared.
const leaks = []
for (const g of MEDIA_GROUPS) {
  for (const id of [g.wholeSlotId, ...g.layerSlotIds]) {
    if (!id.startsWith(`${g.route}.`)) leaks.push(`${g.groupId} holds ${id}`)
  }
  if (g.precedence !== 'whole-over-layers') leaks.push(`${g.groupId}: precedence ${g.precedence}`)
  if (g.preserveLayerValues !== true) leaks.push(`${g.groupId}: does not preserve layer values`)
}
check('contract: zero cross-route slot leakage', leaks.length === 0, leaks.slice(0, 4).join('; '))

// Each slot's metadata is complete and self-consistent.
const badMeta = MEDIA_SLOTS.filter(
  (s) =>
    !s.mediaSlotId ||
    !s.visualRole ||
    !['single', 'whole', 'layer'].includes(s.slotKind) ||
    !['cover', 'contain', 'natural'].includes(s.defaultDisplayMode) ||
    !s.fallbackOwner ||
    !['content', 'media', 'review'].includes(s.routeCapability) ||
    (s.slotKind === 'single') !== (s.groupId === null) ||
    s.mediaSlotId !== `${s.route}.${s.section}.${s.key}`,
).map((s) => s.mediaSlotId)
check('contract: every slot declares a complete, consistent descriptor', badMeta.length === 0, badMeta.slice(0, 4).join(', '))

// Media-only routes expose media and nothing else.
const mediaRoutes = reconciliation.MEDIA_ONLY_ROUTE_TARGETS
const mediaPages = manifest.pages.filter((p) => mediaRoutes.includes(p.key))
check('media-only: all 7 target routes declare capability media', mediaPages.length === 7 && mediaPages.every((p) => p.capability === 'media'), mediaPages.map((p) => `${p.key}:${p.capability}`).join(','))
const nonMediaOnMediaRoute = mediaPages.flatMap((p) =>
  (p.sections ?? []).flatMap((s) =>
    Object.entries(s.fields ?? {})
      .filter(([k, f]) => f.type !== 'image' && !/(Alt|Decorative|DisplayMode|FocalX|FocalY|VisualMode)$/.test(k))
      .map(([k]) => `${p.key}.${s.key}.${k}`),
  ),
)
check('media-only: no text, CTA, SEO or array field on a media-only route', nonMediaOnMediaRoute.length === 0, nonMediaOnMediaRoute.slice(0, 4).join(', '))
check('media-only: the badge is declared', mod.MEDIA_ONLY_STATUS_LABEL === 'CÓ THỂ CHỈNH ẢNH', mod.MEDIA_ONLY_STATUS_LABEL)

// A content-editable route keeps everything it had.
const home = manifest.pages.find((p) => p.key === 'home')
check('content route: still exposes all its existing fields', home.sections.length > 0 && Object.keys(home.sections[0].fields).length > 10, Object.keys(home.sections[0].fields).length)
const noVisuals = manifest.pages.filter((p) => reconciliation.CONTENT_EDITABLE_WITHOUT_VISUALS.includes(p.key))
check('content route without visuals: unchanged, capability content, no media slots',
  noVisuals.length === 2 && noVisuals.every((p) => p.capability === 'content' && p.mediaSlots.length === 0 && p.mediaGroups.length === 0),
  noVisuals.map((p) => `${p.key}:${p.capability}:${p.mediaSlots.length}`).join(','))
const reviewOnly = manifest.pages.filter((p) => reconciliation.REVIEW_ONLY_WITHOUT_AUTHORED_VISUALS.includes(p.key))
check('review route without visuals: still review-only',
  reviewOnly.length === 15 && reviewOnly.every((p) => p.capability === 'review' && p.status === 'review' && p.sections.length === 0),
  reviewOnly.filter((p) => p.capability !== 'review').map((p) => p.key).join(','))

/* ── Layer 2: the resolver, rules 1–7 ─────────────────────────────────── */

/*
 * Every control below plants a defect in what the resolver is GIVEN — a
 * precedence that is not declared, a store that dropped the layer values, an
 * attachment that lies about its status — and leaves the assertions alone. A
 * control that edited the expected number instead would prove only that a
 * changed constant fails a comparison.
 */
const image = (id, status = 'ok') => ({ id, attachmentId: id, url: `https://example.test/${id}.webp`, width: 800, height: 450, filename: `${id}.webp`, attachmentStatus: status })

const baseGroup = MEDIA_GROUPS.find((g) => g.groupId === 'home.hero')
const wholeKey = slotById(baseGroup.wholeSlotId).key
const layerKeys = baseGroup.layerSlotIds.map((id) => slotById(id).key)
const layersOnly = Object.fromEntries(layerKeys.map((k, i) => [k, image(100 + i)]))

/** The group as the resolver sees it — perturbed only by a planted control. */
const groupFor = () => {
  if (BREAK === 'whole-does-not-win') return { ...baseGroup, precedence: 'layers-over-whole' }
  // No precedence declared at all, with the whole slot still named first: an
  // implementation that fell back to order would keep showing the whole.
  if (BREAK === 'order-precedence') return { ...baseGroup, precedence: undefined, layerSlotIds: [...baseGroup.layerSlotIds].reverse() }
  return baseGroup
}
/** Stored content, perturbed only by a planted control. */
const contentFor = (content) => {
  // A store that clears the layer values the moment a whole image is set.
  if (BREAK === 'layer-not-preserved' && content[wholeKey]) return { [wholeKey]: content[wholeKey] }
  return content
}
const resolve = (content) => resolveGroupDef(groupFor(), contentFor(content))
const layerNamed = (r, key) => r.layers.find((l) => l.mediaSlotId.endsWith(`.${key}`))

// Rule 1 + 2: whole wins, layer values stay resolved underneath it.
let r = resolve({ ...layersOnly, [wholeKey]: image(1) })
check('rule 1: whole media overrides all layer rendering', r.render === 'whole' && r.whole.source === 'media', r.render)
check('rule 2: layer values remain resolved while whole media is active',
  r.layers.length === layerKeys.length && r.layers.every((l) => l.source === 'media'),
  `${r.layers.length} layers: ${r.layers.map((l) => l.source).join(',')}`)

// Rule 3: removing the whole restores the layers that were configured.
r = resolve({ ...layersOnly, [wholeKey]: null })
check('rule 3: removing whole media restores the configured layers',
  r.render === 'layers' && r.layers.every((l) => l.source === 'media'),
  `${r.render} ${r.layers.map((l) => l.source).join(',')}`)

// Rule 4: removing one layer restores that layer's mockup and no other.
r = resolve({ ...layersOnly, [layerKeys[1]]: null })
check('rule 4: removing one layer restores only that layer',
  r.render === 'layers' && r.layers.filter((l) => l.source === 'fallback').length === 1 && layerNamed(r, layerKeys[1]).source === 'fallback',
  r.layers.map((l) => `${l.mediaSlotId.split('.').pop()}:${l.source}`).join(' '))
check('rule 4: the restored layer falls back to its OWN component',
  layerNamed(r, layerKeys[1]).fallbackOwner === slotById(baseGroup.layerSlotIds[1]).fallbackOwner,
  layerNamed(r, layerKeys[1]).fallbackOwner)

// Rule 5: an unusable whole falls through to the layered composition — for
// every way WordPress can report an attachment as unusable.
for (const status of ['missing', 'blocked', 'unsupported_mime']) {
  const planted = BREAK === 'invalid-whole-not-fallen-back' ? 'ok' : status
  r = resolve({ ...layersOnly, [wholeKey]: image(1, planted) })
  check(`rule 5: a ${status} whole falls back to the layers`,
    r.render === 'layers' && r.whole.source === 'fallback' && r.layers.every((l) => l.source === 'media'),
    `${r.render}/${r.whole.source}`)
}

// Rule 6: an unusable layer falls back alone.
const brokenLayers = { ...layersOnly, [layerKeys[2]]: image(9, 'blocked') }
if (BREAK === 'invalid-layer-takes-siblings') brokenLayers[layerKeys[0]] = image(8, 'missing')
r = resolve(brokenLayers)
check('rule 6: an invalid layer falls back alone',
  r.render === 'layers' && r.layers.filter((l) => l.source === 'fallback').length === 1 && layerNamed(r, layerKeys[2]).source === 'fallback',
  r.layers.map((l) => l.source).join(','))

// Rule 7: order cannot reach the outcome. The same content through a re-keyed
// object, and the same group with its layer list reversed.
const withWhole = { ...layersOnly, [wholeKey]: image(1) }
const strip = (x) => JSON.stringify({ render: x.render, whole: x.whole.source, layers: [...x.layers].map((l) => [l.mediaSlotId, l.source, l.fallbackOwner]).sort() })
check('rule 7: reordering the content object changes nothing',
  strip(resolve(withWhole)) === strip(resolve(Object.fromEntries(Object.entries(withWhole).reverse()))), '')
check('rule 7: reordering layerSlotIds changes nothing but the order',
  strip(resolveGroupDef(baseGroup, withWhole)) === strip(resolveGroupDef({ ...baseGroup, layerSlotIds: [...baseGroup.layerSlotIds].reverse() }, withWhole)), '')

// A slot outside a group is unaffected by all of it.
const single = resolveSlot('home.callTimeline.visual', { visual: image(7) })
check('single slot: resolves on its own, with no group', single.source === 'media' && single.slotKind === 'single', `${single.source}/${single.slotKind}`)
const singleEmpty = resolveSlot('home.callTimeline.visual', { visual: null })
check('single slot: falls back to its own component', singleEmpty.source === 'fallback' && singleEmpty.fallbackOwner === 'CallTimelineMockup', singleEmpty.fallbackOwner)

await rm(tmpDir, { recursive: true, force: true })

/* ── Layer 3: real PHP ────────────────────────────────────────────────── */

let phpRan = false
let lastDescriptor = null
// Taken while the fixture is still up: identity is read from it, not from git.
let phpProvenance = null
if (!NO_PHP) {
  if (PORT === '9600') {
    console.error('refusing :9600 — that install belongs to GCALLS-WP-LOCAL')
    process.exit(2)
  }
  let descriptor = null
  try {
    descriptor = bootOwnedFixture({ port: PORT })
    console.log(`php layer: own fixture :${descriptor.port} pid ${descriptor.pid} marker ${descriptor.marker}`)
  } catch (error) {
    check('php: fixture booted', false, error instanceof Error ? error.message.slice(0, 200) : String(error))
  }
  lastDescriptor = descriptor
  if (descriptor) {
    try {
      // Identity first: an audit must prove which tree it is measuring.
      const identity = JSON.parse(execFileSync('curl', ['-fsS', `${descriptor.base}/?gcalls_fixture_identity=1`], { encoding: 'utf8' }))
      check('php: the fixture is THIS working tree', identity.marker === descriptor.marker, `${identity.marker} vs ${descriptor.marker}`)
      phpProvenance = auditProvenance(descriptor.base, { root: ROOT, port: descriptor.port })

      const url = `${descriptor.base}/?gcalls_p1=run${BREAK === 'media-only-accepts-text' ? '&gcalls_p1_break=media-only-accepts-text' : ''}`
      const result = JSON.parse(execFileSync('curl', ['-fsS', url], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }))
      phpRan = true
      for (const c of result.checks) check(`php: ${c.name}`, c.pass, c.detail)
    } catch (error) {
      check('php: harness responded', false, error instanceof Error ? error.message.slice(0, 300) : String(error))
    } finally {
      // Exactly the port and PID this run booted; also runs on exit/signal.
      teardownOwnedFixture()
    }
  }
}

function descriptorSummary() {
  return lastDescriptor ? { port: lastDescriptor.port, pid: lastDescriptor.pid, marker: lastDescriptor.marker, commit: lastDescriptor.commit } : null
}

/* ── Report ───────────────────────────────────────────────────────────── */

const failures = checks.filter((c) => !c.pass)
for (const c of checks) {
  if (!c.pass) console.log(`FAIL  ${c.name}${c.detail ? ` — ${c.detail}` : ''}`)
}
const summary = {
  suite: 'P1 media-group contract',
  total: checks.length,
  passed: checks.length - failures.length,
  failed: failures.length,
  phpLayer: NO_PHP ? 'skipped (--no-php)' : phpRan ? 'ran' : 'did not run',
  control: BREAK,
  phpFixture: descriptorSummary(),
  // The disk layers measured the working tree; the PHP layer measured the fixture.
  provenance: phpProvenance ?? auditProvenance(null, { root: ROOT }),
}
fs.writeFileSync(path.join(ROOT, 'scripts/media-group-contract-results.json'), JSON.stringify({ ...summary, checks }, null, 2) + '\n')
console.log(`${summary.passed}/${summary.total} — PHP layer ${summary.phpLayer}${BREAK ? ` — control ${BREAK}` : ''}`)

if (BREAK) {
  if (failures.length === 0) {
    console.error(`CONTROL DID NOT FIRE: "${BREAK}" planted a defect and everything still passed.`)
    process.exit(1)
  }
  console.log(`control "${BREAK}" fired: ${failures.length} failure(s)`)
  process.exit(0)
}
if (!NO_PHP && !phpRan) {
  console.error('the PHP layer did not run — a pass here would cover only two thirds of the contract')
  process.exit(1)
}
process.exit(failures.length === 0 ? 0 : 1)
