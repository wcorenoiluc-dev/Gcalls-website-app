/**
 * The React half of the media contract (Content Studio 0.2.10, M2).
 *
 * WordPress resolves an attachment ID into the object described here and
 * embeds it in the route payload; this module only reads it. Nothing in the
 * browser ever decides what a URL is — if a value arrives without a usable
 * `url`, the caller renders its built-in visual instead. That is the whole
 * fallback story: there is no retry, no placeholder fetch, no broken `<img>`.
 *
 * It also reads the LEGACY 0.2.9 shape `{id,url,width,height,filename}`, which
 * is what a live row still holds. A legacy value has no display mode, so it
 * resolves to `natural` — exactly how it rendered before this release.
 */

export type DisplayMode = 'cover' | 'contain' | 'natural'
export type VisualMode = 'default' | 'media'
export type AttachmentStatus = 'ok' | 'missing' | 'blocked' | 'unsupported_mime'

export interface ResolvedMedia {
  attachmentId: number
  url: string
  width: number
  height: number
  filename: string
  mime: string
  srcset: string
  sizes: string
  attachmentStatus: AttachmentStatus
  alt: string
  decorative: boolean
  displayMode: DisplayMode
  focalPoint: { x: number; y: number }
  visualMode: VisualMode
}

const DISPLAY_MODES: readonly DisplayMode[] = ['cover', 'contain', 'natural']
const VISUAL_MODES: readonly VisualMode[] = ['default', 'media']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function num(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function clamp01to100(value: unknown): number {
  return Math.max(0, Math.min(100, Math.round(num(value, 50))))
}

/**
 * Normalises a stored/resolved media value. Returns null when there is nothing
 * renderable — no value, no attachment, or an attachment WordPress reported as
 * unusable. Callers treat null as "use the built-in visual", so a deleted
 * attachment and an empty field converge on the same safe outcome on screen
 * even though the editor tells them apart.
 */
export function readMedia(
  value: unknown,
  fallbackDisplayMode: DisplayMode = 'natural',
  /**
   * The section's other fields, so the sibling keys can be read directly.
   *
   * WordPress normally folds `<key>Alt`, `<key>DisplayMode`, `<key>FocalX/Y`
   * and `<key>VisualMode` into the media object before it ever reaches the
   * browser. The live preview does not: it pushes the editor's UNSAVED field
   * values straight over postMessage, with no server round trip to fold
   * anything. Reading the siblings here too is what makes dragging the focal
   * slider or switching display mode visible in the preview instead of only
   * after a publish.
   */
  siblings?: { alt?: unknown; decorative?: unknown; displayMode?: unknown; focalX?: unknown; focalY?: unknown; visualMode?: unknown },
): ResolvedMedia | null {
  if (!isRecord(value)) return null

  const url = typeof value.url === 'string' ? value.url : ''
  if (url === '') return null

  const status = value.attachmentStatus
  const attachmentStatus: AttachmentStatus =
    status === 'missing' || status === 'blocked' || status === 'unsupported_mime' ? status : 'ok'
  if (attachmentStatus !== 'ok') return null

  const id = num(value.attachmentId, num(value.id, 0))
  if (id <= 0) return null

  // Resolved value first, unresolved sibling second, declared fallback last.
  const pick = (resolved: unknown, sibling: unknown, allowed: readonly string[]): string | undefined => {
    if (typeof resolved === 'string' && allowed.includes(resolved)) return resolved
    if (typeof sibling === 'string' && allowed.includes(sibling)) return sibling
    return undefined
  }

  const displayMode = (pick(value.displayMode, siblings?.displayMode, DISPLAY_MODES) ?? fallbackDisplayMode) as DisplayMode
  const visualMode = (pick(value.visualMode, siblings?.visualMode, VISUAL_MODES) ?? 'media') as VisualMode

  const focal = isRecord(value.focalPoint) ? value.focalPoint : {}
  const focalX = focal.x !== undefined ? focal.x : siblings?.focalX
  const focalY = focal.y !== undefined ? focal.y : siblings?.focalY
  const decorative = value.decorative === true || siblings?.decorative === true

  return {
    attachmentId: id,
    url,
    width: num(value.width, 0),
    height: num(value.height, 0),
    filename: typeof value.filename === 'string' ? value.filename : '',
    mime: typeof value.mime === 'string' ? value.mime : '',
    srcset: typeof value.srcset === 'string' ? value.srcset : '',
    sizes: typeof value.sizes === 'string' ? value.sizes : '',
    attachmentStatus,
    // A decorative image carries no alt by policy; the server already blanks
    // it, and blanking again here means a mislabelled row cannot leak a
    // filename into the accessibility tree.
    alt: decorative ? '' : typeof value.alt === 'string' && value.alt !== '' ? value.alt : typeof siblings?.alt === 'string' ? siblings.alt : '',
    decorative,
    displayMode,
    focalPoint: { x: clamp01to100(focalX), y: clamp01to100(focalY) },
    visualMode,
  }
}

/**
 * True when the section should render the editor's attachment rather than its
 * own code-rendered mockup. A mockup-backed slot stays on its component until
 * the editor explicitly switches to `media` AND supplies a usable image, so a
 * half-finished edit never blanks a product visual.
 */
export function usesMedia(media: ResolvedMedia | null): media is ResolvedMedia {
  return media !== null && media.visualMode === 'media'
}

/** `object-position` for a cover crop; meaningless in the other two modes. */
export function focalPosition(media: ResolvedMedia): string | undefined {
  if (media.displayMode !== 'cover') return undefined
  return `${media.focalPoint.x}% ${media.focalPoint.y}%`
}

/**
 * Reads the media slot `key` out of a section's content, siblings included.
 *
 * This is what components call. Passing the whole section (rather than just
 * `content[key]`) is what lets the sibling keys reach the reader, which is both
 * how live preview stays live and how the schema audit can see that every
 * declared field is genuinely consumed.
 */
export function readMediaSlot(
  content: Record<string, unknown> | object,
  key: string,
  fallbackDisplayMode: DisplayMode = 'natural',
): ResolvedMedia | null {
  const c = content as Record<string, unknown>
  return readMedia(c[key], fallbackDisplayMode, {
    alt: c[`${key}Alt`],
    decorative: c[`${key}Decorative`],
    displayMode: c[`${key}DisplayMode`],
    focalX: c[`${key}FocalX`],
    focalY: c[`${key}FocalY`],
    visualMode: c[`${key}VisualMode`],
  })
}
