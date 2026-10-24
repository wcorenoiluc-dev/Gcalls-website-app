/**
 * Content manifest types — the shared contract between the React Shell build
 * (which GENERATES `content-manifest.json`) and Gcalls Content Studio (which
 * READS it). See docs/content-studio/CONTRACT-0.2.0.md §1.
 */

/*
 * Manifest 3 adds route capability, media groups and per-slot media metadata.
 * It is purely additive: every key Content Studio 0.2.12 reads is still there,
 * with the same value, so an older plugin against a newer manifest keeps
 * working and simply sees no groups.
 *
 * SCHEMA_VERSION stays 2 on purpose. It describes the STORED record, and P1
 * changes no storage key, no stored shape and no stored value — a bump would
 * tell every existing row it needs a migration it does not need.
 */
export const MANIFEST_VERSION = 3
export const SCHEMA_VERSION = 2

export type FieldType =
  | 'text'
  | 'textarea'
  | 'richtext'
  | 'url'
  | 'ctaLabel'
  | 'select'
  | 'toggle'
  | 'image'
  | 'imageAlt'
  | 'decorative'
  | 'number'
  | 'checklist'
  | 'repeater'
  | 'cards'
  | 'testimonials'

export interface SelectOption {
  value: string
  label: string
}

/**
 * P1 media-group metadata, attached to every `image` field the manifest
 * declares. It is DECLARED metadata, not a reading of the field's position:
 * `slotKind` and the page's `mediaGroups` decide precedence, so reordering
 * fields, sections or pages cannot change what renders.
 */
export interface MediaSlotMeta {
  mediaSlotId: string
  visualRole: string
  groupId: string | null
  slotKind: 'single' | 'whole' | 'layer'
  defaultDisplayMode: 'cover' | 'contain' | 'natural'
  fallbackOwner: string
  routeCapability: RouteCapability
}

export interface Field {
  type: FieldType
  label: string
  help?: string
  required?: boolean
  maxLen?: number
  maxItems?: number
  options?: SelectOption[]
  /** `number` only: inclusive bounds and the value an unset field means. */
  min?: number
  max?: number
  default?: number | string
  /** Item schema for repeater/cards/testimonials. Never contains list types. */
  item?: Record<string, Field>
  /** `image` fields only. See MediaSlotMeta. */
  media?: MediaSlotMeta
}

export type FieldMap = Record<string, Field>

/**
 * Per-field overrides an author may declare beside `defaults`: a full Field
 * replaces inference; a partial one (e.g. `{ label }` or `{ type: 'richtext' }`)
 * is merged over the inferred field. `item` overrides nest the same way.
 */
export type FieldOverride = Partial<Omit<Field, 'item'>> & {
  item?: Record<string, Partial<Field>>
}
export type FieldOverrides = Record<string, FieldOverride>

export interface ContentImage {
  id: number
  url: string
  width: number
  height: number
  filename: string
}

export interface SectionDef<T extends object = object> {
  key: string
  label: string
  previewSelector: string
  /** The React default content object — referenced, never copied. */
  defaults: T
  /** Optional inference overrides (labels, richtext, help, select options). */
  fields?: FieldOverrides
  /**
   * WordPress-owned data this section RENDERS but must never STORE.
   *
   * `/blog/` shows posts and hub terms that live in WordPress and change when
   * an editor publishes a post — copying them into a published override would
   * freeze the archive at whatever it happened to contain that afternoon.
   * Naming them here lets the schema audit fail if a field with one of these
   * names ever appears, instead of that rule living only in a comment.
   */
  dynamic?: readonly string[]
  /**
   * Repeater sub-fields that are codes, not copy (`items[].n`, `platforms[].id`):
   * React keys or identifiers no visitor ever sees. They are stripped from the
   * manifest, so the editor has no control for them and Content Studio's
   * repeater sanitizer drops them from any payload. The page keeps rendering
   * from the source constant. See STRUCTURAL_KEYS in manifest.ts.
   */
  structural?: readonly string[]
}

export interface ManifestSection {
  key: string
  label: string
  order: number
  previewSelector: string
  fields: FieldMap
  defaults: Record<string, unknown>
  /** Runtime WordPress data this section renders; never editable. See SectionDef. */
  dynamic?: readonly string[]
}

export type PageStatus = 'editable' | 'review'

/**
 * What a route may be edited FOR, which is a different question from whether
 * it has a content schema.
 *
 *   content — full schema: text, CTAs, SEO, arrays and media
 *   media   — images only; the server refuses every other key
 *   review  — read-only
 *
 * A `media` route is not a lesser `content` route. It is a route whose copy is
 * owned elsewhere and whose pictures are not, and the server enforces that
 * rather than trusting the admin to hide the other controls.
 */
export type RouteCapability = 'content' | 'media' | 'review'

export interface ManifestPage {
  key: string
  path: string
  label: string
  order: number
  status: PageStatus
  statusLabel: string
  capability: RouteCapability
  sections: ManifestSection[]
  /** Composite groups on this route, whole-over-layers. Empty for most routes. */
  mediaGroups: ManifestMediaGroup[]
  /** Media slot ids this route EXPOSES today — the editable ones, not the planned ones. */
  mediaSlots: string[]
}

export interface ManifestMediaGroup {
  groupId: string
  section: string
  wholeSlotId: string
  layerSlotIds: string[]
  precedence: 'whole-over-layers'
  preserveLayerValues: true
  /** Slot ids of this group that are not editable fields yet. Declared, so the gap is visible. */
  plannedSlotIds: string[]
}

export interface ContentManifest {
  manifestVersion: number
  schemaVersion: number
  blockedMedia: string[]
  pages: ManifestPage[]
}

/**
 * Label for a route React Shell renders but Content Studio cannot edit yet.
 *
 * It was "Đang kiểm tra giao diện", which reads as "something is wrong with
 * this page". Nothing is wrong: the page renders normally in public; it simply
 * has no content schema, section definitions, editable fields or preview
 * selectors declared. The label now says that.
 */
export const REVIEW_STATUS_LABEL = 'Chưa cấu hình chỉnh sửa'
export const EDITABLE_STATUS_LABEL = 'Có thể chỉnh sửa'

/**
 * Badge for a media-only route — shown only once the route actually exposes a
 * media field. A route whose capability is `media` but which exposes nothing
 * yet keeps the review label, because a badge promising picture editing above
 * a page with no picture control is a worse lie than a dull accurate one.
 */
export const MEDIA_ONLY_STATUS_LABEL = 'CÓ THỂ CHỈNH ẢNH'
