import { useState, type ReactNode } from 'react'
import { focalPosition, usesMedia, type ResolvedMedia } from '@/lib/gcallsContent/media'

/**
 * One editor-supplied image, or the section's own visual — never nothing.
 *
 * Every media-enabled visual on the site renders through this component, so
 * the four rules that matter are enforced once instead of per section:
 *
 *  1. `default` wins on doubt. Unless the editor switched the slot to `media`
 *     AND the attachment resolved, `children` (the code mockup, the branded
 *     panel, the built-in illustration) is what renders.
 *  2. A load failure is not a broken image. If the file 404s in the browser
 *     after WordPress said it was fine, the component falls back to `children`
 *     on the spot rather than leaving a torn-image icon in the layout.
 *  3. `contain` never crops. Product UI is unreadable when cropped, so a
 *     screenshot slot uses `contain` and gets letterboxing instead.
 *  4. `cover` crops on purpose, and the focal point decides where. That is the
 *     only mode in which `object-position` means anything.
 *
 * `natural` is for an image that should sit at its own proportions in the
 * flow — the legacy home hero, which predates display modes, resolves here.
 */
export function EditableVisual({
  media,
  children,
  className = '',
  /** Passed to the `<img>` only; the fallback child sizes itself. */
  imgClassName = '',
  priority = false,
}: {
  media: ResolvedMedia | null
  children: ReactNode
  className?: string
  imgClassName?: string
  priority?: boolean
}) {
  const [failed, setFailed] = useState(false)

  if (!usesMedia(media) || failed) {
    return <>{children}</>
  }

  const { displayMode } = media
  const fitted = displayMode === 'cover' || displayMode === 'contain'

  return (
    <img
      src={media.url}
      // Only pass srcset when WordPress actually generated alternates; an
      // empty attribute makes some browsers skip the `src` entirely.
      srcSet={media.srcset || undefined}
      sizes={media.srcset ? media.sizes || undefined : undefined}
      width={media.width || undefined}
      height={media.height || undefined}
      alt={media.decorative ? '' : media.alt}
      aria-hidden={media.decorative || undefined}
      loading={priority ? 'eager' : 'lazy'}
      decoding={priority ? 'sync' : 'async'}
      fetchPriority={priority ? 'high' : undefined}
      onError={() => setFailed(true)}
      data-editable-visual={displayMode}
      className={`block ${fitted ? 'h-full w-full' : 'h-auto w-full'} ${imgClassName} ${className}`}
      style={{
        objectFit: fitted ? displayMode : undefined,
        objectPosition: focalPosition(media),
      }}
    />
  )
}
