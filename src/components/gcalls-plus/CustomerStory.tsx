import { ArrowRight, Quote } from 'lucide-react'
import { Container, Section, SectionHeader } from '@/components/common/primitives'
import { TestimonialCard } from '@/components/common/TestimonialCard'
import { CtaLink } from '@/components/common/Button'
import { GP_STORY } from '@/data/gcallsPlus'
import { TESTIMONIALS_CONTENT } from '@/data/testimonials'
import { ROUTES } from '@/config/navigation'
import { useGcallsContent } from '@/lib/gcallsContent/useGcallsContent'

/**
 * Trust / customer section — three published testimonials.
 *
 * Content comes from `src/data/testimonials.ts` (verbatim from the public
 * Gcalls site, source URL + retrieval date recorded there). No logo or
 * headshot is rendered: none is approved, so each card carries a text
 * monogram of the company name. No metric is added that the source does not
 * contain. The CTA goes to the Case Studies hub, a canonical route.
 */
export function CustomerStory() {
  const story = useGcallsContent(ROUTES.gcallsPlus, 'story', GP_STORY)
  const testimonials = useGcallsContent(ROUTES.gcallsPlus, 'testimonials', TESTIMONIALS_CONTENT)
  return (
    <Section tinted ariaLabelledBy="cau-chuyen-khach-hang">
      <Container>
        <SectionHeader
          eyebrow={story.eyebrow}
          eyebrowIcon={<Quote size={14} aria-hidden="true" />}
          title={story.h2}
          titleId="cau-chuyen-khach-hang"
          lead={story.lead}
        />

        <ul className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3" data-testimonial-list>
          {testimonials.items.map((t, i) => (
            // Keyed by position: `id` is an internal code, not editable content.
            <TestimonialCard key={i} t={t} sourceId={TESTIMONIALS_CONTENT.items[i]?.id ?? i} />
          ))}
        </ul>

        <div className="mt-10 flex justify-center">
          <CtaLink to={story.cta.path} variant="outline">
            {story.cta.label}
            <ArrowRight size={18} aria-hidden="true" />
          </CtaLink>
        </div>
      </Container>
    </Section>
  )
}
