import { FileText } from 'lucide-react'
import type { WpPost } from '@/lib/wp/posts'

/**
 * The image area of a post, in the hero and on every card.
 *
 * ---------------------------------------------------------------------------
 * WHY THE FALLBACK IS NOT AN EMPTY PANEL
 * ---------------------------------------------------------------------------
 * Only 6 of the 18 published posts carry a featured image — measured against
 * the live install, not assumed. The other 12 rendered a 16:9 block of
 * `bg-brand-light` holding a single small icon, which is what reads on the page
 * as "a large empty lilac area between the image and the content". It was not a
 * layout bug: it was the fallback itself.
 *
 * So the fallback now CARRIES the same information the card would otherwise
 * have wasted that space on — the hub it belongs to and its title — on the
 * brand gradient. Nothing is invented: both strings come from the post.
 *
 * The image path is unchanged and still wins whenever WordPress has one.
 */
export function PostVisual({
  post,
  className = '',
  sizes,
  priority = false,
}: {
  post: WpPost
  className?: string
  sizes?: string
  /** The hero's image is above the fold; cards below it stay lazy. */
  priority?: boolean
}) {
  if (post.image) {
    return (
      <img
        src={post.image.src}
        alt={post.image.alt}
        width={post.image.width}
        height={post.image.height}
        sizes={sizes}
        loading={priority ? 'eager' : 'lazy'}
        decoding={priority ? 'sync' : 'async'}
        fetchPriority={priority ? 'high' : undefined}
        className={`h-full w-full object-cover ${className}`}
      />
    )
  }

  return (
    /*
     * `aria-hidden` on the decoration only — the text inside is a REPEAT of the
     * link text next to it, so announcing it again would make every fallback
     * card read its title twice.
     */
    <div
      className={`flex h-full w-full flex-col justify-end gap-2 p-5 ${className}`}
      style={{
        background:
          'linear-gradient(135deg, #f2ecfb 0%, #e6dcf7 45%, #d9ccf2 100%)',
      }}
      aria-hidden="true"
    >
      {/*
        * Title only, no hub name. The card already shows a hub chip directly
        * underneath, and printing the hub twice within 100px reads as a
        * rendering fault rather than as emphasis — the archive guard counts
        * hub labels per card and caught the duplication.
        */}
      <FileText size={20} className="text-brand/70" aria-hidden="true" />
      <span className="line-clamp-3 text-[15px] font-bold leading-snug text-brand-dark">
        {post.title}
      </span>
    </div>
  )
}
