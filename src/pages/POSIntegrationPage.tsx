import { useMemo, type ReactNode } from 'react'
import { ArrowRight, Phone, ShoppingBag, Store } from 'lucide-react'
import { Link } from 'react-router'
import { CtaLink } from '@/components/common/Button'
import {
  Card,
  Container,
  Eyebrow,
  GradientHeading,
  Section,
  SectionHeader,
} from '@/components/common/primitives'
import { JsonLd } from '@/components/common/JsonLd'
import { FaqAccordion } from '@/components/common/FaqAccordion'
import { FeatureSplit } from '@/components/common/FeatureSplit'
import { FinalCtaBand } from '@/components/common/FinalCtaBand'
import { PricingCtaBand } from '@/components/common/PricingCtaBand'
import { ProductVisual } from '@/components/common/ProductVisual'
import { Breadcrumb } from '@/components/layout/Breadcrumb'
import { useGcallsContent } from '@/lib/gcallsContent/useGcallsContent'
import { POS_HOW_IT_WORKS_CONTENT, POS_ROUTE } from '@/content/sections/posIntegration'
import { SITE_ORIGIN } from '@/config/seo'
import { leadCtaHref } from '@/lib/leads/ctaLink'
import {
  POS_BEFORE_AFTER,
  POS_BOUNDARIES,
  POS_DEPLOYMENT,
  POS_DIRECT_ANSWER,
  POS_ECOMMERCE,
  POS_FAQ,
  POS_FINAL_CTA,
  POS_HOW_IT_WORKS,
  POS_LEAD,
  POS_OVERVIEW,
  POS_PLUS_RELATION,
  POS_PRICING,
  POS_PROBLEMS,
  POS_SALES_CONTEXT,
  POS_TRUST,
  buildPosJsonLd,
} from '@/data/posIntegration'
import { PosContextMockup, SalesContextMockup } from '@/components/pos/visuals'
import { IntegrationBeforeAfter } from '@/components/integration/IntegrationBeforeAfter'
import { IntegrationBoundaries } from '@/components/integration/IntegrationBoundaries'
import { IntegrationHero } from '@/components/integration/IntegrationHero'
import { IntegrationProblems } from '@/components/integration/IntegrationProblems'
import { IntegrationSteps } from '@/components/integration/IntegrationSteps'
import { IntegrationWorkflow } from '@/components/integration/IntegrationWorkflow'
import { EditableVisual } from '@/components/common/EditableVisual'
import { readMediaSlot } from '@/lib/gcallsContent/media'
import { POS_HERO_CONTENT } from '@/content/mediaSlots'
import { POSINTEGRATION_CAPABILITIES_CONTENT, POSINTEGRATION_RETAIL_CONTENT } from '@/content/mediaSlots'

/**
 * `/tong-dai-tich-hop-pos/` — Gcalls Call Center + POS / sales systems (S03).
 *
 * A SOLUTION page answering "how do I connect calls with customer, order and
 * sales context from my retail systems?". It is not a CRM page, not a Helpdesk
 * page, not a Gcalls CX page and not a vendor landing page.
 *
 * Built on the shared integration kit, but the business story is POS-specific:
 * customer → purchase/order context → call → sales/service follow-up. There is
 * deliberately NO platform ecosystem grid, because the §19 evidence gate
 * resolved to generic positioning.
 *
 * Four evidence gates, all closed negative — see the header of
 * `src/data/posIntegration.ts`:
 *  - Order data: generic sales context only; no specific field is claimed.
 *  - Incoming customer popup: not verified, not published.
 *  - POS Click-to-Call: not verified, not published (not inherited from CRM).
 *  - Platform names: none published; no vendor route exists or is created.
 *
 * Exactly one H1, in IntegrationHero.
 */
export function POSIntegrationPage() {
  /*
   * Content Studio overrides, merged over the source defaults per field.
   * Each returns the default untouched until an override is published.
   */
  const hero = useGcallsContent(POS_ROUTE, 'hero', POS_HERO_CONTENT)
  const directAnswer = useGcallsContent(POS_ROUTE, 'directAnswer', POS_DIRECT_ANSWER)
  const problems = useGcallsContent(POS_ROUTE, 'problems', POS_PROBLEMS)
  const overview = useGcallsContent(POS_ROUTE, 'overview', POS_OVERVIEW)
  const capabilities = useGcallsContent(POS_ROUTE, 'capabilities', POSINTEGRATION_CAPABILITIES_CONTENT)
  const salesContext = useGcallsContent(POS_ROUTE, 'salesContext', POS_SALES_CONTEXT)
  const beforeAfter = useGcallsContent(POS_ROUTE, 'beforeAfter', POS_BEFORE_AFTER)
  const retail = useGcallsContent(POS_ROUTE, 'retail', POSINTEGRATION_RETAIL_CONTENT)
  const ecommerce = useGcallsContent(POS_ROUTE, 'ecommerce', POS_ECOMMERCE)
  const boundaries = useGcallsContent(POS_ROUTE, 'boundaries', POS_BOUNDARIES)
  const plusRelation = useGcallsContent(POS_ROUTE, 'plusRelation', POS_PLUS_RELATION)
  const deployment = useGcallsContent(POS_ROUTE, 'deployment', POS_DEPLOYMENT)
  const trust = useGcallsContent(POS_ROUTE, 'trust', POS_TRUST)
  const pricing = useGcallsContent(POS_ROUTE, 'pricing', POS_PRICING)
  const finalCta = useGcallsContent(POS_ROUTE, 'finalCta', POS_FINAL_CTA)
  const howItWorks = useGcallsContent(POS_ROUTE, 'howItWorks', POS_HOW_IT_WORKS_CONTENT)
  const jsonLd = useMemo(() => buildPosJsonLd(SITE_ORIGIN), [])
  const leadHref = leadCtaHref(POS_LEAD)

  return (
    <>
      <JsonLd id="pos-integration" data={jsonLd} />

      <div className="bg-brand-light/60 pt-16 pb-3">
        <Container>
          <Breadcrumb
            trail={[{ label: 'Giải pháp' }, { label: 'Tổng đài tích hợp POS' }]}
          />
        </Container>
      </div>

      {/* 01 — Hero. Primary CTA routes through the shared lead form. */}
      <IntegrationHero
        eyebrow={hero.eyebrow}
        title={hero.h1}
        description={hero.description}
        keyPoints={hero.valuePoints.map((v) => `${v.title} — ${v.detail}`)}
        primaryCta={{ label: hero.primaryCta.label, path: leadHref }}
        secondaryCta={hero.secondaryCta}
        visual={
          <ProductVisual maxWidth="400px">
            <EditableVisual media={readMediaSlot(hero, 'visual')}>
              <PosContextMockup />
            </EditableVisual>
          </ProductVisual>
        }
      />

      {/* 02 — Direct answer. Plain visible text, never collapsed. */}
      <Section ariaLabelledBy="pos-la-gi">
        <Container>
          <div className="mx-auto max-w-3xl">
            <Eyebrow>Định nghĩa</Eyebrow>

            <GradientHeading id="pos-la-gi" className="mt-4">
              {directAnswer.question}
            </GradientHeading>

            <p className="mt-5 rounded-[14px] border border-brand-border bg-background px-5 py-4 text-base leading-relaxed text-muted-foreground">
              {directAnswer.answer}
            </p>
          </div>
        </Container>
      </Section>

      {/* 03 */}
      <IntegrationProblems
        eyebrow={problems.eyebrow}
        title={problems.h2}
        titleId="bai-toan-pos"
        items={problems.items}
      />

      {/* 04 — Overview + core flow diagram */}
      <IntegrationWorkflow
        eyebrow={overview.eyebrow}
        title={overview.h2}
        titleId="tong-quan-pos"
        lead={overview.description}
        steps={overview.flow}
      />

      {/* 05 — How it works */}
      <Section tinted ariaLabelledBy="cach-hoat-dong-heading" className="scroll-mt-20">
        <Container>
          <div id={POS_HOW_IT_WORKS.anchorId} className="scroll-mt-24" />

          <SectionHeader
            eyebrow={howItWorks.eyebrow}
            title={howItWorks.h2}
            titleId="cach-hoat-dong-heading"
          />

          <ol className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {howItWorks.steps.map((step) => (
              <Card as="li" key={step.n} className="flex h-full flex-col p-6">
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-[9px] bg-brand-light text-sm font-extrabold text-brand"
                  aria-hidden="true"
                >
                  {step.n}
                </span>
                <h3 className="mt-4 text-lg font-extrabold tracking-tight text-foreground">
                  {step.title}
                </h3>
                <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
                  {step.detail}
                </p>
              </Card>
            ))}
          </ol>
        </Container>
      </Section>

      {/* 06 — Four core capabilities */}
      <Section ariaLabelledBy="nang-luc-pos">
        <Container>
          <SectionHeader
            eyebrow={capabilities.eyebrow}
            title={capabilities.h2}
            titleId="nang-luc-pos"
          />

          <ul className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2">
            {capabilities.items.map((item) => (
              <Card as="li" key={item.n} className="flex h-full flex-col p-6 sm:p-7">
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-[9px] bg-brand-light text-sm font-extrabold text-brand"
                  aria-hidden="true"
                >
                  {item.n}
                </span>
                <h3 className="mt-4 text-lg font-extrabold tracking-tight text-foreground">
                  {item.title}
                </h3>
                <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
                  {item.detail}
                </p>
              </Card>
            ))}
          </ul>
        </Container>
      </Section>

      {/* 07 — Sales context. The note keeps field scope explicit. */}
      <FeatureSplit
        tinted
        eyebrow={salesContext.eyebrow}
        eyebrowIcon={<ShoppingBag size={14} aria-hidden="true" />}
        title={salesContext.h2}
        titleId="sales-context"
        description={salesContext.description}
        points={salesContext.points}
        visual={
          <ProductVisual maxWidth="380px">
            <EditableVisual media={readMediaSlot(capabilities, 'visual')}>
              <SalesContextMockup />
            </EditableVisual>
          </ProductVisual>
        }
      >
        <p className="mt-6 text-[15px] leading-relaxed text-muted-foreground">
          {salesContext.note}
        </p>
      </FeatureSplit>

      {/* 08 — Before / after workflow */}
      <IntegrationBeforeAfter
        eyebrow={beforeAfter.eyebrow}
        title={beforeAfter.h2}
        titleId="truoc-sau-pos"
        before={beforeAfter.before}
        after={beforeAfter.after}
      />

      {/* 09 + 10 — Retail and E-commerce use cases */}
      <Section ariaLabelledBy="use-case-ban-le">
        <Container>
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-2 lg:gap-14">
            <UseCase
              eyebrow={retail.eyebrow}
              icon={<Store size={14} aria-hidden="true" />}
              title={retail.h2}
              titleId="use-case-ban-le"
              description={retail.description}
              points={retail.points}
            />
            <UseCase
              eyebrow={ecommerce.eyebrow}
              icon={<ShoppingBag size={14} aria-hidden="true" />}
              title={ecommerce.h2}
              titleId="use-case-tmdt"
              description={ecommerce.description}
              link={ecommerce.link}
            />
          </div>
        </Container>
      </Section>

      {/* 11 — POS / CRM / Helpdesk / CX boundary */}
      <IntegrationBoundaries
        tinted
        eyebrow={boundaries.eyebrow}
        title={boundaries.h2}
        titleId="ranh-gioi-pos"
        items={boundaries.items}
        related={boundaries.related}
      />

      {/* 12 — Relationship to the calling layer */}
      <FeatureSplit
        reverse
        eyebrow={plusRelation.eyebrow}
        eyebrowIcon={<Phone size={14} aria-hidden="true" />}
        title={plusRelation.h2}
        titleId="lop-nghe-goi"
        description={plusRelation.description}
        visual={
          <ProductVisual maxWidth="360px">
            <EditableVisual media={readMediaSlot(retail, 'visual')}>
              <PosContextMockup />
            </EditableVisual>
          </ProductVisual>
        }
      >
        <div className="mt-6">
          <Link
            to={plusRelation.link.path}
            className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            {plusRelation.link.label}
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </FeatureSplit>

      {/* 13 — Implementation process */}
      <IntegrationSteps
        tinted
        eyebrow={deployment.eyebrow}
        title={deployment.h2}
        titleId="trien-khai-pos"
        steps={deployment.steps}
      />

      {/* 14 — Trust. Neutral, and carries the generic-platform position. */}
      <Section ariaLabelledBy="du-lieu-thuc-te">
        <Container>
          <div className="mx-auto max-w-3xl text-center">
            <Eyebrow>{trust.eyebrow}</Eyebrow>
            <GradientHeading id="du-lieu-thuc-te" className="mt-4">
              {trust.h2}
            </GradientHeading>
            <p className="mt-5 text-base leading-relaxed text-muted-foreground">
              {trust.description}
            </p>

            <div className="mt-8 flex flex-col items-center justify-center gap-4 sm:flex-row">
              <CtaLink variant="primary" fullWidth to={leadHref}>
                {trust.cta.label}
              </CtaLink>
              {trust.links.map((link) => (
                <Link
                  key={link.path}
                  to={link.path}
                  className="inline-flex min-h-12 items-center gap-1.5 text-[15px] font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  {link.label}
                </Link>
              ))}
            </div>
          </div>
        </Container>
      </Section>

      {/* 15 — Configuration & cost */}
      <PricingCtaBand
        tinted
        eyebrow={pricing.eyebrow}
        title={pricing.h2}
        titleId="chi-phi-pos"
        description={pricing.description}
        primary={pricing.primaryCta}
        secondary={pricing.secondaryCta}
      />

      {/* 16 — FAQ */}
      <Section ariaLabelledBy="faq-pos">
        <Container>
          <SectionHeader
            eyebrow="Câu hỏi thường gặp"
            title="Câu hỏi thường gặp về tổng đài tích hợp POS"
            titleId="faq-pos"
          />
          <div className="mt-10">
            <FaqAccordion items={POS_FAQ} idPrefix="pos-faq" />
          </div>
        </Container>
      </Section>

      {/* 17 — Final CTA */}
      <Section tinted ariaLabelledBy="cta-pos">
        <FinalCtaBand
          eyebrow={finalCta.eyebrow}
          title={finalCta.h2}
          titleId="cta-pos"
          description={finalCta.description}
          primary={finalCta.primaryCta}
          lead={POS_LEAD}
          secondary={finalCta.secondaryCta}
          showPhone
        />
      </Section>
    </>
  )
}

/** Retail / e-commerce use-case block — same shape, different content. */
function UseCase({
  eyebrow,
  icon,
  title,
  titleId,
  description,
  points,
  link,
}: {
  eyebrow: string
  icon: ReactNode
  title: string
  titleId: string
  description: string
  points?: readonly string[]
  link?: { label: string; path: string }
}) {
  return (
    <section aria-labelledby={titleId}>
      <Eyebrow icon={icon}>{eyebrow}</Eyebrow>

      <h2
        id={titleId}
        className="mt-4 text-2xl font-extrabold tracking-tight text-foreground sm:text-[28px]"
      >
        {title}
      </h2>

      <p className="mt-4 text-base leading-relaxed text-muted-foreground">
        {description}
      </p>

      {points && (
        <ul className="mt-6 flex flex-wrap gap-2">
          {points.map((point) => (
            <li
              key={point}
              className="rounded-full bg-brand-light px-4 py-2 text-[15px] font-semibold text-brand"
            >
              {point}
            </li>
          ))}
        </ul>
      )}

      {link && (
        <div className="mt-6">
          <Link
            to={link.path}
            className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            {link.label}
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      )}
    </section>
  )
}
