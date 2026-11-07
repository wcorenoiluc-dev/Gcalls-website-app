import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, Globe } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { stripLocale, useLocale, useT } from '@/i18n'
import { LOCALES } from '@/i18n/locales'
import { switcherEntries } from '@/i18n/switcher'
import { maybeFault } from '@/lib/faults'

/**
 * Language switcher — header, every width (React Shell 0.4.7).
 *
 * A disclosure button ("VI ▾") that opens a list of all six languages:
 * Vietnamese is the current page; the five languages without approved
 * content are listed as "Đang cập nhật" — real buttons (so a keyboard user
 * reaches them and hears the status) with aria-disabled and NO href, so
 * nothing crawlable or clickable leads to an empty page. See ../../i18n/switcher.ts.
 *
 * Until 0.4.6 this component rendered nothing while only Vietnamese was
 * public; the owner asked for the pending languages to be visible.
 *
 * The same markup contract (data-gcalls-lang, -trigger, -list, data-lang) is
 * rendered by the plugin's PHP on theme pages, so one audit covers both.
 */
const ring = 'focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#1a1033]'

export function LanguageSwitcher() {
  maybeFault('lang-switcher')
  const { pathname } = useLocation()
  const current = useLocale()
  const t = useT()
  const entries = switcherEntries(stripLocale(pathname), current)
  const active = entries.find((e) => e.kind === 'current') ?? entries[0]
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listId = useId()

  useEffect(() => setOpen(false), [pathname])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    const onOutside = (e: Event) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onOutside)
    document.addEventListener('focusin', onOutside)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onOutside)
      document.removeEventListener('focusin', onOutside)
    }
  }, [open])

  return (
    <div ref={rootRef} className="relative" data-gcalls-lang data-gcalls-lang-host="react">
      <button
        ref={triggerRef}
        type="button"
        data-gcalls-lang-trigger
        aria-expanded={open}
        aria-controls={listId}
        aria-label={`${t('lang.switcher.aria')} — ${t('lang.current')}: ${active.locale.name}`}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2 text-sm font-semibold text-[#4a2391] transition-colors duration-150 hover:bg-[#f5f1fc] ${ring}`}
        style={{ fontFamily: "'Open Sans', sans-serif" }}
      >
        <Globe size={17} aria-hidden="true" />
        <span>{active.locale.label}</span>
        <ChevronDown size={14} aria-hidden="true" className={`transition-transform duration-150 ${open ? 'rotate-180' : ''}`} />
      </button>

      <ul
        id={listId}
        data-gcalls-lang-list
        hidden={!open}
        aria-label={t('lang.switcher.aria')}
        className="max-sm:fixed max-sm:inset-x-4 max-sm:top-full sm:absolute sm:right-0 sm:top-full sm:w-72 mt-2 z-[55] rounded-xl bg-white p-2 shadow-[0_12px_32px_rgba(30,32,38,0.14)] ring-1 ring-[#673ab7]/15"
        style={{ fontFamily: "'Open Sans', sans-serif" }}
      >
        {entries.map((entry) => {
          const { locale } = entry
          const code = <span className="w-8 shrink-0 font-bold">{locale.label}</span>
          const name = (
            <span lang={locale.bcp47} className="min-w-0 flex-1 truncate">
              {locale.name}
            </span>
          )
          if (entry.kind === 'pending') {
            return (
              <li key={locale.code}>
                <button
                  type="button"
                  data-lang={locale.code}
                  aria-disabled="true"
                  onClick={(e) => e.preventDefault()}
                  className={`flex w-full min-h-11 cursor-default items-center gap-2 rounded-lg px-3 text-left text-sm text-slate-500 ${ring}`}
                >
                  {code}
                  {name}
                  <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                    {t('lang.pending')}
                  </span>
                </button>
              </li>
            )
          }
          return (
            <li key={locale.code}>
              <Link
                to={entry.href}
                data-lang={locale.code}
                aria-current={entry.kind === 'current' ? 'true' : undefined}
                onClick={() => setOpen(false)}
                className={`flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm ${
                  entry.kind === 'current' ? 'bg-[#f5f1fc] text-[#4a2391]' : 'text-slate-800 hover:bg-slate-100'
                } ${ring}`}
              >
                {code}
                {name}
                {entry.kind === 'current' && (
                  <span className="shrink-0 text-xs font-semibold text-[#4a2391]">{t('lang.current')}</span>
                )}
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/**
 * Fallback if the switcher itself throws: native <details>, no router, no
 * state — still VI + the five pending languages, still href-less for them.
 */
export function LanguageSwitcherFallback() {
  return (
    <details className="relative" data-gcalls-lang data-gcalls-lang-host="fallback">
      <summary
        data-gcalls-lang-trigger
        className={`flex h-11 min-w-11 cursor-pointer list-none items-center justify-center rounded-lg px-2 text-sm font-semibold text-[#4a2391] ${ring}`}
      >
        VI
      </summary>
      <ul data-gcalls-lang-list className="absolute right-0 top-full z-[55] mt-2 w-60 rounded-xl bg-white p-2 shadow-lg ring-1 ring-[#673ab7]/15">
        {LOCALES.map((l) => (
          <li key={l.code} data-lang={l.code} className="flex min-h-11 items-center gap-2 px-3 text-sm" aria-current={l.code === 'vi' ? 'true' : undefined}>
            <span className="w-8 font-bold">{l.label}</span>
            <span lang={l.bcp47}>{l.name}</span>
            {l.code !== 'vi' && <span className="text-xs text-slate-500">Đang cập nhật</span>}
          </li>
        ))}
      </ul>
    </details>
  )
}
