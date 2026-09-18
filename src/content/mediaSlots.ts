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

/* ---------------------------------------------------------------- home --- */

/**
 * The home hero is NOT declared here. It carries the 0.2.9 `heroImage` slot,
 * which is live, published, and renders at its natural size. Re-declaring it
 * through the helper would rename its sibling keys and change its display
 * mode, silently altering a published page. It keeps its own shape.
 */
export const HOME_CALL_TIMELINE_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay giao diện cuộc gọi') }
export const HOME_CRM_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay giao diện CRM') }
export const HOME_ANALYTICS_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay giao diện báo cáo') }
export const HOME_CLOUD_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay giao diện tổng đài cloud') }

/* ---------------------------------------------------------- gcallsPlus --- */

export const GP_HERO_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay giao diện Webphone') }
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
export const CRM_HERO_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay giao diện CRM') }
export const HELPDESK_HERO_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay giao diện Helpdesk') }

/* ------------------------------------------------------------------------ */
/* Merged defaults. The manifest and the React component BOTH import these,  */
/* so a slot cannot exist in one and be missing from the other.              */
/* ------------------------------------------------------------------------ */

import { withMediaSlots } from './mediaFields'
import { GP_CONTEXT, GP_HERO, GP_HISTORY, GP_INTEGRATION } from '@/data/gcallsPlus'

export const GP_HERO_CONTENT = withMediaSlots(GP_HERO, GP_HERO_SLOTS)
export const GP_HISTORY_CONTENT = withMediaSlots(GP_HISTORY, GP_HISTORY_SLOTS)
export const GP_CONTEXT_CONTENT = withMediaSlots(GP_CONTEXT, GP_CONTEXT_SLOTS)
export const GP_INTEGRATION_CONTENT = withMediaSlots(GP_INTEGRATION, GP_INTEGRATION_SLOTS)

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
