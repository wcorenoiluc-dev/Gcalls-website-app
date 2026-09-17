import { useEffect, useMemo, useState } from 'react'
import { SITE_ORIGIN } from '@/config/seo'
import { BLOG, buildResourceJsonLd } from '@/data/resources'
import '@/styles/pages-intl-industries-resources.css'
import { ResourcePageLayout } from '@/components/resources/sections'
import { WpBlogArchive } from '@/components/blog/WpBlogArchive'
import { BlogHero } from '@/components/blog/BlogHero'
import { fetchFeaturedPost, type WpPost } from '@/lib/wp/posts'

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
  const jsonLd = useMemo(() => buildResourceJsonLd(BLOG, SITE_ORIGIN), [])
  const [featured, setFeatured] = useState<WpPost | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    const ac = new AbortController()
    fetchFeaturedPost(ac.signal)
      .then((post) => {
        setFeatured(post)
        setStatus('ready')
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        // The list below renders its own error state; the hero simply falls
        // back to one column rather than showing an empty frame.
        setStatus('error')
      })
    return () => ac.abort()
  }, [])

  return (
    <div data-page="blog">
      <ResourcePageLayout
        content={BLOG}
        jsonLd={jsonLd}
        hero={<BlogHero featured={featured} status={status} />}
        showPurpose={false}
      >
        {/*
          * The list waits for the featured post before it runs, so the exclusion
          * is applied on the FIRST request rather than after a visible reshuffle.
          * It stays mounted while it waits, showing its skeleton.
          */}
        <WpBlogArchive excludeId={featured?.id ?? null} ready={status !== 'loading'} />
      </ResourcePageLayout>
    </div>
  )
}
