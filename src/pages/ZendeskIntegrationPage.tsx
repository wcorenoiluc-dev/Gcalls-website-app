import { useMemo } from 'react'
import { ArrowRight, Check, Compass, Info } from 'lucide-react'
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
import { FinalCtaBand } from '@/components/common/FinalCtaBand'
import { ProductVisual } from '@/components/common/ProductVisual'
import { Breadcrumb } from '@/components/layout/Breadcrumb'
import { useGcallsContent } from '@/lib/gcallsContent/useGcallsContent'
import { ZENDESK_ROUTE } from '@/content/sections/zendesk'
import { SITE_ORIGIN } from '@/config/seo'
import { leadCtaHref } from '@/lib/leads/ctaLink'
import { SupportHandoverMockup } from '@/components/zendesk/visuals'
import { IntegrationBeforeAfter } from '@/components/integration/IntegrationBeforeAfter'
import { IntegrationBenefits } from '@/components/integration/IntegrationBenefits'
import { IntegrationBoundaries } from '@/components/integration/IntegrationBoundaries'
import { IntegrationHero } from '@/components/integration/IntegrationHero'
import { IntegrationProblems } from '@/components/integration/IntegrationProblems'
import { IntegrationSteps } from '@/components/integration/IntegrationSteps'
import { IntegrationUseCases } from '@/components/integration/IntegrationUseCases'
import { IntegrationWorkflow } from '@/components/integration/IntegrationWorkflow'
import {
  ZD_BEFORE_AFTER,
  ZD_BENEFITS,
  ZD_BOUNDARY,
  ZD_CAPABILITIES,
  ZD_DIRECT_ANSWER,
  ZD_FAQ,
  ZD_FINAL_CTA,
  ZD_LINKS,
  ZD_OVERVIEW,
  ZD_PROBLEMS,
  ZD_RELATED,
  ZD_SETUP,
  ZD_SUPPORT_CONTEXT,
  ZD_TRUST,
  ZD_USE_CASES,
  ZD_VS_HELPDESK,
  ZD_WORKFLOW,
  ZENDESK_CONSULT_LEAD,
  ZENDESK_DEMO_LEAD,
  buildZendeskJsonLd,
} from '@/data/zendeskIntegration'
import { EditableVisual } from '@/components/common/EditableVisual'
import { readMediaSlot } from '@/lib/gcallsContent/media'
import { ZD_HERO_CONTENT } from '@/content/mediaSlots'
import { ZENDESK_UIPREVIEW_CONTENT } from '@/content/mediaSlots'

/**
 * `/tich-hop/zendesk/` — Zendesk platform integration (INT-05).
 *
 * Final page of Integration Cluster V1.
 *
 * A PLATFORM-SPECIFIC HELPDESK page answering "how does Gcalls connect phone
 * conversations with a support team already working in Zendesk?". It is NOT a
 * generic Helpdesk Integration page, NOT a CRM Integration page, NOT a Freshdesk
 * page with renamed labels, NOT a Zendesk tutorial or comparison, NOT an
 * omnichannel Gcalls CX page and NOT a Gcalls Plus product page.
 *
 * TWELVE EVIDENCE GATES WERE RUN (INT-05 §11). Only four capabilities survived:
 * Customer Context, Ticket / Support Record Context, Call Activity, Support
 * Workflow Continuity. WITHHELD: Click-to-Call, embedded call box, manual ticket
 * creation, automatic ticket creation, unknown-caller contact creation,
 * tags/dispositions/status writes, and recording sync into Zendesk. Two gates are
 * SPLIT and must stay split — call history (Gcalls verified / Zendesk conditional)
 * and recording (in Gcalls verified / synced to Zendesk withheld).
 *
 * §10 records that the source SEO workbook marks this integration "Cần kiểm tra",
 * which is why the historical capability list was treated as claims to TEST.
 * Read the gates at the head of `src/data/zendeskIntegration.ts` first.
 *
 * NOT A RENAMED FRESHDESK PAGE. The copy is INT-05's own, the visual is built for
 * this page's handover angle, and `@/components/helpdesk/visuals` is deliberately
 * not imported — reusing the Freshdesk pair twice would make this read as INT-04
 * with the vendor swapped.
 *
 * NO FAKE ZENDESK UI. The single visual is a deliberately unbranded conceptual
 * surface; no Zendesk logo, wordmark or brand colour appears, no branded ticket
 * screen is drawn, and nothing is used as proof of partnership. The Gcalls calling
 * layer is a separate labelled block, captioned in words so it cannot be read as
 * an embedded Zendesk call box.
 *
 * Exactly one H1, in IntegrationHero.
 */
export function ZendeskIntegrationPage() {
  /*
   * Content Studio overrides, merged over the source defaults per field.
   *
   * Each call returns the default untouched until someone publishes an
   * override for that section, so configuring this route does not change
   * what the page renders. A published override replaces only the fields it
   * carries; anything absent still comes from the data module.
   */
  const hero = useGcallsContent(ZENDESK_ROUTE, 'hero', ZD_HERO_CONTENT)
  const directAnswer = useGcallsContent(ZENDESK_ROUTE, 'directAnswer', ZD_DIRECT_ANSWER)
  const problems = useGcallsContent(ZENDESK_ROUTE, 'problems', ZD_PROBLEMS)
  const overview = useGcallsContent(ZENDESK_ROUTE, 'overview', ZD_OVERVIEW)
  const capabilities = useGcallsContent(ZENDESK_ROUTE, 'capabilities', ZD_CAPABILITIES)
  const workflow = useGcallsContent(ZENDESK_ROUTE, 'workflow', ZD_WORKFLOW)
  const beforeAfter = useGcallsContent(ZENDESK_ROUTE, 'beforeAfter', ZD_BEFORE_AFTER)
  const supportContext = useGcallsContent(ZENDESK_ROUTE, 'supportContext', ZD_SUPPORT_CONTEXT)
  const benefits = useGcallsContent(ZENDESK_ROUTE, 'benefits', ZD_BENEFITS)
  const useCases = useGcallsContent(ZENDESK_ROUTE, 'useCases', ZD_USE_CASES)
  const setup = useGcallsContent(ZENDESK_ROUTE, 'setup', ZD_SETUP)
  const uiPreview = useGcallsContent(ZENDESK_ROUTE, 'uiPreview', ZENDESK_UIPREVIEW_CONTENT)
  const vsHelpdesk = useGcallsContent(ZENDESK_ROUTE, 'vsHelpdesk', ZD_VS_HELPDESK)
  const related = useGcallsContent(ZENDESK_ROUTE, 'related', ZD_RELATED)
  const boundary = useGcallsContent(ZENDESK_ROUTE, 'boundary', ZD_BOUNDARY)
  const trust = useGcallsContent(ZENDESK_ROUTE, 'trust', ZD_TRUST)
  const links = useGcallsContent(ZENDESK_ROUTE, 'links', ZD_LINKS)
  const finalCta = useGcallsContent(ZENDESK_ROUTE, 'finalCta', ZD_FINAL_CTA)
  const jsonLd = useMemo(() => buildZendeskJsonLd(SITE_ORIGIN), [])
  const demoHref = leadCtaHref(ZENDESK_DEMO_LEAD)
  const consultHref = leadCtaHref(ZENDESK_CONSULT_LEAD)

  return (
    <>
      <JsonLd id="zendesk-integration" data={jsonLd} />

      <div className="bg-brand-light/60 pt-16 pb-3">
        <Container>
          <Breadcrumb
            trail={[{ label: 'Tích hợp', path: '/tich-hop/' }, { label: 'Zendesk' }]}
          />
        </Container>
      </div>

      {/*
        01 — Hero. Primary CTA carries intent=demo through the shared form; the
        secondary CTA is an in-page anchor to the workflow section. The visual's
        caption is the §19-required clarification for gate B.
      */}
      <IntegrationHero
        eyebrow={hero.eyebrow}
        title={hero.h1}
        description={hero.description}
        keyPoints={hero.valuePoints.map((v) => `${v.title} — ${v.detail}`)}
        primaryCta={{ label: hero.primaryCta.label, path: demoHref }}
        secondaryCta={hero.secondaryCta}
        visual={
          <ProductVisual maxWidth="360px" note={uiPreview.layerNote}>
            <EditableVisual media={readMediaSlot(hero, 'visual')}>
              <SupportHandoverMockup />
            </EditableVisual>
          </ProductVisual>
        }
      />

      {/* 02 — Direct answer. Plain rendered HTML, never in an accordion. */}
      <Section ariaLabelledBy="zendesk-la-gi">
        <Container>
          <div className="mx-auto max-w-3xl">
            <Eyebrow>Định nghĩa</Eyebrow>

            <GradientHeading id="zendesk-la-gi" className="mt-4">
              {directAnswer.question}
            </GradientHeading>

            <p className="mt-5 rounded-[14px] border border-brand-border bg-background px-5 py-4 text-base leading-relaxed text-muted-foreground">
              {directAnswer.answer}
            </p>
          </div>
        </Container>
      </Section>

      {/* 03 — Business problems. No numeric productivity claim anywhere. */}
      <IntegrationProblems
        eyebrow={problems.eyebrow}
        title={problems.h2}
        titleId="bai-toan-zendesk"
        items={problems.items}
      />

      {/* 04 — Overview + core flow, under a single approved H2. */}
      <IntegrationWorkflow
        eyebrow={overview.eyebrow}
        title={overview.h2}
        titleId="tong-quan-zendesk"
        lead={overview.description}
        steps={overview.flow}
      />

      {/*
        05 — Core capabilities, in §12's order. The four that survived.
        No Click-to-Call, no call box, no ticket creation, no status/tag write.
      */}
      <Section tinted ariaLabelledBy="nang-luc-zendesk">
        <Container>
          <SectionHeader
            eyebrow={capabilities.eyebrow}
            title={capabilities.h2}
            titleId="nang-luc-zendesk"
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

      {/* 06 — Workflow. Hero's secondary CTA anchors here. */}
      <Section ariaLabelledBy="quy-trinh-zendesk" className="scroll-mt-20">
        <Container>
          <div id={workflow.anchorId} className="scroll-mt-24" />

          <SectionHeader
            eyebrow={workflow.eyebrow}
            title={workflow.h2}
            titleId="quy-trinh-zendesk"
          />

          <ol className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {workflow.steps.map((step) => (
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

      {/* 07 — Before / after. Illustrative only; no ROI percentage. */}
      <IntegrationBeforeAfter
        tinted
        eyebrow={beforeAfter.eyebrow}
        title={beforeAfter.h2}
        titleId="truoc-sau-zendesk"
        before={beforeAfter.before}
        after={beforeAfter.after}
      />

      {/*
        08 — Support context.
        Categories only, centred — no second visual, because the hero surface
        already shows this context and a duplicate panel would add nothing. The
        scope line carries two jobs: it keeps these POSSIBLE fields rather than
        synced ones, and it states that Gcalls does not update status or tags
        (gate J).
      */}
      <Section ariaLabelledBy="context-zendesk">
        <Container>
          <div className="mx-auto max-w-3xl">
            <SectionHeader
              eyebrow={supportContext.eyebrow}
              title={supportContext.h2}
              titleId="context-zendesk"
              lead={supportContext.description}
            />

            <ul className="mx-auto mt-9 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {supportContext.points.map((point) => (
                <li
                  key={point}
                  className="flex items-start gap-2.5 rounded-[12px] border border-brand-border bg-background px-4 py-3"
                >
                  <span
                    className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-light"
                    aria-hidden="true"
                  >
                    <Check size={12} className="text-brand" strokeWidth={3} />
                  </span>
                  <span className="text-[15px] leading-relaxed text-foreground">
                    {point}
                  </span>
                </li>
              ))}
            </ul>

            <Note>{supportContext.scopeNote}</Note>
          </div>
        </Container>
      </Section>

      {/* 09 — Benefits. Conservative statements only, no number anywhere. */}
      <IntegrationBenefits
        eyebrow={benefits.eyebrow}
        title={benefits.h2}
        titleId="gia-tri-zendesk"
        items={benefits.items}
      />

      {/* 10 — Use cases. No claimed result. */}
      <IntegrationUseCases
        tinted
        eyebrow={useCases.eyebrow}
        title={useCases.h2}
        titleId="use-case-zendesk"
        items={useCases.items}
      />

      {/*
        11 — Setup. No duration on any step or in total, no plan claim, and no
        connection method named as the current or universal one.
      */}
      <IntegrationSteps
        eyebrow={setup.eyebrow}
        title={setup.h2}
        titleId="thiet-lap-zendesk"
        steps={setup.steps}
      />

      <Section className="!pt-0">
        <Container>
          <Note>{setup.note}</Note>
        </Container>
      </Section>

      {/*
        12 — UI preview.
        §19 priority 3: no current approved Zendesk screenshot exists here, and no
        Gcalls-side integration screenshot either. Both notes render: the
        gate-B clarification and the not-a-screenshot scoping note.
      */}
      <Section tinted ariaLabelledBy="giao-dien-zendesk">
        <Container>
          <SectionHeader
            eyebrow={uiPreview.eyebrow}
            title={uiPreview.h2}
            titleId="giao-dien-zendesk"
            lead={uiPreview.description}
          />

          <div className="mt-10">
            <ProductVisual maxWidth="360px" note={false}>
              <EditableVisual media={readMediaSlot(uiPreview, 'visual')}>
                <SupportHandoverMockup />
              </EditableVisual>
            </ProductVisual>
          </div>

          <Note>{uiPreview.layerNote}</Note>
          <Note>{uiPreview.note}</Note>
        </Container>
      </Section>

      {/* 13 — Zendesk vs the generic Helpdesk page. Hands the visitor over. */}
      <Section ariaLabelledBy="zendesk-vs-helpdesk">
        <Container>
          <div className="mx-auto max-w-3xl text-center">
            <Eyebrow icon={<Compass size={14} aria-hidden="true" />}>
              {vsHelpdesk.eyebrow}
            </Eyebrow>
            <GradientHeading id="zendesk-vs-helpdesk" className="mt-4">
              {vsHelpdesk.h2}
            </GradientHeading>
            <p className="mt-5 text-base leading-relaxed text-muted-foreground">
              {vsHelpdesk.description}
            </p>

            <div className="mt-8">
              <Link
                to={vsHelpdesk.cta.path}
                className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-[10px] border border-brand-border bg-background px-7 text-base font-semibold text-brand transition-colors duration-150 hover:bg-brand-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                {vsHelpdesk.cta.label}
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </Container>
      </Section>

      {/* 14 — Other Helpdesk platforms. Routing only, no superiority claim. */}
      <Section tinted ariaLabelledBy="helpdesk-khac">
        <Container>
          <h2
            id="helpdesk-khac"
            className="text-[26px] font-extrabold tracking-tight text-foreground sm:text-[30px]"
          >
            {related.h2}
          </h2>
          <p className="mt-3 max-w-3xl text-base leading-relaxed text-muted-foreground">
            {related.description}
          </p>

          <ul className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2">
            {related.items.map((item) => (
              <Card as="li" key={item.path} className="flex h-full flex-col p-6">
                <h3 className="text-lg font-extrabold tracking-tight text-foreground">
                  {item.name}
                </h3>
                <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
                  {item.detail}
                </p>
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

      {/*
        15 — Product boundaries. A routing table, not a capability list: it
        separates the calling layer, the generic Helpdesk solution, this page, the
        omnichannel product and QA.
      */}
      <IntegrationBoundaries
        eyebrow={boundary.eyebrow}
        title={boundary.h2}
        titleId="ranh-gioi-zendesk"
        items={boundary.items}
      />

      {/* 16 — Trust. Neutral: no partner status, certification, SLA or figure. */}
      <Section tinted ariaLabelledBy="pham-vi-zendesk">
        <Container>
          <div className="mx-auto max-w-3xl text-center">
            <Eyebrow>{trust.eyebrow}</Eyebrow>
            <GradientHeading id="pham-vi-zendesk" className="mt-4">
              {trust.h2}
            </GradientHeading>
            <p className="mt-5 text-base leading-relaxed text-muted-foreground">
              {trust.description}
            </p>

            <div className="mt-8 flex flex-col items-center justify-center gap-4 sm:flex-row">
              <CtaLink variant="primary" fullWidth to={consultHref}>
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

      {/*
        17 — FAQ. Five of the seven answers are the approved conservative
        branches: FAQ 2 (no Click-to-Call claim), FAQ 3 (no field list), FAQ 4
        (no automatic ticket creation), FAQ 5 and FAQ 6 (both gate splits).
      */}
      <Section ariaLabelledBy="faq-zendesk">
        <Container>
          <SectionHeader
            eyebrow="Câu hỏi thường gặp"
            title="Câu hỏi thường gặp về Gcalls tích hợp Zendesk"
            titleId="faq-zendesk"
          />
          <div className="mt-10">
            <FaqAccordion items={ZD_FAQ} idPrefix="zendesk-faq" />
          </div>
        </Container>
      </Section>

      {/* 18 — Onward links */}
      <Section tinted ariaLabelledBy="lien-ket-zendesk">
        <Container>
          <h2
            id="lien-ket-zendesk"
            className="text-[22px] font-extrabold tracking-tight text-foreground sm:text-2xl"
          >
            {links.h2}
          </h2>

          <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-1">
            {links.items.map((link) => (
              <li key={link.path}>
                <Link
                  to={link.path}
                  className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-brand underline-offset-4 transition-colors duration-150 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  {link.label}
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </Container>
      </Section>

      {/*
        19 — Final CTA.
        Two different intents: primary demo, secondary consultation. The
        secondary path is a pre-built lead href rather than a plain route, so
        intent=consultation survives to the form.
      */}
      <Section ariaLabelledBy="cta-zendesk">
        <FinalCtaBand
          eyebrow={finalCta.eyebrow}
          title={finalCta.h2}
          titleId="cta-zendesk"
          description={finalCta.description}
          primary={{ label: finalCta.primaryCta.label, path: demoHref }}
          lead={ZENDESK_DEMO_LEAD}
          secondary={{ label: finalCta.secondaryCta.label, path: consultHref }}
          showPhone
        />
      </Section>
    </>
  )
}

/** Scoping note. Same treatment the other integration pages use. */
function Note({ children }: { children: string }) {
  return (
    <p className="mt-8 flex max-w-3xl items-start gap-2 text-[15px] leading-relaxed text-muted-foreground">
      <Info size={15} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
      {children}
    </p>
  )
}
