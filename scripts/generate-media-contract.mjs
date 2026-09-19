#!/usr/bin/env node
/**
 * Generates src/content/mediaContract.ts — the P1 media-group contract.
 *
 * The contract is DERIVED, never hand-written: every slot, group, fallback
 * owner and route capability comes from the P0 render-graph inventory
 * (scripts/visual-inventory.json) and from the shipped manifest. Hand
 * transcription of 80 slot ids is exactly the kind of work that produces a
 * plausible-looking table nobody can check, so the table is generated and the
 * generator is the thing under review.
 *
 * What the contract adds over the inventory:
 *   - explicit group records (groupId, wholeSlotId, layerSlotIds, precedence)
 *   - per-slot metadata (visualRole, slotKind, defaultDisplayMode,
 *     fallbackOwner, routeCapability)
 *   - a `status` of `shipped` (one of the legacy 55 manifest fields) or
 *     `planned` (declared by the contract, NOT yet an editable field)
 *
 * Nothing here changes a storage key: `shipped` slot ids are read back out of
 * content-manifest.json, so a rename would show up as a missing slot rather
 * than as a silently migrated one.
 *
 * Usage: node scripts/generate-media-contract.mjs [--check]
 */
import fs from 'node:fs'

const INVENTORY = 'scripts/visual-inventory.json'
const RECONCILIATION = 'scripts/visual-inventory-reconciliation.json'
const MANIFEST = 'wordpress/wp-content/plugins/gcalls-react-shell/content-manifest.json'
const OUT = 'src/content/mediaContract.ts'
const CHECK = process.argv.includes('--check')

const inventory = JSON.parse(fs.readFileSync(INVENTORY, 'utf8'))
const reconciliation = JSON.parse(fs.readFileSync(RECONCILIATION, 'utf8'))
const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'))

/* ── What the manifest already ships ──────────────────────────────────── */

/** slotId -> { defaultDisplayMode } for every image field the manifest declares. */
const shipped = new Map()
for (const page of manifest.pages) {
  for (const section of page.sections ?? []) {
    for (const [key, field] of Object.entries(section.fields ?? {})) {
      if (field.type !== 'image') continue
      const mode = section.fields[`${key}DisplayMode`]?.default
      shipped.set(`${page.key}.${section.key}.${key}`, {
        /*
         * The home hero predates display modes and has no sibling select; it
         * resolves to `natural` in the React reader, so that is what the
         * contract must record. Inventing `contain` here would be a contract
         * that disagrees with the shipped renderer.
         */
        defaultDisplayMode: typeof mode === 'string' ? mode : 'natural',
      })
    }
  }
}

/* ── Route capability ─────────────────────────────────────────────────── */

const mediaOnly = new Set(reconciliation.MEDIA_ONLY_ROUTE_TARGETS)
const capabilityOf = (route) => {
  if (mediaOnly.has(route)) return 'media'
  return manifest.pages.find((p) => p.key === route)?.status === 'editable' ? 'content' : 'review'
}

/* ── Slot + group derivation ──────────────────────────────────────────── */

const kebab = (name) =>
  String(name)
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()

/**
 * Corrections P2 makes to the P0 render graph, each one a fact about a
 * component the scanner could not see.
 *
 * `home.hero`: the scanner called `heroImage` the whole-stage slot. The
 * component disagrees — `heroImage` is rendered INSIDE the main dashboard
 * wrapper and the four floats render regardless, so it has always been the
 * main-dashboard LAYER. Treating it as the whole would silently change what a
 * stored hero image does on a live page. It stays a layer, keeps its storage
 * key, and the stage gets a new whole slot of its own.
 *
 * The layer names come from what each float actually depicts, read off the
 * components: `FloatingCustomerPopup` is headed "Cuộc gọi đến", so it is the
 * incoming-call card; `FloatingTimeline` is a recording with a waveform and a
 * play button, so it is the recording card, not a second customer card.
 */
const RENAMES = {
  'home.hero.dashboardMain': null, // `heroImage` already is this layer.
  /*
   * The six industry routes are drawn by ONE component, `IndustryPage`,
   * selected by a prop. P0 named each route's slot after its own visual
   * (`educationVisual`, `financeVisual`, …), which would force the component to
   * read a computed key — invisible to the schema audit and impossible to
   * check. The slot is section-scoped anyway, so the key is simply `visual` on
   * all six and the route prefix keeps the ids distinct. Free to do: none of
   * these is a shipped storage key.
   */
  'education.hero.educationVisual': 'education.hero.visual',
  'finance.hero.financeVisual': 'finance.hero.visual',
  'insurance.hero.insuranceVisual': 'insurance.hero.visual',
  'realEstate.hero.realEstateVisual': 'realEstate.hero.visual',
  'ecommerce.hero.ecommerceVisual': 'ecommerce.hero.visual',
  'bpo.hero.bpoVisual': 'bpo.hero.visual',
  'internationalCalling.hero.internationalNumbersMockup': 'internationalCalling.hero.visual',
  'home.hero.floatingCustomerPopup': 'home.hero.incomingCallCard',
  'home.hero.floatingTimeline': 'home.hero.recordingCard',
  'home.hero.floatingAnalytics': 'home.hero.kpiCard',
  'home.hero.floatingDialpad': 'home.hero.dialPad',
}

/** Groups whose whole slot the scanner mis-assigned: route.section -> new whole slot key. */
const WHOLE_OVERRIDES = { 'home.hero': 'stageVisual' }

/**
 * Sections P0 called composites that are not stages.
 *
 * P0 keyed groups by route+section, which is one level too coarse: a section
 * can draw several unrelated pictures. Two do.
 *
 *   home.workFromAnywhere — `visual` and `supportVisual` share one stage (a
 *     dialpad and a softphone, side by side). `statusVisual` is a full-width
 *     agent-status dashboard in a LATER block of the same section. One image
 *     cannot stand for both, so the group holds the stage and `statusVisual`
 *     becomes an ordinary single slot.
 *
 *   crmIntegration.capabilities — three separate feature rows, each with its
 *     own visual prop. There is no stage at all, so there is no whole slot: a
 *     control that blanked three unrelated pictures at once is exactly the
 *     inert/incoherent control the gates forbid.
 *
 * Both are recorded here rather than silently: the slot arithmetic moves, and
 * a moved number with no reason attached is how the P0 count went wrong.
 */
const GROUP_SCOPE = {
  'home.workFromAnywhere': ['home.workFromAnywhere.visual', 'home.workFromAnywhere.supportVisual'],
  'crmIntegration.capabilities': [], // no stage → no group, no whole slot
  /*
   * internationalCalling.cachTrienKhai — the third and last of these. Its two
   * "layers" are `CallRoutingMockup` and `NumberDirectoryMockup`, which sit in
   * two different FeatureSplit sections of the page (inbound and outbound).
   * They are two pictures on two subjects, not one stage, so they become
   * single slots on sections named after the ones they actually render in.
   */
  'internationalCalling.cachTrienKhai': [],
}

/**
 * Slots P0 filed under the wrong section, because it read the manifest's
 * section list rather than the page's own section boundaries.
 */
const SECTION_REMAP = {
  'internationalCalling.cachTrienKhai.callRoutingMockup': 'internationalCalling.inbound.visual',
  'internationalCalling.cachTrienKhai.numberDirectoryMockup': 'internationalCalling.outbound.visual',
}

/**
 * Layers whose own fallback the scanner could not resolve, because they are
 * REGIONS of one component rather than sibling components. P2 splits
 * `WebphoneWorkspaceMockup` into three named panels; each panel is the
 * fallback for its own slot, so naming them here is what makes rule 6 —
 * an invalid child falls back alone — mean anything on that hero.
 */
const LAYER_FALLBACKS = {
  'gcallsPlus.hero.contactListPanel': 'WebphoneContactListPanel',
  'gcallsPlus.hero.callWorkspacePanel': 'WebphoneCallWorkspacePanel',
  'gcallsPlus.hero.rightRailPanel': 'WebphoneRightRailPanel',
}

const slots = []
const groups = []
/** Layers a scope override removed from a group; they become single slots. */
const demoted = []
const demotedWhole = []

const push = (slotId, { route, section, kind, groupId, fallbackOwner, fallbackOwnerSource }) => {
  const key = slotId.slice(`${route}.${section}.`.length)
  const known = shipped.get(slotId)
  slots.push({
    mediaSlotId: slotId,
    route,
    section,
    key,
    visualRole: kebab(fallbackOwner),
    groupId,
    slotKind: kind,
    /*
     * A planned slot inherits the site-wide mockup default. Every shipped
     * mockup slot declares `contain` for the same reason: a product UI that
     * is cropped is a product UI nobody can read.
     */
    defaultDisplayMode: known ? known.defaultDisplayMode : 'contain',
    fallbackOwner,
    fallbackOwnerSource,
    routeCapability: capabilityOf(route),
    status: known ? 'wired' : 'planned',
  })
}

for (const row of inventory.rows) {
  const { routeKey: route, sectionKey: section, fallbackComponent, members } = row
  let { mountedSlotId, mountedLayerSlotIds: layers } = row
  const groupId = layers.length ? `${route}.${section}` : null

  if (groupId && WHOLE_OVERRIDES[groupId]) {
    // The scanner's whole slot becomes a layer, and a new whole slot is named.
    layers = [mountedSlotId, ...layers]
    mountedSlotId = `${groupId}.${WHOLE_OVERRIDES[groupId]}`
  }
  layers = layers.map((id) => (id in RENAMES ? RENAMES[id] : id)).filter((id) => id !== null)

  if (groupId && GROUP_SCOPE[groupId]) {
    const scoped = GROUP_SCOPE[groupId]
    // Layers the group loses stay slots — they become singles below.
    demoted.push(...layers.filter((id) => !scoped.includes(id)).map((id) => ({ id, route, section })))
    layers = scoped
    if (layers.length === 0) demotedWhole.push({ id: mountedSlotId, route, section, fallbackComponent })
  }

  if (!groupId) {
    if (mountedSlotId in RENAMES) mountedSlotId = RENAMES[mountedSlotId] ?? mountedSlotId
    push(mountedSlotId, {
      route,
      section,
      kind: 'single',
      groupId: null,
      fallbackOwner: fallbackComponent,
      fallbackOwnerSource: 'member',
    })
    continue
  }

  if (layers.length === 0) {
    /*
     * Scoped down to nothing: not a group, so the whole slot is never created.
     * This is the one place the slot count drops below P0's 80, and it drops
     * for the reason the gates care about — the alternative was declaring a
     * control with nothing coherent to do.
     */
    for (const d of demoted.filter((x) => x.section === section && x.route === route)) {
      const id = SECTION_REMAP[d.id] ?? d.id
      const [, remappedSection] = id.split('.')
      push(id, { route, section: remappedSection, kind: 'single', groupId: null, fallbackOwner: fallbackComponent, fallbackOwnerSource: 'group' })
    }
    continue
  }

  push(mountedSlotId, {
    route,
    section,
    kind: 'whole',
    groupId,
    fallbackOwner: fallbackComponent,
    fallbackOwnerSource: 'group',
  })
  for (const d of demoted.filter((x) => x.section === section && x.route === route)) {
    push(d.id, { route, section, kind: 'single', groupId: null, fallbackOwner: fallbackComponent, fallbackOwnerSource: 'group' })
  }

  /*
   * A layer's own fallback is its member component — but only when the
   * inventory actually resolved one member per layer. Where it did not
   * (a composite whose members the scanner could not split one-to-one), the
   * layer falls back to the GROUP's component and says so, rather than being
   * paired with whichever member happened to share its index.
   */
  const paired = members.length === layers.length
  layers.forEach((layerId, i) => {
    const named = LAYER_FALLBACKS[layerId]
    push(layerId, {
      route,
      section,
      kind: 'layer',
      groupId,
      fallbackOwner: named ?? (paired ? members[i].component : fallbackComponent),
      fallbackOwnerSource: named || paired ? 'member' : 'group',
    })
  })

  groups.push({
    groupId,
    route,
    section,
    wholeSlotId: mountedSlotId,
    layerSlotIds: layers,
    precedence: 'whole-over-layers',
    preserveLayerValues: true,
  })
}

/* ── Arithmetic that must hold, checked before anything is written ────── */

const problems = []
const ids = slots.map((s) => s.mediaSlotId)
if (new Set(ids).size !== ids.length) problems.push('duplicate slot ids in the generated contract')
/*
 * P0 required 80. P2 declares 79, and the single missing one is named rather
 * than absorbed: crmIntegration.capabilities has no stage, so it has no whole
 * slot. Every other P0 id is still accounted for.
 */
const WITHDRAWN = ['crmIntegration.capabilities.stageVisual', 'internationalCalling.cachTrienKhai.stageVisual']
const expectedTotal = reconciliation.reconciliation.REQUIRED_MEDIA_SLOTS - WITHDRAWN.length
if (ids.length !== expectedTotal) {
  problems.push(`slot count ${ids.length} ≠ ${expectedTotal} (P0 required ${reconciliation.reconciliation.REQUIRED_MEDIA_SLOTS} − ${WITHDRAWN.length} withdrawn)`)
}
const wiredIds = slots.filter((s) => s.status === 'wired').map((s) => s.mediaSlotId)
if (wiredIds.length !== shipped.size) problems.push(`wired ${wiredIds.length} ≠ manifest image fields ${shipped.size}`)
/*
 * The P0 missing list is compared through the same corrections, so a rename is
 * checked rather than waved through: every id P0 found missing must still
 * EXIST in the contract under whatever name P2 gives it. Its `status` is not
 * asserted here — turning `planned` into `shipped` is precisely what P2 does,
 * one render consumer at a time, and the render-consumer coverage gate in
 * scripts/media-group-contract.mjs is what proves each one arrived with a
 * consumer rather than on its own.
 */
const allIds = new Set(ids)
const plannedIds = new Set(slots.filter((s) => s.status === 'planned').map((s) => s.mediaSlotId))
const expectedPresent = new Set(
  reconciliation.MISSING_MEDIA_SLOT_IDS.map((id) => (id in RENAMES ? RENAMES[id] : id)).filter((id) => id !== null),
)
for (const [groupId, key] of Object.entries(WHOLE_OVERRIDES)) expectedPresent.add(`${groupId}.${key}`)
for (const id of WITHDRAWN) expectedPresent.delete(id)
for (const [from, to] of Object.entries(SECTION_REMAP)) {
  if (expectedPresent.delete(from)) expectedPresent.add(to)
}
for (const id of expectedPresent) {
  if (!allIds.has(id)) problems.push(`slot ${id} is missing from the contract`)
}

const expectedGroups = inventory.summary.COMPOSITE_MOCKUPS - Object.values(GROUP_SCOPE).filter((l) => l.length === 0).length
if (groups.length !== expectedGroups) {
  problems.push(`groups ${groups.length} ≠ ${expectedGroups} (P0 found ${inventory.summary.COMPOSITE_MOCKUPS}, ${inventory.summary.COMPOSITE_MOCKUPS - expectedGroups} were not stages)`)
}
if (problems.length) {
  console.error('generate-media-contract:\n  - ' + problems.join('\n  - '))
  process.exit(1)
}

/* ── Emit ─────────────────────────────────────────────────────────────── */

// Sorted by id, so the file's order carries no meaning and a reordered
// inventory produces a byte-identical contract.
slots.sort((a, b) => a.mediaSlotId.localeCompare(b.mediaSlotId))
groups.sort((a, b) => a.groupId.localeCompare(b.groupId))

const lit = (v) => JSON.stringify(v)
const slotLines = slots
  .map(
    (s) =>
      `  { mediaSlotId: ${lit(s.mediaSlotId)}, route: ${lit(s.route)}, section: ${lit(s.section)}, key: ${lit(s.key)},` +
      ` visualRole: ${lit(s.visualRole)}, groupId: ${lit(s.groupId)}, slotKind: ${lit(s.slotKind)},` +
      ` defaultDisplayMode: ${lit(s.defaultDisplayMode)}, fallbackOwner: ${lit(s.fallbackOwner)},` +
      ` fallbackOwnerSource: ${lit(s.fallbackOwnerSource)}, routeCapability: ${lit(s.routeCapability)}, status: ${lit(s.status)} },`,
  )
  .join('\n')
const groupLines = groups
  .map(
    (g) =>
      `  { groupId: ${lit(g.groupId)}, route: ${lit(g.route)}, section: ${lit(g.section)}, wholeSlotId: ${lit(g.wholeSlotId)},\n` +
      `    layerSlotIds: [${g.layerSlotIds.map(lit).join(', ')}],\n` +
      `    precedence: 'whole-over-layers', preserveLayerValues: true },`,
  )
  .join('\n')

const source = `/**
 * The media-group contract (P1). GENERATED — do not edit by hand.
 *
 * Run \`npm run media:contract\` to regenerate from scripts/visual-inventory.json
 * and the shipped content-manifest.json; \`--check\` fails if this file is stale.
 *
 * Two things live here and nowhere else:
 *
 *   1. WHICH slots exist, and what each one is. A slot's identity is its
 *      \`mediaSlotId\`; its position in this array means nothing. Precedence is
 *      declared (\`precedence\`, \`slotKind\`), never inferred from order, so
 *      reordering the manifest, this array or a render tree cannot change what
 *      renders. \`scripts/media-group-contract.mjs\` plants a reorder and proves it.
 *
 *   2. WHICH of them are already editable. \`status: 'shipped'\` means the slot is
 *      one of the 55 fields content-manifest.json already declares, with the
 *      storage key it has always had. \`status: 'planned'\` means the contract
 *      names the slot but no editable field exists yet — it arrives with the
 *      render-site rollout, mounted and consumed in the same change, so no
 *      editor is ever handed a control that does nothing.
 *
 * CONTRACT_REQUIRED_SLOTS ${slots.length} = WIRED_IN_CURRENT_SOURCE ${wiredIds.length} + PLANNED_NOT_WIRED ${plannedIds.size}
 * COMPOSITE_GROUPS ${groups.length}
 *
 * "Wired in the current source", never "shipped": none of this is deployed.
 * LIVE_AVAILABLE_SLOTS is whatever the deployed React Shell declares, which is
 * a different number until a release says otherwise.
 */

export type SlotKind = 'single' | 'whole' | 'layer'
export type SlotStatus = 'wired' | 'planned'
export type RouteCapability = 'content' | 'media' | 'review'
export type GroupPrecedence = 'whole-over-layers'

export interface MediaSlot {
  /** Stable identity: \`<route>.<section>.<key>\`. Never renamed, never reordered into meaning. */
  mediaSlotId: string
  route: string
  section: string
  /** The storage key inside the section. One of the legacy 55 when \`status\` is 'shipped'. */
  key: string
  /** What the picture depicts, from its fallback component. Not its role in the group. */
  visualRole: string
  groupId: string | null
  slotKind: SlotKind
  defaultDisplayMode: 'cover' | 'contain' | 'natural'
  /** The component that renders when this slot holds no usable media. */
  fallbackOwner: string
  /** 'member' when the inventory resolved this layer's own component, 'group' when it fell back to the composite's. */
  fallbackOwnerSource: 'member' | 'group'
  routeCapability: RouteCapability
  status: SlotStatus
}

export interface MediaGroup {
  groupId: string
  route: string
  section: string
  wholeSlotId: string
  layerSlotIds: string[]
  precedence: GroupPrecedence
  /** Layer values are kept in storage while whole media is active, so removing the whole restores them. */
  preserveLayerValues: true
}

export const MEDIA_SLOTS: readonly MediaSlot[] = [
${slotLines}
]

export const MEDIA_GROUPS: readonly MediaGroup[] = [
${groupLines}
]

/** Routes whose editing surface is media only. Capability, not a section list. */
export const MEDIA_ONLY_ROUTES: readonly string[] = [${reconciliation.MEDIA_ONLY_ROUTE_TARGETS.map(lit).join(', ')}]

/** The badge a media-only route shows in Content Studio. Defined once, in types.ts. */
export { MEDIA_ONLY_STATUS_LABEL } from './types'

export function slotById(id: string): MediaSlot | undefined {
  return MEDIA_SLOTS.find((s) => s.mediaSlotId === id)
}

export function groupById(id: string): MediaGroup | undefined {
  return MEDIA_GROUPS.find((g) => g.groupId === id)
}

export function routeCapability(route: string): RouteCapability {
  return MEDIA_SLOTS.find((s) => s.route === route)?.routeCapability ?? (MEDIA_ONLY_ROUTES.includes(route) ? 'media' : 'review')
}
`

if (CHECK) {
  const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : ''
  if (current !== source) {
    console.error('generate-media-contract: src/content/mediaContract.ts is stale — run `npm run media:contract`')
    process.exit(1)
  }
  console.log(`generate-media-contract: up to date — ${slots.length} slots (${wiredIds.length} wired, ${plannedIds.size} planned), ${groups.length} groups`)
} else {
  fs.writeFileSync(OUT, source)
  console.log(`generate-media-contract: wrote ${OUT} — ${slots.length} slots (${wiredIds.length} wired, ${plannedIds.size} planned), ${groups.length} groups`)
}
