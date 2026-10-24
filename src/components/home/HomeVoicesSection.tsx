import { ArrowRight, Handshake, Quote } from 'lucide-react'
import { Container, Section, SectionHeader } from '@/components/common/primitives'
import { CtaLink } from '@/components/common/Button'
import { TestimonialCard } from '@/components/common/TestimonialCard'
import { TESTIMONIALS_CONTENT } from '@/data/testimonials'
import { ROUTES } from '@/config/navigation'
import { useGcallsContent } from '@/lib/gcallsContent/useGcallsContent'
import { HOME_PARTNERS, HOME_TESTIMONIALS } from './homeContent'

/**
 * Khách hàng nói gì — the three verbatim testimonials, the same cards
 * /gcalls-plus-webphone/ shows. No logo and no headshot: none is approved.
 */
export function HomeTestimonialsSection() {
  const content = useGcallsContent('/', 'testimonials', HOME_TESTIMONIALS)
  return (
    <Section tinted ariaLabelledBy="home-testimonials-heading">
      <Container>
        <SectionHeader
          eyebrow={content.badge}
          eyebrowIcon={<Quote size={14} aria-hidden="true" />}
          title={content.heading}
          titleId="home-testimonials-heading"
          lead={content.lead}
        />
        <ul className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3" data-testimonial-list>
          {content.items.map((t, i) => (
            // Keyed by position: `id` is an internal code, not editable content.
            <TestimonialCard key={i} t={t} sourceId={TESTIMONIALS_CONTENT.items[i]?.id ?? i} />
          ))}
        </ul>
      </Container>
    </Section>
  )
}

/**
 * Đối tác — the /cong-ty/doi-tac/ framing in one band. Gcalls publishes no
 * partner list and no third-party mark, so this names none: heading, the
 * page's own disclosure line, and its link to the partnership categories.
 */
export function HomePartnersSection() {
  const content = useGcallsContent('/', 'partners', HOME_PARTNERS)
  return (
    <Section tinted ariaLabelledBy="home-partners-heading">
      <Container>
        <div className="flex flex-col items-start gap-6 rounded-[16px] border border-brand-border bg-white p-6 sm:p-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-2 rounded-full bg-brand-light px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-brand">
              <Handshake size={13} aria-hidden="true" />
              {content.badge}
            </span>
            <h2 id="home-partners-heading" className="mt-3 text-[clamp(20px,2.2vw,26px)] font-extrabold leading-snug text-foreground">
              {content.heading}
            </h2>
            <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">{content.note}</p>
          </div>
          <CtaLink to={`${ROUTES.partners}#nhom-hop-tac`} variant="outline" className="shrink-0">
            {content.ctaLabel}
            <ArrowRight size={18} aria-hidden="true" />
          </CtaLink>
        </div>
      </Container>
    </Section>
  )
}
