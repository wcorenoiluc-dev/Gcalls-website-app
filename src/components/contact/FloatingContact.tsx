import { useEffect, useState } from 'react'
import { CONTACT } from '@/config/navigation'
import { useT } from '@/i18n'

/**
 * Floating contact: call the hotline or message the Fanpage.
 *
 * Desktop (md+): two round buttons fixed bottom-right, label revealed on
 * hover/focus, plus a collapse toggle (remembered for the session) for when
 * the cluster sits over content.
 * Mobile: a two-button bar pinned to the bottom, padded for the iPhone home
 * indicator. A spacer of the same height is rendered in the page flow so the
 * footer and final CTAs are never hidden behind it.
 *
 * Deliberately plain links: no third-party widget, SDK, pixel or font. Icons
 * are local SVG. No analytics event is emitted because the site has no
 * approved analytics mechanism (add one there, not here).
 *
 * Stacking: z-40, below the header (z-50) and the mobile menu / dialogs
 * (z-60), so an open menu or modal always covers it. The mobile bar also hides
 * while a form field has focus, so the on-screen keyboard never pushes it over
 * the field being typed in.
 */

const STORAGE_KEY = 'gcalls.contact.collapsed'

/** The light variant forces a purple text fill that would otherwise inherit into the dark tooltip. */
const LABEL_STYLE = { color: '#ffffff', WebkitTextFillColor: '#ffffff' } as const

function PhoneIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M6.6 2.5c.5-.5 1.3-.6 1.9-.2l2.4 1.6c.6.4.9 1.2.6 1.9l-.9 2.2c-.2.4-.1.9.2 1.2l3.9 3.9c.3.3.8.4 1.2.2l2.2-.9c.7-.3 1.5 0 1.9.6l1.6 2.4c.4.6.3 1.4-.2 1.9l-1.6 1.6c-1.2 1.2-3 1.6-4.6 1-3-1.1-5.6-2.8-7.8-5s-3.9-4.8-5-7.8c-.6-1.6-.2-3.4 1-4.6z"
      />
    </svg>
  )
}

function MessengerIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M12 2.2C6.4 2.2 2 6.3 2 11.6c0 2.8 1.2 5.2 3.3 6.9v3.3l3.1-1.7c1.1.3 2.3.5 3.6.5 5.6 0 10-4.1 10-9.4S17.6 2.2 12 2.2zm1 12.6-2.6-2.7-4.9 2.7 5.4-5.7 2.6 2.7 4.9-2.7-5.4 5.7z"
      />
    </svg>
  )
}

function readCollapsed(): boolean {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

const FIELD_SELECTOR = 'input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), textarea, select, [contenteditable="true"]'

export function FloatingContact() {
  const t = useT()
  const [collapsed, setCollapsed] = useState(false)
  const [typing, setTyping] = useState(false)

  useEffect(() => {
    setCollapsed(readCollapsed())
  }, [])

  useEffect(() => {
    const onIn = (e: FocusEvent) => {
      const el = e.target as Element | null
      if (el && typeof el.matches === 'function' && el.matches(FIELD_SELECTOR)) setTyping(true)
    }
    const onOut = () => setTyping(false)
    document.addEventListener('focusin', onIn)
    document.addEventListener('focusout', onOut)
    return () => {
      document.removeEventListener('focusin', onIn)
      document.removeEventListener('focusout', onOut)
    }
  }, [])

  const toggle = () => {
    setCollapsed((c) => {
      const next = !c
      try {
        window.sessionStorage.setItem(STORAGE_KEY, next ? '1' : '0')
      } catch {
        /* storage unavailable: state just isn't remembered */
      }
      return next
    })
  }

  const ring =
    'focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#1a1033]'

  return (
    <>
      {/* Desktop cluster */}
      <div
        className="gcalls-floating-contact hidden md:flex fixed right-5 bottom-5 z-40 flex-col items-end gap-3"
        role="group"
        aria-label={t('contact.group.aria')}
        data-collapsed={collapsed ? 'true' : 'false'}
      >
        {!collapsed && (
          <>
            <div className="relative flex items-center">
              <a
                href={CONTACT.phoneHref}
                aria-label={t('contact.call.aria')}
                data-contact="phone"
                data-gcalls-button=""
                data-variant="primary"
                className={`peer relative flex h-14 w-14 items-center justify-center rounded-full bg-[#673ab7] text-white shadow-[0_8px_24px_rgba(76,29,149,0.35)] motion-safe:transition-transform motion-safe:duration-150 hover:scale-105 ${ring}`}
              >
                <PhoneIcon className="h-6 w-6" />
              </a>
              <span aria-hidden="true" style={LABEL_STYLE} className="pointer-events-none absolute right-full top-1/2 -translate-y-1/2 mr-3 whitespace-nowrap rounded-lg bg-[#1a1033] px-3 py-1.5 text-sm font-semibold text-white opacity-0 shadow-lg motion-safe:transition-opacity motion-safe:duration-150 peer-hover:opacity-100 peer-focus-visible:opacity-100">
                {t('contact.call.label')}
              </span>
            </div>
            <div className="relative flex items-center">
              <a
                href={CONTACT.messengerHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t('contact.messenger.aria')}
                data-contact="messenger"
                data-gcalls-button=""
                data-variant="light"
                className={`peer relative flex h-14 w-14 items-center justify-center rounded-full bg-white text-[#673ab7] ring-1 ring-[#673ab7]/25 shadow-[0_8px_24px_rgba(76,29,149,0.22)] motion-safe:transition-transform motion-safe:duration-150 hover:scale-105 ${ring}`}
              >
                <MessengerIcon className="h-7 w-7" />
              </a>
              <span aria-hidden="true" style={LABEL_STYLE} className="pointer-events-none absolute right-full top-1/2 -translate-y-1/2 mr-3 whitespace-nowrap rounded-lg bg-[#1a1033] px-3 py-1.5 text-sm font-semibold text-white opacity-0 shadow-lg motion-safe:transition-opacity motion-safe:duration-150 peer-hover:opacity-100 peer-focus-visible:opacity-100">
                {t('contact.messenger.label')}
              </span>
            </div>
          </>
        )}
        <button
          type="button"
          onClick={toggle}
          aria-expanded={!collapsed}
          aria-label={collapsed ? t('contact.expand') : t('contact.collapse')}
          data-contact="toggle"
          data-gcalls-button=""
          data-variant="light"
          className={`flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#4c1d95] ring-1 ring-[#673ab7]/25 shadow-md ${ring}`}
        >
          {collapsed ? (
            <PhoneIcon className="h-5 w-5" />
          ) : (
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" focusable="false">
              <path fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" d="M7 10l5 5 5-5" />
            </svg>
          )}
        </button>
      </div>

      {/* Mobile bar */}
      <div
        className="gcalls-contact-bar md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-[#673ab7]/15 bg-white/95 backdrop-blur"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)', display: typing ? 'none' : undefined }}
        role="group"
        aria-label={t('contact.group.aria')}
      >
        <div className="grid grid-cols-2 gap-2 px-3 py-2">
          <a
            href={CONTACT.phoneHref}
            aria-label={t('contact.call.aria')}
            data-contact="phone"
              data-gcalls-button=""
              data-variant="primary"
            className={`flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#673ab7] px-3 text-[15px] font-bold text-white ${ring}`}
          >
            <PhoneIcon className="h-5 w-5" />
            {t('contact.call.short')}
          </a>
          <a
            href={CONTACT.messengerHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('contact.messenger.aria')}
            data-contact="messenger"
              data-gcalls-button=""
              data-variant="light"
            className={`flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-3 text-[15px] font-bold text-[#4c1d95] ring-1 ring-[#673ab7]/30 ${ring}`}
          >
            <MessengerIcon className="h-5 w-5" />
            {t('contact.messenger.short')}
          </a>
        </div>
      </div>
      {/* Keeps the end of the page clear of the mobile bar. */}
      <div
        className="md:hidden"
        aria-hidden="true"
        style={{ height: 'calc(72px + env(safe-area-inset-bottom, 0px))' }}
      />
    </>
  )
}
