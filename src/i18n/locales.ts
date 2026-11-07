/**
 * The six site languages and how each maps onto URLs and WordPress (Polylang).
 *
 * Only Vietnamese is public. The other five are configured so the URL scheme,
 * the WordPress side and the string catalogue can be prepared, but they stay
 * hidden until the site owner has approved real translated content. A hidden
 * locale is never linked from the UI, never put in hreflang, and its strings
 * fall back to Vietnamese (see ./index.ts) — nothing is machine translated.
 *
 * `prefix` is the URL prefix ('' = root, so every indexed Vietnamese URL keeps
 * its current path). `wpLocale` is the WordPress locale Polylang uses.
 */
export type LocaleCode = 'vi' | 'en' | 'th' | 'ja' | 'ko' | 'zh'

export interface LocaleDef {
  code: LocaleCode
  /** WordPress / Polylang locale. */
  wpLocale: string
  /** BCP 47 tag for <html lang>, hreflang and og:locale derivation. */
  bcp47: string
  /** URL prefix without trailing slash; '' for the default language at root. */
  prefix: string
  /** Short code shown in the language switcher (VI, EN, …). */
  label: string
  /** Full language name in that language (accessible name of the option). */
  name: string
  /** Public = linked, indexable. Flip only after owner-approved content exists. */
  public: boolean
}

export const DEFAULT_LOCALE: LocaleCode = 'vi'

export const LOCALES: readonly LocaleDef[] = [
  { code: 'vi', wpLocale: 'vi', bcp47: 'vi', prefix: '', label: 'VI', name: 'Tiếng Việt', public: true },
  { code: 'en', wpLocale: 'en_US', bcp47: 'en', prefix: '/en', label: 'EN', name: 'English', public: false },
  { code: 'th', wpLocale: 'th', bcp47: 'th', prefix: '/th', label: 'TH', name: 'ไทย', public: false },
  { code: 'ja', wpLocale: 'ja', bcp47: 'ja', prefix: '/ja', label: 'JA', name: '日本語', public: false },
  { code: 'ko', wpLocale: 'ko_KR', bcp47: 'ko', prefix: '/ko', label: 'KO', name: '한국어', public: false },
  { code: 'zh', wpLocale: 'zh_CN', bcp47: 'zh-Hans', prefix: '/zh-hans', label: 'ZH', name: '中文', public: false },
] as const

export function getLocale(code: LocaleCode): LocaleDef {
  return LOCALES.find((l) => l.code === code) ?? LOCALES[0]
}

/**
 * Locale of a pathname. A prefix only counts as a whole first segment
 * (`/en/…` or `/en`), so a Vietnamese slug that merely starts with "en" is
 * never misread. Hidden locales still resolve, so the Shell can render a safe
 * fallback instead of a silent 404 if someone reaches such a URL.
 */
export function resolveLocale(pathname: string): LocaleCode {
  for (const l of LOCALES) {
    if (!l.prefix) continue
    if (pathname === l.prefix || pathname.startsWith(`${l.prefix}/`)) return l.code
  }
  return DEFAULT_LOCALE
}

/** Path with the locale prefix removed (always starts with '/'). */
export function stripLocale(pathname: string): string {
  const code = resolveLocale(pathname)
  const { prefix } = getLocale(code)
  if (!prefix) return pathname || '/'
  const rest = pathname.slice(prefix.length)
  return rest.startsWith('/') ? rest : `/${rest}`
}

/** Path for `basePath` (a Vietnamese/root path) in `code`. */
export function localizePath(basePath: string, code: LocaleCode): string {
  const { prefix } = getLocale(code)
  const p = basePath.startsWith('/') ? basePath : `/${basePath}`
  return prefix ? `${prefix}${p === '/' ? '/' : p}` : p
}

export const PUBLIC_LOCALES = (): LocaleDef[] => LOCALES.filter((l) => l.public)

/** Polylang language slug for a locale ('vi', 'en', …, 'zh-hans'). */
export function polylangSlug(code: LocaleCode): string {
  const { prefix } = getLocale(code)
  return prefix ? prefix.slice(1) : code
}

/** Locale of the page currently open in the browser ('vi' off-browser). */
export function currentLocale(): LocaleCode {
  return typeof window === 'undefined' ? DEFAULT_LOCALE : resolveLocale(window.location.pathname)
}
