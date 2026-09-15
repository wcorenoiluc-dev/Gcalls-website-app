# E4 — blog single-post verification (live)

Checked on the live install, 2026-09-16, against
`https://ashernguyenxuanthuy.com/ho-so-yeu-cau-dang-ky-dau-so-quoc-te/`.

## Who renders single posts

**The WordPress theme (`gcalls-theme` 0.8.5 `single.php`), not React Shell.**
`window.__GCALLS_SHELL_CONFIG__` is absent and the body carries
`single single-post wp-theme-gcalls-theme`. That is the correct arrangement, and
it satisfies the checkpoint's requirement that React Shell must not claim the
single-post route. No change was needed or made.

## Requirements, as measured

| Requirement | Result |
|---|---|
| Permalink resolves, no 404 | ✅ 200, renders |
| Header and footer present | ✅ both |
| Exactly one `<h1>` | ✅ 1 |
| Valid heading hierarchy | ✅ H1 → H2 → H3, no level skipped |
| Featured image not broken | ✅ cover renders; 6 images, 0 broken |
| WordPress block content renders | ✅ prose body + TOC built from rendered HTML |
| Breadcrumb | ✅ `Trang chủ › Blog › Tổng đài quốc tế › <title>` |
| Related posts by `gcalls_hub` | ✅ 3 cards, "Đọc tiếp trong Tổng đài quốc tế" |
| CTA at the end | ✅ `[gcalls_cta]`, `source="blog-<hub>"` |
| SEO from WordPress / Rank Math | ✅ meta description, `og:title`, JSON-LD graph with `BlogPosting` + `FAQPage` |

An earlier pass of this check reported breadcrumbs and related posts as MISSING.
That was wrong: the probe looked for `.breadcrumb` / "Bài viết liên quan", while
the theme renders `.gcalls-breadcrumbs` and "Đọc tiếp trong <hub>". Both have
been present all along. Recorded here because the mistake is easy to repeat.

## Two observations, deliberately not "fixed"

**No `<link rel="canonical">`.** The whole demo host serves
`<meta name="robots" content="noindex, nofollow">`, which is correct for a demo
and is why Rank Math emits no canonical. This is a property of the demo host,
not a defect in the blog, so nothing was changed. It must be re-checked on the
production domain, where the site is indexable.

**No author byline on archive cards.** All 18 posts belong to a single author
(user id 2), and the REST author embed does not resolve a display name. A byline
would therefore repeat the same value on every card, or render empty. The
checkpoint asks for the author "nếu phù hợp" — it is not, so it is omitted
rather than padded in.

## Archive guard

`npm run test:blog` → `scripts/blog-archive-audit.mjs`, 24 checks against a
stubbed REST layer so the result does not depend on what is published today,
plus a `--live` mode that confirms the real install still exposes posts and
`gcalls_hub` terms (18 posts, 7 hub terms at the time of writing).
