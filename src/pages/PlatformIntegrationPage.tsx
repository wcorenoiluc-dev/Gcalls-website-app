import { useMemo } from 'react'
import { ArrowRight, Info } from 'lucide-react'
import { Link } from 'react-router'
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
import { FinalCtaBand } from '@/components/common/FinalCtaBand'
import { ProductVisual } from '@/components/common/ProductVisual'
import { Breadcrumb } from '@/components/layout/Breadcrumb'
import { IntegrationBenefits } from '@/components/integration/IntegrationBenefits'
import { IntegrationHero } from '@/components/integration/IntegrationHero'
import { IntegrationSteps } from '@/components/integration/IntegrationSteps'
import { IntegrationWorkflow } from '@/components/integration/IntegrationWorkflow'
import {
  CallReportMockup,
  IncomingContextMockup,
  PlatformRecordMockup,
  ReportDashboardMockup,
  SmsTemplateMockup,
} from '@/components/integration/platformVisuals'
import { SITE_ORIGIN } from '@/config/seo'
import { ROUTES } from '@/config/navigation'
import { useGcallsContent } from '@/lib/gcallsContent/useGcallsContent'
import { leadCtaHref } from '@/lib/leads/ctaLink'
import {
  PLATFORM_BY_KEY,
  PLATFORM_CATEGORIES,
  PLATFORM_INTEGRATIONS,
  buildPlatformJsonLd,
  platformFaq,
  platformLead,
  platformPath,
  platformSections,
  type PlatformIntegration,
  type PlatformRouteKey,
} from '@/data/platformIntegrations'

/**
 * `/tich-hop/<slug>/` — one page per legacy platform integration, restored
 * 2026-12-09. One template for fifteen platforms: the per-platform copy lives
 * in `src/data/platformIntegrations.ts`, which also documents the claim
 * register these pages follow.
 */
export function PlatformIntegrationPage({ platform: key }: { platform: PlatformRouteKey }) {
  const p = PLATFORM_BY_KEY[key]
  const route = platformPath(p)
  const defaults = useMemo(() => platformSections(p), [p])
  const category = PLATFORM_CATEGORIES[p.category]

  const hero = useGcallsContent(route, 'hero', defaults.hero)
  const directAnswer = useGcallsContent(route, 'directAnswer', defaults.directAnswer)
  const capabilities = useGcallsContent(route, 'capabilities', defaults.capabilities)
  const workflow = useGcallsContent(route, 'workflow', defaults.workflow)
  const uiPreview = useGcallsContent(route, 'uiPreview', defaults.uiPreview)
  const benefits = useGcallsContent(route, 'benefits', defaults.benefits)
  const setup = useGcallsContent(route, 'setup', defaults.setup)
  const related = useGcallsContent(route, 'related', defaults.related)
  const finalCta = useGcallsContent(route, 'finalCta', defaults.finalCta)

  const faq = useMemo(() => platformFaq(p), [p])
  const jsonLd = useMemo(() => buildPlatformJsonLd(p, SITE_ORIGIN), [p])
  const demoLead = platformLead(p, 'demo')
  const consultLead = platformLead(p, 'consultation')
  const demoHref = leadCtaHref(demoLead)
  const consultHref = leadCtaHref(consultLead)
  const siblings = PLATFORM_INTEGRATIONS.filter((x) => x.category === p.category && x.key !== p.key)
  const s = p.slug

  return (
    <>
      <JsonLd id={`${s}-integration`} data={jsonLd} />

      <div className="bg-brand-light/60 pt-16 pb-3">
        <Container>
          <Breadcrumb trail={[{ label: 'Tích hợp', path: ROUTES.integrations }, { label: p.name }]} />
        </Container>
      </div>

      <IntegrationHero
        eyebrow={hero.eyebrow}
        title={hero.h1}
        description={hero.description}
        keyPoints={hero.keyPoints}
        primaryCta={{ label: hero.primaryCta.label, path: demoHref }}
        secondaryCta={hero.secondaryCta}
        visual={<ProductVisual maxWidth="380px">{heroVisual(p)}</ProductVisual>}
      />

      <Section ariaLabelledBy={'tong-quan-tich-hop'}>
        <Container>
          <div className="mx-auto max-w-3xl">
            <Eyebrow>Tổng quan</Eyebrow>
            <GradientHeading id={'tong-quan-tich-hop'} className="mt-4">
              {directAnswer.question}
            </GradientHeading>
            <p className="mt-5 rounded-[14px] border border-brand-border bg-background px-5 py-4 text-base leading-relaxed text-muted-foreground">
              {directAnswer.answer}
            </p>
          </div>
        </Container>
      </Section>

      <Section tinted ariaLabelledBy={'tinh-nang-tich-hop'}>
        <Container>
          <SectionHeader eyebrow={capabilities.eyebrow} title={capabilities.h2} titleId={'tinh-nang-tich-hop'} />
          <ul className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2">
            {capabilities.items.map((item) => (
              <Card as="li" key={item.n} className="flex h-full flex-col p-6 sm:p-7">
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-[9px] bg-brand-light text-sm font-extrabold text-brand"
                  aria-hidden="true"
                >
                  {item.n}
                </span>
                <h3 className="mt-4 text-lg font-extrabold tracking-tight text-foreground">{item.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{item.detail}</p>
              </Card>
            ))}
          </ul>
        </Container>
      </Section>

      <div id={'quy-trinh-tich-hop'} className="scroll-mt-24" />
      <IntegrationWorkflow
        eyebrow={workflow.eyebrow}
        title={workflow.h2}
        titleId={'luong-tich-hop'}
        steps={workflow.steps}
      />

      <Section tinted ariaLabelledBy={'giao-dien-tich-hop'}>
        <Container>
          <SectionHeader
            eyebrow={uiPreview.eyebrow}
            title={uiPreview.h2}
            titleId={'giao-dien-tich-hop'}
            lead={uiPreview.description}
          />
          <div className="mt-10">
            <ProductVisual maxWidth="420px">{previewVisual(p)}</ProductVisual>
          </div>
        </Container>
      </Section>

      <IntegrationBenefits
        eyebrow={benefits.eyebrow}
        title={benefits.h2}
        titleId={'loi-ich-tich-hop'}
        items={benefits.items}
      />

      <IntegrationSteps
        tinted
        eyebrow={setup.eyebrow}
        title={setup.h2}
        titleId={'trien-khai-tich-hop'}
        steps={setup.steps}
      />
      <Section tinted className="!pt-0">
        <Container>
          <p className="flex max-w-3xl items-start gap-2 text-[15px] leading-relaxed text-muted-foreground">
            <Info size={15} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
            {setup.note}
          </p>
        </Container>
      </Section>

      <Section ariaLabelledBy={'tich-hop-khac'}>
        <Container>
          <h2
            id={'tich-hop-khac'}
            className="text-[26px] font-extrabold tracking-tight text-foreground sm:text-[30px]"
          >
            {related.h2}
          </h2>
          <p className="mt-3 max-w-3xl text-base leading-relaxed text-muted-foreground">{related.description}</p>
          <ul className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ...siblings.map((x) => ({ name: x.name, detail: `Tích hợp Gcalls với ${x.name}.`, path: platformPath(x) })),
              { name: category.hubLabel, detail: 'Trang tổng quan cho nhóm hệ thống này.', path: category.hubPath },
            ].map((item) => (
              <Card as="li" key={item.path} className="flex h-full flex-col p-6">
                <h3 className="text-lg font-extrabold tracking-tight text-foreground">{item.name}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{item.detail}</p>
                <div className="mt-auto pt-5">
                  <Link
                    to={item.path}
                    className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-brand underline-offset-4 transition-colors duration-150 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                  >
                    Tìm hiểu thêm
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </div>
              </Card>
            ))}
          </ul>
        </Container>
      </Section>

      <Section tinted ariaLabelledBy={'faq-tich-hop'}>
        <Container>
          <SectionHeader
            eyebrow="Câu hỏi thường gặp"
            title={`Câu hỏi thường gặp về Gcalls tích hợp ${p.name}`}
            titleId={'faq-tich-hop'}
          />
          <div className="mt-10">
            <FaqAccordion items={faq} idPrefix={`${s}-faq`} />
          </div>
        </Container>
      </Section>

      <Section ariaLabelledBy={'cta-tich-hop'}>
        <FinalCtaBand
          eyebrow={finalCta.eyebrow}
          title={finalCta.h2}
          titleId={'cta-tich-hop'}
          description={finalCta.description}
          primary={{ label: finalCta.primaryCta.label, path: demoHref }}
          lead={demoLead}
          secondary={{ label: finalCta.secondaryCta.label, path: consultHref }}
          showPhone
        />
      </Section>
    </>
  )
}

function heroVisual(p: PlatformIntegration) {
  if (p.category === 'sms') return <SmsTemplateMockup platform={p.name} />
  if (p.category === 'reporting') return <ReportDashboardMockup platform="Looker Studio" />
  if (p.key === 'taoQuan') return <IncomingContextMockup platform={p.name} fields={p.contextFields} />
  return <PlatformRecordMockup platform={p.name} recordLabel={p.recordLabel} fields={p.contextFields.slice(0, 3)} />
}

function previewVisual(p: PlatformIntegration) {
  if (p.category === 'reporting' || p.category === 'sms') return <CallReportMockup />
  if (p.key === 'taoQuan') return <CallReportMockup />
  return <IncomingContextMockup platform={p.name} fields={p.contextFields} />
}
