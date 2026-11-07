/**
 * Fault injection for the public-UI audit (scripts/public-ui-audit.mjs).
 *
 * `window.__GCALLS_FAULTS__ = ['desktop-nav']` makes that component throw
 * while rendering, so the audit can prove the header degrades to a usable
 * menu instead of a logo-only bar. Only the visitor's own page can set the
 * flag; it changes nothing for anyone else and nothing when absent.
 */
export function maybeFault(name: 'desktop-nav' | 'lang-switcher'): void {
  if (typeof window === 'undefined') return
  const list = (window as unknown as { __GCALLS_FAULTS__?: unknown }).__GCALLS_FAULTS__
  if (Array.isArray(list) && list.includes(name)) throw new Error(`gcalls fault injected: ${name}`)
}
