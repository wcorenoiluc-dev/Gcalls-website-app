import { ArrowRight, Building2 } from 'lucide-react'
import { Card, Container, Section, SectionHeader } from '@/components/common/primitives'
import { CtaLink } from '@/components/common/Button'
import { Link } from 'react-router'
import { INDUSTRIES_HUB } from '@/data/hubs'
import { ROUTES } from '@/config/navigation'
import { useGcallsContent } from '@/lib/gcallsContent/useGcallsContent'
import { HOME_INDUSTRIES } from './homeContent'

/**
 * Lĩnh vực — the six industry contexts from the `/nganh/` hub, compact.
 *
 * Every word is the hub's (see HOME_INDUSTRIES). A card's destination is read
 * from the hub data by position and is not editable, the same rule the
 * ecosystem cards follow: an editor changes words, never a link target.
 */
export function HomeIndustriesSection() {
  const content = useGcallsContent('/', 'industries', HOME_INDUSTRIES)
  return (
    <Section ariaLabelledBy="home-industries-heading">
      <Container>
        <div className="flex flex-col items-start gap-6 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeader
            eyebrow={content.badge}
            eyebrowIcon={<Building2 size={14} aria-hidden="true" />}
            title={content.heading}
            titleId="home-industries-heading"
            lead={content.description}
            align="left"
          />
          <CtaLink to={ROUTES.industries} variant="outline" className="shrink-0">
            {content.ctaLabel}
            <ArrowRight size={18} aria-hidden="true" />
          </CtaLink>
        </div>
        <ul className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {content.items.map((item, i) => {
            const path = INDUSTRIES_HUB.cards.items[i]?.path ?? ROUTES.industries
            return (
              // Keyed by position: the card's identity is its slot in the hub.
              <Card as="li" key={i} className="flex h-full flex-col p-5">
                <h3 className="text-[17px] font-bold leading-snug text-foreground">{item.title}</h3>
                <p className="mt-2 flex-1 text-[15px] leading-relaxed text-muted-foreground">{item.detail}</p>
                <Link
                  to={path}
                  className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand transition-colors hover:text-brand-dark focus-visible:underline"
                >
                  {item.cta}
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </Card>
            )
          })}
        </ul>
      </Container>
    </Section>
  )
}
