import { useMemo, useState } from 'react'
import { SITE_ORIGIN } from '@/config/seo'
import { BLOG, buildResourceJsonLd } from '@/data/resources'
import '@/styles/pages-intl-industries-resources.css'
import { ResourcePageLayout } from '@/components/resources/sections'
import { WpBlogArchive } from '@/components/blog/WpBlogArchive'
import { BlogHero } from '@/components/blog/BlogHero'
import { fetchFeaturedPost, type WpPost } from '@/lib/wp/posts'
import { useWpResource } from '@/lib/wp/useWpResource'
import { useGcallsContent } from '@/lib/gcallsContent/useGcallsContent'
import { BLOG_FAQ_DEFAULTS, BLOG_ROUTE } from '@/content/sections/blog'

/**
 * `/blog/` — the public archive.
 *
 * The featured post is fetched HERE rather than inside the hero, because two
 * components need the same answer: the hero shows it, and the list must leave
 * it out. Fetching it twice would risk the two disagreeing and printing the
 * same article in both places, which reads as a duplicate rather than as
 * emphasis.
 *
 * Everything on this page comes from WordPress at runtime — posts, hubs, dates,
 * images and permalinks. Nothing about an article is authored in this
 * repository, and nothing is invented when a field is missing.
 *
 * Two sections are deliberately absent. "MỤC ĐÍCH VÀ ĐỐI TƯỢNG" described the
 * publication's intended readers in personas, and "Phạm vi biên tập" listed the
 * editorial categories — both are statements about how the blog is commissioned,
 * on a page whose readers came to read. Neither is replaced: the hub filter in
 * the toolbar already lets a reader browse by topic, so a "Chủ đề nổi bật"
 * section would be the same control twice, added only to fill the space they
 * left.
 *
 * Structured data stays BreadcrumbList + FAQPage. Still no `Article` or
 * `BlogPosting` node: the archive is not an article, and WordPress emits the
 * per-article nodes on the permalinks it owns.
 *
 * Exactly one H1, in the hero.
 */
export function BlogPage() {
  /*
   * FAQ and the closing CTA are editable; the structured data is built from the
   * SAME object the accordion renders.
   *
   * That is the condition for exposing an FAQ at all. `buildResourceJsonLd`
   * emits a FAQPage node from these questions, so reading the published
   * override in one place and the source default in the other would let the
   * answer on screen and the answer in the markup drift apart silently. Merging
   * first, then deriving both, makes that impossible rather than merely
   * unlikely.
   */
  const faq = useGcallsContent(BLOG_ROUTE, 'faq', BLOG_FAQ_DEFAULTS)
  const finalCta = useGcallsContent(BLOG_ROUTE, 'finalCta', BLOG.finalCta)

  const content = useMemo(
    () => ({ ...BLOG, faq: faq.items, faqTitle: faq.h2, finalCta }),
    [faq.items, faq.h2, finalCta],
  )
  const jsonLd = useMemo(() => buildResourceJsonLd(content, SITE_ORIGIN), [content])

  /*
   * The featured post is its own resource, on its own clock.
   *
   * It used to drive a page-wide `status` that the article list waited on, so a
   * featured request that never answered stopped the list being requested at
   * all. Now it can stall, fail or come back empty and the archive below is
   * unaffected — it starts at the same moment and finishes on its own terms.
   */
  const featuredResource = useWpResource<WpPost | null>(
    (signal) => fetchFeaturedPost(signal),
    [],
    { isEmpty: (p) => p === null },
  )

  const ownFeatured =
    featuredResource.state.status === 'success' ? featuredResource.state.data : null

  /*
   * A stand-in from the list, for when the hero's own request does not arrive.
   *
   * WordPress's answer to "which post should lead" is a sticky post, and asking
   * for it is right — but a request that stalls must not leave a grey box at the
   * top of the page for twelve seconds while nine real articles sit below it.
   * The newest post the list already received is a sound second answer, and it
   * costs no extra request.
   *
   * It is only USED when the hero has nothing of its own, so a successful
   * featured post always wins.
   */
  const [fallbackPost, setFallbackPost] = useState<WpPost | null>(null)
  const featured = ownFeatured ?? fallbackPost

  /*
   * What the hero shows while, or instead of, waiting.
   *
   * `loading` only while the request is genuinely outstanding. A timeout or an
   * error becomes `error`, which the hero renders as its one-column form rather
   * than an empty frame — and `empty` (the install has no sticky post and no
   * posts at all) is the same thing to look at, so it maps there too.
   */
  /*
   * `loading` only while there is genuinely nothing to show. Once a stand-in
   * has arrived the hero is ready, whatever its own request is still doing.
   */
  const heroStatus: 'loading' | 'ready' | 'error' = featured
    ? 'ready'
    : featuredResource.state.status === 'loading' || featuredResource.state.status === 'idle'
      ? 'loading'
      : 'error'

  return (
    <div data-page="blog">
      <ResourcePageLayout
        content={content}
        jsonLd={jsonLd}
        hero={<BlogHero featured={featured} status={heroStatus} />}
        showPurpose={false}
      >
        {/*
          * Started immediately, independently of the hero. `excludeId` arrives
          * late and only hides a duplicate card; it never delays the request.
          */}
        <WpBlogArchive excludeId={featured?.id ?? null} onFirstPost={setFallbackPost} />
      </ResourcePageLayout>
    </div>
  )
}
