import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Menu, X } from 'lucide-react'
import { Link } from 'react-router'
import { ctaAttrs } from '@/components/common/Button'
import { PRIMARY_CTA } from '@/config/navigation'
import { leadCtaHref } from '@/lib/leads/ctaLink'
import { GcallsLogo } from '@/components/brand/GcallsLogo'
import { DesktopNav } from './DesktopNav'
import { MobileMenu } from './MobileMenu'
import { LanguageSwitcher, LanguageSwitcherFallback } from './LanguageSwitcher'
import { SafeBoundary } from '@/components/common/SafeBoundary'
import { useAdminBarOffset } from './useAdminBarOffset'

/**
 * Site header. Extracted from the `NavBar` in the Figma Make monolith with
 * its visual design preserved exactly: fixed position, translucent white with
 * a 16px backdrop blur, purple hairline border, and a shadow that appears
 * once the page is scrolled.
 *
 * Functional changes:
 *  - dead `href="#"` links replaced with real routes (see config/navigation)
 *  - the mobile toggle now opens an actual panel
 *  - toggle grown to a 44x44 tap target (was ~38px)
 *
 * Fail-safe (0.4.7): the menu button is shown whenever the desktop nav is NOT
 * actually usable — not rendered, threw, or has no box (hidden by a
 * breakpoint, or by any third-party stylesheet that beats Tailwind's layered
 * utilities). So "logo only" — no nav and no button — cannot happen, and in
 * the normal state exactly one of the two shows. Measured on layout and then
 * by a ResizeObserver on the nav (event-driven; no polling watchdog).
 */
/**
 * Desktop nav from 1024 CSS px (0.4.11). Written in px, not rem: a rem query
 * moves with the visitor's default font size, so on a browser set to a larger
 * text size the full menu used to give way to the button on a wide screen.
 * Below 1024px the six groups + CTA do not fit on one line, so the hamburger
 * takes over there instead of the labels wrapping onto two lines.
 */
const MD = '(min-width: 1024px)'

function navHasBox(el: Element | null): boolean {
  if (!el) return false
  const r = el.getBoundingClientRect()
  if (r.width < 1 || r.height < 1) return false
  const c = window.getComputedStyle(el)
  return c.visibility !== 'hidden' && Number(c.opacity) > 0 && el.querySelectorAll('a,button').length >= 3
}

function useDesktopNavUsable(headerRef: React.RefObject<HTMLElement | null>) {
  const [usable, setUsable] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(MD).matches)
  const [failed, setFailed] = useState(false)
  const measure = useCallback(() => {
    const nav = headerRef.current?.querySelector('[data-gcalls-desktop-nav]') ?? null
    setUsable(!failed && navHasBox(nav))
  }, [failed, headerRef])

  useLayoutEffect(() => {
    measure()
    const nav = headerRef.current?.querySelector('[data-gcalls-desktop-nav]')
    const ro = typeof ResizeObserver !== 'undefined' && nav ? new ResizeObserver(measure) : null
    if (nav) ro?.observe(nav)
    const mql = window.matchMedia?.(MD)
    mql?.addEventListener?.('change', measure)
    window.addEventListener('resize', measure)
    return () => {
      ro?.disconnect()
      mql?.removeEventListener?.('change', measure)
      window.removeEventListener('resize', measure)
    }
  }, [measure, headerRef])

  return { usable: usable && !failed, onNavError: () => setFailed(true) }
}

export function Header() {
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const headerRef = useRef<HTMLElement>(null)
  const { usable: navUsable, onNavError } = useDesktopNavUsable(headerRef)
  // Logged-in editors: sit below the WordPress admin bar instead of under it.
  const adminBarOffset = useAdminBarOffset()

  // The desktop nav came back (e.g. resized to desktop): the panel is redundant.
  useEffect(() => {
    if (navUsable) setMobileOpen(false)
  }, [navUsable])

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <>
      <header
        ref={headerRef}
        data-gcalls-menu-mode={navUsable ? 'desktop' : 'button'}
        className="fixed top-0 left-0 right-0 z-50 transition-[background-color,box-shadow] duration-200"
        data-admin-bar-offset={adminBarOffset || undefined}
        style={{
          top: adminBarOffset,
          background: scrolled ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.85)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          borderBottom: '1px solid rgba(103,58,183,0.10)',
          boxShadow: scrolled ? '0 1px 12px rgba(103,58,183,0.07)' : 'none',
        }}
      >
        <div className="max-w-[1440px] mx-auto px-5 min-[1024px]:px-4 xl:px-8 h-16 flex items-center justify-between gap-3 min-[1024px]:gap-2 xl:gap-4">
          <GcallsLogo variant="header" />

          <SafeBoundary onError={onNavError}>
            <DesktopNav />
          </SafeBoundary>

          <div className="flex flex-none items-center gap-2 xl:gap-3">
            <SafeBoundary fallback={<LanguageSwitcherFallback />}>
              <LanguageSwitcher />
            </SafeBoundary>
            <Link
              {...ctaAttrs('primary')}
              /* Carries conversion context so a header lead is attributed to
                 the header, not recorded as an untracked direct visit. */
              to={leadCtaHref({ intent: 'consultation', source: 'consultation' })}
              className="hidden md:inline-flex items-center justify-center gap-1.5 whitespace-nowrap text-sm min-[1024px]:max-xl:text-[13px] font-semibold px-4 min-[1024px]:max-xl:px-3 xl:px-5 py-2.5 max-lg:min-h-11 rounded-xl transition-colors duration-150 hover:bg-[#5929a8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#673ab7]"
              style={{
                background: '#673ab7',
                color: '#fff',
                fontFamily: "'Open Sans', sans-serif",
                boxShadow: '0 2px 16px rgba(103,58,183,0.28)',
              }}
            >
              {PRIMARY_CTA.label}
            </Link>

            <button
              ref={toggleRef}
              type="button"
              data-gcalls-menu-fallback={navUsable ? undefined : ''}
              className="w-11 h-11 -mr-2 flex items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#673ab7]"
              onClick={() => setMobileOpen((value) => !value)}
              // Inline display: derived from the nav's real box, and not
              // overridable by a stray stylesheet (no !important needed).
              style={{ color: '#673ab7', display: navUsable ? 'none' : 'flex' }}
              aria-expanded={mobileOpen}
              aria-haspopup="dialog"
              aria-label={mobileOpen ? 'Đóng menu' : 'Mở menu'}
            >
              {mobileOpen ? <X size={22} /> : <Menu size={24} aria-hidden="true" />}
            </button>
          </div>
        </div>
      </header>

      <MobileMenu
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        triggerRef={toggleRef}
        anyWidth={!navUsable}
      />
    </>
  )
}
