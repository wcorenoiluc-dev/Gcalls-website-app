import { DEFAULT_LOCALE, LOCALES, getLocale, type LocaleCode, type LocaleDef } from './locales'

/**
 * Multilingual route registry.
 *
 * Key: the Vietnamese (root) path of a route. Value: the path of each REAL,
 * owner-approved translation of that page. A locale that is absent here has no
 * translation, and nothing may link to it — no invented `/en/<slug>/` URLs.
 *
 * Empty on purpose: no translation has been approved yet. Add an entry only
 * together with the translated WordPress page (Polylang) it points to.
 */
export const TRANSLATED_ROUTES: Readonly<Record<string, Partial<Record<Exclude<LocaleCode, 'vi'>, string>>>> = {}

/** Path of `viPath` in `code`, or null when no approved translation exists. */
export function translatedPath(viPath: string, code: LocaleCode): string | null {
  if (code === DEFAULT_LOCALE) return viPath
  const entry = TRANSLATED_ROUTES[viPath]
  const p = entry?.[code as Exclude<LocaleCode, 'vi'>]
  return p && getLocale(code).prefix && p.startsWith(`${getLocale(code).prefix}/`) ? p : null
}

export interface Alternate {
  locale: LocaleDef
  href: string
}

/**
 * Language alternates for a page: the Vietnamese original plus every PUBLIC
 * locale that has a real translation. Hidden locales never appear, so this is
 * safe to drive both the switcher and hreflang from.
 */
export function alternatesFor(viPath: string, publicOnly = true): Alternate[] {
  const out: Alternate[] = []
  for (const l of LOCALES) {
    if (publicOnly && !l.public) continue
    const href = translatedPath(viPath, l.code)
    if (href) out.push({ locale: l, href })
  }
  return out
}
