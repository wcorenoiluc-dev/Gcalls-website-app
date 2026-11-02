import { Link, useLocation } from 'react-router'
import { alternatesFor } from '@/i18n/routes'
import { stripLocale, useLocale, useT } from '@/i18n'

/**
 * Language switcher for the desktop header and the mobile menu.
 *
 * Renders nothing until at least two locales are public AND the current page
 * has a real translation — today only Vietnamese is public, so it is inert.
 * It never links a hidden locale or an untranslated page: no fake URLs, no
 * silent 404s. It owns its layout classes, so when it renders nothing it
 * leaves no empty wrapper (no stray flex gap or padding) behind.
 */
export function LanguageSwitcher({ variant = 'desktop', onNavigate }: { variant?: 'desktop' | 'mobile'; onNavigate?: () => void }) {
  const { pathname } = useLocation()
  const current = useLocale()
  const t = useT()
  const alternates = alternatesFor(stripLocale(pathname))
  if (alternates.length < 2) return null

  const base =
    variant === 'desktop'
      ? 'hidden md:flex items-center gap-1 text-sm font-semibold'
      : 'mx-1 mt-4 flex flex-wrap gap-2 border-t border-slate-200 pt-4 text-base font-semibold'

  return (
    <nav aria-label={t('lang.switcher.aria')} className={base} data-lang-switcher={variant}>
      {alternates.map(({ locale, href }) =>
        locale.code === current ? (
          <span
            key={locale.code}
            aria-current="true"
            lang={locale.bcp47}
            title={`${t('lang.current')}: ${locale.name}`}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-[#f5f1fc] px-2 text-[#4a2391]"
          >
            {locale.label}
          </span>
        ) : (
          <Link
            key={locale.code}
            to={href}
            lang={locale.bcp47}
            hrefLang={locale.bcp47}
            aria-label={locale.name}
            onClick={onNavigate}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-2 text-slate-700 hover:bg-slate-100 focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#1a1033]"
          >
            {locale.label}
          </Link>
        ),
      )}
    </nav>
  )
}
