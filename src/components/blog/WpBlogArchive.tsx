import { useCallback, useEffect, useState } from 'react'
import { AlertCircle, ArrowRight, Calendar, RefreshCw, Search } from 'lucide-react'
import { CtaButton } from '@/components/common/Button'
import { Container, Section, SectionHeader } from '@/components/common/primitives'
import { PostVisual } from './PostVisual'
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

function PostCard({ post }: { post: WpPost }) {
  const hub = post.hubs[0]
  return (
    <li className="flex h-full flex-col overflow-hidden rounded-[16px] border border-brand-border bg-white transition-shadow hover:shadow-[0_14px_40px_rgba(103,58,183,0.11)]">
      {/*
        * No `bg-brand-light` on this box any more. It was the card's own
        * background showing through the 12 posts that have no featured image,
        * and it read as a large empty lilac band between the picture and the
        * copy. `PostVisual` now always fills the frame with something real.
        */}
      <div className="aspect-[16/9] w-full overflow-hidden">
        <PostVisual post={post} sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" />
      </div>

      <div className="flex flex-1 flex-col p-5">
        {hub && (
          <span className="mb-2 inline-flex w-fit rounded-full bg-brand-light px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-brand">
            {hub.name}
          </span>
        )}

        {/*
          * `line-clamp` clips by LINE BOX, so Vietnamese diacritics above and
          * below the line survive it; a fixed pixel height would shave them.
          */}
        <h3 className="line-clamp-2 text-[16px] font-bold leading-snug text-foreground">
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

export function WpBlogArchive({
  excludeId = null,
  ready = true,
}: {
  excludeId?: number | null
  /**
   * False while the page is still deciding which post the hero will take.
   *
   * The list stays on its skeleton rather than being unmounted: an unmounted
   * list is a tall white gap, and rendering one page of posts and then
   * re-rendering it a moment later without the featured one is a visible
   * reshuffle. Waiting costs one request's latency and avoids both.
   */
  ready?: boolean
}) {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [page, setPage] = useState(1)
  // Term ID, not slug — the REST taxonomy filter rejects slugs with a 400.
  const [hub, setHub] = useState<number | null>(null)
  const [hubs, setHubs] = useState<readonly WpHub[]>([])
  const [reloadKey, setReloadKey] = useState(0)
  /*
   * `query` is what the reader is typing; `search` is what has been sent. They
   * are separate so a keystroke does not fire a request, and so the "no
   * results" copy describes the search that actually ran.
   */
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [order, setOrder] = useState<'desc' | 'asc'>('desc')

  useEffect(() => {
    const ac = new AbortController()
    fetchHubs(ac.signal).then(setHubs).catch(() => setHubs([]))
    return () => ac.abort()
  }, [])

  useEffect(() => {
    if (!ready) {
      setState({ status: 'loading' })
      return
    }
    const ac = new AbortController()
    setState({ status: 'loading' })
    fetchPosts({ page, perPage: PER_PAGE, hub, search, order, exclude: excludeId, signal: ac.signal })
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
  }, [ready, page, hub, search, order, excludeId, reloadKey])

  const selectHub = useCallback((id: number | null) => {
    setHub(id)
    setPage(1)
  }, [])

  const clearFilters = useCallback(() => {
    setHub(null)
    setQuery('')
    setSearch('')
    setOrder('desc')
    setPage(1)
  }, [])

  const filtered = hub !== null || search !== '' || order !== 'desc'

  return (
    <Section ariaLabelledBy="blog-archive">
      <Container>
        {/*
          * No lead line. It used to read "18 bài viết về …", which told a
          * reader nothing they wanted and hardcoded a number the moment the
          * 19th post was published.
          */}
        <SectionHeader eyebrow="BÀI VIẾT" title="Mới nhất từ Gcalls" titleId="blog-archive" />

        <form
          className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center"
          role="search"
          onSubmit={(e) => {
            e.preventDefault()
            setSearch(query.trim())
            setPage(1)
          }}
        >
          <div className="relative min-w-0 flex-1">
            <Search
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm bài viết"
              aria-label="Tìm bài viết"
              className="min-h-[44px] w-full rounded-[10px] border border-brand-border bg-white pl-9 pr-3 text-[15px] text-foreground placeholder:text-muted-foreground focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
            />
          </div>

          <label className="flex items-center gap-2 text-[13px] font-semibold text-muted-foreground">
            <span className="whitespace-nowrap">Sắp xếp</span>
            <select
              value={order}
              onChange={(e) => {
                setOrder(e.target.value === 'asc' ? 'asc' : 'desc')
                setPage(1)
              }}
              className="min-h-[44px] rounded-[10px] border border-brand-border bg-white px-3 text-[14px] font-semibold text-foreground focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
            >
              <option value="desc">Mới nhất</option>
              <option value="asc">Cũ nhất</option>
            </select>
          </label>

          <CtaButton variant="outline" type="submit">
            Tìm
          </CtaButton>
        </form>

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
          <div className="mt-10 flex flex-col items-start gap-4 rounded-[16px] border border-brand-border bg-white p-6">
            <p className="text-[15px] leading-relaxed text-muted-foreground">
              Chưa có bài viết phù hợp với bộ lọc này.
            </p>
            {filtered && (
              <CtaButton variant="outline" onClick={clearFilters}>
                Xóa bộ lọc
              </CtaButton>
            )}
          </div>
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
