import { FileText } from 'lucide-react'
import type { WpPost } from '@/lib/wp/posts'

/**
 * The image area of a post, in the hero and on every card.
 *
 * ---------------------------------------------------------------------------
 * WHY THIS OWNS ITS FRAME, AND WHY THE IMAGE IS ABSOLUTE
 * ---------------------------------------------------------------------------
 * `h-full` on the image did NOT fill the 16:9 frame. The bundle carries an
 * UNLAYERED reset — `img,video,canvas{max-width:100%;height:auto}` — while the
 * `.h-full` utility lives in `@layer utilities`, and an unlayered declaration
 * beats every layered one no matter how specific. So `height:auto` won, the
 * image took its own aspect from the `width`/`height` attributes WordPress
 * reports, and the rest of the frame stayed blank.
 *
 * Measured live before the fix, at 1440: the featured image was 768x240
 * intrinsic — a 3.2:1 banner, not 16:9 — so it rendered 578x181 inside a 578x325
 * frame and left a 145px white band under it. Every grid card with an image had
 * the same defect at 97px. That band is the "abnormal whitespace": it was inside
 * the picture, not between the picture and the copy, which is why trimming
 * paddings would never have found it.
 *
 * Two things had to be true for the picture to fill the frame, and the first
 * attempt only got one of them:
 *
 *  1. `position: absolute; inset: 0` — so the box is laid out against the frame.
 *  2. a height that actually WINS. `inset: 0` alone does not stretch an image:
 *     a REPLACED element with `height: auto` keeps its intrinsic height and the
 *     `bottom` offset is simply ignored as over-constrained. Measured: with
 *     `inset: 0` in place the image still rendered 387px tall inside a 218px
 *     frame, and only an explicit `height: 100%` brought it to 218.
 *
 * The 100% is an inline style rather than the `h-full` utility because an
 * unlayered author rule outranks every layered one; inline styles are the one
 * thing above both, and they say what is meant without `!important` spreading
 * through the stylesheet. `object-fit: cover` then crops as intended.
 *
 * The frame lives here rather than in each caller so the two call sites cannot
 * drift apart again.
 */
export function PostVisual({
  post,
  className = '',
  sizes,
  priority = false,
}: {
  post: WpPost
  /** Extra classes for the FRAME, not the image. */
  className?: string
  sizes?: string
  /** The hero's image is above the fold; cards below it stay lazy. */
  priority?: boolean
}) {
  return (
    <div className={`relative aspect-[16/9] w-full overflow-hidden ${className}`}>
      {post.image ? (
        <img
          src={post.image.src}
          alt={post.image.alt}
          width={post.image.width}
          height={post.image.height}
          sizes={sizes}
          loading={priority ? 'eager' : 'lazy'}
          decoding={priority ? 'sync' : 'async'}
          fetchPriority={priority ? 'high' : undefined}
          className="absolute inset-0 object-cover"
          style={{ height: '100%', width: '100%' }}
        />
      ) : (
        <Fallback post={post} />
      )}
    </div>
  )
}

/**
 * The no-image case.
 *
 * Only 6 of the 18 published posts carry a featured image — measured against the
 * live install. The other 12 used to render an empty lilac panel holding one
 * small icon, which read as a large blank area. It carries the post's own title
 * instead; nothing is invented.
 *
 * `aria-hidden` because the text repeats the link next to it, so announcing it
 * would make every fallback card read its title twice.
 */
function Fallback({ post }: { post: WpPost }) {
  return (
    <div
      className="absolute inset-0 flex flex-col justify-end gap-2 p-5"
      style={{
        background: 'linear-gradient(135deg, #f2ecfb 0%, #e6dcf7 45%, #d9ccf2 100%)',
      }}
      aria-hidden="true"
    >
      <FileText size={20} className="text-brand/70" aria-hidden="true" />
      {/* Title only, no hub name: the card already shows a hub chip directly
        * underneath, and printing the hub twice within 100px reads as a
        * rendering fault rather than as emphasis. */}
      <span className="line-clamp-3 text-[15px] font-bold leading-snug text-brand-dark">
        {post.title}
      </span>
    </div>
  )
}
