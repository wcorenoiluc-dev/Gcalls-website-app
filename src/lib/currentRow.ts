/**
 * Whether a routing-table row describes the page it is rendered on.
 *
 * Product-boundary tables mark the current page's row and render it without a
 * link — a link back to the page you are on is a dead end. That mark used to
 * be the row's `current` flag alone. Content Studio does not store `current`
 * where the item schema has no such field, so after a save the flag came back
 * from the default row at the same INDEX: the marked row's `path` was editable
 * but could never take effect, and a reordered list marked the wrong row.
 *
 * The row is current when its `path` is this page's path. An explicit
 * `current: false` still forces a link (the integration pages expose that
 * toggle). Change the path of the current row and it becomes a link to the new
 * path; keep the path and it stays marked.
 */

/** The pathname of a site path, with a trailing slash; null for anything else. */
export function sitePathname(href: string): string | null {
  if (!href.startsWith('/') || href.startsWith('//')) return null
  let pathname = href.split(/[?#]/, 1)[0]
  try {
    pathname = decodeURI(pathname)
  } catch {
    // keep it encoded: a malformed escape still compares byte for byte
  }
  return pathname.endsWith('/') ? pathname : `${pathname}/`
}

export function isSamePage(href: string, pathname: string): boolean {
  const a = sitePathname(href)
  return a !== null && a === sitePathname(pathname)
}

export function isCurrentRow(item: { path: string; current?: boolean }, pathname: string): boolean {
  return item.current !== false && isSamePage(item.path, pathname)
}
