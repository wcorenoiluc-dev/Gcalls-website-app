/**
 * Every editable visual on the site, declared once.
 *
 * This file is the answer to "which visuals can an editor change?", and it is
 * deliberately short. A visual earns a slot here only if it is AUTHORED
 * presentation — something a person chose and could reasonably want to replace.
 * Three kinds of visual are excluded on principle, not by oversight:
 *
 *   - dynamic WordPress imagery (a post's featured image, a hub's term image):
 *     it belongs to the post, and copying it into a page manifest would freeze
 *     a value that is supposed to follow the post;
 *   - chrome (the logo, nav icons, system iconography): changing it per section
 *     would break the site's identity, not edit content;
 *   - decorative primitives drawn in code with no image behind them (gradient
 *     bands, blobs): there is no asset to swap, so a media field would be a
 *     control that does nothing.
 *
 * `kind: 'mockup'` means the section renders a code-built product interface (or
 * an approved capture) by default and the editor may switch it to an uploaded
 * image. `kind: 'photo'` means the slot is an image slot outright.
 *
 * Slot keys are section-scoped, so `visual` is unambiguous and short.
 */
import type { MediaSlotSpec } from './mediaFields'

/** Product UI must never be cropped, so mockup slots contain rather than cover. */
const MOCKUP = (label: string): MediaSlotSpec[string] => ({ label, kind: 'mockup', displayMode: 'contain' })

/**
 * The WHOLE slot of a composite group (P2): one image standing in for the
 * entire stage, above the per-layer slots.
 *
 * It is a mockup slot like any other — the difference is not in the field, it
 * is in `mediaContract.ts`, which declares this key as the group's
 * `wholeSlotId`. Nothing about the storage shape marks a slot as the whole
 * one, deliberately: that would make precedence a naming convention, and a
 * naming convention is exactly what P1 forbade.
 */
const STAGE = (label: string): MediaSlotSpec[string] => ({
  label,
  kind: 'mockup',
  displayMode: 'contain',
  help:
    'Thay TOÀN BỘ cụm hình bằng một ảnh duy nhất. Khi ảnh này đang dùng, các ảnh ' +
    'thành phần bên dưới được giữ nguyên và sẽ hiển thị lại ngay khi bạn gỡ ảnh này.',
})

/* ---------------------------------------------------------------- home --- */

/**
 * The home hero's `heroImage` is NOT declared here. It is live, published, and
 * renders at its natural size; re-declaring it through the helper would rename
 * its sibling keys and change its display mode, silently altering a published
 * page. It keeps its own shape — and P2 keeps its MEANING too: it has always
 * rendered inside the main-dashboard wrapper with the four floats around it,
 * so the contract declares it the main-dashboard LAYER, not the whole stage.
 *
 * The stage slot and the four float slots are new, and are declared normally.
 * The float keys name what each card shows: the green-headed "Cuộc gọi đến"
 * card is the incoming-call card, and the waveform-and-play card is the
 * recording card.
 */
export const HOME_HERO_SLOTS: MediaSlotSpec = {
  stageVisual: STAGE('Ảnh thay toàn bộ cụm hình hero'),
  recordingCard: MOCKUP('Ảnh thay thẻ ghi âm cuộc gọi'),
  kpiCard: MOCKUP('Ảnh thay thẻ chỉ số KPI'),
  incomingCallCard: MOCKUP('Ảnh thay thẻ cuộc gọi đến'),
  dialPad: MOCKUP('Ảnh thay bàn phím gọi'),
}
export const HOME_CALL_TIMELINE_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay giao diện cuộc gọi') }
export const HOME_CRM_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay giao diện CRM') }
export const HOME_ANALYTICS_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay giao diện báo cáo') }
export const HOME_CLOUD_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay giao diện tổng đài cloud') }

/* ---------------------------------------------------------- gcallsPlus --- */

export const GP_HERO_SLOTS: MediaSlotSpec = {
  // `visual` is the group's WHOLE slot — it already replaced the entire
  // workspace mockup before P2, so its meaning is unchanged. The three panels
  // below are new and each replaces one region of that mockup.
  visual: STAGE('Ảnh thay toàn bộ giao diện Webphone'),
  contactListPanel: MOCKUP('Ảnh thay cột danh bạ'),
  callWorkspacePanel: MOCKUP('Ảnh thay khu vực cuộc gọi'),
  rightRailPanel: MOCKUP('Ảnh thay cột thông tin bên phải'),
}
export const GP_HISTORY_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay giao diện lịch sử tương tác') }
export const GP_CONTEXT_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay giao diện hồ sơ khách hàng') }
export const GP_INTEGRATION_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay sơ đồ kết nối hệ thống') }

/* --------------------------------------------------------------- blog --- */

/**
 * The Blog hero's right-hand visual. A photo slot, not a mockup: the default
 * is a branded illustration rather than a product interface, and a magazine
 * hero image is normally cropped to the frame, so it covers and takes a focal
 * point.
 *
 * The archive's post imagery is emphatically NOT here — see the file header.
 */
export const BLOG_HERO_SLOTS: MediaSlotSpec = {
  visual: {
    label: 'Ảnh hero Blog (khi chưa có bài nổi bật)',
    kind: 'mockup',
    displayMode: 'cover',
    help:
      'Chỉ hiển thị khi chưa lấy được bài nổi bật từ WordPress. Khi có bài nổi bật, ' +
      'cột phải luôn hiển thị bài viết đó cùng ảnh của chính bài — ảnh ở đây không thay thế ảnh bài viết.',
  },
}

/* -------------------------------------------------- integration routes --- */

export const HUBSPOT_HERO_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay giao diện HubSpot') }
export const SALESFORCE_HERO_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay giao diện Salesforce') }
export const ZOHO_HERO_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay giao diện Zoho CRM') }
export const ZENDESK_HERO_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay giao diện Zendesk') }
export const FRESHDESK_HERO_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay giao diện Freshdesk') }
export const POS_HERO_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay giao diện POS') }
export const CRM_HERO_SLOTS: MediaSlotSpec = {
  stageVisual: STAGE('Ảnh thay toàn bộ cụm hình hero'),
  visual: MOCKUP('Ảnh thay giao diện CRM'),
  // The hero renders a main mockup and a supporting dialpad side by side; each
  // is its own authored visual, so each gets its own slot rather than one
  // control swapping both.
  supportVisual: MOCKUP('Ảnh thay giao diện phụ (bàn phím gọi)'),
}
export const HELPDESK_HERO_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay giao diện Helpdesk') }

/* ------------------------------------------------------------------------ */
/* Merged defaults. The manifest and the React component BOTH import these,  */
/* so a slot cannot exist in one and be missing from the other.              */
/* ------------------------------------------------------------------------ */

import { withMediaSlots } from './mediaFields'
import { GP_CONTEXT, GP_HERO, GP_HISTORY, GP_INTEGRATION, GP_OVERVIEW } from '@/data/gcallsPlus'

export const GP_OVERVIEW_SLOTS: MediaSlotSpec = { dashboardMain: MOCKUP('Ảnh thay bảng điều khiển tổng quan') }

export const GP_HERO_CONTENT = withMediaSlots(GP_HERO, GP_HERO_SLOTS)
export const GP_HISTORY_CONTENT = withMediaSlots(GP_HISTORY, GP_HISTORY_SLOTS)
export const GP_CONTEXT_CONTENT = withMediaSlots(GP_CONTEXT, GP_CONTEXT_SLOTS)
export const GP_INTEGRATION_CONTENT = withMediaSlots(GP_INTEGRATION, GP_INTEGRATION_SLOTS)
export const GP_OVERVIEW_CONTENT = withMediaSlots(GP_OVERVIEW, GP_OVERVIEW_SLOTS)

import { HS_HERO } from '@/data/hubspotIntegration'
import { SF_HERO } from '@/data/salesforceIntegration'
import { ZH_HERO } from '@/data/zohoCrmIntegration'
import { ZD_HERO } from '@/data/zendeskIntegration'
import { FD_HERO } from '@/data/freshdeskIntegration'
import { POS_HERO } from '@/data/posIntegration'
import { CRM_HERO } from '@/data/crmIntegration'
import { HD_HERO } from '@/data/helpdeskIntegration'

export const HS_HERO_CONTENT = withMediaSlots(HS_HERO, HUBSPOT_HERO_SLOTS)
export const SF_HERO_CONTENT = withMediaSlots(SF_HERO, SALESFORCE_HERO_SLOTS)
export const ZH_HERO_CONTENT = withMediaSlots(ZH_HERO, ZOHO_HERO_SLOTS)
export const ZD_HERO_CONTENT = withMediaSlots(ZD_HERO, ZENDESK_HERO_SLOTS)
export const FD_HERO_CONTENT = withMediaSlots(FD_HERO, FRESHDESK_HERO_SLOTS)
export const POS_HERO_CONTENT = withMediaSlots(POS_HERO, POS_HERO_SLOTS)
export const CRM_HERO_CONTENT = withMediaSlots(CRM_HERO, CRM_HERO_SLOTS)
export const HD_HERO_CONTENT = withMediaSlots(HD_HERO, HELPDESK_HERO_SLOTS)

import { HOME_ANALYTICS, HOME_CALL_TIMELINE, HOME_CLOUD, HOME_CRM } from '@/components/home/homeContent'

export const HOME_CALL_TIMELINE_CONTENT = withMediaSlots(HOME_CALL_TIMELINE, HOME_CALL_TIMELINE_SLOTS)
export const HOME_CRM_CONTENT = withMediaSlots(HOME_CRM, HOME_CRM_SLOTS)
export const HOME_ANALYTICS_CONTENT = withMediaSlots(HOME_ANALYTICS, HOME_ANALYTICS_SLOTS)
export const HOME_CLOUD_CONTENT = withMediaSlots(HOME_CLOUD, HOME_CLOUD_SLOTS)
import { HOME_CALL_WIDGET, HOME_CUSTOMER_POPUP, HOME_INTEGRATION_CTA, HOME_WORK_FROM_ANYWHERE } from '@/components/home/homeContent'
import { GP_PERFORMANCE } from '@/data/gcallsPlus'
import { QQ_DASHBOARD, QQ_HERO, QQ_OVERVIEW, QQ_SCORING, QQ_SIGNALS } from '@/data/qaQcCenter'
import { CX_CONTEXT, CX_HERO, CX_INBOX, CX_OVERVIEW, CX_REPORTING, CX_TICKETS } from '@/data/gcallsCx'
import { VB_CAPABILITIES, VB_HERO } from '@/data/voicebotAi'
import { CRM_CAPABILITIES, CRM_DIRECT_ANSWER } from '@/data/crmIntegration'
import { HD_CAPABILITIES } from '@/data/helpdeskIntegration'
import { POS_CAPABILITIES, POS_RETAIL } from '@/data/posIntegration'
import { HS_UI_PREVIEW } from '@/data/hubspotIntegration'
import { SF_UI_PREVIEW } from '@/data/salesforceIntegration'
import { ZH_UI_PREVIEW } from '@/data/zohoCrmIntegration'
import { FD_SUPPORT_CONTEXT, FD_UI_PREVIEW } from '@/data/freshdeskIntegration'
import { ZD_UI_PREVIEW } from '@/data/zendeskIntegration'

/* ---- Batch 2: the remaining authored mockups (M4/M6 completion) ---- */

export const HOME_CALLWIDGET_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const HOME_CALLWIDGET_CONTENT = withMediaSlots(HOME_CALL_WIDGET, HOME_CALLWIDGET_SLOTS)

export const HOME_CUSTOMERPOPUP_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const HOME_CUSTOMERPOPUP_CONTENT = withMediaSlots(HOME_CUSTOMER_POPUP, HOME_CUSTOMERPOPUP_SLOTS)

export const HOME_INTEGRATIONCTA_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const HOME_INTEGRATIONCTA_CONTENT = withMediaSlots(HOME_INTEGRATION_CTA, HOME_INTEGRATIONCTA_SLOTS)

export const HOME_WORKFROMANYWHERE_SLOTS: MediaSlotSpec = {
  // The stage is the dialpad + softphone pair. `statusVisual` is a full-width
  // dashboard in a later block of the same section and is NOT part of it.
  stageVisual: STAGE('Ảnh thay cụm hình bàn phím + softphone'),
  visual: MOCKUP('Ảnh thay giao diện chính'),
  supportVisual: MOCKUP('Ảnh thay giao diện phụ'),
  statusVisual: MOCKUP('Ảnh thay bảng trạng thái agent'),
}
export const HOME_WORKFROMANYWHERE_CONTENT = withMediaSlots(HOME_WORK_FROM_ANYWHERE, HOME_WORKFROMANYWHERE_SLOTS)

export const GCALLSPLUS_PERFORMANCE_SLOTS: MediaSlotSpec = {
  stageVisual: STAGE('Ảnh thay toàn bộ cụm hình'),
  visual: MOCKUP('Ảnh thay giao diện chính'),
  statusVisual: MOCKUP('Ảnh thay bảng trạng thái agent'),
}
export const GCALLSPLUS_PERFORMANCE_CONTENT = withMediaSlots(GP_PERFORMANCE, GCALLSPLUS_PERFORMANCE_SLOTS)

export const QCCENTER_HERO_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const QCCENTER_HERO_CONTENT = withMediaSlots(QQ_HERO, QCCENTER_HERO_SLOTS)

export const QCCENTER_OVERVIEW_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const QCCENTER_OVERVIEW_CONTENT = withMediaSlots(QQ_OVERVIEW, QCCENTER_OVERVIEW_SLOTS)

export const QCCENTER_SCORING_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const QCCENTER_SCORING_CONTENT = withMediaSlots(QQ_SCORING, QCCENTER_SCORING_SLOTS)

export const QCCENTER_SIGNALS_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const QCCENTER_SIGNALS_CONTENT = withMediaSlots(QQ_SIGNALS, QCCENTER_SIGNALS_SLOTS)

export const QCCENTER_DASHBOARD_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const QCCENTER_DASHBOARD_CONTENT = withMediaSlots(QQ_DASHBOARD, QCCENTER_DASHBOARD_SLOTS)

export const GCALLSCX_HERO_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const GCALLSCX_HERO_CONTENT = withMediaSlots(CX_HERO, GCALLSCX_HERO_SLOTS)

export const GCALLSCX_OVERVIEW_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const GCALLSCX_OVERVIEW_CONTENT = withMediaSlots(CX_OVERVIEW, GCALLSCX_OVERVIEW_SLOTS)

export const GCALLSCX_INBOX_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const GCALLSCX_INBOX_CONTENT = withMediaSlots(CX_INBOX, GCALLSCX_INBOX_SLOTS)

export const GCALLSCX_TICKETS_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const GCALLSCX_TICKETS_CONTENT = withMediaSlots(CX_TICKETS, GCALLSCX_TICKETS_SLOTS)

export const GCALLSCX_CONTEXT_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const GCALLSCX_CONTEXT_CONTENT = withMediaSlots(CX_CONTEXT, GCALLSCX_CONTEXT_SLOTS)

export const GCALLSCX_REPORTING_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const GCALLSCX_REPORTING_CONTENT = withMediaSlots(CX_REPORTING, GCALLSCX_REPORTING_SLOTS)

export const VOICEBOTAI_HERO_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const VOICEBOTAI_HERO_CONTENT = withMediaSlots(VB_HERO, VOICEBOTAI_HERO_SLOTS)

export const VOICEBOTAI_CAPABILITIES_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const VOICEBOTAI_CAPABILITIES_CONTENT = withMediaSlots(VB_CAPABILITIES, VOICEBOTAI_CAPABILITIES_SLOTS)

export const CRMINTEGRATION_DIRECTANSWER_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const CRMINTEGRATION_DIRECTANSWER_CONTENT = withMediaSlots(CRM_DIRECT_ANSWER, CRMINTEGRATION_DIRECTANSWER_SLOTS)

/*
 * No stage slot here on purpose. This section draws three SEPARATE feature
 * rows, each with its own visual; one image cannot stand for all three, so
 * there is no whole-group override to declare. See GROUP_SCOPE in
 * scripts/generate-media-contract.mjs.
 */
export const CRMINTEGRATION_CAPABILITIES_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
  crmVisual: MOCKUP('Ảnh thay giao diện CRM'),
  timelineVisual: MOCKUP('Ảnh thay dòng thời gian cuộc gọi'),
}
export const CRMINTEGRATION_CAPABILITIES_CONTENT = withMediaSlots(CRM_CAPABILITIES, CRMINTEGRATION_CAPABILITIES_SLOTS)

export const HELPDESKINTEGRATION_CAPABILITIES_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const HELPDESKINTEGRATION_CAPABILITIES_CONTENT = withMediaSlots(HD_CAPABILITIES, HELPDESKINTEGRATION_CAPABILITIES_SLOTS)

export const POSINTEGRATION_CAPABILITIES_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const POSINTEGRATION_CAPABILITIES_CONTENT = withMediaSlots(POS_CAPABILITIES, POSINTEGRATION_CAPABILITIES_SLOTS)

export const POSINTEGRATION_RETAIL_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const POSINTEGRATION_RETAIL_CONTENT = withMediaSlots(POS_RETAIL, POSINTEGRATION_RETAIL_SLOTS)

export const HUBSPOT_UIPREVIEW_SLOTS: MediaSlotSpec = {
  stageVisual: STAGE('Ảnh thay toàn bộ cụm hình'),
  visual: MOCKUP('Ảnh thay giao diện chính'),
  timelineVisual: MOCKUP('Ảnh thay dòng thời gian cuộc gọi'),
}
export const HUBSPOT_UIPREVIEW_CONTENT = withMediaSlots(HS_UI_PREVIEW, HUBSPOT_UIPREVIEW_SLOTS)

export const SALESFORCE_UIPREVIEW_SLOTS: MediaSlotSpec = {
  stageVisual: STAGE('Ảnh thay toàn bộ cụm hình'),
  visual: MOCKUP('Ảnh thay giao diện chính'),
  timelineVisual: MOCKUP('Ảnh thay dòng thời gian cuộc gọi'),
}
export const SALESFORCE_UIPREVIEW_CONTENT = withMediaSlots(SF_UI_PREVIEW, SALESFORCE_UIPREVIEW_SLOTS)

export const ZOHOCRM_UIPREVIEW_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const ZOHOCRM_UIPREVIEW_CONTENT = withMediaSlots(ZH_UI_PREVIEW, ZOHOCRM_UIPREVIEW_SLOTS)

export const FRESHDESK_SUPPORTCONTEXT_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const FRESHDESK_SUPPORTCONTEXT_CONTENT = withMediaSlots(FD_SUPPORT_CONTEXT, FRESHDESK_SUPPORTCONTEXT_SLOTS)

export const FRESHDESK_UIPREVIEW_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const FRESHDESK_UIPREVIEW_CONTENT = withMediaSlots(FD_UI_PREVIEW, FRESHDESK_UIPREVIEW_SLOTS)

export const ZENDESK_UIPREVIEW_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện chính'),
}
export const ZENDESK_UIPREVIEW_CONTENT = withMediaSlots(ZD_UI_PREVIEW, ZENDESK_UIPREVIEW_SLOTS)
