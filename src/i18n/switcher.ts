import { DEFAULT_LOCALE, LOCALES, getLocale, type LocaleCode, type LocaleDef } from './locales'
import { alternatesFor } from './routes'

/**
 * What the language switcher shows for a page (React Shell 0.4.7).
 *
 * Every configured language is listed, so visitors can see which languages
 * are coming, but only a language that is public AND has a real translation
 * of this page gets a link. Everything else is `pending`: rendered without an
 * href, aria-disabled, labelled "Đang cập nhật". That keeps the SEO contract
 * from the i18n foundation: no fake URL, no hreflang, nothing for a crawler
 * to follow into an empty or untranslated page.
 *
 * Vietnamese is always present and never pending, whatever the config says,
 * so a broken/missing language config degrades to "VI only", never to nothing.
 */
export type SwitcherEntry =
  | { kind: 'current'; locale: LocaleDef; href: string }
  | { kind: 'available'; locale: LocaleDef; href: string }
  | { kind: 'pending'; locale: LocaleDef }

export function switcherEntries(viPath: string, current: LocaleCode = DEFAULT_LOCALE): SwitcherEntry[] {
  let alternates: ReturnType<typeof alternatesFor> = []
  try {
    alternates = alternatesFor(viPath)
  } catch {
    alternates = []
  }
  const hrefOf = new Map(alternates.map((a) => [a.locale.code, a.href]))
  // The page being shown is "current" only if it really is a public page in
  // that language; otherwise Vietnamese is current (that is what renders).
  const active: LocaleCode = current !== DEFAULT_LOCALE && hrefOf.has(current) ? current : DEFAULT_LOCALE
  const locales = LOCALES.length ? LOCALES : [getLocale(DEFAULT_LOCALE)]
  const out: SwitcherEntry[] = []
  for (const locale of locales) {
    if (locale.code === active) out.push({ kind: 'current', locale, href: hrefOf.get(locale.code) ?? viPath })
    else if (locale.code === DEFAULT_LOCALE) out.push({ kind: 'available', locale, href: viPath })
    else if (locale.public && hrefOf.has(locale.code)) out.push({ kind: 'available', locale, href: hrefOf.get(locale.code)! })
    else out.push({ kind: 'pending', locale })
  }
  if (!out.some((e) => e.locale.code === DEFAULT_LOCALE)) out.unshift({ kind: 'current', locale: getLocale(DEFAULT_LOCALE), href: viPath })
  return out
}
