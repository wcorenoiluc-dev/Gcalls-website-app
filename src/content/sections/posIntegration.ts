import { ROUTES } from '@/config/navigation'
import {
  POS_BEFORE_AFTER,
  POS_BOUNDARIES,
  POS_DEPLOYMENT,
  POS_DIRECT_ANSWER,
  POS_ECOMMERCE,
  POS_FINAL_CTA,
  POS_HOW_IT_WORKS,
  POS_OVERVIEW,
  POS_PLUS_RELATION,
  POS_PRICING,
  POS_PROBLEMS,
  POS_SALES_CONTEXT,
  POS_TRUST,
} from '@/data/posIntegration'
import type { SectionDef } from '../types'
import { mediaFieldsFor } from '../mediaFields'
import {
  POSINTEGRATION_CAPABILITIES_CONTENT,
  POSINTEGRATION_CAPABILITIES_SLOTS,
  POSINTEGRATION_RETAIL_CONTENT,
  POSINTEGRATION_RETAIL_SLOTS,
  POS_HERO_CONTENT,
  POS_HERO_SLOTS,
} from '../mediaSlots'

/**
 * `/tong-dai-tich-hop-pos/` — every content section in page order.
 *
 * Defaults point at `src/data/posIntegration.ts`, which stays the source of
 * truth. An editor's override is merged ON TOP of these per field at render
 * time, so a field nobody has touched keeps rendering exactly what ships in the
 * repository — configuring this route changes nothing publicly until someone
 * publishes.
 *
 * Every `previewSelector` is an `aria-labelledby` id the page already renders,
 * so these are addresses that exist rather than hooks added for the editor.
 *
 * Field types are INFERRED from the defaults (see `../infer`). Listing them
 * again by hand would be a second source of truth that could disagree with the
 * first.
 *
 * FAQ is deliberately absent: it also feeds this page's FAQPage structured
 * data, and editing it as free text would let the visible answer and the
 * JSON-LD drift apart.
 */
export const POS_ROUTE = ROUTES.posIntegration

/**
 * `anchorId` is removed before it reaches the editor.
 *
 * It is not content — the page renders it as a DOM `id` that in-page links jump
 * to, so an editor changing it would silently break every anchor pointing at
 * this section. C2 rules out route logic as an editable field, and this is
 * route logic wearing a string's clothes. The page keeps using
 * `POS_HOW_IT_WORKS.anchorId` directly; only the editable half is overridable.
 * `crmIntegration.ts` does the same for the same reason.
 */
const { anchorId: _anchorId, ...POS_HOW_IT_WORKS_CONTENT } = POS_HOW_IT_WORKS
void _anchorId
export { POS_HOW_IT_WORKS_CONTENT }

export const POS_SECTIONS: SectionDef[] = [
  { key: 'hero', label: 'Hero',
    previewSelector: 'main > section:first-of-type',
    defaults: POS_HERO_CONTENT,
    fields: mediaFieldsFor(POS_HERO_SLOTS) },
  { key: 'directAnswer', label: 'Định nghĩa (Direct answer)',
    previewSelector: 'section[aria-labelledby="pos-la-gi"]',
    defaults: POS_DIRECT_ANSWER },
  { key: 'problems', label: 'Bài toán vận hành',
    previewSelector: 'section[aria-labelledby="bai-toan-pos"]',
    defaults: POS_PROBLEMS },
  { key: 'overview', label: 'Tổng quan luồng tích hợp',
    previewSelector: 'section[aria-labelledby="tong-quan-pos"]',
    defaults: POS_OVERVIEW },
  { key: 'howItWorks', label: 'Cách tích hợp hoạt động',
    previewSelector: 'section[aria-labelledby="cach-hoat-dong-heading"]',
    defaults: POS_HOW_IT_WORKS_CONTENT },
  { key: 'capabilities', label: 'Năng lực tích hợp',
    previewSelector: 'section[aria-labelledby="nang-luc-pos"]',
    defaults: POSINTEGRATION_CAPABILITIES_CONTENT,
    fields: mediaFieldsFor(POSINTEGRATION_CAPABILITIES_SLOTS) },
  { key: 'salesContext', label: 'Bối cảnh bán hàng',
    previewSelector: 'section[aria-labelledby="sales-context"]',
    defaults: POS_SALES_CONTEXT },
  { key: 'beforeAfter', label: 'Trước và sau khi tích hợp',
    previewSelector: 'section[aria-labelledby="truoc-sau-pos"]',
    defaults: POS_BEFORE_AFTER },
  { key: 'retail', label: 'Tình huống bán lẻ',
    previewSelector: 'section[aria-labelledby="use-case-ban-le"]',
    defaults: POSINTEGRATION_RETAIL_CONTENT,
    fields: mediaFieldsFor(POSINTEGRATION_RETAIL_SLOTS) },
  { key: 'ecommerce', label: 'Tình huống thương mại điện tử',
    previewSelector: 'section[aria-labelledby="use-case-tmdt"]',
    defaults: POS_ECOMMERCE },
  { key: 'boundaries', label: 'Ranh giới phạm vi',
    previewSelector: 'section[aria-labelledby="ranh-gioi-pos"]',
    defaults: POS_BOUNDARIES },
  { key: 'plusRelation', label: 'Quan hệ với Gcalls Plus',
    previewSelector: 'section[aria-labelledby="lop-nghe-goi"]',
    defaults: POS_PLUS_RELATION },
  { key: 'deployment', label: 'Triển khai',
    previewSelector: 'section[aria-labelledby="trien-khai-pos"]',
    defaults: POS_DEPLOYMENT },
  { key: 'trust', label: 'Dữ liệu thực tế',
    previewSelector: 'section[aria-labelledby="du-lieu-thuc-te"]',
    defaults: POS_TRUST },
  { key: 'pricing', label: 'Chi phí',
    previewSelector: 'section[aria-labelledby="chi-phi-pos"]',
    defaults: POS_PRICING },
  { key: 'finalCta', label: 'CTA cuối trang',
    previewSelector: 'section[aria-labelledby="cta-pos"]',
    defaults: POS_FINAL_CTA },
]
