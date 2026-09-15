import '@/styles/pages-intl-industries-resources.css'
import { HubLayout } from '@/components/hub/HubLayout'
import { INDUSTRIES_HUB } from '@/data/hubs'

/**
 * `/nganh/` — industry hub.
 *
 * Six industry cards, each connecting an operating context to the products and
 * solutions that usually fit it. No industry benchmark or result is claimed.
 * Copy lives in `src/data/hubs.ts`.
 */
export function IndustriesHubPage() {
  return (
    /* Page-scoped heading polish — see src/styles/pages-intl-industries-resources.css. */
    <div data-page="nganh">
      <HubLayout content={INDUSTRIES_HUB} trail={[{ label: 'Theo ngành' }]} />
    </div>
  )
}
