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

const slots = []
const groups = []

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
    status: known ? 'shipped' : 'planned',
  })
}

for (const row of inventory.rows) {
  const { routeKey: route, sectionKey: section, mountedSlotId, mountedLayerSlotIds: layers, fallbackComponent, members } = row
  const groupId = layers.length ? `${route}.${section}` : null

  if (!groupId) {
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

  push(mountedSlotId, {
    route,
    section,
    kind: 'whole',
    groupId,
    fallbackOwner: fallbackComponent,
    fallbackOwnerSource: 'group',
  })

  /*
   * A layer's own fallback is its member component — but only when the
   * inventory actually resolved one member per layer. Where it did not
   * (a composite whose members the scanner could not split one-to-one), the
   * layer falls back to the GROUP's component and says so, rather than being
   * paired with whichever member happened to share its index.
   */
  const paired = members.length === layers.length
  layers.forEach((layerId, i) => {
    push(layerId, {
      route,
      section,
      kind: 'layer',
      groupId,
      fallbackOwner: paired ? members[i].component : fallbackComponent,
      fallbackOwnerSource: paired ? 'member' : 'group',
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
if (ids.length !== reconciliation.reconciliation.REQUIRED_MEDIA_SLOTS) {
  problems.push(`slot count ${ids.length} ≠ REQUIRED_MEDIA_SLOTS ${reconciliation.reconciliation.REQUIRED_MEDIA_SLOTS}`)
}
const shippedIds = slots.filter((s) => s.status === 'shipped').map((s) => s.mediaSlotId)
if (shippedIds.length !== shipped.size) problems.push(`shipped ${shippedIds.length} ≠ manifest image fields ${shipped.size}`)
const plannedIds = new Set(slots.filter((s) => s.status === 'planned').map((s) => s.mediaSlotId))
for (const id of reconciliation.MISSING_MEDIA_SLOT_IDS) {
  if (!plannedIds.has(id)) problems.push(`missing slot ${id} is not marked planned`)
}
if (plannedIds.size !== reconciliation.MISSING_MEDIA_SLOT_IDS.length) {
  problems.push(`planned ${plannedIds.size} ≠ MISSING_MEDIA_SLOT_IDS ${reconciliation.MISSING_MEDIA_SLOT_IDS.length}`)
}
if (groups.length !== inventory.summary.COMPOSITE_MOCKUPS) {
  problems.push(`groups ${groups.length} ≠ COMPOSITE_MOCKUPS ${inventory.summary.COMPOSITE_MOCKUPS}`)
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
 * SLOT_COUNT ${slots.length} = SHIPPED ${shippedIds.length} + PLANNED ${plannedIds.size}    GROUPS ${groups.length}
 */

export type SlotKind = 'single' | 'whole' | 'layer'
export type SlotStatus = 'shipped' | 'planned'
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
  console.log(`generate-media-contract: up to date — ${slots.length} slots (${shippedIds.length} shipped, ${plannedIds.size} planned), ${groups.length} groups`)
} else {
  fs.writeFileSync(OUT, source)
  console.log(`generate-media-contract: wrote ${OUT} — ${slots.length} slots (${shippedIds.length} shipped, ${plannedIds.size} planned), ${groups.length} groups`)
}
