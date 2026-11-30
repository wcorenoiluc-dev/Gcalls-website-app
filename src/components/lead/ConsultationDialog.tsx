import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { X } from 'lucide-react'
import { useT } from '@/i18n'
import { useAdminBarOffset } from '@/components/navigation/useAdminBarOffset'
import { ConsultationForm } from '@/components/lead/ConsultationForm'
import { DIALOG_ROUTES, SOURCE_TO_INTEREST, captureTouch, readFormConfig, type CtaContext, type InterestValue } from '@/lib/leads/consultation'
import { parseLeadCtaContext } from '@/lib/leads/ctaLink'
import { ROUTES } from '@/config/navigation'

/**
 * One consultation dialog for the whole site (FORM-CONTRACT §4).
 *
 * On the product/solution routes (DIALOG_ROUTES), and only while the Gcalls CRM
 * plugin reports the public form enabled (window.gcallsCrmForm), a click on any same-origin `/lien-he/` link is
 * intercepted in the CAPTURE phase — before React Router's <Link> handler,
 * which skips navigation when the event is already default-prevented — and the
 * dialog opens instead, with the product preselected. The href stays the
 * no-JS / new-tab fallback: modified clicks, middle clicks and target=_blank
 * are never intercepted. Every other route — and every route while Core is
 * off — keeps navigating to /lien-he/, which then shows the honest notice.
 *
 * Dialog behaviour: role="dialog" + aria-modal, focus moves in, Tab is trapped,
 * Escape and the close button close it, focus returns to the link that opened
 * it, background scroll is locked, it sits below the WordPress admin bar, and
 * it is a bottom sheet at phone width with no horizontal overflow.
 */

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([tabindex="-1"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function ConsultationDialog() {
  const t = useT()
  const { pathname } = useLocation()
  const titleId = useId()
  const adminBarOffset = useAdminBarOffset()

  const [open, setOpen] = useState(false)
  const [interest, setInterest] = useState<InterestValue | undefined>()
  const [cta, setCta] = useState<CtaContext>({})
  const [config] = useState(readFormConfig)
  const enabled = config.enabled
  const [instance, setInstance] = useState(0)
  const triggerRef = useRef<HTMLElement | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const onDialogRoute = Object.hasOwn(DIALOG_ROUTES, pathname)
  const routeInterest = DIALOG_ROUTES[pathname] ?? undefined

  // First/last-touch attribution (PII-free, UTM/click ids only), once per page load.
  useEffect(() => {
    captureTouch()
  }, [])

  const close = useCallback(() => setOpen(false), [])

  // Intercept /lien-he/ links on the product/solution routes only.
  useEffect(() => {
    if (!onDialogRoute || !enabled) return

    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const anchor = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!anchor || (anchor.target && anchor.target !== '_self') || anchor.hasAttribute('download')) return
      if (anchor.closest('[data-lead-dialog]')) return

      let url: URL
      try {
        url = new URL(anchor.href, window.location.href)
      } catch {
        return
      }
      if (url.origin !== window.location.origin || url.pathname !== ROUTES.contact) return

      event.preventDefault()
      const ctx = parseLeadCtaContext(url.search)
      triggerRef.current = anchor
      setCta({ ctaId: anchor.getAttribute('data-cta-id') ?? undefined, ctaLocation: `dialog:${pathname}` })
      setInterest((ctx.source && SOURCE_TO_INTEREST[ctx.source]) || routeInterest)
      setInstance((n) => n + 1)
      setOpen(true)
    }

    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [onDialogRoute, enabled, routeInterest, pathname])

  // Close on route change.
  useEffect(() => {
    setOpen(false)
  }, [pathname])

  // Scroll lock.
  useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [open])

  // Escape + focus trap.
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close()
        return
      }
      if (event.key !== 'Tab' || !panelRef.current) return
      const items = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement)
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && (document.activeElement === first || !panelRef.current.contains(document.activeElement))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (document.activeElement === last || !panelRef.current.contains(document.activeElement))) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, close])

  // Focus in on open; back to the trigger on close.
  const wasOpen = useRef(false)
  useEffect(() => {
    if (open) {
      wasOpen.current = true
      const target = panelRef.current?.querySelector<HTMLElement>('input:not([tabindex="-1"]), select') ?? panelRef.current?.querySelector<HTMLElement>(FOCUSABLE)
      target?.focus()
    } else if (wasOpen.current) {
      wasOpen.current = false
      triggerRef.current?.focus()
    }
  }, [open])

  if (!onDialogRoute || !open) return null

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-[65] flex items-end justify-center sm:items-center"
      style={{ top: adminBarOffset }}
      role="presentation"
      data-lead-dialog=""
    >
      <div className="absolute inset-0 bg-[#1a1033]/55" aria-hidden="true" onClick={close} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex max-h-full w-full flex-col overflow-hidden rounded-t-2xl bg-[#faf8fe] shadow-2xl sm:max-h-[90%] sm:max-w-xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#e7e1f3] px-5 py-3 sm:px-7">
          <h2 id={titleId} className="text-lg font-extrabold text-foreground">{t('lead.title')}</h2>
          <button
            type="button"
            onClick={close}
            aria-label={t('lead.dialog.close')}
            className="-mr-2 flex h-11 w-11 items-center justify-center rounded-lg hover:bg-[#f0ebfa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#673ab7]"
          >
            <X size={22} aria-hidden="true" />
          </button>
        </div>
        <div className="overflow-y-auto overflow-x-hidden overscroll-contain px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-4 sm:pb-4">
          <p className="mb-3 px-2 text-base text-muted-foreground">{t('lead.intro')}</p>
          <ConsultationForm key={instance} placement="product_dialog" config={config} initialInterest={interest} cta={cta} labelledBy={titleId} hideHeading />
        </div>
      </div>
    </div>
  )
}
