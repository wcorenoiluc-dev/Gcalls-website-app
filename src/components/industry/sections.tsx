import type { ReactNode } from 'react'
import {
  AlertCircle,
  ArrowRight,
  Check,
  Info,
  ListChecks,
  Route,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import { Link } from 'react-router'
import { CtaLink, type CtaVariant } from '@/components/common/Button'
import {
  Card,
  Container,
  Eyebrow,
  GradientHeading,
  Section,
  SectionHeader,
} from '@/components/common/primitives'
import { track } from '@/lib/analytics'
import { leadCtaHref } from '@/lib/leads/ctaLink'
import type { IndustryContent } from '@/data/industries/types'

/**
 * Sections shared by all six industry pages.
 *
 * These are presentation only — every string arrives from `src/data/industries/*`,
 * which carries the claim guard. A component here must never contain marketing
 * copy of its own, because copy inside a component is copy that escapes review.
 *
 * Mobile-first throughout: single column at 390px, widening at `sm` and `lg`.
 */

/**
 * Card footer link. Carries no margin of its own — callers add `mt-auto` to
 * pin it to the bottom of a flex card. Baking `mt-4` in here and overriding it
 * with `mt-auto` at the call site would leave two competing margin-top
 * utilities in one class list, where the winner depends on stylesheet order
 * rather than on anything visible in this file.
 */
const CARD_LINK =
  'mt-auto inline-flex min-h-11 items-center gap-1.5 pt-3 text-[15px] font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand'

/** Consultation CTA — always routes through the shared lead architecture. */
export function IndustryConsultCta({
  content,
  label,
  variant = 'primary',
}: {
  content: IndustryContent
  label: string
  variant?: CtaVariant
}) {
  return (
    <CtaLink
      variant={variant}
      fullWidth
      to={leadCtaHref(content.lead)}
      onClick={() =>
        track('cta_clicked', {
          label,
          source: content.lead.source,
          intent: content.lead.intent,
          solution: content.lead.solution,
        })
      }
    >
      {label}
    </CtaLink>
  )
}

/* ── 01 Hero ─────────────────────────────────────────────────────────────── */

/**
 * Industry hero.
 *
 * `visual` is an OPTIONAL slot, unfilled today. Checkpoint WEB-IND-001A
 * measured every industry hero at 60–61% of container width, leaving 465–480px
 * empty to the right at 1280–1440px — a gap the size of the `ProductVisual`
 * the product pages use. No industry imagery exists in this repository and
 * inventing one would be a fabricated screenshot, so the slot is wired but not
 * filled: passing a `visual` switches the hero to the two-column layout the
 * rest of the site uses, and passing nothing keeps today's single column
 * unchanged. Text stays first in DOM order either way, so mobile still reads
 * text-then-visual.
 */
export function IndustryHero({
  content,
  visual,
}: {
  content: IndustryContent
  visual?: ReactNode
}) {
  const { hero } = content

  return (
    <section
      data-industry-hero
      className="w-full pt-24 pb-14 sm:pt-28 sm:pb-20 lg:pt-32 lg:pb-24"
      style={{
        background: 'linear-gradient(180deg, #f5f1fc 0%, #faf9fc 55%, #ffffff 100%)',
      }}
    >
      <Container>
        <div
          className={
            visual
              ? 'grid grid-cols-1 items-center gap-10 lg:grid-cols-2 lg:gap-14'
              : ''
          }
        >
          <div className={visual ? '' : 'max-w-3xl'}>
          <Eyebrow>{hero.eyebrow}</Eyebrow>

          <GradientHeading as="h1" className="mt-5">
            {hero.h1}
          </GradientHeading>

          <p className="mt-5 text-base leading-relaxed text-muted-foreground sm:text-lg">
            {hero.description}
          </p>

          <div className="mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
            <IndustryConsultCta content={content} label={hero.primaryCta.label} />

            <CtaLink to={hero.secondaryCta.href} variant="outline" fullWidth>
              {hero.secondaryCta.label}
              <ArrowRight size={18} aria-hidden="true" />
            </CtaLink>
          </div>

          <p className="mt-5 flex items-start gap-2 text-[15px] leading-relaxed text-muted-foreground">
            <Info size={15} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
            {hero.microcopy}
          </p>
          </div>

          {visual}
        </div>
      </Container>
    </section>
  )
}

/* ── 03b "Gcalls hỗ trợ hoạt động nào?" ──────────────────────────────────── */

/**
 * The plain operational checklist.
 *
 * `IndustryCapabilities` explains the mechanism; this answers the question a
 * reader actually arrives with — "is this about my job?" — as a scannable list
 * of activities in that team's own words.
 *
 * An item flagged `needsVerification` renders with a conditional marker rather
 * than as an available feature: the team really does perform the activity, but
 * no document in this repository confirms the mechanism, so the page says so
 * instead of quietly implying it.
 */
export function IndustryActivities({ content }: { content: IndustryContent }) {
  const { activities } = content

  return (
    <Section tinted ariaLabelledBy={`${content.id}-activities`}>
      <Container>
        <SectionHeader
          eyebrow={activities.eyebrow}
          eyebrowIcon={<ListChecks size={14} aria-hidden="true" />}
          title={activities.h2}
          titleId={`${content.id}-activities`}
          lead={activities.description}
        />

        <ul className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {activities.items.map((item) => (
            <li
              key={item.label}
              className="flex h-full items-start gap-3 rounded-[14px] border border-brand-border bg-white p-5"
            >
              <span
                className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-light text-brand"
                aria-hidden="true"
              >
                <Check size={14} />
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-bold leading-snug text-foreground sm:text-base">
                  {item.label}
                </span>
                <span className="mt-1 block text-[15px] leading-relaxed text-muted-foreground">
                  {item.detail}
                </span>
                {item.needsVerification && (
                  <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[12px] font-semibold text-amber-700">
                    <Info size={12} aria-hidden="true" />
                    Được xác nhận theo phạm vi triển khai
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>

        <p className="mt-8 flex max-w-3xl items-start gap-2 text-[15px] leading-relaxed text-muted-foreground">
          <Info size={15} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
          {activities.note}
        </p>
      </Container>
    </Section>
  )
}

/* ── 02 Operational problem ──────────────────────────────────────────────── */

export function IndustryProblem({ content }: { content: IndustryContent }) {
  const { problem } = content

  return (
    <Section tinted ariaLabelledBy={`${content.id}-problem`}>
      <Container>
        <SectionHeader
          eyebrow={problem.eyebrow}
          eyebrowIcon={<AlertCircle size={14} aria-hidden="true" />}
          title={problem.h2}
          titleId={`${content.id}-problem`}
          lead={problem.description}
        />

        <ul className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {problem.items.map((item) => (
            <Card as="li" key={item.n} className="flex h-full gap-4 p-6">
              <span
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-brand-light text-base font-extrabold text-brand"
                aria-hidden="true"
              >
                {item.n}
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-bold leading-snug text-foreground sm:text-lg">
                  {item.title}
                </h3>
                <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground sm:text-base">
                  {item.detail}
                </p>
              </div>
            </Card>
          ))}
        </ul>
      </Container>
    </Section>
  )
}

/* ── 03 Business impact ──────────────────────────────────────────────────── */

export function IndustryImpact({ content }: { content: IndustryContent }) {
  const { impact } = content

  return (
    <Section ariaLabelledBy={`${content.id}-impact`}>
      <Container>
        <SectionHeader
          eyebrow={impact.eyebrow}
          eyebrowIcon={<TrendingDown size={14} aria-hidden="true" />}
          title={impact.h2}
          titleId={`${content.id}-impact`}
          lead={impact.description}
        />

        <ul className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {impact.items.map((item) => (
            <Card as="li" key={item.title} className="flex h-full flex-col p-6">
              <h3 className="text-base font-bold leading-snug text-foreground sm:text-lg">
                {item.title}
              </h3>
              <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground sm:text-base">
                {item.detail}
              </p>
            </Card>
          ))}
        </ul>
      </Container>
    </Section>
  )
}

/* ── 04 Gcalls capability ────────────────────────────────────────────────── */

/** Target of the hero's secondary CTA — the anchor must stay on this section. */
export function IndustryCapabilities({ content }: { content: IndustryContent }) {
  const { capability } = content

  return (
    <Section tinted ariaLabelledBy={`${content.id}-capability`}>
      <Container>
        <div id={capability.anchorId} className="scroll-mt-24" />

        <SectionHeader
          eyebrow={capability.eyebrow}
          eyebrowIcon={<Target size={14} aria-hidden="true" />}
          title={capability.h2}
          titleId={`${content.id}-capability`}
          lead={capability.description}
        />

        <ul className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2">
          {capability.items.map((item) => (
            <Card as="li" key={item.title} className="flex h-full flex-col p-6">
              <h3 className="text-base font-bold leading-snug text-foreground sm:text-lg">
                {item.title}
              </h3>
              <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground sm:text-base">
                {item.detail}
              </p>

              {/* Links only where a real destination owns the topic. */}
              {item.path && item.linkLabel && (
                <Link to={item.path} className={CARD_LINK}>
                  {item.linkLabel}
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              )}
            </Card>
          ))}
        </ul>

        <p className="mx-auto mt-8 flex max-w-3xl items-start gap-2 text-[15px] leading-relaxed text-muted-foreground">
          <Info size={15} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
          {capability.note}
        </p>
      </Container>
    </Section>
  )
}

/* ── 05 Fit with the existing workflow ───────────────────────────────────── */

export function IndustryWorkflow({ content }: { content: IndustryContent }) {
  const { workflow } = content

  return (
    <Section ariaLabelledBy={`${content.id}-workflow`}>
      <Container>
        <SectionHeader
          eyebrow={workflow.eyebrow}
          eyebrowIcon={<Route size={14} aria-hidden="true" />}
          title={workflow.h2}
          titleId={`${content.id}-workflow`}
          lead={workflow.description}
        />

        <ol className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {workflow.steps.map((step) => (
            <Card as="li" key={step.n} className="flex h-full flex-col p-6">
              <span
                className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] bg-brand-light text-base font-extrabold text-brand"
                aria-hidden="true"
              >
                {step.n}
              </span>
              <h3 className="mt-4 text-base font-bold leading-snug text-foreground sm:text-lg">
                {step.title}
              </h3>
              <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground sm:text-base">
                {step.detail}
              </p>
            </Card>
          ))}
        </ol>
      </Container>
    </Section>
  )
}

/* ── 06 Qualified outcomes ───────────────────────────────────────────────── */

/**
 * The `note` is not decorative. It is the sentence that keeps this section from
 * reading as a performance guarantee, so it renders unconditionally — the type
 * makes it required for exactly that reason.
 */
export function IndustryOutcomes({ content }: { content: IndustryContent }) {
  const { outcomes } = content

  return (
    <Section tinted ariaLabelledBy={`${content.id}-outcomes`}>
      <Container>
        <SectionHeader
          eyebrow={outcomes.eyebrow}
          eyebrowIcon={<TrendingUp size={14} aria-hidden="true" />}
          title={outcomes.h2}
          titleId={`${content.id}-outcomes`}
          lead={outcomes.description}
        />

        <ul className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {outcomes.items.map((item) => (
            <Card as="li" key={item.title} className="flex h-full flex-col p-6">
              <span
                className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-light"
                aria-hidden="true"
              >
                <Check size={17} className="text-brand" />
              </span>
              <h3 className="mt-4 text-base font-bold leading-snug text-foreground">
                {item.title}
              </h3>
              <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
                {item.detail}
              </p>
            </Card>
          ))}
        </ul>

        <p className="mx-auto mt-8 flex max-w-3xl items-start gap-2 text-[15px] leading-relaxed text-muted-foreground">
          <Info size={15} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
          {outcomes.note}
        </p>
      </Container>
    </Section>
  )
}

/* ── 07 Where to go next ─────────────────────────────────────────────────── */

export function IndustryRouting({ content }: { content: IndustryContent }) {
  const { routing } = content

  return (
    <Section ariaLabelledBy={`${content.id}-routing`}>
      <Container>
        <SectionHeader
          eyebrow={routing.eyebrow}
          eyebrowIcon={<ListChecks size={14} aria-hidden="true" />}
          title={routing.h2}
          titleId={`${content.id}-routing`}
          lead={routing.description}
        />

        <ul className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {routing.items.map((item) => (
            <Card as="li" key={item.path} className="flex h-full flex-col p-6">
              <h3 className="text-base font-bold leading-snug text-foreground sm:text-lg">
                {item.title}
              </h3>
              <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground sm:text-base">
                {item.detail}
              </p>
              <Link to={item.path} className={CARD_LINK}>
                {item.cta}
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </Card>
          ))}
        </ul>
      </Container>
    </Section>
  )
}
