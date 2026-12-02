import { useLocation } from 'react-router'
import { readWpPage } from '@/lib/wp/page'
import { NotFoundPage } from './NotFoundPage'
import { ThankYouPage } from './ThankYouPage'
import '@/styles/wp-content.css'

/**
 * A published WordPress page (0.4.11: /chinh-sach-bao-mat/) inside the same
 * SiteLayout as every other Shell route, so it gets the live header and
 * footer instead of the theme's.
 *
 * The text is NOT in the bundle: React Shell's PHP reads the page from the
 * database on each request and passes it in the bootstrap, after WordPress
 * has run it through wp_kses_post(). Editing the page in wp-admin changes
 * this page with no rebuild.
 *
 * Any other unknown path (no bootstrap for it) is still the 404 page.
 */
const THANK_YOU_PATH = '/cam-on-dang-ky/'

export function WpContentPage() {
  const { pathname } = useLocation()
  const page = readWpPage(pathname)
  if (!page) return <NotFoundPage />
  // Gcalls CRM's thank-you route (Task 12): its bootstrap only exists while the CRM flag is on.
  if (pathname === THANK_YOU_PATH) return <ThankYouPage />

  return (
    <section className="w-full pt-28 pb-20 sm:pt-32" style={{ fontFamily: "'Open Sans', sans-serif" }}>
      <article className="mx-auto w-full max-w-[920px] px-5 sm:px-8" data-gcalls-wp-page>
        <h1
          className="text-left text-[28px] leading-tight sm:text-4xl font-extrabold tracking-tight"
          style={{ color: '#1e2026' }}
        >
          {page.title}
        </h1>
        <div className="gcalls-wp-content mt-6" dangerouslySetInnerHTML={{ __html: page.html }} />
      </article>
    </section>
  )
}
