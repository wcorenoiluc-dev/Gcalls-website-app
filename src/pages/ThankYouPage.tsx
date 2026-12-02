import { ArrowRight, Check } from 'lucide-react'
import { Link } from 'react-router'
import { CtaLink } from '@/components/common/Button'
import { Container } from '@/components/common/primitives'
import { PostCard } from '@/components/blog/WpBlogArchive'
import { CONTACT, ROUTES } from '@/config/navigation'
import { getEntry, type RoutePath } from '@/config/sitemap'
import { fetchPostsBySlugs, type WpPost } from '@/lib/wp/posts'
import { useWpResource } from '@/lib/wp/useWpResource'
import { THANK_YOU_COPY, THANK_YOU_POST_SLUGS } from '@/content/thankYou'

/**
 * `/cam-on-dang-ky/` — Task 12, direction 3: confirm + products + articles.
 *
 * The route itself still belongs to Gcalls CRM: it returns 404 while the
 * "Trang cảm ơn" flag is off, sends noindex, is absent from the sitemap and
 * attaches the bootstrap this page needs (WpContentPage only renders us when
 * that bootstrap is present for this exact path).
 *
 * The form reaches this URL with a plain `location.assign()`: no query, no
 * state, no storage. Nothing can tell a fresh submit from a direct visit or a
 * refresh, and the brief forbids adding a marker, so the heading is neutral
 * and the follow-up sentence is conditional ("Nếu bạn vừa gửi …").
 * No response-time promise, no re-submit button, no lead code, no PII.
 */

/** The two product cards. Names, URLs and the benefit sentence come from the sitemap (the menu's source). */
const PRODUCT_ROUTES: readonly RoutePath[] = [ROUTES.gcallsPlus, ROUTES.crmIntegration]

/**
 * From 48rem the Shell's floating contact column (fixed, right 20px, 56px buttons) sits over the
 * container's 20/32px gutter until the viewport is wide enough (~1384px) for the 1280px container's
 * margin to clear it. Symmetric gutters keep this page's text and cards out from under it.
 */
const CLEAR_FLOATING_CONTACT = 'md:px-[88px] min-[1400px]:px-8'

function ProductCard({ route }: { route: RoutePath }) {
  const entry = getEntry(route)
  if (!entry) return null
  return (
    <li className="flex h-full flex-col rounded-[16px] border border-brand-border bg-white p-6 transition-shadow hover:shadow-[0_14px_40px_rgba(103,58,183,0.11)]">
      <h3 className="text-[18px] font-bold leading-snug text-foreground">{entry.label}</h3>
      <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{entry.description}</p>
      <Link
        to={route}
        className="mt-auto inline-flex min-h-11 w-fit items-center gap-1.5 pt-4 text-[15px] font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        Tìm hiểu {entry.label}
        <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </li>
  )
}

function Articles() {
  const res = useWpResource<WpPost[]>((signal) => fetchPostsBySlugs(THANK_YOU_POST_SLUGS, signal), [], {
    isEmpty: (posts) => posts.length === 0,
  })
  const posts = res.state.status === 'success' ? res.state.data : []
  const loading = res.state.status === 'idle' || res.state.status === 'loading'

  return (
    <section aria-labelledby="ty-posts-heading" className="w-full pb-16 sm:pb-20">
      <Container className={CLEAR_FLOATING_CONTACT}>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <h2 id="ty-posts-heading" className="text-[22px] font-extrabold leading-tight text-foreground sm:text-[26px]">
            Bài viết dành cho bạn
          </h2>
          <Link
            to={ROUTES.blog}
            className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            Xem tất cả bài viết
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
        {loading && (
          <ul className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
            {THANK_YOU_POST_SLUGS.map((s) => (
              <li key={s} className="h-[320px] animate-pulse rounded-[16px] border border-brand-border bg-white" />
            ))}
          </ul>
        )}
        {/* Error or nothing published: no cards at all (never a placeholder that looks like an article); the /blog/ link stays. */}
        {posts.length > 0 && (
          <ul className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3" data-ty-posts>
            {posts.map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
          </ul>
        )}
      </Container>
    </section>
  )
}

export function ThankYouPage() {
  return (
    <div className="w-full bg-brand-light" data-gcalls-thank-you style={{ fontFamily: "'Open Sans', sans-serif" }}>
      <section aria-labelledby="ty-heading" className="w-full pt-28 pb-12 sm:pt-32 sm:pb-16">
        <Container className={CLEAR_FLOATING_CONTACT}>
          <div className="mx-auto max-w-[760px] rounded-[20px] border border-brand-border bg-white px-6 py-8 text-center shadow-[0_14px_40px_rgba(103,58,183,0.08)] sm:px-12 sm:py-12">
            <span
              className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-brand text-white"
              aria-hidden="true"
            >
              <Check size={22} strokeWidth={3} />
            </span>
            <h1 id="ty-heading" className="mt-5 text-[26px] font-extrabold leading-tight tracking-tight text-foreground sm:text-[34px]">
              {THANK_YOU_COPY.title}
            </h1>
            <p className="mx-auto mt-4 max-w-[600px] text-[16px] leading-relaxed text-muted-foreground sm:text-[17px]">
              {THANK_YOU_COPY.body}
            </p>
            <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <CtaLink to={CONTACT.phoneHref} variant="primary" fullWidth>
                Gọi hotline {CONTACT.phone}
              </CtaLink>
              <Link
                to={ROUTES.home}
                className="inline-flex min-h-11 items-center px-3 text-[15px] font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                Về trang chủ
              </Link>
            </div>
          </div>
        </Container>
      </section>

      <section aria-labelledby="ty-products-heading" className="w-full pb-12 sm:pb-16">
        <Container className={CLEAR_FLOATING_CONTACT}>
          <h2 id="ty-products-heading" className="text-[22px] font-extrabold leading-tight text-foreground sm:text-[26px]">
            Tìm hiểu sản phẩm Gcalls
          </h2>
          <ul className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
            {PRODUCT_ROUTES.map((r) => (
              <ProductCard key={r} route={r} />
            ))}
          </ul>
        </Container>
      </section>

      <Articles />
    </div>
  )
}
