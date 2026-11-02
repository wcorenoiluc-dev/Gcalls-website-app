import { useEffect, useState } from 'react'

/**
 * How far a `position: fixed` element pinned to the top must sit to stay
 * clear of the WordPress admin bar.
 *
 * The admin bar is `#wpadminbar`: fixed, 32px tall on desktop, 46px at
 * ≤782px, and `position: absolute` at ≤600px (it scrolls away with the page).
 * It sits at z-index 99999, so a header pinned at `top: 0` ends up UNDER it,
 * and for a logged-in editor the top half of the header disappears — the nav
 * labels, the logo, the CTA. Logged-out visitors never see the bar, which is
 * why every anonymous audit passed (gcalls.co, 2026-11-02).
 *
 * The Shell template does not emit WordPress's `admin-bar` body class, so the
 * usual `.admin-bar header { top: 32px }` has nothing to match. Measuring the
 * bar's live bottom edge instead covers all three WordPress layouts with one
 * rule: 32 / 46 while fixed, shrinking to 0 as the absolute bar scrolls off.
 *
 * Returns 0 when there is no admin bar, so anonymous rendering is unchanged.
 */
export function useAdminBarOffset(): number {
  const [offset, setOffset] = useState(0)

  useEffect(() => {
    if (typeof document === 'undefined') return
    let bar = document.getElementById('wpadminbar')
    let frame = 0

    const measure = () => {
      frame = 0
      if (!bar || !bar.isConnected) bar = document.getElementById('wpadminbar')
      const next = bar ? Math.max(0, Math.round(bar.getBoundingClientRect().bottom)) : 0
      setOffset((prev) => (prev === next ? prev : next))
    }
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(measure)
    }

    measure()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    // The admin bar is printed in the footer, after the app root, so it can
    // appear after the first measure.
    const observer = typeof MutationObserver !== 'undefined' && !bar
      ? new MutationObserver(() => { if (document.getElementById('wpadminbar')) { schedule(); observer && observer.disconnect() } })
      : null
    observer?.observe(document.body, { childList: true })
    const resize = typeof ResizeObserver !== 'undefined' && bar ? new ResizeObserver(schedule) : null
    if (bar) resize?.observe(bar)

    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      observer?.disconnect()
      resize?.disconnect()
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [])

  return offset
}
