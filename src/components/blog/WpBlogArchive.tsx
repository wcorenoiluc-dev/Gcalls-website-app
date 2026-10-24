import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertCircle, ArrowRight, Calendar, RefreshCw, Search } from 'lucide-react'
import { CtaButton } from '@/components/common/Button'
import { Container, Section, SectionHeader } from '@/components/common/primitives'
import { PostVisual } from './PostVisual'
import {
  fetchHubs,
  fetchPostsPrefix,
  type WpHub,
  type WpPost,
  type WpPostsPage,
} from '@/lib/wp/posts'
import { isFailed, isPending, useWpResource } from '@/lib/wp/useWpResource'
import { useGcallsContent } from '@/lib/gcallsContent/useGcallsContent'
import { BLOG_ARCHIVE_DEFAULTS, BLOG_ROUTE } from '@/content/sections/blog'

/** Stable identity so an empty hub list does not re-render the filter row. */
const EMPTY_HUBS: readonly WpHub[] = []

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

function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

export function PostCard({ post }: { post: WpPost }) {
  const hub = post.hubs[0]
  return (
    <li className="flex h-full flex-col overflow-hidden rounded-[16px] border border-brand-border bg-white transition-shadow hover:shadow-[0_14px_40px_rgba(103,58,183,0.11)]">
      {/* `PostVisual` owns the 16:9 frame and always fills it — see the note
        * there about the unlayered `img{height:auto}` reset. */}
      <PostVisual post={post} sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" />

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
  onFirstPost,
}: {
  /**
   * The post the hero is already showing, hidden from this list.
   *
   * Arrives late — and that is fine. The list does not wait for it, does not
   * refetch when it changes, and simply stops repeating that one card once it
   * knows which it is. There is no `ready` gate any more: the version that had
   * one let a stalled featured request stop the article list from loading at
   * all.
   */
  excludeId?: number | null
  /**
   * Reports the newest post the list received.
   *
   * The hero uses it as a stand-in when its own request fails or is still out —
   * one article is better than a grey box, and this one has already arrived.
   */
  onFirstPost?: (post: WpPost) => void
}) {
  /*
   * The writing around the list is editable; the list is not. `copy` covers the
   * heading and the two neutral labels — the hub buttons themselves are built
   * from WordPress terms and never from this object.
   */
  const copy = useGcallsContent(BLOG_ROUTE, 'archive', BLOG_ARCHIVE_DEFAULTS)

  const onFirstPostRef = useRef(onFirstPost)
  onFirstPostRef.current = onFirstPost

  const [page, setPage] = useState(1)
  // Term ID, not slug — the REST taxonomy filter rejects slugs with a 400.
  const [hub, setHub] = useState<number | null>(null)
  /*
   * `query` is what the reader is typing; `search` is what has been sent. They
   * are separate so a keystroke does not fire a request, and so the "no
   * results" copy describes the search that actually ran.
   */
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [order, setOrder] = useState<'desc' | 'asc'>('desc')

  /*
   * Hubs and posts are fetched INDEPENDENTLY, and neither waits for the other.
   *
   * The list used to be gated on `ready`, a flag derived from the featured
   * post's request. A featured request that never answered therefore stopped
   * the article list from being requested at all — seven skeletons, zero cards,
   * and no posts call in the network log. Nothing about the list depends on the
   * hero, so nothing about it waits for the hero any more.
   */
  const hubsResource = useWpResource<readonly WpHub[]>(
    (signal) => fetchHubs(signal),
    [],
  )
  const hubs = hubsResource.state.status === 'success' ? hubsResource.state.data : EMPTY_HUBS

  /*
   * The query key deliberately does NOT include the featured post's id.
   *
   * It used to: the list asked WordPress to `exclude` the hero's post, so when
   * the featured request resolved the id changed and the effect ran a SECOND
   * time. Under a slow connection that doubled the wait for the first article —
   * two six-second requests where one would do.
   *
   * The hero's post is removed from the list here instead, once, from data that
   * has already arrived. Page one then shows eight cards beside the hero rather
   * than nine, which is the honest arithmetic: the ninth is the hero.
   */
  const postsResource = useWpResource<WpPostsPage>(
    /*
     * Cumulative overfetch: ask for the first `page * PER_PAGE + 1` posts and
     * slice this page out of them.
     *
     * The +1 is the hero's seat. Whichever post the hero borrows — newest,
     * sticky, or one from the middle of the set — removing it shifts the rest
     * up by one, and because every page is cut from the same prefix, nothing
     * falls through a page boundary. Asking WordPress for page N directly
     * cannot do that: page 1 would come back one short and page 2 would start
     * after the post that page 1 never showed.
     */
    (signal) => fetchPostsPrefix({ count: page * PER_PAGE + 1, hub, search, order, signal }),
    [page, hub, search, order],
    { isEmpty: (d) => d.posts.length === 0 },
  )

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

  /*
   * The hero's post, removed from the list it is already above.
   *
   * Done here rather than by the server so the request does not depend on the
   * featured id. `total` deliberately keeps counting it: the post is still
   * published and still reachable — through the hero — so subtracting it would
   * under-report how much of the blog a reader can get to.
   */
  const loaded = postsResource.state.status === 'success' ? postsResource.state.data : null

  /*
   * The hero's post, removed from the list it already sits above.
   *
   * `excludeId` may arrive long after this data did, or never. Neither case
   * re-runs the request: the filter is applied to what is already in hand, so
   * a featured response that resolves late simply removes one card, and one
   * that never resolves leaves the grid complete and correct.
   */
  const archivePool = loaded ? loaded.posts.filter((p) => p.id !== excludeId) : []
  const posts = archivePool.slice((page - 1) * PER_PAGE, page * PER_PAGE)

  /*
   * Pages are counted over what the ARCHIVE shows, which is every published
   * post except the one in the hero. `total` itself keeps counting the hero:
   * the post is still published and still reachable, so subtracting it from
   * the total would under-report the blog.
   */
  const archiveTotal = loaded ? Math.max(0, loaded.total - (excludeId !== null ? 1 : 0)) : 0
  const totalPages = loaded ? Math.max(1, Math.ceil(archiveTotal / PER_PAGE)) : 0

  /*
   * Hand the newest post up as a possible hero.
   *
   * Effect rather than render-time so the parent is not updated during this
   * component's render, and keyed on the id so a re-render with the same data
   * does not fire again.
   */
  const firstPostId = posts[0]?.id ?? null
  useEffect(() => {
    if (posts[0]) onFirstPostRef.current?.(posts[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstPostId])

  const postsPending = isPending(postsResource.state)
  const postsFailed = isFailed(postsResource.state)
  /*
   * A successful response carrying zero posts. NOT the same as a request that
   * never answered — "Chưa có bài viết" is a statement about the blog, and
   * saying it because a socket stalled would be a lie.
   */
  const postsEmpty = postsResource.state.status === 'empty' ||
    (postsResource.state.status === 'success' && posts.length === 0)

  return (
    <Section ariaLabelledBy="blog-archive">
      <Container>
        {/*
          * No lead line. It used to read "18 bài viết về …", which told a
          * reader nothing they wanted and hardcoded a number the moment the
          * 19th post was published.
          */}
        <SectionHeader eyebrow={copy.eyebrow} title={copy.h2} titleId="blog-archive" />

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
              {copy.allFilterLabel}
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
          {postsPending && 'Đang tải danh sách bài viết.'}
          {!postsPending && !postsFailed && `${posts.length} bài viết được hiển thị.`}
          {postsFailed && 'Không tải được danh sách bài viết.'}
        </div>

        {/* A skeleton is a promise that something is coming; it shows only while
          * something still is. */}
        {postsPending && <Skeleton />}

        {postsFailed && (
          <div className="mt-10 flex flex-col items-start gap-3 rounded-[16px] border border-amber-200 bg-amber-50 p-6">
            <p className="flex items-start gap-2 text-[15px] font-semibold text-amber-900">
              <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
              Không tải được danh sách bài viết.
            </p>
            <p className="text-[15px] leading-relaxed text-amber-900/80">
              {postsResource.state.status === 'timeout' || postsResource.state.status === 'error'
                ? postsResource.state.message
                : ''}{' '}
              Danh sách bài viết vẫn tồn tại — đây là lỗi kết nối, không phải blog trống.
            </p>
            {/*
              * The shared CTA primitive, not a hand-rolled purple button: it is
              * what carries `data-gcalls-button` and the variant token that the
              * contrast guard checks, and what keeps the label white under
              * WordPress's own link cascade.
              */}
            <CtaButton variant="primary" onClick={postsResource.retry}>
              <RefreshCw size={15} aria-hidden="true" />
              Thử lại
            </CtaButton>
          </div>
        )}

        {postsEmpty && (
          <div className="mt-10 flex flex-col items-start gap-4 rounded-[16px] border border-brand-border bg-white p-6">
            <p className="text-[15px] leading-relaxed text-muted-foreground">
              {copy.emptyLabel}
            </p>
            {filtered && (
              <CtaButton variant="outline" onClick={clearFilters}>
                Xóa bộ lọc
              </CtaButton>
            )}
          </div>
        )}

        {!postsPending && !postsFailed && posts.length > 0 && (
          <>
            <ul className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {posts.map((post) => (
                <PostCard key={post.id} post={post} />
              ))}
            </ul>

            {totalPages > 1 && (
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
                  Trang {page}/{totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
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
