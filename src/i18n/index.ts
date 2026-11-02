import { useLocation } from 'react-router'
import { vi, type MessageKey } from './messages/vi'
import { DEFAULT_LOCALE, resolveLocale, type LocaleCode } from './locales'

export * from './locales'
export type { MessageKey }

/**
 * Translation catalogues. Only Vietnamese exists today; the other locales are
 * intentionally empty until the owner supplies approved translations. Do not
 * fill these with machine translation.
 */
const CATALOGUES: Record<LocaleCode, Partial<Record<MessageKey, string>>> = {
  vi,
  en: {},
  th: {},
  ja: {},
  ko: {},
  zh: {},
}

/** Translate `key` for `locale`, falling back to Vietnamese. */
export function t(key: MessageKey, locale: LocaleCode = DEFAULT_LOCALE): string {
  return CATALOGUES[locale]?.[key] ?? vi[key]
}

/** Keys present in Vietnamese but missing for `locale` (for the manifest). */
export function missingKeys(locale: LocaleCode): MessageKey[] {
  return (Object.keys(vi) as MessageKey[]).filter((k) => CATALOGUES[locale]?.[k] === undefined)
}

export function useLocale(): LocaleCode {
  const { pathname } = useLocation()
  return resolveLocale(pathname)
}

/** `t` bound to the current route's locale. */
export function useT(): (key: MessageKey) => string {
  const locale = useLocale()
  return (key) => t(key, locale)
}
