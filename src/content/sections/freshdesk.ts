import { ROUTES } from '@/config/navigation'
import {
  FD_BEFORE_AFTER,
  FD_BENEFITS,
  FD_BOUNDARY,
  FD_CAPABILITIES,
  FD_DIRECT_ANSWER,
  FD_FINAL_CTA,
  FD_LINKS,
  FD_OVERVIEW,
  FD_PROBLEMS,
  FD_RELATED,
  FD_SETUP,
  FD_TRUST,
  FD_USE_CASES,
  FD_VS_HELPDESK,
  FD_WORKFLOW,
} from '@/data/freshdeskIntegration'
import type { SectionDef } from '../types'
import { mediaFieldsFor } from '../mediaFields'
import {
  FD_HERO_CONTENT,
  FRESHDESK_HERO_SLOTS,
  FRESHDESK_SUPPORTCONTEXT_CONTENT,
  FRESHDESK_SUPPORTCONTEXT_SLOTS,
  FRESHDESK_UIPREVIEW_CONTENT,
  FRESHDESK_UIPREVIEW_SLOTS,
} from '../mediaSlots'

/**
 * `/tich-hop/freshdesk/` — every content section in page order.
 *
 * Defaults point at `src/data/freshdeskIntegration.ts`, which stays the source of truth.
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
export const FRESHDESK_ROUTE = ROUTES.freshdesk

export const FRESHDESK_SECTIONS: SectionDef[] = [
  { key: 'hero', label: 'Hero',
    previewSelector: 'main > section:first-of-type',
    defaults: FD_HERO_CONTENT,
    fields: mediaFieldsFor(FRESHDESK_HERO_SLOTS) },
  { key: 'directAnswer', label: 'Định nghĩa (Direct answer)',
    previewSelector: 'section[aria-labelledby="freshdesk-la-gi"]',
    defaults: FD_DIRECT_ANSWER },
  { key: 'problems', label: 'Bài toán vận hành',
    previewSelector: 'section[aria-labelledby="bai-toan-freshdesk"]',
    defaults: FD_PROBLEMS },
  { key: 'overview', label: 'Tổng quan luồng tích hợp',
    previewSelector: 'section[aria-labelledby="tong-quan-freshdesk"]',
    defaults: FD_OVERVIEW },
  { key: 'capabilities', label: 'Năng lực đã kiểm chứng',
    previewSelector: 'section[aria-labelledby="nang-luc-freshdesk"]',
    defaults: FD_CAPABILITIES },
  { key: 'workflow', label: 'Quy trình làm việc',
    previewSelector: 'section[aria-labelledby="quy-trinh-freshdesk"]',
    defaults: FD_WORKFLOW },
  { key: 'beforeAfter', label: 'Trước và sau khi tích hợp',
    previewSelector: 'section[aria-labelledby="truoc-sau-freshdesk"]',
    defaults: FD_BEFORE_AFTER },
  { key: 'supportContext', label: 'Bối cảnh hỗ trợ',
    previewSelector: 'section[aria-labelledby="context-freshdesk"]',
    defaults: FRESHDESK_SUPPORTCONTEXT_CONTENT,
    fields: mediaFieldsFor(FRESHDESK_SUPPORTCONTEXT_SLOTS) },
  { key: 'benefits', label: 'Giá trị mang lại',
    previewSelector: 'section[aria-labelledby="gia-tri-freshdesk"]',
    defaults: FD_BENEFITS },
  { key: 'useCases', label: 'Tình huống sử dụng',
    previewSelector: 'section[aria-labelledby="use-case-freshdesk"]',
    defaults: FD_USE_CASES },
  { key: 'setup', label: 'Thiết lập',
    previewSelector: 'section[aria-labelledby="thiet-lap-freshdesk"]',
    defaults: FD_SETUP },
  { key: 'uiPreview', label: 'Giao diện Gcalls',
    previewSelector: 'section[aria-labelledby="giao-dien-freshdesk"]',
    defaults: FRESHDESK_UIPREVIEW_CONTENT,
    fields: mediaFieldsFor(FRESHDESK_UIPREVIEW_SLOTS) },
  { key: 'vsHelpdesk', label: 'So với tổng đài tích hợp Helpdesk',
    previewSelector: 'section[aria-labelledby="freshdesk-vs-helpdesk"]',
    defaults: FD_VS_HELPDESK },
  { key: 'related', label: 'Helpdesk khác',
    previewSelector: 'section[aria-labelledby="helpdesk-khac"]',
    defaults: FD_RELATED },
  { key: 'boundary', label: 'Ranh giới phạm vi',
    previewSelector: 'section[aria-labelledby="ranh-gioi-freshdesk"]',
    defaults: FD_BOUNDARY },
  { key: 'trust', label: 'Phạm vi và giới hạn',
    previewSelector: 'section[aria-labelledby="pham-vi-freshdesk"]',
    defaults: FD_TRUST },
  { key: 'links', label: 'Liên kết liên quan',
    previewSelector: 'section[aria-labelledby="lien-ket-freshdesk"]',
    defaults: FD_LINKS },
  { key: 'finalCta', label: 'CTA cuối trang',
    previewSelector: 'section[aria-labelledby="cta-freshdesk"]',
    defaults: FD_FINAL_CTA },
]
