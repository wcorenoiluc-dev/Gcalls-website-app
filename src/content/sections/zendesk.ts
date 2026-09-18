import { ROUTES } from '@/config/navigation'
import {
  ZD_BEFORE_AFTER,
  ZD_BENEFITS,
  ZD_BOUNDARY,
  ZD_CAPABILITIES,
  ZD_DIRECT_ANSWER,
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
} from '@/data/zendeskIntegration'
import type { SectionDef } from '../types'
import { mediaFieldsFor } from '../mediaFields'
import {
  ZD_HERO_CONTENT,
  ZENDESK_HERO_SLOTS,
  ZENDESK_UIPREVIEW_CONTENT,
  ZENDESK_UIPREVIEW_SLOTS,
} from '../mediaSlots'

/**
 * `/tich-hop/zendesk/` — every content section in page order.
 *
 * Defaults point at `src/data/zendeskIntegration.ts`, which stays the source of truth.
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
export const ZENDESK_ROUTE = ROUTES.zendesk

export const ZENDESK_SECTIONS: SectionDef[] = [
  { key: 'hero', label: 'Hero',
    previewSelector: 'main > section:first-of-type',
    defaults: ZD_HERO_CONTENT,
    fields: mediaFieldsFor(ZENDESK_HERO_SLOTS) },
  { key: 'directAnswer', label: 'Định nghĩa (Direct answer)',
    previewSelector: 'section[aria-labelledby="zendesk-la-gi"]',
    defaults: ZD_DIRECT_ANSWER },
  { key: 'problems', label: 'Bài toán vận hành',
    previewSelector: 'section[aria-labelledby="bai-toan-zendesk"]',
    defaults: ZD_PROBLEMS },
  { key: 'overview', label: 'Tổng quan luồng tích hợp',
    previewSelector: 'section[aria-labelledby="tong-quan-zendesk"]',
    defaults: ZD_OVERVIEW },
  { key: 'capabilities', label: 'Năng lực đã kiểm chứng',
    previewSelector: 'section[aria-labelledby="nang-luc-zendesk"]',
    defaults: ZD_CAPABILITIES },
  { key: 'workflow', label: 'Quy trình làm việc',
    previewSelector: 'section[aria-labelledby="quy-trinh-zendesk"]',
    defaults: ZD_WORKFLOW },
  { key: 'beforeAfter', label: 'Trước và sau khi tích hợp',
    previewSelector: 'section[aria-labelledby="truoc-sau-zendesk"]',
    defaults: ZD_BEFORE_AFTER },
  { key: 'supportContext', label: 'Bối cảnh hỗ trợ',
    previewSelector: 'section[aria-labelledby="context-zendesk"]',
    defaults: ZD_SUPPORT_CONTEXT },
  { key: 'benefits', label: 'Giá trị mang lại',
    previewSelector: 'section[aria-labelledby="gia-tri-zendesk"]',
    defaults: ZD_BENEFITS },
  { key: 'useCases', label: 'Tình huống sử dụng',
    previewSelector: 'section[aria-labelledby="use-case-zendesk"]',
    defaults: ZD_USE_CASES },
  { key: 'setup', label: 'Thiết lập',
    previewSelector: 'section[aria-labelledby="thiet-lap-zendesk"]',
    defaults: ZD_SETUP },
  { key: 'uiPreview', label: 'Giao diện Gcalls',
    previewSelector: 'section[aria-labelledby="giao-dien-zendesk"]',
    defaults: ZENDESK_UIPREVIEW_CONTENT,
    fields: mediaFieldsFor(ZENDESK_UIPREVIEW_SLOTS) },
  { key: 'vsHelpdesk', label: 'So với tổng đài tích hợp Helpdesk',
    previewSelector: 'section[aria-labelledby="zendesk-vs-helpdesk"]',
    defaults: ZD_VS_HELPDESK },
  { key: 'related', label: 'Helpdesk khác',
    previewSelector: 'section[aria-labelledby="helpdesk-khac"]',
    defaults: ZD_RELATED },
  { key: 'boundary', label: 'Ranh giới phạm vi',
    previewSelector: 'section[aria-labelledby="ranh-gioi-zendesk"]',
    defaults: ZD_BOUNDARY },
  { key: 'trust', label: 'Phạm vi và giới hạn',
    previewSelector: 'section[aria-labelledby="pham-vi-zendesk"]',
    defaults: ZD_TRUST },
  { key: 'links', label: 'Liên kết liên quan',
    previewSelector: 'section[aria-labelledby="lien-ket-zendesk"]',
    defaults: ZD_LINKS },
  { key: 'finalCta', label: 'CTA cuối trang',
    previewSelector: 'section[aria-labelledby="cta-zendesk"]',
    defaults: ZD_FINAL_CTA },
]
