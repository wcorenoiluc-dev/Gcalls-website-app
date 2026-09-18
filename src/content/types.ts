/**
 * Content manifest types — the shared contract between the React Shell build
 * (which GENERATES `content-manifest.json`) and Gcalls Content Studio (which
 * READS it). See docs/content-studio/CONTRACT-0.2.0.md §1.
 */

export const MANIFEST_VERSION = 2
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

export interface ManifestPage {
  key: string
  path: string
  label: string
  order: number
  status: PageStatus
  statusLabel: string
  sections: ManifestSection[]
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
