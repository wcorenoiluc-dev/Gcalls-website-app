import { ROUTES } from '@/config/navigation'
import { BLOG } from '@/data/resources'
import type { SectionDef } from '../types'
import { mediaFieldsFor, withMediaSlots } from '../mediaFields'
import { BLOG_HERO_SLOTS } from '../mediaSlots'

/**
 * `/blog/` — the PRESENTATION around the archive, and nothing else.
 *
 * This route is different from every other editable one, and the difference is
 * the whole point of the schema: the articles are not ours to edit. Titles,
 * excerpts, dates, featured images, permalinks, authors, publish state and
 * `gcalls_hub` terms all live in WordPress and change whenever somebody
 * publishes a post. What Content Studio owns here is the writing AROUND them —
 * the hero, the section headings, the questions, the closing call to action.
 *
 * Copying an article list into a published override would freeze the archive at
 * whatever it held that afternoon: the nineteenth post would never appear, and
 * nobody would know why. The `dynamic` markers below say which data belongs to
 * WordPress, and the schema audit fails if a field with one of those names is
 * ever added.
 */
export const BLOG_ROUTE = ROUTES.blog

/**
 * The hero's copy.
 *
 * `BLOG.hero` already holds these strings and feeds the page's metadata, so
 * pointing the defaults at it keeps one source rather than two that can
 * disagree. The component used to hard-code the same words a second time.
 */
export const BLOG_HERO_DEFAULTS = {
  eyebrow: BLOG.hero.eyebrow,
  h1: BLOG.hero.h1,
  description: BLOG.hero.description,
  /*
   * No CTA field.
   *
   * The hero does not render one — it leads straight into the featured article,
   * which is the action. A `primaryCtaLabel` here would be a box in the editor
   * whose text never appears anywhere, and the schema audit refuses fields the
   * component does not read. If the hero gains a button, the field comes back
   * with it.
   */
}

/**
 * Hero defaults plus the fallback-visual slot. Built here rather than in
 * mediaSlots.ts because that module would then have to import this one, which
 * already imports it — a cycle.
 */
export const BLOG_HERO_CONTENT = withMediaSlots(BLOG_HERO_DEFAULTS, BLOG_HERO_SLOTS)

/** The heading above the article grid. */
export const BLOG_ARCHIVE_DEFAULTS = {
  eyebrow: 'BÀI VIẾT',
  h2: 'Mới nhất từ Gcalls',
  /** The neutral option in the hub filter row. The hubs themselves are WordPress's. */
  allFilterLabel: 'Tất cả',
  emptyLabel: 'Chưa có bài viết phù hợp với bộ lọc này.',
}

/**
 * The FAQ, editable — and the structured data reads the SAME object.
 *
 * On the integration routes the FAQ stays source-controlled because the visible
 * accordion and the FAQPage JSON-LD are built from separate reads, so editing
 * one would silently desync the other. Here `BlogPage` builds its JSON-LD from
 * the merged content, so the answer a reader sees and the answer Google is told
 * cannot drift apart. That is what makes it safe to expose.
 */
export const BLOG_FAQ_DEFAULTS = {
  // The heading the page has always shown, so the default render is unchanged.
  h2: `Câu hỏi thường gặp — ${BLOG.breadcrumbLabel}`,
  items: BLOG.faq,
}

export const BLOG_SECTIONS: SectionDef[] = [
  {
    key: 'hero',
    label: 'Hero',
    previewSelector: 'main > section:first-of-type',
    defaults: BLOG_HERO_CONTENT,
    fields: mediaFieldsFor(BLOG_HERO_SLOTS),
  },
  {
    key: 'archive',
    label: 'Danh sách bài viết',
    previewSelector: 'section[aria-labelledby="blog-archive"]',
    defaults: BLOG_ARCHIVE_DEFAULTS,
    /*
     * Everything in the grid below this heading comes from WordPress at
     * runtime. None of it is stored here, and the audit enforces that.
     */
    dynamic: ['posts', 'hubs', 'terms', 'articles', 'cards'],
  },
  {
    key: 'faq',
    label: 'Câu hỏi thường gặp',
    previewSelector: 'section[aria-labelledby="blog-faq"]',
    defaults: BLOG_FAQ_DEFAULTS,
    fields: {
      items: { type: 'cards', label: 'Các câu hỏi' },
    },
  },
  {
    key: 'finalCta',
    label: 'CTA cuối trang',
    previewSelector: 'section[aria-labelledby="blog-cta"]',
    defaults: BLOG.finalCta,
  },
]
