/**
 * Builds `content-manifest.json` (docs/content-studio/CONTRACT-0.2.0.md §1).
 *
 * Executed by wordpress/scripts/generate-content-manifest.mjs under Node,
 * never bundled into the browser app. The route list and its ORDER come from
 * routes.json (the React Shell's canonical 38-route contract) — nothing here
 * hard-codes a route count. Page labels come from src/config/sitemap.ts.
 *
 * Pages 01–09 are editable and carry their sections; every other page is
 * listed read-only with the review label, so the admin shows all routes in
 * the canonical order.
 */
import { getEntry } from '@/config/sitemap'
import { PII_BLOCKED_IMAGE_FILENAMES } from './piiBlocked'
import { inferFields, validateDefaults } from './infer'
import { MEDIA_GROUPS, MEDIA_SLOTS } from './mediaContract'
import { MEDIA_ONLY_SECTIONS } from './sections/mediaOnly'
import { HOME_SECTIONS } from './sections/home'
import { PRODUCTS_SECTIONS } from './sections/products'
import { GCALLS_PLUS_SECTIONS } from './sections/gcallsPlus'
import { QC_BOT_AI_SECTIONS } from './sections/qcBotAi'
import { GCALLS_CX_SECTIONS } from './sections/gcallsCx'
import { VOICEBOT_SECTIONS } from './sections/voicebotAi'
import { SOLUTIONS_SECTIONS } from './sections/solutions'
import { CRM_SECTIONS } from './sections/crmIntegration'
import { HELPDESK_SECTIONS } from './sections/helpdeskIntegration'
import { HUBSPOT_SECTIONS } from './sections/hubspot'
import { SALESFORCE_SECTIONS } from './sections/salesforce'
import { ZOHO_SECTIONS } from './sections/zohoCrm'
import { FRESHDESK_SECTIONS } from './sections/freshdesk'
import { ZENDESK_SECTIONS } from './sections/zendesk'
import { POS_SECTIONS } from './sections/posIntegration'
import { BLOG_SECTIONS } from './sections/blog'
import { PLATFORM_SECTIONS } from './sections/platformIntegrations'
import {
  EDITABLE_STATUS_LABEL,
  MANIFEST_VERSION,
  MEDIA_ONLY_STATUS_LABEL,
  REVIEW_STATUS_LABEL,
  SCHEMA_VERSION,
  type ContentManifest,
  type ManifestMediaGroup,
  type ManifestPage,
  type ManifestSection,
  type RouteCapability,
  type SectionDef,
} from './types'

export interface RouteEntry {
  key: string
  path: string
}

/** Editable pages by routes.json key → their section definitions. */
const EDITABLE: Record<string, SectionDef[]> = {
  home: HOME_SECTIONS,
  products: PRODUCTS_SECTIONS,
  gcallsPlus: GCALLS_PLUS_SECTIONS,
  qcCenter: QC_BOT_AI_SECTIONS,
  gcallsCx: GCALLS_CX_SECTIONS,
  voicebotAi: VOICEBOT_SECTIONS,
  solutions: SOLUTIONS_SECTIONS,
  crmIntegration: CRM_SECTIONS,
  helpdeskIntegration: HELPDESK_SECTIONS,
  hubspot: HUBSPOT_SECTIONS,
  salesforce: SALESFORCE_SECTIONS,
  zohoCrm: ZOHO_SECTIONS,
  freshdesk: FRESHDESK_SECTIONS,
  zendesk: ZENDESK_SECTIONS,
  posIntegration: POS_SECTIONS,
  blog: BLOG_SECTIONS,
  ...PLATFORM_SECTIONS,
}

/** Deep-clones plain data so `as const`/readonly objects serialise as fresh JSON. */
function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/**
 * Keys that describe STRUCTURE, never content, and so are never editable.
 *
 * `anchorId` is the id a section renders into the DOM for in-page links to jump
 * to. It is a string, so type inference happily offered it as a text field —
 * and an editor who changed it would silently break every link pointing at that
 * section while the page still looked fine. Seven routes were exposing it
 * before the schema audit named it.
 *
 * Stripping it HERE rather than in each section file means a new route cannot
 * reintroduce it by forgetting: there is one list, and the manifest is the only
 * way into the editor. The page keeps reading the source constant directly, so
 * nothing about rendering changes.
 */
const STRUCTURAL_KEYS = new Set(['anchorId'])

/**
 * A section's own `structural` paths (`items[].n`) go the same way: a code
 * inside a repeater item that no visitor sees. Offered as a text field it is
 * an edit with no effect on the page — or, as a React key, one that can only
 * break it.
 */
function withoutStructuralKeys<T extends object>(defaults: T, structural: readonly string[] = []): T {
  const items = new Map<string, Set<string>>()
  for (const p of structural) {
    const m = /^([A-Za-z0-9_]+)\[\]\.([A-Za-z0-9_]+)$/.exec(p)
    if (!m) throw new Error(`content manifest: structural path "${p}" must look like "list[].key"`)
    if (!items.has(m[1])) items.set(m[1], new Set())
    items.get(m[1])!.add(m[2])
  }
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(defaults as Record<string, unknown>)) {
    if (STRUCTURAL_KEYS.has(k)) continue
    const drop = items.get(k)
    if (drop) {
      if (!Array.isArray(v) || !v.every((it) => it && typeof it === 'object' && [...drop].every((d) => d in it))) {
        throw new Error(`content manifest: structural path "${k}[].${[...drop].join(',')}" does not match the defaults`)
      }
      out[k] = v.map((it) => Object.fromEntries(Object.entries(it as Record<string, unknown>).filter(([sub]) => !drop.has(sub))))
      continue
    }
    out[k] = v
  }
  for (const k of items.keys()) {
    if (!(k in (defaults as Record<string, unknown>))) throw new Error(`content manifest: structural path "${k}[]…" names no default`)
  }
  return out as T
}

/**
 * Attaches the P1 slot metadata to every image field of a section.
 *
 * The metadata is looked up BY SLOT ID against the generated contract, not
 * derived from where the field sits. A field the contract does not know about
 * is a build error rather than a field that quietly renders with no group: the
 * whole point of the contract is that no media slot is anonymous.
 */
function withMediaMeta(route: string, section: string, fields: ReturnType<typeof inferFields>): ReturnType<typeof inferFields> {
  for (const [key, field] of Object.entries(fields)) {
    if (field.type !== 'image') continue
    const id = `${route}.${section}.${key}`
    const slot = MEDIA_SLOTS.find((s) => s.mediaSlotId === id)
    if (!slot) {
      throw new Error(`content manifest: media slot ${id} is not declared in mediaContract.ts — run \`npm run media:contract\``)
    }
    field.media = {
      mediaSlotId: slot.mediaSlotId,
      visualRole: slot.visualRole,
      groupId: slot.groupId,
      slotKind: slot.slotKind,
      defaultDisplayMode: slot.defaultDisplayMode,
      fallbackOwner: slot.fallbackOwner,
      routeCapability: slot.routeCapability,
    }
  }
  return fields
}

function buildSection(def: SectionDef, order: number, where: string, route: string): ManifestSection {
  const editableDefaults = withoutStructuralKeys(def.defaults, def.structural)
  const fields = withMediaMeta(route, def.key, inferFields(editableDefaults, def.fields))
  const problems = validateDefaults(fields, editableDefaults)
  if (problems.length) {
    throw new Error(`content manifest: ${where}/${def.key}: ${problems.join('; ')}`)
  }
  return {
    key: def.key,
    label: def.label,
    order,
    previewSelector: def.previewSelector,
    fields,
    defaults: plain(editableDefaults) as Record<string, unknown>,
    ...(def.dynamic ? { dynamic: [...def.dynamic] } : {}),
  }
}

export function buildManifest(routes: RouteEntry[]): ContentManifest {
  const pages: ManifestPage[] = routes.map((route, order) => {
    const entry = getEntry(route.path)
    /*
     * A route is content-editable, media-only, or read-only, and the three are
     * decided here in that order. A media-only route has sections like any
     * other — it simply has nothing but pictures in them, which is what makes
     * the server's media-key guard enforceable instead of decorative.
     */
    const mediaOnly = MEDIA_ONLY_SECTIONS[route.key]
    const defs = EDITABLE[route.key] ?? mediaOnly
    const editable = Array.isArray(defs)
    const seen = new Set<string>()
    const sections = editable
      ? defs.map((def, i) => {
          if (seen.has(def.key)) throw new Error(`content manifest: duplicate section key ${route.key}/${def.key}`)
          seen.add(def.key)
          return buildSection(def, i, route.key, route.key)
        })
      : []
    /*
     * Slots this route EXPOSES, read back out of the sections just built —
     * not out of the contract. The contract names 80 slots; 55 of them are
     * editable fields today and the rest arrive with the render rollout, and
     * only the first set may appear here, or the admin would offer controls
     * for storage keys that do not exist.
     */
    const exposed = sections.flatMap((s) =>
      Object.values(s.fields)
        .map((f) => f.media?.mediaSlotId)
        .filter((id): id is string => typeof id === 'string'),
    )
    const exposedSet = new Set(exposed)
    const mediaGroups: ManifestMediaGroup[] = MEDIA_GROUPS.filter((g) => g.route === route.key).map((g) => ({
      groupId: g.groupId,
      section: g.section,
      wholeSlotId: g.wholeSlotId,
      layerSlotIds: [...g.layerSlotIds],
      precedence: g.precedence,
      preserveLayerValues: g.preserveLayerValues,
      plannedSlotIds: [g.wholeSlotId, ...g.layerSlotIds].filter((id) => !exposedSet.has(id)),
    }))

    const capability: RouteCapability = Array.isArray(mediaOnly)
      ? 'media'
      : editable
        ? 'content'
        : MEDIA_SLOTS.some((s) => s.route === route.key && s.routeCapability === 'media')
          ? 'media'
          : 'review'

    /*
     * A media-only route may not declare a single non-media field. Caught at
     * BUILD time rather than by the server refusing writes later: the manifest
     * is generated from these section files, so a text field here is an author
     * mistake with an obvious fix, not a runtime condition to degrade around.
     */
    if (capability === 'media') {
      const MEDIA_TYPES = new Set(['image', 'imageAlt', 'decorative'])
      const MEDIA_SIBLING = /(DisplayMode|FocalX|FocalY|VisualMode)$/
      for (const section of sections) {
        for (const [key, field] of Object.entries(section.fields)) {
          if (!MEDIA_TYPES.has(field.type) && !MEDIA_SIBLING.test(key)) {
            throw new Error(`content manifest: media-only route "${route.key}" declares non-media field ${section.key}.${key}`)
          }
        }
      }
    }

    return {
      key: route.key,
      path: route.path,
      label: entry?.label ?? route.path,
      order,
      // `status` stays the 0.2.x vocabulary Content Studio 0.2.12 understands;
      // `capability` is what P1 made authoritative. A media-only route is
      // `editable` so an older admin lists it, and the server still refuses
      // every non-media key on it.
      status: editable ? 'editable' : 'review',
      // A media-only route earns its badge by exposing a media field, not by
      // being nominated for one. See MEDIA_ONLY_STATUS_LABEL.
      // The badge follows CAPABILITY, and a media-only route earns it by
      // actually exposing a media field — see MEDIA_ONLY_STATUS_LABEL.
      statusLabel:
        capability === 'media'
          ? exposed.length > 0
            ? MEDIA_ONLY_STATUS_LABEL
            : REVIEW_STATUS_LABEL
          : editable
            ? EDITABLE_STATUS_LABEL
            : REVIEW_STATUS_LABEL,
      capability,
      sections,
      mediaGroups,
      mediaSlots: exposed,
    }
  })

  for (const key of Object.keys(EDITABLE)) {
    if (!routes.some((r) => r.key === key)) {
      throw new Error(`content manifest: editable page "${key}" is not in routes.json`)
    }
  }

  return {
    manifestVersion: MANIFEST_VERSION,
    schemaVersion: SCHEMA_VERSION,
    blockedMedia: [...PII_BLOCKED_IMAGE_FILENAMES],
    pages,
  }
}
