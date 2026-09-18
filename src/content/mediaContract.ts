/**
 * The media-group contract (P1). GENERATED — do not edit by hand.
 *
 * Run `npm run media:contract` to regenerate from scripts/visual-inventory.json
 * and the shipped content-manifest.json; `--check` fails if this file is stale.
 *
 * Two things live here and nowhere else:
 *
 *   1. WHICH slots exist, and what each one is. A slot's identity is its
 *      `mediaSlotId`; its position in this array means nothing. Precedence is
 *      declared (`precedence`, `slotKind`), never inferred from order, so
 *      reordering the manifest, this array or a render tree cannot change what
 *      renders. `scripts/media-group-contract.mjs` plants a reorder and proves it.
 *
 *   2. WHICH of them are already editable. `status: 'shipped'` means the slot is
 *      one of the 55 fields content-manifest.json already declares, with the
 *      storage key it has always had. `status: 'planned'` means the contract
 *      names the slot but no editable field exists yet — it arrives with the
 *      render-site rollout, mounted and consumed in the same change, so no
 *      editor is ever handed a control that does nothing.
 *
 * SLOT_COUNT 80 = SHIPPED 55 + PLANNED 25    GROUPS 9
 */

export type SlotKind = 'single' | 'whole' | 'layer'
export type SlotStatus = 'shipped' | 'planned'
export type RouteCapability = 'content' | 'media' | 'review'
export type GroupPrecedence = 'whole-over-layers'

export interface MediaSlot {
  /** Stable identity: `<route>.<section>.<key>`. Never renamed, never reordered into meaning. */
  mediaSlotId: string
  route: string
  section: string
  /** The storage key inside the section. One of the legacy 55 when `status` is 'shipped'. */
  key: string
  /** What the picture depicts, from its fallback component. Not its role in the group. */
  visualRole: string
  groupId: string | null
  slotKind: SlotKind
  defaultDisplayMode: 'cover' | 'contain' | 'natural'
  /** The component that renders when this slot holds no usable media. */
  fallbackOwner: string
  /** 'member' when the inventory resolved this layer's own component, 'group' when it fell back to the composite's. */
  fallbackOwnerSource: 'member' | 'group'
  routeCapability: RouteCapability
  status: SlotStatus
}

export interface MediaGroup {
  groupId: string
  route: string
  section: string
  wholeSlotId: string
  layerSlotIds: string[]
  precedence: GroupPrecedence
  /** Layer values are kept in storage while whole media is active, so removing the whole restores them. */
  preserveLayerValues: true
}

export const MEDIA_SLOTS: readonly MediaSlot[] = [
  { mediaSlotId: "blog.hero.visual", route: "blog", section: "hero", key: "visual", visualRole: "blog-hero-visual", groupId: null, slotKind: "single", defaultDisplayMode: "cover", fallbackOwner: "BlogHeroVisual", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "bpo.hero.bpoVisual", route: "bpo", section: "hero", key: "bpoVisual", visualRole: "bpo-visual", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "BpoVisual", fallbackOwnerSource: "member", routeCapability: "media", status: "planned" },
  { mediaSlotId: "crmIntegration.capabilities.crmVisual", route: "crmIntegration", section: "capabilities", key: "crmVisual", visualRole: "crmmockup", groupId: "crmIntegration.capabilities", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "CRMMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "crmIntegration.capabilities.stageVisual", route: "crmIntegration", section: "capabilities", key: "stageVisual", visualRole: "widget-mockup", groupId: "crmIntegration.capabilities", slotKind: "whole", defaultDisplayMode: "contain", fallbackOwner: "WidgetMockup", fallbackOwnerSource: "group", routeCapability: "content", status: "planned" },
  { mediaSlotId: "crmIntegration.capabilities.timelineVisual", route: "crmIntegration", section: "capabilities", key: "timelineVisual", visualRole: "call-timeline-mockup", groupId: "crmIntegration.capabilities", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "CallTimelineMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "crmIntegration.capabilities.visual", route: "crmIntegration", section: "capabilities", key: "visual", visualRole: "widget-mockup", groupId: "crmIntegration.capabilities", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "WidgetMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "crmIntegration.directAnswer.visual", route: "crmIntegration", section: "directAnswer", key: "visual", visualRole: "customer-popup-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "CustomerPopupMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "crmIntegration.hero.stageVisual", route: "crmIntegration", section: "hero", key: "stageVisual", visualRole: "crmmockup", groupId: "crmIntegration.hero", slotKind: "whole", defaultDisplayMode: "contain", fallbackOwner: "CRMMockup", fallbackOwnerSource: "group", routeCapability: "content", status: "planned" },
  { mediaSlotId: "crmIntegration.hero.supportVisual", route: "crmIntegration", section: "hero", key: "supportVisual", visualRole: "dialpad-mockup", groupId: "crmIntegration.hero", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "DialpadMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "crmIntegration.hero.visual", route: "crmIntegration", section: "hero", key: "visual", visualRole: "crmmockup", groupId: "crmIntegration.hero", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "CRMMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "ecommerce.hero.ecommerceVisual", route: "ecommerce", section: "hero", key: "ecommerceVisual", visualRole: "ecommerce-visual", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "EcommerceVisual", fallbackOwnerSource: "member", routeCapability: "media", status: "planned" },
  { mediaSlotId: "education.hero.educationVisual", route: "education", section: "hero", key: "educationVisual", visualRole: "education-visual", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "EducationVisual", fallbackOwnerSource: "member", routeCapability: "media", status: "planned" },
  { mediaSlotId: "finance.hero.financeVisual", route: "finance", section: "hero", key: "financeVisual", visualRole: "finance-visual", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "FinanceVisual", fallbackOwnerSource: "member", routeCapability: "media", status: "planned" },
  { mediaSlotId: "freshdesk.hero.visual", route: "freshdesk", section: "hero", key: "visual", visualRole: "helpdesk-flow-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "HelpdeskFlowMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "freshdesk.supportContext.visual", route: "freshdesk", section: "supportContext", key: "visual", visualRole: "support-context-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "SupportContextMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "freshdesk.uiPreview.visual", route: "freshdesk", section: "uiPreview", key: "visual", visualRole: "helpdesk-flow-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "HelpdeskFlowMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "gcallsCx.context.visual", route: "gcallsCx", section: "context", key: "visual", visualRole: "customer-context-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "CustomerContextMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "gcallsCx.hero.visual", route: "gcallsCx", section: "hero", key: "visual", visualRole: "omnichannel-inbox-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "OmnichannelInboxMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "gcallsCx.inbox.visual", route: "gcallsCx", section: "inbox", key: "visual", visualRole: "omnichannel-inbox-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "OmnichannelInboxMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "gcallsCx.overview.visual", route: "gcallsCx", section: "overview", key: "visual", visualRole: "customer-context-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "CustomerContextMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "gcallsCx.reporting.visual", route: "gcallsCx", section: "reporting", key: "visual", visualRole: "cx-reporting-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "CxReportingMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "gcallsCx.tickets.visual", route: "gcallsCx", section: "tickets", key: "visual", visualRole: "ticket-panel-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "TicketPanelMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "gcallsPlus.context.visual", route: "gcallsPlus", section: "context", key: "visual", visualRole: "customer-context-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "CustomerContextMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "gcallsPlus.hero.callWorkspacePanel", route: "gcallsPlus", section: "hero", key: "callWorkspacePanel", visualRole: "webphone-workspace-mockup", groupId: "gcallsPlus.hero", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "WebphoneWorkspaceMockup", fallbackOwnerSource: "group", routeCapability: "content", status: "planned" },
  { mediaSlotId: "gcallsPlus.hero.contactListPanel", route: "gcallsPlus", section: "hero", key: "contactListPanel", visualRole: "webphone-workspace-mockup", groupId: "gcallsPlus.hero", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "WebphoneWorkspaceMockup", fallbackOwnerSource: "group", routeCapability: "content", status: "planned" },
  { mediaSlotId: "gcallsPlus.hero.rightRailPanel", route: "gcallsPlus", section: "hero", key: "rightRailPanel", visualRole: "webphone-workspace-mockup", groupId: "gcallsPlus.hero", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "WebphoneWorkspaceMockup", fallbackOwnerSource: "group", routeCapability: "content", status: "planned" },
  { mediaSlotId: "gcallsPlus.hero.visual", route: "gcallsPlus", section: "hero", key: "visual", visualRole: "webphone-workspace-mockup", groupId: "gcallsPlus.hero", slotKind: "whole", defaultDisplayMode: "contain", fallbackOwner: "WebphoneWorkspaceMockup", fallbackOwnerSource: "group", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "gcallsPlus.history.visual", route: "gcallsPlus", section: "history", key: "visual", visualRole: "framed-capture", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "FramedCapture", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "gcallsPlus.integration.visual", route: "gcallsPlus", section: "integration", key: "visual", visualRole: "integration-map-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "IntegrationMapMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "gcallsPlus.overview.dashboardMain", route: "gcallsPlus", section: "overview", key: "dashboardMain", visualRole: "dashboard-main", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "DashboardMain", fallbackOwnerSource: "member", routeCapability: "content", status: "planned" },
  { mediaSlotId: "gcallsPlus.performance.stageVisual", route: "gcallsPlus", section: "performance", key: "stageVisual", visualRole: "analytics-dashboard-mockup", groupId: "gcallsPlus.performance", slotKind: "whole", defaultDisplayMode: "contain", fallbackOwner: "AnalyticsDashboardMockup", fallbackOwnerSource: "group", routeCapability: "content", status: "planned" },
  { mediaSlotId: "gcallsPlus.performance.statusVisual", route: "gcallsPlus", section: "performance", key: "statusVisual", visualRole: "user-status-dashboard", groupId: "gcallsPlus.performance", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "UserStatusDashboard", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "gcallsPlus.performance.visual", route: "gcallsPlus", section: "performance", key: "visual", visualRole: "analytics-dashboard-mockup", groupId: "gcallsPlus.performance", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "AnalyticsDashboardMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "helpdeskIntegration.capabilities.visual", route: "helpdeskIntegration", section: "capabilities", key: "visual", visualRole: "support-context-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "SupportContextMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "helpdeskIntegration.hero.visual", route: "helpdeskIntegration", section: "hero", key: "visual", visualRole: "helpdesk-flow-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "HelpdeskFlowMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "home.analytics.visual", route: "home", section: "analytics", key: "visual", visualRole: "analytics-dashboard-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "AnalyticsDashboardMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "home.callTimeline.visual", route: "home", section: "callTimeline", key: "visual", visualRole: "call-timeline-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "CallTimelineMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "home.callWidget.visual", route: "home", section: "callWidget", key: "visual", visualRole: "widget-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "WidgetMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "home.cloud.visual", route: "home", section: "cloud", key: "visual", visualRole: "editable-visual", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "EditableVisual", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "home.crm.visual", route: "home", section: "crm", key: "visual", visualRole: "crmmockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "CRMMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "home.customerPopup.visual", route: "home", section: "customerPopup", key: "visual", visualRole: "customer-popup-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "CustomerPopupMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "home.hero.dashboardMain", route: "home", section: "hero", key: "dashboardMain", visualRole: "dashboard-main", groupId: "home.hero", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "DashboardMain", fallbackOwnerSource: "member", routeCapability: "content", status: "planned" },
  { mediaSlotId: "home.hero.floatingAnalytics", route: "home", section: "hero", key: "floatingAnalytics", visualRole: "floating-analytics", groupId: "home.hero", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "FloatingAnalytics", fallbackOwnerSource: "member", routeCapability: "content", status: "planned" },
  { mediaSlotId: "home.hero.floatingCustomerPopup", route: "home", section: "hero", key: "floatingCustomerPopup", visualRole: "floating-customer-popup", groupId: "home.hero", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "FloatingCustomerPopup", fallbackOwnerSource: "member", routeCapability: "content", status: "planned" },
  { mediaSlotId: "home.hero.floatingDialpad", route: "home", section: "hero", key: "floatingDialpad", visualRole: "floating-dialpad", groupId: "home.hero", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "FloatingDialpad", fallbackOwnerSource: "member", routeCapability: "content", status: "planned" },
  { mediaSlotId: "home.hero.floatingTimeline", route: "home", section: "hero", key: "floatingTimeline", visualRole: "floating-timeline", groupId: "home.hero", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "FloatingTimeline", fallbackOwnerSource: "member", routeCapability: "content", status: "planned" },
  { mediaSlotId: "home.hero.heroImage", route: "home", section: "hero", key: "heroImage", visualRole: "dashboard-main", groupId: "home.hero", slotKind: "whole", defaultDisplayMode: "natural", fallbackOwner: "DashboardMain", fallbackOwnerSource: "group", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "home.integrationCta.visual", route: "home", section: "integrationCta", key: "visual", visualRole: "apimanager-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "APIManagerMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "home.workFromAnywhere.stageVisual", route: "home", section: "workFromAnywhere", key: "stageVisual", visualRole: "dialpad-mockup", groupId: "home.workFromAnywhere", slotKind: "whole", defaultDisplayMode: "contain", fallbackOwner: "DialpadMockup", fallbackOwnerSource: "group", routeCapability: "content", status: "planned" },
  { mediaSlotId: "home.workFromAnywhere.statusVisual", route: "home", section: "workFromAnywhere", key: "statusVisual", visualRole: "user-status-dashboard", groupId: "home.workFromAnywhere", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "UserStatusDashboard", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "home.workFromAnywhere.supportVisual", route: "home", section: "workFromAnywhere", key: "supportVisual", visualRole: "softphone-mockup", groupId: "home.workFromAnywhere", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "SoftphoneMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "home.workFromAnywhere.visual", route: "home", section: "workFromAnywhere", key: "visual", visualRole: "dialpad-mockup", groupId: "home.workFromAnywhere", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "DialpadMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "hubspot.hero.visual", route: "hubspot", section: "hero", key: "visual", visualRole: "crm-record-click-to-call-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "CrmRecordClickToCallMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "hubspot.uiPreview.stageVisual", route: "hubspot", section: "uiPreview", key: "stageVisual", visualRole: "customer-popup-mockup", groupId: "hubspot.uiPreview", slotKind: "whole", defaultDisplayMode: "contain", fallbackOwner: "CustomerPopupMockup", fallbackOwnerSource: "group", routeCapability: "content", status: "planned" },
  { mediaSlotId: "hubspot.uiPreview.timelineVisual", route: "hubspot", section: "uiPreview", key: "timelineVisual", visualRole: "call-timeline-mockup", groupId: "hubspot.uiPreview", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "CallTimelineMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "hubspot.uiPreview.visual", route: "hubspot", section: "uiPreview", key: "visual", visualRole: "customer-popup-mockup", groupId: "hubspot.uiPreview", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "CustomerPopupMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "insurance.hero.insuranceVisual", route: "insurance", section: "hero", key: "insuranceVisual", visualRole: "insurance-visual", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "InsuranceVisual", fallbackOwnerSource: "member", routeCapability: "media", status: "planned" },
  { mediaSlotId: "internationalCalling.cachTrienKhai.callRoutingMockup", route: "internationalCalling", section: "cachTrienKhai", key: "callRoutingMockup", visualRole: "call-routing-mockup", groupId: "internationalCalling.cachTrienKhai", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "CallRoutingMockup", fallbackOwnerSource: "member", routeCapability: "media", status: "planned" },
  { mediaSlotId: "internationalCalling.cachTrienKhai.numberDirectoryMockup", route: "internationalCalling", section: "cachTrienKhai", key: "numberDirectoryMockup", visualRole: "number-directory-mockup", groupId: "internationalCalling.cachTrienKhai", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "NumberDirectoryMockup", fallbackOwnerSource: "member", routeCapability: "media", status: "planned" },
  { mediaSlotId: "internationalCalling.cachTrienKhai.stageVisual", route: "internationalCalling", section: "cachTrienKhai", key: "stageVisual", visualRole: "call-routing-mockup", groupId: "internationalCalling.cachTrienKhai", slotKind: "whole", defaultDisplayMode: "contain", fallbackOwner: "CallRoutingMockup", fallbackOwnerSource: "group", routeCapability: "media", status: "planned" },
  { mediaSlotId: "internationalCalling.hero.internationalNumbersMockup", route: "internationalCalling", section: "hero", key: "internationalNumbersMockup", visualRole: "international-numbers-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "InternationalNumbersMockup", fallbackOwnerSource: "member", routeCapability: "media", status: "planned" },
  { mediaSlotId: "posIntegration.capabilities.visual", route: "posIntegration", section: "capabilities", key: "visual", visualRole: "sales-context-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "SalesContextMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "posIntegration.hero.visual", route: "posIntegration", section: "hero", key: "visual", visualRole: "pos-context-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "PosContextMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "posIntegration.retail.visual", route: "posIntegration", section: "retail", key: "visual", visualRole: "pos-context-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "PosContextMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "qcCenter.dashboard.visual", route: "qcCenter", section: "dashboard", key: "visual", visualRole: "quality-dashboard-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "QualityDashboardMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "qcCenter.hero.visual", route: "qcCenter", section: "hero", key: "visual", visualRole: "review-workspace-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "ReviewWorkspaceMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "qcCenter.overview.visual", route: "qcCenter", section: "overview", key: "visual", visualRole: "transcript-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "TranscriptMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "qcCenter.scoring.visual", route: "qcCenter", section: "scoring", key: "visual", visualRole: "score-card-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "ScoreCardMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "qcCenter.signals.visual", route: "qcCenter", section: "signals", key: "visual", visualRole: "signals-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "SignalsMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "realEstate.hero.realEstateVisual", route: "realEstate", section: "hero", key: "realEstateVisual", visualRole: "real-estate-visual", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "RealEstateVisual", fallbackOwnerSource: "member", routeCapability: "media", status: "planned" },
  { mediaSlotId: "salesforce.hero.visual", route: "salesforce", section: "hero", key: "visual", visualRole: "crm-record-click-to-call-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "CrmRecordClickToCallMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "salesforce.uiPreview.stageVisual", route: "salesforce", section: "uiPreview", key: "stageVisual", visualRole: "customer-popup-mockup", groupId: "salesforce.uiPreview", slotKind: "whole", defaultDisplayMode: "contain", fallbackOwner: "CustomerPopupMockup", fallbackOwnerSource: "group", routeCapability: "content", status: "planned" },
  { mediaSlotId: "salesforce.uiPreview.timelineVisual", route: "salesforce", section: "uiPreview", key: "timelineVisual", visualRole: "call-timeline-mockup", groupId: "salesforce.uiPreview", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "CallTimelineMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "salesforce.uiPreview.visual", route: "salesforce", section: "uiPreview", key: "visual", visualRole: "customer-popup-mockup", groupId: "salesforce.uiPreview", slotKind: "layer", defaultDisplayMode: "contain", fallbackOwner: "CustomerPopupMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "voicebotAi.capabilities.visual", route: "voicebotAi", section: "capabilities", key: "visual", visualRole: "voicebot-handoff-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "VoicebotHandoffMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "voicebotAi.hero.visual", route: "voicebotAi", section: "hero", key: "visual", visualRole: "voicebot-campaign-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "VoicebotCampaignMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "zendesk.hero.visual", route: "zendesk", section: "hero", key: "visual", visualRole: "support-handover-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "SupportHandoverMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "zendesk.uiPreview.visual", route: "zendesk", section: "uiPreview", key: "visual", visualRole: "support-handover-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "SupportHandoverMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "zohoCrm.hero.visual", route: "zohoCrm", section: "hero", key: "visual", visualRole: "crm-module-context-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "CrmModuleContextMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
  { mediaSlotId: "zohoCrm.uiPreview.visual", route: "zohoCrm", section: "uiPreview", key: "visual", visualRole: "customer-context-panel-mockup", groupId: null, slotKind: "single", defaultDisplayMode: "contain", fallbackOwner: "CustomerContextPanelMockup", fallbackOwnerSource: "member", routeCapability: "content", status: "shipped" },
]

export const MEDIA_GROUPS: readonly MediaGroup[] = [
  { groupId: "crmIntegration.capabilities", route: "crmIntegration", section: "capabilities", wholeSlotId: "crmIntegration.capabilities.stageVisual",
    layerSlotIds: ["crmIntegration.capabilities.visual", "crmIntegration.capabilities.crmVisual", "crmIntegration.capabilities.timelineVisual"],
    precedence: 'whole-over-layers', preserveLayerValues: true },
  { groupId: "crmIntegration.hero", route: "crmIntegration", section: "hero", wholeSlotId: "crmIntegration.hero.stageVisual",
    layerSlotIds: ["crmIntegration.hero.visual", "crmIntegration.hero.supportVisual"],
    precedence: 'whole-over-layers', preserveLayerValues: true },
  { groupId: "gcallsPlus.hero", route: "gcallsPlus", section: "hero", wholeSlotId: "gcallsPlus.hero.visual",
    layerSlotIds: ["gcallsPlus.hero.contactListPanel", "gcallsPlus.hero.callWorkspacePanel", "gcallsPlus.hero.rightRailPanel"],
    precedence: 'whole-over-layers', preserveLayerValues: true },
  { groupId: "gcallsPlus.performance", route: "gcallsPlus", section: "performance", wholeSlotId: "gcallsPlus.performance.stageVisual",
    layerSlotIds: ["gcallsPlus.performance.visual", "gcallsPlus.performance.statusVisual"],
    precedence: 'whole-over-layers', preserveLayerValues: true },
  { groupId: "home.hero", route: "home", section: "hero", wholeSlotId: "home.hero.heroImage",
    layerSlotIds: ["home.hero.dashboardMain", "home.hero.floatingTimeline", "home.hero.floatingAnalytics", "home.hero.floatingCustomerPopup", "home.hero.floatingDialpad"],
    precedence: 'whole-over-layers', preserveLayerValues: true },
  { groupId: "home.workFromAnywhere", route: "home", section: "workFromAnywhere", wholeSlotId: "home.workFromAnywhere.stageVisual",
    layerSlotIds: ["home.workFromAnywhere.visual", "home.workFromAnywhere.supportVisual", "home.workFromAnywhere.statusVisual"],
    precedence: 'whole-over-layers', preserveLayerValues: true },
  { groupId: "hubspot.uiPreview", route: "hubspot", section: "uiPreview", wholeSlotId: "hubspot.uiPreview.stageVisual",
    layerSlotIds: ["hubspot.uiPreview.visual", "hubspot.uiPreview.timelineVisual"],
    precedence: 'whole-over-layers', preserveLayerValues: true },
  { groupId: "internationalCalling.cachTrienKhai", route: "internationalCalling", section: "cachTrienKhai", wholeSlotId: "internationalCalling.cachTrienKhai.stageVisual",
    layerSlotIds: ["internationalCalling.cachTrienKhai.callRoutingMockup", "internationalCalling.cachTrienKhai.numberDirectoryMockup"],
    precedence: 'whole-over-layers', preserveLayerValues: true },
  { groupId: "salesforce.uiPreview", route: "salesforce", section: "uiPreview", wholeSlotId: "salesforce.uiPreview.stageVisual",
    layerSlotIds: ["salesforce.uiPreview.visual", "salesforce.uiPreview.timelineVisual"],
    precedence: 'whole-over-layers', preserveLayerValues: true },
]

/** Routes whose editing surface is media only. Capability, not a section list. */
export const MEDIA_ONLY_ROUTES: readonly string[] = ["internationalCalling", "education", "finance", "insurance", "realEstate", "ecommerce", "bpo"]

/** The badge a media-only route shows in Content Studio. Defined once, in types.ts. */
export { MEDIA_ONLY_STATUS_LABEL } from './types'

export function slotById(id: string): MediaSlot | undefined {
  return MEDIA_SLOTS.find((s) => s.mediaSlotId === id)
}

export function groupById(id: string): MediaGroup | undefined {
  return MEDIA_GROUPS.find((g) => g.groupId === id)
}

export function routeCapability(route: string): RouteCapability {
  return MEDIA_SLOTS.find((s) => s.route === route)?.routeCapability ?? (MEDIA_ONLY_ROUTES.includes(route) ? 'media' : 'review')
}
