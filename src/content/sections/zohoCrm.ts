import { ROUTES } from '@/config/navigation'
import {
  ZH_BEFORE_AFTER,
  ZH_BENEFITS,
  ZH_BOUNDARY,
  ZH_CAPABILITIES,
  ZH_DIRECT_ANSWER,
  ZH_FINAL_CTA,
  ZH_LINKS,
  ZH_OVERVIEW,
  ZH_PROBLEMS,
  ZH_RELATED,
  ZH_SETUP,
  ZH_TRUST,
  ZH_USE_CASES,
  ZH_VS_CRM,
  ZH_WORKFLOW,
} from '@/data/zohoCrmIntegration'
import type { SectionDef } from '../types'
import { mediaFieldsFor } from '../mediaFields'
import {
  ZH_HERO_CONTENT,
  ZOHOCRM_UIPREVIEW_CONTENT,
  ZOHOCRM_UIPREVIEW_SLOTS,
  ZOHO_HERO_SLOTS,
} from '../mediaSlots'

/**
 * `/tich-hop/zoho-crm/` — every content section in page order.
 *
 * Defaults point at `src/data/zohoCrmIntegration.ts`, which stays the source of truth.
 * An editor's override is merged ON TOP of these per field at render time, so a
 * field nobody has touched keeps rendering exactly what ships in the repository
 * — configuring this route changes nothing publicly until someone publishes.
 *
 * Every `previewSelector` is an `aria-labelledby` id the page already renders,
 * so these are addresses that exist rather than hooks added for the editor.
 *
 * Field types are INFERRED from the defaults (see `../infer`): a string becomes
 * text, a long string a textarea, an array of objects a repeater. Listing them
 * again by hand would be a second source of truth that could disagree with the
 * first.
 *
 * FAQ is deliberately absent. It is a typed question/answer array that also
 * feeds this page's FAQPage structured data, and editing it as free text would
 * let the visible answer and the JSON-LD drift apart. It stays source-controlled
 * until the schema can express "these two must agree".
 */
export const ZOHO_ROUTE = ROUTES.zohoCrm

export const ZOHO_SECTIONS: SectionDef[] = [
  { key: 'hero', label: 'Hero',
    previewSelector: 'main > section:first-of-type',
    defaults: ZH_HERO_CONTENT,
    fields: mediaFieldsFor(ZOHO_HERO_SLOTS) },
  { key: 'directAnswer', label: 'Định nghĩa (Direct answer)',
    previewSelector: 'section[aria-labelledby="zoho-crm-la-gi"]',
    defaults: ZH_DIRECT_ANSWER },
  { key: 'problems', label: 'Bài toán vận hành',
    previewSelector: 'section[aria-labelledby="bai-toan-zoho-crm"]',
    defaults: ZH_PROBLEMS },
  { key: 'overview', label: 'Tổng quan luồng tích hợp',
    previewSelector: 'section[aria-labelledby="tong-quan-zoho-crm"]',
    defaults: ZH_OVERVIEW },
  { key: 'capabilities', label: 'Năng lực đã kiểm chứng',
    previewSelector: 'section[aria-labelledby="nang-luc-zoho-crm"]',
    defaults: ZH_CAPABILITIES },
  { key: 'workflow', label: 'Quy trình làm việc',
    previewSelector: 'section[aria-labelledby="quy-trinh-zoho-crm"]',
    defaults: ZH_WORKFLOW },
  { key: 'beforeAfter', label: 'Trước và sau khi tích hợp',
    previewSelector: 'section[aria-labelledby="truoc-sau-zoho-crm"]',
    defaults: ZH_BEFORE_AFTER },
  { key: 'benefits', label: 'Giá trị mang lại',
    previewSelector: 'section[aria-labelledby="gia-tri-zoho-crm"]',
    defaults: ZH_BENEFITS },
  { key: 'useCases', label: 'Tình huống sử dụng',
    previewSelector: 'section[aria-labelledby="use-case-zoho-crm"]',
    defaults: ZH_USE_CASES },
  { key: 'setup', label: 'Thiết lập',
    previewSelector: 'section[aria-labelledby="thiet-lap-zoho-crm"]',
    defaults: ZH_SETUP },
  { key: 'uiPreview', label: 'Giao diện Gcalls',
    previewSelector: 'section[aria-labelledby="giao-dien-zoho-crm"]',
    defaults: ZOHOCRM_UIPREVIEW_CONTENT,
    fields: mediaFieldsFor(ZOHOCRM_UIPREVIEW_SLOTS) },
  { key: 'vsCrm', label: 'So với tổng đài tích hợp CRM',
    previewSelector: 'section[aria-labelledby="zoho-vs-crm"]',
    defaults: ZH_VS_CRM },
  { key: 'related', label: 'CRM khác',
    previewSelector: 'section[aria-labelledby="crm-khac"]',
    defaults: ZH_RELATED },
  { key: 'boundary', label: 'Ranh giới phạm vi',
    previewSelector: 'section[aria-labelledby="ranh-gioi-zoho-crm"]',
    defaults: ZH_BOUNDARY },
  { key: 'trust', label: 'Phạm vi và giới hạn',
    previewSelector: 'section[aria-labelledby="pham-vi-zoho-crm"]',
    defaults: ZH_TRUST },
  { key: 'links', label: 'Liên kết liên quan',
    previewSelector: 'section[aria-labelledby="lien-ket-zoho-crm"]',
    defaults: ZH_LINKS },
  { key: 'finalCta', label: 'CTA cuối trang',
    previewSelector: 'section[aria-labelledby="cta-zoho-crm"]',
    defaults: ZH_FINAL_CTA },
]
