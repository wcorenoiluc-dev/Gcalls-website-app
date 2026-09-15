import { useMemo } from 'react'
import { SITE_ORIGIN } from '@/config/seo'
import { BLOG, buildResourceJsonLd } from '@/data/resources'
import '@/styles/pages-intl-industries-resources.css'
import { ResourcePageLayout } from '@/components/resources/sections'
import { BlogCategorySection } from '@/components/resources/bodies'
import { WpBlogArchive } from '@/components/blog/WpBlogArchive'

/**
 * `/blog/` — the archive.
 *
 * `WpBlogArchive` reads PUBLISHED posts from the WordPress REST API at runtime
 * and renders distinct loading / error / empty / ready states. It replaces the
 * previous static list, which — having nothing publishable to show — explained
 * why the blog was empty. An archive must never do that.
 *
 * The category section below the list stays: it publishes the editorial scope,
 * which is a different thing from the article list and is still useful next to
 * it. Its copy no longer claims the list is empty.
 *
 * There is deliberately no `status` block here any more. Grouping comes from
 * the `gcalls_hub` taxonomy rather than `category` — see `src/lib/wp/posts.ts`.
 *
 * Structured data stays BreadcrumbList + FAQPage. Still no `Article` or
 * `BlogPosting` node: the archive is not an article, and WordPress emits the
 * per-article nodes on the article permalinks it owns.
 *
 * Exactly one H1, in the hero.
 */
export function BlogPage() {
  const jsonLd = useMemo(() => buildResourceJsonLd(BLOG, SITE_ORIGIN), [])

  return (
    <div data-page="blog">
      <ResourcePageLayout content={BLOG} jsonLd={jsonLd}>
        <WpBlogArchive />
        <BlogCategorySection content={BLOG} />
      </ResourcePageLayout>
    </div>
  )
}
