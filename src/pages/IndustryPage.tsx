import { useMemo } from 'react'
import '@/styles/pages-intl-industries-resources.css'
import { Container, Section, SectionHeader } from '@/components/common/primitives'
import { ProductVisual } from '@/components/common/ProductVisual'
import { JsonLd } from '@/components/common/JsonLd'
import { FaqAccordion } from '@/components/common/FaqAccordion'
import { FinalCtaBand } from '@/components/common/FinalCtaBand'
import { Breadcrumb } from '@/components/layout/Breadcrumb'
import { EditableVisual } from '@/components/common/EditableVisual'
import { readMediaSlot } from '@/lib/gcallsContent/media'
import { useGcallsContent } from '@/lib/gcallsContent/useGcallsContent'
import { INDUSTRY_HERO_CONTENT, MEDIA_ONLY_PATHS } from '@/content/sections/mediaOnly'
import { ROUTES } from '@/config/navigation'
import { SITE_ORIGIN } from '@/config/seo'
import {
  INDUSTRIES,
  buildIndustryJsonLd,
  type IndustryKey,
} from '@/data/industries'
import {
  IndustryActivities,
  IndustryCapabilities,
  IndustryHero,
  IndustryImpact,
  IndustryOutcomes,
  IndustryProblem,
  IndustryRouting,
  IndustryWorkflow,
} from '@/components/industry/sections'
import {
  BpoVisual,
  EcommerceVisual,
  EducationVisual,
  FinanceVisual,
  InsuranceVisual,
  RealEstateVisual,
} from '@/components/industry/visuals'

/**
 * One hero visual per industry, and its alt text.
 *
 * Deliberately six different surfaces rather than one panel re-skinned: the
 * operating context is what separates these routes, so the visual has to show
 * it. Every panel is code-native and PII-free — see
 * `src/components/industry/visuals.tsx` for the rules and the swap point.
 *
 * The alt text describes what the surface SHOWS, not what Gcalls claims.
 */
const HERO_VISUALS: Record<
  IndustryKey,
  { render: () => JSX.Element; alt: string }
> = {
  education: {
    render: () => <EducationVisual />,
    alt: 'Giao diện mô phỏng danh sách tư vấn tuyển sinh: các liên hệ được ẩn danh, trạng thái tư vấn, lịch gọi lại và ghi chú tư vấn; dữ liệu mẫu',
  },
  finance: {
    render: () => <FinanceVisual />,
    alt: 'Giao diện mô phỏng hồ sơ khách hàng: người phụ trách, quyền xem theo vai trò, trạng thái xử lý, tương tác gần nhất và ghi chú; dữ liệu mẫu',
  },
  insurance: {
    render: () => <InsuranceVisual />,
    alt: 'Giao diện mô phỏng lịch nhắc phí và tái tục hợp đồng: mã hợp đồng ẩn danh, mốc nhắc, tư vấn viên phụ trách và trạng thái chăm sóc; dữ liệu mẫu',
  },
  'real-estate': {
    render: () => <RealEstateVisual />,
    alt: 'Giao diện mô phỏng bảng phân bổ lead theo dự án: các cột lead mới, đã liên hệ và hẹn gọi lại với liên hệ ẩn danh; dữ liệu mẫu',
  },
  ecommerce: {
    render: () => <EcommerceVisual />,
    alt: 'Giao diện mô phỏng xác nhận đơn hàng: mã đơn ẩn danh, trạng thái xác nhận, yêu cầu đổi trả và cuộc gọi ra từ dữ liệu đơn hàng; dữ liệu mẫu',
  },
  bpo: {
    render: () => <BpoVisual />,
    alt: 'Giao diện mô phỏng bảng giám sát theo dự án: các nhóm agent, trạng thái đội ngũ và ghi chú về bộ tiêu chí QA theo từng dự án; dữ liệu mẫu',
  },
}

/** Caption shared by every mockup on the site. */
const MOCKUP_CAPTION =
  'Giao diện mô phỏng · Dữ liệu mẫu, không chứa thông tin khách hàng thật.'

/**
 * The six `/nganh/…` pages — Checkpoint WEB-IND-001.
 *
 * ONE component for all six, selected by the `industry` prop the router passes.
 * They share a section order because that order is the approved content
 * hierarchy (problem → impact → capability → workflow → qualified outcome →
 * conversion), not because it was convenient: a page that opens with a feature
 * list is wrong for this site regardless of the industry.
 *
 * All copy lives in `src/data/industries/*`, which carries the claim guard.
 * Nothing on this page may state a figure, a saving, a timeline or a coverage
 * count — in particular Auto Dialer, outbound number rotation, "70+ quốc gia",
 * "30+ tích hợp" and every percentage in the ICP source are withheld. See
 * `src/data/industries/types.ts`.
 *
 * Exactly one H1, in IndustryHero.
 */
export function IndustryPage({ industry }: { industry: IndustryKey }) {
  const content = INDUSTRIES[industry]
  const jsonLd = useMemo(() => buildIndustryJsonLd(content, SITE_ORIGIN), [content])
  const visual = HERO_VISUALS[industry]

  /*
   * One component draws all six routes, so it asks for the content of the
   * route it is currently drawing. `industry` is the router's key with a
   * hyphen ('real-estate'); the manifest route key is camelCase, and
   * MEDIA_ONLY_PATHS is keyed by the latter — converting here keeps the two
   * vocabularies from leaking into each other.
   */
  const routeKey = industry === 'real-estate' ? 'realEstate' : industry
  const cHero = useGcallsContent(MEDIA_ONLY_PATHS[routeKey], 'hero', INDUSTRY_HERO_CONTENT)

  return (
    /* Page-scoped heading + CTA polish — see src/styles/pages-intl-industries-resources.css. */
    <div data-page={`nganh-${content.id}`}>
      <JsonLd id={`industry-${content.id}`} data={jsonLd} />

      <div className="bg-brand-light/60 pt-16 pb-3">
        <Container>
          <Breadcrumb
            trail={[
              { label: 'Theo ngành', path: ROUTES.industries },
              { label: content.breadcrumbLabel },
            ]}
          />
        </Container>
      </div>

      {/* 01 */}{' '}
      <IndustryHero
        content={content}
        visual={
          <ProductVisual maxWidth="520px" note={MOCKUP_CAPTION}>
            <EditableVisual media={readMediaSlot(cHero, 'visual')}>
              <div role="img" aria-label={visual.alt}>
                {visual.render()}
              </div>
            </EditableVisual>
          </ProductVisual>
        }
      />
      {/* 02 · problem      */} <IndustryProblem content={content} />
      {/* 03 · impact       */} <IndustryImpact content={content} />
      {/* 04 · capability   */} <IndustryCapabilities content={content} />
      {/* 04b· hoạt động   */} <IndustryActivities content={content} />
      {/* 05 · workflow fit */} <IndustryWorkflow content={content} />
      {/* 06 · outcomes     */} <IndustryOutcomes content={content} />
      {/* 07 · routing      */} <IndustryRouting content={content} />

      {/* 08 */}
      <Section tinted ariaLabelledBy={`${content.id}-faq`}>
        <Container>
          <SectionHeader
            eyebrow="Câu hỏi thường gặp"
            title={`Câu hỏi thường gặp — ${content.breadcrumbLabel}`}
            titleId={`${content.id}-faq`}
          />
          <div className="mt-10">
            {/* Same array as the FAQPage JSON-LD, so the two cannot drift. */}
            <FaqAccordion items={content.faq} idPrefix={`${content.id}-faq`} />
          </div>
        </Container>
      </Section>

      {/* 09 */}
      <Section ariaLabelledBy={`${content.id}-cta`}>
        <FinalCtaBand
          eyebrow={content.finalCta.eyebrow}
          title={content.finalCta.h2}
          titleId={`${content.id}-cta`}
          description={content.finalCta.description}
          primary={content.finalCta.primaryCta}
          lead={content.lead}
          showPhone
        />
      </Section>
    </div>
  )
}
