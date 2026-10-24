import { ArrowRight, Newspaper } from 'lucide-react'
import { Container, Section, SectionHeader } from '@/components/common/primitives'
import { CtaLink } from '@/components/common/Button'
import { PostCard } from '@/components/blog/WpBlogArchive'
import { fetchPostsPrefix, type WpPostsPage } from '@/lib/wp/posts'
import { useWpResource } from '@/lib/wp/useWpResource'
import { ROUTES } from '@/config/navigation'
import { useGcallsContent } from '@/lib/gcallsContent/useGcallsContent'
import { HOME_BLOG } from './homeContent'

const LATEST = 3

/**
 * Blog — the three newest published posts, read from WordPress on every visit.
 *
 * The posts are WordPress data, never stored content: they change whenever an
 * editor publishes, so only the heading copy is editable here (`dynamic:
 * ['posts']` in the manifest says so). The cards are the archive's own
 * `PostCard`, so the featured image comes from WordPress exactly as on /blog/.
 * While loading, or if WordPress does not answer, the grid is simply absent
 * and the heading and the link to /blog/ still stand — no error copy on the
 * homepage, and never an empty frame.
 */
export function HomeBlogSection() {
  const content = useGcallsContent('/', 'blog', HOME_BLOG)
  const posts = useWpResource<WpPostsPage>((signal) => fetchPostsPrefix({ count: LATEST, signal }), [], {
    isEmpty: (page) => page.posts.length === 0,
  })
  const list = posts.state.status === 'success' ? posts.state.data.posts.slice(0, LATEST) : []
  return (
    <Section ariaLabelledBy="home-blog-heading">
      <Container>
        <div className="flex flex-col items-start gap-6 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeader
            eyebrow={content.badge}
            eyebrowIcon={<Newspaper size={14} aria-hidden="true" />}
            title={content.heading}
            titleId="home-blog-heading"
            lead={content.description}
            align="left"
          />
          <CtaLink to={ROUTES.blog} variant="outline" className="shrink-0">
            {content.ctaLabel}
            <ArrowRight size={18} aria-hidden="true" />
          </CtaLink>
        </div>
        {list.length > 0 && (
          <ul className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3" data-home-blog-posts>
            {list.map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
          </ul>
        )}
      </Container>
    </Section>
  )
}
