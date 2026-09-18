import { ROUTES } from '@/config/navigation'
import {
  SF_BEFORE_AFTER,
  SF_BENEFITS,
  SF_CAPABILITIES,
  SF_DIRECT_ANSWER,
  SF_FINAL_CTA,
  SF_LINKS,
  SF_OVERVIEW,
  SF_PROBLEMS,
  SF_RELATED,
  SF_RELATIONSHIPS,
  SF_SETUP,
  SF_TRUST,
  SF_USE_CASES,
  SF_VS_CRM,
  SF_WORKFLOW,
} from '@/data/salesforceIntegration'
import type { SectionDef } from '../types'
import { mediaFieldsFor } from '../mediaFields'
import {
  SALESFORCE_HERO_SLOTS,
  SALESFORCE_UIPREVIEW_CONTENT,
  SALESFORCE_UIPREVIEW_SLOTS,
  SF_HERO_CONTENT,
} from '../mediaSlots'

/**
 * `/tich-hop/salesforce/` — every content section in page order.
 *
 * Defaults point at `src/data/salesforceIntegration.ts`, which stays the source of truth.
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
export const SALESFORCE_ROUTE = ROUTES.salesforce

export const SALESFORCE_SECTIONS: SectionDef[] = [
  { key: 'hero', label: 'Hero',
    previewSelector: 'main > section:first-of-type',
    defaults: SF_HERO_CONTENT,
    fields: mediaFieldsFor(SALESFORCE_HERO_SLOTS) },
  { key: 'directAnswer', label: 'Định nghĩa (Direct answer)',
    previewSelector: 'section[aria-labelledby="salesforce-la-gi"]',
    defaults: SF_DIRECT_ANSWER },
  { key: 'problems', label: 'Bài toán vận hành',
    previewSelector: 'section[aria-labelledby="bai-toan-salesforce"]',
    defaults: SF_PROBLEMS },
  { key: 'overview', label: 'Tổng quan luồng tích hợp',
    previewSelector: 'section[aria-labelledby="tong-quan-salesforce"]',
    defaults: SF_OVERVIEW },
  { key: 'capabilities', label: 'Năng lực đã kiểm chứng',
    previewSelector: 'section[aria-labelledby="nang-luc-salesforce"]',
    defaults: SF_CAPABILITIES },
  { key: 'workflow', label: 'Quy trình làm việc',
    previewSelector: 'section[aria-labelledby="quy-trinh-salesforce"]',
    defaults: SF_WORKFLOW },
  { key: 'beforeAfter', label: 'Trước và sau khi tích hợp',
    previewSelector: 'section[aria-labelledby="truoc-sau-salesforce"]',
    defaults: SF_BEFORE_AFTER },
  { key: 'benefits', label: 'Giá trị mang lại',
    previewSelector: 'section[aria-labelledby="gia-tri-salesforce"]',
    defaults: SF_BENEFITS },
  { key: 'useCases', label: 'Tình huống sử dụng',
    previewSelector: 'section[aria-labelledby="use-case-salesforce"]',
    defaults: SF_USE_CASES },
  { key: 'setup', label: 'Thiết lập',
    previewSelector: 'section[aria-labelledby="thiet-lap-salesforce"]',
    defaults: SF_SETUP },
  { key: 'uiPreview', label: 'Giao diện Gcalls',
    previewSelector: 'section[aria-labelledby="giao-dien-salesforce"]',
    defaults: SALESFORCE_UIPREVIEW_CONTENT,
    fields: mediaFieldsFor(SALESFORCE_UIPREVIEW_SLOTS) },
  { key: 'vsCrm', label: 'So với tổng đài tích hợp CRM',
    previewSelector: 'section[aria-labelledby="salesforce-vs-crm"]',
    defaults: SF_VS_CRM },
  { key: 'related', label: 'CRM khác',
    previewSelector: 'section[aria-labelledby="crm-khac"]',
    defaults: SF_RELATED },
  { key: 'relationships', label: 'Quan hệ sản phẩm',
    previewSelector: 'section[aria-labelledby="quan-he-san-pham-salesforce"]',
    defaults: SF_RELATIONSHIPS },
  { key: 'trust', label: 'Phạm vi và giới hạn',
    previewSelector: 'section[aria-labelledby="pham-vi-salesforce"]',
    defaults: SF_TRUST },
  { key: 'links', label: 'Liên kết liên quan',
    previewSelector: 'section[aria-labelledby="lien-ket-salesforce"]',
    defaults: SF_LINKS },
  { key: 'finalCta', label: 'CTA cuối trang',
    previewSelector: 'section[aria-labelledby="cta-salesforce"]',
    defaults: SF_FINAL_CTA },
]
