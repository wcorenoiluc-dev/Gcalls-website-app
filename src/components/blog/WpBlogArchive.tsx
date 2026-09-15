import { useCallback, useEffect, useState } from 'react'
import { AlertCircle, ArrowRight, Calendar, FileText, RefreshCw } from 'lucide-react'
import { CtaButton } from '@/components/common/Button'
import { Container, Section, SectionHeader } from '@/components/common/primitives'
import {
  fetchHubs,
  fetchPosts,
  type WpHub,
  type WpPost,
  type WpPostsPage,
} from '@/lib/wp/posts'

/**
 * `/blog/` — the live archive.
 *
 * Reads published posts from the WordPress REST API at runtime. It replaces a
 * static React list that, when it had nothing to show, explained why the blog
 * was empty — which is exactly what an archive must never do.
 *
 * FOUR STATES, AND THEY ARE NOT INTERCHANGEABLE:
 *   loading  skeleton cards, so the page never flashes "no articles"
 *   error    says the list could not be loaded, and offers a retry
 *   empty    ONLY when the API really returned zero posts
 *   ready    the posts
 *
 * Conflating error with empty would tell a reader the blog has no articles
 * when in fact the request failed. That is the single most important rule here.
 *
 * Grouping uses the `gcalls_hub` taxonomy, not `category`: every post on the
 * install is in `Uncategorized`, so a category filter would render one
 * meaningless bucket. See `src/lib/wp/posts.ts`.
 */

const PER_PAGE = 9

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: WpPostsPage }

function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

/**
 * Fallback visual for a post with no featured image.
 *
 * A consistent Gcalls-branded panel — never a "No Image Found" placeholder and
 * never a stock photo standing in for an article it has nothing to do with.
 * Decorative, so it is hidden from assistive technology: the link's own text
 * already names the article.
 */
function ImageFallback() {
  return (
    <div
      className="flex h-full w-full items-center justify-center bg-brand-light"
      aria-hidden="true"
    >
      <FileText size={28} className="text-brand/60" />
    </div>
  )
}

function PostCard({ post }: { post: WpPost }) {
  const hub = post.hubs[0]
  return (
    <li className="flex h-full flex-col overflow-hidden rounded-[16px] border border-brand-border bg-white transition-shadow hover:shadow-[0_14px_40px_rgba(103,58,183,0.11)]">
      <div className="aspect-[16/9] w-full overflow-hidden bg-brand-light">
        {post.image ? (
          <img
            src={post.image.src}
            alt={post.image.alt}
            width={post.image.width}
            height={post.image.height}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
          />
        ) : (
          <ImageFallback />
        )}
      </div>

      <div className="flex flex-1 flex-col p-5">
        {hub && (
          <span className="mb-2 inline-flex w-fit rounded-full bg-brand-light px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-brand">
            {hub.name}
          </span>
        )}

        <h3 className="text-[16px] font-bold leading-snug text-foreground">
          {/* An external permalink: WordPress owns the article route, not React Router. */}
          <a
            href={post.link}
            className="transition-colors hover:text-brand focus-visible:text-brand"
          >
            {post.title}
          </a>
        </h3>

        {post.excerpt && (
          <p className="mt-2 line-clamp-3 text-[15px] leading-relaxed text-muted-foreground">
            {post.excerpt}
          </p>
        )}

        <div className="mt-auto flex items-center gap-2 pt-4 text-[13px] text-muted-foreground">
          <Calendar size={13} aria-hidden="true" />
          <time dateTime={post.date}>{formatDate(post.date)}</time>
          <ArrowRight size={14} className="ml-auto text-brand" aria-hidden="true" />
        </div>
      </div>
    </li>
  )
}

function Skeleton() {
  return (
    <ul
      className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3"
      aria-hidden="true"
    >
      {Array.from({ length: 6 }, (_, i) => (
        <li
          key={i}
          className="h-[320px] animate-pulse overflow-hidden rounded-[16px] border border-brand-border bg-white"
        >
          <div className="aspect-[16/9] w-full bg-brand-light" />
          <div className="space-y-3 p-5">
            <div className="h-3 w-24 rounded bg-brand-light" />
            <div className="h-4 w-full rounded bg-brand-light" />
            <div className="h-4 w-4/5 rounded bg-brand-light" />
          </div>
        </li>
      ))}
    </ul>
  )
}

export function WpBlogArchive() {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [page, setPage] = useState(1)
  // Term ID, not slug — the REST taxonomy filter rejects slugs with a 400.
  const [hub, setHub] = useState<number | null>(null)
  const [hubs, setHubs] = useState<readonly WpHub[]>([])
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const ac = new AbortController()
    fetchHubs(ac.signal).then(setHubs).catch(() => setHubs([]))
    return () => ac.abort()
  }, [])

  useEffect(() => {
    const ac = new AbortController()
    setState({ status: 'loading' })
    fetchPosts({ page, perPage: PER_PAGE, hub, signal: ac.signal })
      .then((data) => setState({ status: 'ready', data }))
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setState({
          status: 'error',
          message:
            err instanceof Error ? err.message : 'Không tải được danh sách bài viết.',
        })
      })
    return () => ac.abort()
  }, [page, hub, reloadKey])

  const selectHub = useCallback((id: number | null) => {
    setHub(id)
    setPage(1)
  }, [])

  const total = state.status === 'ready' ? state.data.total : null

  return (
    <Section ariaLabelledBy="blog-archive">
      <Container>
        <SectionHeader
          eyebrow="BÀI VIẾT"
          title="Bài viết mới nhất"
          titleId="blog-archive"
          lead={
            total === null
              ? 'Các bài viết về vận hành tổng đài, chăm sóc khách hàng và tích hợp hệ thống.'
              : `${total} bài viết về vận hành tổng đài, chăm sóc khách hàng và tích hợp hệ thống.`
          }
        />

        {hubs.length > 0 && (
          <div className="mt-8 flex flex-wrap gap-2" role="group" aria-label="Lọc theo chủ đề">
            <button
              type="button"
              onClick={() => selectHub(null)}
              aria-pressed={hub === null}
              className={`rounded-full border px-4 py-2 text-[13px] font-semibold transition-colors ${
                hub === null
                  ? 'border-brand bg-brand text-white'
                  : 'border-brand-border bg-white text-foreground hover:border-brand'
              }`}
            >
              Tất cả
            </button>
            {hubs.map((h) => (
              <button
                key={h.slug}
                type="button"
                onClick={() => selectHub(h.id)}
                aria-pressed={hub === h.id}
                className={`rounded-full border px-4 py-2 text-[13px] font-semibold transition-colors ${
                  hub === h.id
                    ? 'border-brand bg-brand text-white'
                    : 'border-brand-border bg-white text-foreground hover:border-brand'
                }`}
              >
                {h.name} ({h.count})
              </button>
            ))}
          </div>
        )}

        {/* Announce list changes without stealing focus. */}
        <div aria-live="polite" aria-atomic="true" className="sr-only">
          {state.status === 'loading' && 'Đang tải danh sách bài viết.'}
          {state.status === 'ready' && `${state.data.posts.length} bài viết được hiển thị.`}
          {state.status === 'error' && 'Không tải được danh sách bài viết.'}
        </div>

        {state.status === 'loading' && <Skeleton />}

        {state.status === 'error' && (
          <div className="mt-10 flex flex-col items-start gap-3 rounded-[16px] border border-amber-200 bg-amber-50 p-6">
            <p className="flex items-start gap-2 text-[15px] font-semibold text-amber-900">
              <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
              Không tải được danh sách bài viết.
            </p>
            <p className="text-[15px] leading-relaxed text-amber-900/80">
              {state.message} Danh sách bài viết vẫn tồn tại — đây là lỗi kết nối, không
              phải blog trống.
            </p>
            {/*
              * The shared CTA primitive, not a hand-rolled purple button: it is
              * what carries `data-gcalls-button` and the variant token that the
              * contrast guard checks, and what keeps the label white under
              * WordPress's own link cascade.
              */}
            <CtaButton variant="primary" onClick={() => setReloadKey((k) => k + 1)}>
              <RefreshCw size={15} aria-hidden="true" />
              Thử lại
            </CtaButton>
          </div>
        )}

        {state.status === 'ready' && state.data.posts.length === 0 && (
          <p className="mt-10 rounded-[16px] border border-brand-border bg-white p-6 text-[15px] leading-relaxed text-muted-foreground">
            {hub
              ? 'Chưa có bài viết nào trong chủ đề này. Chọn “Tất cả” để xem toàn bộ bài viết.'
              : 'Không có bài viết nào được trả về.'}
          </p>
        )}

        {state.status === 'ready' && state.data.posts.length > 0 && (
          <>
            <ul className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {state.data.posts.map((post) => (
                <PostCard key={post.id} post={post} />
              ))}
            </ul>

            {state.data.totalPages > 1 && (
              <nav
                className="mt-10 flex flex-wrap items-center justify-center gap-2"
                aria-label="Phân trang bài viết"
              >
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="min-h-[44px] rounded-[10px] border border-brand-border bg-white px-4 font-semibold text-foreground disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Trang trước
                </button>
                <span className="px-3 text-[14px] text-muted-foreground">
                  Trang {page}/{state.data.totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= state.data.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="min-h-[44px] rounded-[10px] border border-brand-border bg-white px-4 font-semibold text-foreground disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Trang sau
                </button>
              </nav>
            )}
          </>
        )}
      </Container>
    </Section>
  )
}
