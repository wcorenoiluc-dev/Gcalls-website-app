import { Quote } from 'lucide-react'
import { Card } from '@/components/common/primitives'

export interface TestimonialItem {
  monogram: string
  quote: string
  representative: string
  role: string
  company: string
}

/**
 * One published testimonial card — shared by /gcalls-plus-webphone/ and the
 * homepage, so both render the same verbatim quote the same way.
 *
 * `sourceId` is the testimonial's code from `src/data/testimonials.ts`, read by
 * position from the source constant by the caller: it is never editable, so a
 * stored value can never reach the `data-testimonial` attribute.
 */
export function TestimonialCard({ t, sourceId }: { t: TestimonialItem; sourceId: string | number }) {
  return (
    <Card as="li" className="flex h-full flex-col p-6">
      <figure className="flex h-full flex-col" data-testimonial={sourceId}>
        <span
          className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-light"
          aria-hidden="true"
        >
          <Quote size={16} className="text-brand" />
        </span>

        <blockquote className="mt-4 flex-1 text-[15px] leading-relaxed text-foreground">
          <p>“{t.quote}”</p>
        </blockquote>

        <figcaption className="mt-5 flex items-center gap-3 border-t border-border/70 pt-4">
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-base font-extrabold text-brand"
            style={{ background: '#ede8f9' }}
            aria-hidden="true"
          >
            {t.monogram}
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-bold text-foreground">{t.representative}</span>
            <span className="block text-[13px] leading-snug text-muted-foreground">
              {t.role} · {t.company}
            </span>
          </span>
        </figcaption>
      </figure>
    </Card>
  )
}
