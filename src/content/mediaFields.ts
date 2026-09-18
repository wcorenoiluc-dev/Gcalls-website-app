/**
 * One media slot, expressed as the sibling-key group Content Studio 0.2.10
 * expects (M2). Sections call this instead of hand-writing six fields, so a
 * new media-enabled section cannot invent a seventh key spelling or forget the
 * alt field that gates publishing.
 *
 * The key group for a slot named `heroVisual`:
 *
 *   heroVisual             image        the attachment (null = built-in visual)
 *   heroVisualAlt          imageAlt     required unless decorative
 *   heroVisualDecorative   decorative   marks it as carrying no information
 *   heroVisualDisplayMode  select       cover | contain | natural
 *   heroVisualFocalX/Y     number       0..100, only meaningful for cover
 *   heroVisualVisualMode   select       default | media (mockup slots only)
 *
 * `visualMode` is emitted ONLY for a slot backed by a code-rendered mockup.
 * Its presence is what tells the resolver "this slot can sit on its component
 * while still holding an attachment"; a plain photo slot has no second state
 * to be in, and offering the toggle there would be a control that does nothing.
 */
import type { Field, FieldOverride } from './types'

export type MediaSlotKind = 'photo' | 'mockup'

export interface MediaSlotOptions {
  /** Editor-facing name of the slot, e.g. 'Ảnh hero'. */
  label: string
  kind?: MediaSlotKind
  /** How the image fills its frame when the editor has not chosen. */
  displayMode?: 'cover' | 'contain' | 'natural'
  help?: string
}

/** Default values for the group — spread into a section's `defaults`. */
export function mediaSlotDefaults(key: string, options: MediaSlotOptions): Record<string, unknown> {
  const { kind = 'photo', displayMode = kind === 'mockup' ? 'contain' : 'cover' } = options
  const out: Record<string, unknown> = {
    [key]: null,
    [`${key}Alt`]: '',
    [`${key}Decorative`]: false,
    [`${key}DisplayMode`]: displayMode,
    [`${key}FocalX`]: 50,
    [`${key}FocalY`]: 50,
  }
  if (kind === 'mockup') out[`${key}VisualMode`] = 'default'
  return out
}

/** Field overrides for the group — spread into a section's `fields`. */
export function mediaSlotFields(key: string, options: MediaSlotOptions): Record<string, FieldOverride | Field> {
  const { label, kind = 'photo', displayMode = kind === 'mockup' ? 'contain' : 'cover', help } = options

  const fields: Record<string, FieldOverride | Field> = {
    [key]: {
      type: 'image',
      label,
      help:
        help ??
        (kind === 'mockup'
          ? 'Để trống để dùng giao diện mô phỏng dựng sẵn. Ảnh chọn ở đây chỉ hiển thị khi đặt chế độ "Dùng ảnh".'
          : 'Để trống để dùng hình minh hoạ mặc định của section.'),
    },
    [`${key}Alt`]: { type: 'imageAlt', label: `${label} · Alt`, maxLen: 160 },
    [`${key}Decorative`]: { type: 'decorative', label: `${label} · Chỉ trang trí` },
    [`${key}DisplayMode`]: {
      type: 'select',
      label: `${label} · Cách lấp khung`,
      default: displayMode,
      options: [
        { value: 'cover', label: 'Cover — lấp đầy khung, có thể cắt' },
        { value: 'contain', label: 'Contain — hiện trọn ảnh, không cắt' },
        { value: 'natural', label: 'Natural — theo tỉ lệ gốc' },
      ],
    },
    [`${key}FocalX`]: { type: 'number', label: `${label} · Tâm ảnh ngang (%)`, min: 0, max: 100, default: 50, help: 'Chỉ áp dụng khi chọn Cover.' },
    [`${key}FocalY`]: { type: 'number', label: `${label} · Tâm ảnh dọc (%)`, min: 0, max: 100, default: 50, help: 'Chỉ áp dụng khi chọn Cover.' },
  }

  if (kind === 'mockup') {
    fields[`${key}VisualMode`] = {
      type: 'select',
      label: `${label} · Nguồn hiển thị`,
      default: 'default',
      options: [
        { value: 'default', label: 'Giao diện mô phỏng dựng sẵn' },
        { value: 'media', label: 'Dùng ảnh đã chọn' },
      ],
    }
  }

  return fields
}

/** One section's media slots, keyed by slot name. */
export type MediaSlotSpec = Record<string, MediaSlotOptions>

/**
 * Merges a section's media-slot defaults into its locked content object.
 *
 * Both the manifest AND the React component must pass through here. The
 * adapter (`mergeKnown`) keeps only keys present in the defaults it is given,
 * so a slot declared in the manifest but missing from the component's defaults
 * would be silently dropped on the way to the page — a field the editor can
 * set that can never render. Deriving both from one spec makes that class of
 * orphan impossible rather than merely caught by an audit.
 */
export function withMediaSlots<T extends object>(defaults: T, slots: MediaSlotSpec): T & Record<string, unknown> {
  const out: Record<string, unknown> = { ...(defaults as Record<string, unknown>) }
  for (const [key, options] of Object.entries(slots)) {
    Object.assign(out, mediaSlotDefaults(key, options))
  }
  return out as T & Record<string, unknown>
}

/** Field overrides for every slot in a spec. */
export function mediaFieldsFor(slots: MediaSlotSpec): Record<string, FieldOverride | Field> {
  const out: Record<string, FieldOverride | Field> = {}
  for (const [key, options] of Object.entries(slots)) {
    Object.assign(out, mediaSlotFields(key, options))
  }
  return out
}
