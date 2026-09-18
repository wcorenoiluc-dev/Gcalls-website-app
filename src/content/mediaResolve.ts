/**
 * Precedence for a media group (P1, rules 1–7).
 *
 * A composite visual — the home hero stage, the CRM capabilities stage — can be
 * replaced two ways: one image for the WHOLE stage, or one image per LAYER. The
 * two are not alternatives an editor picks between; both sets of values exist at
 * once and this module decides, every render, which of them the page shows.
 *
 * The decision is made from DECLARED metadata only: `group.precedence` and each
 * slot's `slotKind`. Nothing reads array position, manifest order or render
 * order, because all three are free to change for reasons that have nothing to
 * do with what should be on screen — and a contract that quietly depends on
 * them breaks the day someone alphabetises a file.
 *
 * Removal is storage, not a mode. A layer's value is kept while whole media is
 * active (rule 2), so clearing the whole slot restores exactly the layers that
 * were configured before it (rule 3) rather than an empty stage. Clearing ONE
 * layer restores that layer's own mockup and nothing else (rule 4).
 *
 * An unusable image is the same as no image, and fails at its own level: a
 * deleted or blocked WHOLE falls through to the layers (rule 5), a deleted or
 * blocked LAYER falls through to that layer's mockup while its siblings keep
 * their images (rule 6). WordPress reports the attachment's state and
 * `readMediaSlot` returns null for anything it cannot render, so "invalid" is
 * never something this module has to detect on its own.
 */
import { readMediaSlot, usesMedia, type DisplayMode, type ResolvedMedia } from '@/lib/gcallsContent/media'
import { groupById, slotById, type MediaGroup, type MediaSlot } from './mediaContract'

export type RenderSource = 'media' | 'fallback'

export interface ResolvedSlot {
  mediaSlotId: string
  slotKind: MediaSlot['slotKind']
  /** What renders: the editor's image, or the slot's own component. */
  source: RenderSource
  media: ResolvedMedia | null
  /** The component to render when `source` is 'fallback'. Never empty. */
  fallbackOwner: string
}

export interface ResolvedGroup {
  groupId: string
  /** 'whole' when one image covers the stage, 'layers' when the composition renders. */
  render: 'whole' | 'layers'
  whole: ResolvedSlot
  /** Always present and always in contract order — rule 2: layer values survive an active whole. */
  layers: ResolvedSlot[]
}

/** Section content as Content Studio stores it: slot keys plus their sibling keys. */
export type SectionContent = Record<string, unknown> | object

function resolveOne(slot: MediaSlot, content: SectionContent): ResolvedSlot {
  const media = readMediaSlot(content, slot.key, slot.defaultDisplayMode as DisplayMode)
  return {
    mediaSlotId: slot.mediaSlotId,
    slotKind: slot.slotKind,
    source: usesMedia(media) ? 'media' : 'fallback',
    media: usesMedia(media) ? media : null,
    fallbackOwner: slot.fallbackOwner,
  }
}

/** A slot outside any group. Its own image or its own component — there is no third outcome. */
export function resolveSlot(mediaSlotId: string, content: SectionContent): ResolvedSlot | null {
  const slot = slotById(mediaSlotId)
  return slot ? resolveOne(slot, content) : null
}

/**
 * Resolves one group against a section's stored content.
 *
 * Returns the layers whatever the outcome. A caller that renders `whole` still
 * receives them, because "what is stored" and "what is drawn" are different
 * questions and only the second one is decided here.
 */
export function resolveGroup(groupId: string, content: SectionContent): ResolvedGroup | null {
  const group = groupById(groupId)
  if (!group) return null
  return resolveGroupDef(group, content)
}

export function resolveGroupDef(group: MediaGroup, content: SectionContent): ResolvedGroup | null {
  const wholeSlot = slotById(group.wholeSlotId)
  if (!wholeSlot) return null

  const whole = resolveOne(wholeSlot, content)
  const layers = group.layerSlotIds
    .map((id) => slotById(id))
    .filter((s): s is MediaSlot => Boolean(s))
    .map((s) => resolveOne(s, content))

  /*
   * The only branch in the module, and it reads the declared precedence rather
   * than assuming it. 'whole-over-layers' is the only value the contract emits
   * today; an unknown one must not silently mean "whole wins".
   */
  const wholeWins = group.precedence === 'whole-over-layers' && whole.source === 'media'

  return { groupId: group.groupId, render: wholeWins ? 'whole' : 'layers', whole, layers }
}
