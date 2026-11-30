import type { WpPageBootstrap } from '@/lib/gcallsContent/types'

/**
 * The WordPress page the server attached to THIS document, or null.
 *
 * Only honoured when the bootstrap's `routePath` is the current pathname, so a
 * client-side navigation away from (and back to) the page never shows its
 * content on another URL.
 */
export function readWpPage(pathname: string): WpPageBootstrap | null {
  if (typeof window === 'undefined') return null
  const cfg = window.__GCALLS_SHELL_CONFIG__
  if (!cfg || cfg.routePath !== pathname) return null
  const page = cfg.wpPage
  if (!page || typeof page !== 'object') return null
  if (typeof page.title !== 'string' || typeof page.html !== 'string' || page.html.trim() === '') return null
  return page
}
