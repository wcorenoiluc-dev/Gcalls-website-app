import {
  PLATFORM_INTEGRATIONS,
  platformSections,
  type PlatformIntegration,
} from '@/data/platformIntegrations'
import type { SectionDef } from '../types'

/**
 * `/tich-hop/<slug>/` (15 restored platform pages) — every editable section in
 * page order, generated from the same data the page renders by default.
 *
 * Every `previewSelector` is an `aria-labelledby` id PlatformIntegrationPage
 * already renders. FAQ is deliberately absent for the same reason as on the
 * Zoho page: it also feeds the FAQPage JSON-LD.
 */
function sectionsFor(p: PlatformIntegration): SectionDef[] {
  const d = platformSections(p)
  const sel = (id: string) => `section[aria-labelledby="${id}"]`
  return [
    { key: 'hero', label: 'Hero', previewSelector: 'main > section:first-of-type', defaults: d.hero },
    { key: 'directAnswer', label: 'Tổng quan', previewSelector: sel('tong-quan-tich-hop'), defaults: d.directAnswer },
    { key: 'capabilities', label: 'Tính năng', previewSelector: sel('tinh-nang-tich-hop'), defaults: d.capabilities, structural: ['items[].n'] },
    { key: 'workflow', label: 'Luồng làm việc', previewSelector: sel('luong-tich-hop'), defaults: d.workflow, structural: ['steps[].n'] },
    { key: 'uiPreview', label: 'Minh hoạ giao diện', previewSelector: sel('giao-dien-tich-hop'), defaults: d.uiPreview },
    { key: 'benefits', label: 'Lợi ích', previewSelector: sel('loi-ich-tich-hop'), defaults: d.benefits },
    { key: 'setup', label: 'Triển khai', previewSelector: sel('trien-khai-tich-hop'), defaults: d.setup, structural: ['steps[].n'] },
    { key: 'related', label: 'Tích hợp khác', previewSelector: sel('tich-hop-khac'), defaults: d.related },
    { key: 'finalCta', label: 'CTA cuối trang', previewSelector: sel('cta-tich-hop'), defaults: d.finalCta },
  ]
}

/** routes.json key → sections, merged into the manifest's EDITABLE map. */
export const PLATFORM_SECTIONS: Record<string, SectionDef[]> = Object.fromEntries(
  PLATFORM_INTEGRATIONS.map((p) => [p.key, sectionsFor(p)]),
)
