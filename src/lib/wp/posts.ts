/**
 * WordPress REST adapter for the blog archive.
 *
 * ---------------------------------------------------------------------------
 * WHY THIS EXISTS
 * ---------------------------------------------------------------------------
 * `/blog/` used to render a static React list and, when no article was
 * publishable, an explanation of why the blog was empty. That is not an
 * archive. The live install has real published posts, so the archive reads
 * them at runtime instead of describing its own absence.
 *
 * ---------------------------------------------------------------------------
 * TAXONOMY
 * ---------------------------------------------------------------------------
 * Do NOT group by `category`: every post on the install sits in
 * `Uncategorized`, so a category filter would render one meaningless bucket.
 * The real editorial grouping is the custom `gcalls_hub` taxonomy — verified
 * live: 7 terms (Tổng đài và Call Center, CRM/Helpdesk và tích hợp, QA/QC,
 * Voicebot/AI, Tổng đài quốc tế, Gcalls CX, Gcalls Plus Webphone).
 *
 * ---------------------------------------------------------------------------
 * HONESTY RULES
 * ---------------------------------------------------------------------------
 *  - An empty list is only ever rendered as "empty" when the API actually
 *    returned zero posts. A failed request is an ERROR state, never an empty
 *    one — silently showing "no articles" because a fetch failed would be a
 *    lie about the archive's contents.
 *  - Nothing here invents a post, a date, an excerpt or a count.
 *  - `total` comes from the `X-WP-Total` header, so pagination reflects the
 *    install rather than the length of the current page.
 */

import { currentLocale, polylangSlug, type LocaleCode } from '@/i18n/locales'

/** One post, flattened to exactly what the archive renders. */
export interface WpPost {
  id: number
  slug: string
  /** Absolute permalink as WordPress reports it. Never reconstructed. */
  link: string
  title: string
  excerpt: string
  /** ISO 8601, as stored. Formatting is the component's job. */
  date: string
  hubs: readonly { name: string; slug: string }[]
  image: { src: string; alt: string; width?: number; height?: number } | null
}

export interface WpPostsPage {
  posts: readonly WpPost[]
  total: number
  totalPages: number
}

export interface WpHub {
  /** Term id. The REST taxonomy filter takes IDs, not slugs — see fetchPosts. */
  id: number
  name: string
  slug: string
  count: number
}

/**
 * REST root.
 *
 * On WordPress, React Shell injects `restUrl`. Off it (local `vite preview`,
 * the audits) `VITE_WP_BASE` can point at an install; otherwise we fall back to
 * the same origin, which is correct whenever the bundle is actually served by
 * WordPress.
 */
export function wpRestBase(): string {
  const injected = window.__GCALLS_SHELL_CONFIG__ as unknown as
    | { restUrl?: string }
    | undefined
  const fromShell = injected?.restUrl
  const fromEnv = import.meta.env.VITE_WP_BASE as string | undefined
  const base = fromShell || fromEnv || '/wp-json/'
  return base.endsWith('/') ? base : `${base}/`
}

/** Strip WordPress's rendered HTML down to plain text for an excerpt. */
function toText(html: string): string {
  const el = document.createElement('div')
  el.innerHTML = html
  return (el.textContent || '').replace(/\s+/g, ' ').trim()
}

type EmbeddedMedia = {
  source_url?: string
  alt_text?: string
  media_details?: {
    sizes?: Record<string, { source_url?: string; width?: number; height?: number }>
  }
}

type EmbeddedTerm = { name?: string; slug?: string; taxonomy?: string }

type RawPost = {
  id: number
  slug: string
  link: string
  date: string
  title?: { rendered?: string }
  excerpt?: { rendered?: string }
  _embedded?: {
    'wp:featuredmedia'?: EmbeddedMedia[]
    'wp:term'?: EmbeddedTerm[][]
  }
}

/**
 * Pick a listing-sized image.
 *
 * `medium_large` (768w) is the right weight for a card; `full` on these posts
 * is a multi-hundred-KB PNG. Falls back down the chain rather than assuming a
 * size exists — WordPress only generates sizes larger than the original.
 */
function pickImage(media: EmbeddedMedia | undefined): WpPost['image'] {
  if (!media?.source_url) return null
  const sizes = media.media_details?.sizes || {}
  const chosen =
    sizes.medium_large || sizes.large || sizes.medium || sizes.full || null
  return {
    src: chosen?.source_url || media.source_url,
    // An empty alt is legitimate (decorative); the component decides.
    alt: media.alt_text || '',
    width: chosen?.width,
    height: chosen?.height,
  }
}

function normalise(raw: RawPost): WpPost {
  const termGroups = raw._embedded?.['wp:term'] || []
  const hubs = termGroups
    .flat()
    .filter((t): t is Required<EmbeddedTerm> =>
      Boolean(t && t.taxonomy === 'gcalls_hub' && t.name && t.slug),
    )
    .map((t) => ({ name: t.name, slug: t.slug }))

  return {
    id: raw.id,
    slug: raw.slug,
    link: raw.link,
    title: toText(raw.title?.rendered || ''),
    excerpt: toText(raw.excerpt?.rendered || ''),
    date: raw.date,
    hubs,
    image: pickImage(raw._embedded?.['wp:featuredmedia']?.[0]),
  }
}

export class WpRequestError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = 'WpRequestError'
  }
}

/**
 * One page of published posts, newest first.
 *
 * Throws `WpRequestError` on any failure. Callers MUST render an error state
 * rather than an empty archive — see the honesty rules above.
 */
export async function fetchPosts(options: {
  page?: number
  perPage?: number
  /**
   * Term ID, not slug.
   *
   * WordPress's taxonomy query parameter takes term IDs; passing a slug returns
   * HTTP 400, which the archive would surface as an error state on every hub
   * click. Verified against the live install: `?gcalls_hub=tong-dai-quoc-te`
   * -> 400, `?gcalls_hub=12` -> 200.
   */
  hub?: number | null
  /** Free-text search, passed to WordPress rather than filtered client-side, so paging and totals stay correct. */
  search?: string
  /** `desc` newest first (default), `asc` oldest first. */
  order?: 'asc' | 'desc'
  /**
   * Post to leave out of the list.
   *
   * The archive shows one post in the hero; repeating it as the first card
   * reads as a duplicate rather than as emphasis. Excluding it server-side (not
   * by filtering the rendered page) keeps `total` and `totalPages` honest.
   */
  exclude?: number | null
  /**
   * Content language (Polylang). Defaults to the locale of the open page, so a
   * Vietnamese page only ever lists Vietnamese posts once translations exist.
   * The site's i18n guard maps `lang` to a language filter server-side.
   */
  lang?: LocaleCode
  signal?: AbortSignal
}): Promise<WpPostsPage> {
  const { page = 1, perPage = 9, hub = null, search = '', order = 'desc', exclude, lang = currentLocale(), signal } = options
  const params = new URLSearchParams({
    page: String(page),
    per_page: String(perPage),
    _embed: 'wp:featuredmedia,wp:term',
    _fields: 'id,slug,link,date,title,excerpt,_links,_embedded',
  })
  if (hub) params.set('gcalls_hub', String(hub))
  if (search.trim()) params.set('search', search.trim())
  if (order === 'asc') params.set('order', 'asc')
  if (exclude) params.set('exclude', String(exclude))
  params.set('lang', polylangSlug(lang))

  let res: Response
  try {
    res = await fetch(`${wpRestBase()}wp/v2/posts?${params}`, {
      signal,
      headers: { Accept: 'application/json' },
    })
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause
    throw new WpRequestError('Không kết nối được máy chủ nội dung.')
  }

  // A page beyond the last is a 400 from WordPress, not an empty archive.
  if (!res.ok) {
    throw new WpRequestError(`Máy chủ nội dung trả về lỗi ${res.status}.`, res.status)
  }

  const raw = (await res.json()) as RawPost[]
  return {
    posts: Array.isArray(raw) ? raw.map(normalise) : [],
    total: Number(res.headers.get('X-WP-Total') || 0),
    totalPages: Number(res.headers.get('X-WP-TotalPages') || 0),
  }
}

/** Editorial hubs that actually have posts. Empty array on failure — the filter row simply does not render. */
export async function fetchHubs(signal?: AbortSignal): Promise<readonly WpHub[]> {
  try {
    const res = await fetch(`${wpRestBase()}wp/v2/gcalls_hub?per_page=100&_fields=id,name,slug,count`, {
      signal,
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) return []
    const raw = (await res.json()) as WpHub[]
    return Array.isArray(raw) ? raw.filter((h) => h.count > 0) : []
  } catch {
    return []
  }
}

/**
 * The post to feature at the top of the archive.
 *
 * WordPress's own notion of "this is the one to lead with" is a STICKY post, so
 * that is asked for first. The live install currently has none — verified, 18
 * published posts and an empty sticky list — so the newest published post is the
 * documented fallback rather than an accident. Either way the hero has a real
 * post to show; it is never left blank and never filled with an invented one.
 *
 * Returns `null` only when the install genuinely has no published post, or when
 * the request fails — the caller renders its own state for that, and must not
 * present a failure as "no articles".
 */
export async function fetchFeaturedPost(signal?: AbortSignal, lang: LocaleCode = currentLocale()): Promise<WpPost | null> {
  const common = `lang=${polylangSlug(lang)}&_embed=wp:featuredmedia,wp:term&_fields=id,slug,link,date,title,excerpt,_links,_embedded`

  const read = async (query: string): Promise<WpPost | null> => {
    const res = await fetch(`${wpRestBase()}wp/v2/posts?${query}`, {
      signal,
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) return null
    const raw = (await res.json()) as RawPost[]
    return Array.isArray(raw) && raw.length ? normalise(raw[0]) : null
  }

  // `sticky=true` is a filter, not a sort: an install with no sticky post
  // returns an empty array here, which is why the fallback is a second request
  // rather than a `[0]` on the same one.
  const sticky = await read(`sticky=true&per_page=1&${common}`)
  if (sticky) return sticky
  return read(`per_page=1&orderby=date&order=desc&${common}`)
}

/** WordPress refuses `per_page` above 100, so a longer prefix takes several requests. */
const REST_MAX_PER_PAGE = 100

/**
 * The first `count` posts of the ordered archive, as one list.
 *
 * The archive pages by taking a PREFIX and slicing it, rather than asking
 * WordPress for page N directly, because the hero post has to come out of the
 * list and the hero's id is not known when the request starts. Excluding it
 * server-side would put the id in the query, and the request would then re-run
 * the moment the featured call resolved — two slow requests where one would do,
 * which is the regression this shape exists to avoid.
 *
 * Fetching a prefix instead means the request depends only on the page number.
 * The hero is removed from the data after it arrives, and because every page is
 * sliced out of the same prefix, removing one post shifts everything after it
 * by one without dropping anything at a page boundary.
 *
 * `total` is the count of ALL published posts, straight from X-WP-Total — the
 * hero is still published and still reachable, so it stays counted.
 */
export async function fetchPostsPrefix(options: {
  count: number
  hub?: number | null
  search?: string
  order?: 'asc' | 'desc'
  signal?: AbortSignal
}): Promise<WpPostsPage> {
  const { count, hub = null, search = '', order = 'desc', signal } = options

  const posts: WpPost[] = []
  let total = 0
  let totalPages = 0

  /*
   * `per_page` is FIXED across the whole walk, and the result is trimmed at
   * the end.
   *
   * Shrinking it on the last request to "just what is still needed" looks like
   * an optimisation and is a data-corruption bug: WordPress computes the offset
   * as (page - 1) * per_page, so asking for page 3 with per_page 8 returns
   * posts 17-24, not 201-208. At 203 posts that produced 207 cards of which
   * only 153 were distinct — duplicates on screen and fifty posts unreachable.
   */
  const perPage = Math.min(REST_MAX_PER_PAGE, Math.max(1, count))

  for (let page = 1; posts.length < count; page += 1) {
    const chunk = await fetchPosts({ page, perPage, hub, search, order, signal })
    total = chunk.total
    totalPages = chunk.totalPages
    posts.push(...chunk.posts)

    // A short read is the end of the archive; asking for the next page would
    // be a 400 from WordPress, not an empty list.
    if (chunk.posts.length < perPage) break
    if (posts.length >= total) break
  }

  return { posts: posts.slice(0, count), total, totalPages }
}

/**
 * Specific published posts, by slug, in the order given (thank-you page, Task 12).
 *
 * The REST posts endpoint only returns PUBLISHED posts to an anonymous visitor,
 * so a slug whose post is later unpublished or deleted simply drops out of the
 * list: the caller renders fewer cards and never a link to a missing article.
 * Throws `WpRequestError` on failure; the caller decides what a failure shows.
 */
export async function fetchPostsBySlugs(
  slugs: readonly string[],
  signal?: AbortSignal,
  lang: LocaleCode = currentLocale(),
): Promise<WpPost[]> {
  if (slugs.length === 0) return []
  const params = new URLSearchParams({
    slug: slugs.join(','),
    per_page: String(Math.min(slugs.length, REST_MAX_PER_PAGE)),
    _embed: 'wp:featuredmedia,wp:term',
    _fields: 'id,slug,link,date,title,excerpt,_links,_embedded',
    lang: polylangSlug(lang),
  })
  let res: Response
  try {
    res = await fetch(`${wpRestBase()}wp/v2/posts?${params}`, { signal, headers: { Accept: 'application/json' } })
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause
    throw new WpRequestError('Không kết nối được máy chủ nội dung.')
  }
  if (!res.ok) throw new WpRequestError(`Máy chủ nội dung trả về lỗi ${res.status}.`, res.status)
  const raw = (await res.json()) as RawPost[]
  const posts = Array.isArray(raw) ? raw.map(normalise) : []
  return slugs.map((s) => posts.find((p) => p.slug === s)).filter((p): p is WpPost => !!p)
}
