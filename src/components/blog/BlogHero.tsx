import { ArrowRight, Calendar } from 'lucide-react'
import { Container } from '@/components/common/primitives'
import { CtaLink } from '@/components/common/Button'
import { GradientHeading, Eyebrow } from '@/components/common/primitives'
import { useGcallsContent } from '@/lib/gcallsContent/useGcallsContent'
import { BLOG_HERO_CONTENT, BLOG_ROUTE } from '@/content/sections/blog'
import { BlogHeroVisual } from './BlogHeroVisual'
import { EditableVisual } from '@/components/common/EditableVisual'
import { readMediaSlot } from '@/lib/gcallsContent/media'
import { PostVisual } from './PostVisual'
import type { WpPost } from '@/lib/wp/posts'

/**
 * `/blog/` hero — a public magazine masthead, not an editorial brief.
 *
 * ---------------------------------------------------------------------------
 * WHY THIS IS NOT `ResourceHeroSection`
 * ---------------------------------------------------------------------------
 * Every other resource route shares that hero, and it is single-column by
 * design: those pages have no imagery, and a placeholder there would be a
 * fabricated screenshot. The blog is the one resource route that DOES have real
 * pictures and real articles, so it gets its own hero rather than a new image
 * slot on the shared one — which would leave five other pages with an empty
 * right-hand column to fill.
 *
 * The right column holds a real post (sticky first, newest otherwise) whenever
 * WordPress has one, and that post's own image is what appears — the presentation
 * layer never overrides an article's picture. When the install has no posts at
 * all, or the request failed, the column falls back to branded furniture (which
 * an editor may replace with a photograph) rather than to a half-blank row or to
 * something shaped like an article that does not exist.
 */
export function BlogHero({
  featured,
  status,
}: {
  featured: WpPost | null
  status: 'loading' | 'ready' | 'error'
}) {
  /*
   * Hero copy comes from Content Studio, falling back to the source defaults.
   * The words used to be written out here a second time, so an edit in the
   * editor and the string in this file could disagree.
   */
  const hero = useGcallsContent(BLOG_ROUTE, 'hero', BLOG_HERO_CONTENT)

  return (
    <section
      className="w-full pt-24 pb-14 sm:pt-28 sm:pb-20 lg:pt-32 lg:pb-24"
      style={{
        background: 'linear-gradient(180deg, #f5f1fc 0%, #faf9fc 55%, #ffffff 100%)',
      }}
    >
      <Container>
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-14">
          {/*
           * Copy first in the DOM, which is also the reading order on a phone:
           * the requirement is introduction, then the featured article. No
           * `order-*` classes, so the visual order cannot drift from the tab
           * order.
           */}
          <div className="min-w-0">
            <Eyebrow>{hero.eyebrow}</Eyebrow>

            <GradientHeading as="h1" className="mt-5">
              {hero.h1}
            </GradientHeading>

            <p className="mt-5 text-base leading-relaxed text-muted-foreground sm:text-lg">
              {hero.description}
            </p>
          </div>

          {/*
            * The featured article owns this column whenever there IS one, and
            * its image comes from the post — Content Studio never overrides it.
            * The editable visual is only what stands here when WordPress has no
            * featured post to give (an empty archive, or a failed request), so
            * the masthead keeps its two-column composition instead of
            * collapsing to a half-blank row.
            */}
          {featured && status === 'ready' ? (
            <FeaturedCard post={featured} />
          ) : status === 'loading' ? (
            <FeaturedSkeleton />
          ) : (
            <div className="min-w-0">
              <EditableVisual
                media={readMediaSlot(hero, 'visual')}
                className="min-h-[260px] rounded-[20px] sm:min-h-[300px] lg:min-h-[340px]"
              >
                <BlogHeroVisual />
              </EditableVisual>
            </div>
          )}
        </div>
      </Container>
    </section>
  )
}

function FeaturedCard({ post }: { post: WpPost }) {
  const hub = post.hubs[0]
  const date = new Date(post.date)
  const dateLabel = Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })

  return (
    <article className="min-w-0 overflow-hidden rounded-[20px] border border-brand-border bg-white shadow-[0_18px_50px_rgba(103,58,183,0.10)]">
      <PostVisual post={post} priority sizes="(min-width: 1024px) 50vw, 100vw" />

      {/*
        * Natural document flow, and nothing that stretches.
        *
        * No min-height to match the copy column, no `justify-content:
        * space-between`, no `margin-top: auto` on the CTA — the card is as tall
        * as what is in it. Padding steps 20 / 24 / 28px with the viewport, which
        * is also the image-to-content gap because the content block starts
        * immediately under the frame.
        */}
      <div className="p-5 sm:p-6 lg:p-7">
        {hub && (
          <span className="inline-flex w-fit rounded-full bg-brand-light px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-brand">
            {hub.name}
          </span>
        )}

        <h2 className="mt-3 text-[19px] font-bold leading-snug text-foreground sm:text-[22px]">
          {/* WordPress owns the article route, so this is a real permalink, not a router link. */}
          <a href={post.link} className="transition-colors hover:text-brand focus-visible:text-brand">
            {post.title}
          </a>
        </h2>

        {dateLabel && (
          <p className="mt-3 flex items-center gap-2 text-[13px] text-muted-foreground">
            <Calendar size={13} aria-hidden="true" />
            <time dateTime={post.date}>{dateLabel}</time>
          </p>
        )}

        <div className="mt-5 sm:mt-6">
          <CtaLink to={post.link} variant="outline">
            Đọc bài viết
            <ArrowRight size={18} aria-hidden="true" />
          </CtaLink>
        </div>
      </div>
    </article>
  )
}

/** Same shape as the real card, so the hero does not reflow when it arrives. */
function FeaturedSkeleton() {
  return (
    <div
      className="min-w-0 animate-pulse overflow-hidden rounded-[20px] border border-brand-border bg-white"
      aria-hidden="true"
    >
      <div className="aspect-[16/9] w-full bg-brand-light" />
      <div className="space-y-3 p-5 sm:p-6 lg:p-7">
        <div className="h-3 w-28 rounded bg-brand-light" />
        <div className="h-5 w-full rounded bg-brand-light" />
        <div className="h-5 w-3/5 rounded bg-brand-light" />
        <div className="h-10 w-40 rounded-[10px] bg-brand-light" />
      </div>
    </div>
  )
}
