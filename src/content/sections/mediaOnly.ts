/**
 * The seven media-only routes (P2).
 *
 * These pages have owners elsewhere: their copy is governed by the claim guard
 * in `src/data/industries/types.ts` and by the international-calling content
 * rules, neither of which an editor may loosen through a text box. Their
 * PICTURES have no such constraint — a mockup is a mockup, and swapping one for
 * an approved screenshot is exactly the edit these pages need.
 *
 * So the section definitions here declare media slots AND NOTHING ELSE. That is
 * not a UI decision: `Manifest::route_capability()` reads `capability: "media"`
 * off these routes and `Schema::sanitize()` narrows the schema to media keys
 * before it reads a value, so a text field declared here would be refused by
 * the server as a schema violation rather than quietly stored. The absence of
 * text fields below is the thing the guard enforces, not a convention.
 *
 * Section keys name the section the picture is actually IN. P0 filed the two
 * international mockups under one `cachTrienKhai` section; they are in fact the
 * inbound and outbound FeatureSplits, which is why they are two single slots
 * here rather than one composite group.
 */
import { ROUTES } from '@/config/sitemap'
import type { SectionDef } from '../types'
import { mediaFieldsFor, withMediaSlots, type MediaSlotSpec } from '../mediaFields'

/** Every slot on these routes is a code-built mockup that must not be cropped. */
const MOCKUP = (label: string): MediaSlotSpec[string] => ({ label, kind: 'mockup', displayMode: 'contain' })

export const INDUSTRY_HERO_SLOTS: MediaSlotSpec = {
  visual: MOCKUP('Ảnh thay giao diện minh hoạ của ngành'),
}

export const INTL_HERO_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay bảng đầu số quốc tế') }
export const INTL_INBOUND_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay sơ đồ định tuyến cuộc gọi đến') }
export const INTL_OUTBOUND_SLOTS: MediaSlotSpec = { visual: MOCKUP('Ảnh thay danh bạ đầu số gọi ra') }

/**
 * Defaults for a media-only section: the slot keys, and nothing else.
 *
 * The component merges these into whatever static content it already renders,
 * so the page keeps its copy while the manifest sees only pictures.
 */
export const INDUSTRY_HERO_CONTENT = withMediaSlots({}, INDUSTRY_HERO_SLOTS)
export const INTL_HERO_CONTENT = withMediaSlots({}, INTL_HERO_SLOTS)
export const INTL_INBOUND_CONTENT = withMediaSlots({}, INTL_INBOUND_SLOTS)
export const INTL_OUTBOUND_CONTENT = withMediaSlots({}, INTL_OUTBOUND_SLOTS)

/** One media-only section, from its slot spec. */
function mediaSection(key: string, label: string, previewSelector: string, slots: MediaSlotSpec): SectionDef {
  return {
    key,
    label,
    previewSelector,
    defaults: withMediaSlots({}, slots),
    fields: mediaFieldsFor(slots),
  }
}

/**
 * The six `/nganh/…` routes are drawn by ONE component selected by a prop, so
 * their section shape is identical and generated rather than repeated. The
 * preview selector is the industry hero's own section element.
 */
const INDUSTRY_LABELS: Record<string, string> = {
  education: 'Giáo dục',
  finance: 'Tài chính',
  insurance: 'Bảo hiểm',
  realEstate: 'Bất động sản',
  ecommerce: 'Thương mại điện tử',
  bpo: 'BPO',
}

export const INDUSTRY_MEDIA_SECTIONS: Record<string, SectionDef[]> = Object.fromEntries(
  Object.entries(INDUSTRY_LABELS).map(([route, label]) => [
    route,
    [mediaSection('hero', `Hero · ${label}`, 'section[data-industry-hero]', INDUSTRY_HERO_SLOTS)],
  ]),
)

export const INTERNATIONAL_MEDIA_SECTIONS: SectionDef[] = [
  // The same selector every other integration hero uses: this page's hero is
  // the shared IntegrationHero, which carries no id of its own.
  mediaSection('hero', 'Hero · Tổng đài quốc tế', 'main > section:first-of-type', INTL_HERO_SLOTS),
  mediaSection('inbound', 'Cuộc gọi đến', 'section[aria-labelledby="cuoc-goi-den"]', INTL_INBOUND_SLOTS),
  mediaSection('outbound', 'Cuộc gọi ra', 'section[aria-labelledby="cuoc-goi-ra"]', INTL_OUTBOUND_SLOTS),
]

/** Route key -> its media-only sections. Consumed by buildManifest. */
export const MEDIA_ONLY_SECTIONS: Record<string, SectionDef[]> = {
  ...INDUSTRY_MEDIA_SECTIONS,
  internationalCalling: INTERNATIONAL_MEDIA_SECTIONS,
}

/** Route key -> public path, so a component can ask for its own content. */
export const MEDIA_ONLY_PATHS: Record<string, string> = {
  education: ROUTES.education,
  finance: ROUTES.finance,
  insurance: ROUTES.insurance,
  realEstate: ROUTES.realEstate,
  ecommerce: ROUTES.ecommerce,
  bpo: ROUTES.bpo,
  internationalCalling: ROUTES.internationalCalling,
}
