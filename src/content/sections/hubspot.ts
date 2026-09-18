import { ROUTES } from '@/config/navigation'
import {
  HS_BENEFITS,
  HS_CAPABILITIES,
  HS_DIRECT_ANSWER,
  HS_FINAL_CTA,
  HS_LINKS,
  HS_OVERVIEW,
  HS_PROBLEMS,
  HS_RELATED,
  HS_SETUP,
  HS_TRUST,
  HS_USE_CASES,
  HS_VS_CRM,
  HS_WORKFLOW,
} from '@/data/hubspotIntegration'
import type { SectionDef } from '../types'
import { mediaFieldsFor } from '../mediaFields'
import {
  HS_HERO_CONTENT,
  HUBSPOT_HERO_SLOTS,
  HUBSPOT_UIPREVIEW_CONTENT,
  HUBSPOT_UIPREVIEW_SLOTS,
} from '../mediaSlots'

/**
 * `/tich-hop/hubspot/` — every content section in page order.
 *
 * Defaults point at `src/data/hubspotIntegration.ts`, which stays the source of
 * truth: an editor's override is merged ON TOP of these at render time, so a
 * field nobody has touched keeps rendering exactly what ships in the repository.
 * Configuring this route therefore changes nothing on the public page until
 * somebody edits and publishes a field.
 *
 * `previewSelector` is the anchor Content Studio scrolls to when a section is
 * focused in the form. Each one is the `aria-labelledby` id the page already
 * renders, so these are addresses that exist rather than new hooks added for
 * the editor's benefit — if a heading id changes, the schema guard notices.
 *
 * FAQ is deliberately absent. `HS_FAQ` is a typed array of question/answer
 * pairs rendered through `FaqAccordion`, and it also feeds the FAQPage
 * structured data; editing it as free text would let a published answer and the
 * JSON-LD drift apart. It stays source-controlled until the schema can express
 * "these two must agree".
 */
export const HUBSPOT_ROUTE = ROUTES.hubspot

/** Numbered list items share this shape across the integration pages. */
const N = { n: { label: 'Số thứ tự' } }

export const HUBSPOT_SECTIONS: SectionDef[] = [
  {
    key: 'hero',
    label: 'Hero',
    previewSelector: 'main > section:first-of-type',
    defaults: HS_HERO_CONTENT,
    fields: { ...mediaFieldsFor(HUBSPOT_HERO_SLOTS), 
      valuePoints: { type: 'cards', label: 'Điểm giá trị' },
      'secondaryCta.href': {
        label: 'Nút phụ · Liên kết',
        help: 'Neo trong trang (#…) hoặc route đã tồn tại.',
      },
    },
  },
  {
    key: 'directAnswer',
    label: 'Định nghĩa (Direct answer)',
    previewSelector: 'section[aria-labelledby="hubspot-la-gi"]',
    defaults: HS_DIRECT_ANSWER,
  },
  {
    key: 'problems',
    label: 'Bài toán vận hành',
    previewSelector: 'section[aria-labelledby="bai-toan-hubspot"]',
    defaults: HS_PROBLEMS,
    fields: { items: { type: 'cards', label: 'Các bài toán', item: N } },
  },
  {
    key: 'overview',
    label: 'Tổng quan luồng tích hợp',
    previewSelector: 'section[aria-labelledby="tong-quan-hubspot"]',
    defaults: HS_OVERVIEW,
    fields: {
      flow: {
        type: 'cards',
        label: 'Các bước trong luồng',
        item: { n: { label: 'Số thứ tự' }, label: { type: 'text', label: 'Tên bước' } },
      },
    },
  },
  {
    key: 'capabilities',
    label: 'Năng lực đã kiểm chứng',
    previewSelector: 'section[aria-labelledby="nang-luc-hubspot"]',
    defaults: HS_CAPABILITIES,
    fields: { items: { type: 'cards', label: 'Các năng lực', item: N } },
  },
  {
    key: 'workflow',
    label: 'Quy trình làm việc',
    previewSelector: 'section[aria-labelledby="quy-trinh-hubspot"]',
    defaults: HS_WORKFLOW,
    fields: { steps: { type: 'cards', label: 'Các bước', item: N } },
  },
  {
    key: 'benefits',
    label: 'Giá trị mang lại',
    previewSelector: 'section[aria-labelledby="gia-tri-hubspot"]',
    defaults: HS_BENEFITS,
    fields: { items: { type: 'cards', label: 'Các giá trị', item: N } },
  },
  {
    key: 'useCases',
    label: 'Tình huống sử dụng',
    previewSelector: 'section[aria-labelledby="use-case-hubspot"]',
    defaults: HS_USE_CASES,
    fields: { items: { type: 'cards', label: 'Các tình huống', item: N } },
  },
  {
    key: 'setup',
    label: 'Thiết lập',
    previewSelector: 'section[aria-labelledby="thiet-lap-hubspot"]',
    defaults: HS_SETUP,
    fields: { steps: { type: 'cards', label: 'Các bước thiết lập', item: N } },
  },
  {
    key: 'uiPreview',
    label: 'Giao diện Gcalls',
    previewSelector: 'section[aria-labelledby="giao-dien-hubspot"]',
    defaults: HUBSPOT_UIPREVIEW_CONTENT,
    fields: mediaFieldsFor(HUBSPOT_UIPREVIEW_SLOTS)
  },
  {
    key: 'vsCrm',
    label: 'So với tổng đài tích hợp CRM',
    previewSelector: 'section[aria-labelledby="hubspot-vs-crm"]',
    defaults: HS_VS_CRM,
  },
  {
    key: 'related',
    label: 'CRM khác',
    previewSelector: 'section[aria-labelledby="crm-khac"]',
    defaults: HS_RELATED,
  },
  {
    key: 'trust',
    label: 'Phạm vi và giới hạn',
    previewSelector: 'section[aria-labelledby="pham-vi-hubspot"]',
    defaults: HS_TRUST,
  },
  {
    key: 'links',
    label: 'Liên kết liên quan',
    previewSelector: 'section[aria-labelledby="lien-ket-hubspot"]',
    defaults: HS_LINKS,
  },
  {
    key: 'finalCta',
    label: 'CTA cuối trang',
    previewSelector: 'section[aria-labelledby="cta-hubspot"]',
    defaults: HS_FINAL_CTA,
  },
]
